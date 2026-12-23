import * as http from 'http';
import * as net from 'net';
import * as stream from 'stream';

export type MockProxyMode = 'none' | 'error_500' | 'error_404' | 'error_401' | 'delay';

export interface MockProxyOptions {
  mode: MockProxyMode;
  delayMs?: number;
  customStatusCode?: number;
  customMessage?: string;
  /**
   * The local interface to listen on. Defaults to loopback: the proxy is a test
   * double for one phone, never a relay for the whole network.
   */
  bindHost?: string;
}

export interface MockProxyHandle {
  port: number;
  address: string;
}

/** How long stop() waits for a close before it destroys the sockets itself. */
const STOP_TIMEOUT_MS = 1500;

export class MockErrorProxyService {
  private static instance: MockErrorProxyService | null = null;
  private server: http.Server | null = null;
  private sockets = new Set<net.Socket>();
  private timers = new Set<NodeJS.Timeout>();
  private port: number = 0;
  private address: string = '127.0.0.1';
  private currentOptions: MockProxyOptions = { mode: 'none' };

  public static getInstance(): MockErrorProxyService {
    if (!MockErrorProxyService.instance) {
      MockErrorProxyService.instance = new MockErrorProxyService();
    }
    return MockErrorProxyService.instance;
  }

  public isRunning(): boolean {
    return this.server !== null && this.server.listening;
  }

  public getPort(): number {
    return this.port;
  }

  /** The interface the proxy is listening on (loopback unless a LAN address was asked for). */
  public getAddress(): string {
    return this.address;
  }

  public getCurrentOptions(): MockProxyOptions {
    return { ...this.currentOptions };
  }

  public async start(options: MockProxyOptions): Promise<MockProxyHandle> {
    const bindHost = (options.bindHost || '127.0.0.1').trim();
    this.currentOptions = { ...options };

    if (this.server && this.server.listening) {
      if (this.address === bindHost) {
        return { port: this.port, address: this.address };
      }
      // A different interface was asked for (the LAN address changed); rebind.
      await this.stop();
      this.currentOptions = { ...options };
    }

    return new Promise<MockProxyHandle>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.handleHttpRequest(req, res);
      });

      server.on('connect', (req, clientSocket, head) => {
        this.handleHttpsConnect(req, clientSocket, head);
      });

      // Keep every accepted socket so stop() can close them: a keep-alive client
      // would otherwise hold server.close() open forever.
      server.on('connection', (socket: net.Socket) => {
        this.sockets.add(socket);
        socket.on('close', () => this.sockets.delete(socket));
      });

      server.once('error', (err: Error) => {
        this.server = null;
        this.port = 0;
        reject(new Error(`Could not listen on ${bindHost}: ${err.message}`));
      });

      server.listen(0, bindHost, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.server = server;
          this.port = addr.port;
          this.address = bindHost;
          server.on('error', (err) => {
            console.error('[MockErrorProxyService] Server error:', err);
          });
          resolve({ port: this.port, address: this.address });
        } else {
          this.server = null;
          reject(new Error('Failed to acquire server port.'));
        }
      });
    });
  }

  /**
   * Stop listening and drop every open connection. Bounded: a client that keeps
   * its socket open can no longer leave the panel spinning with the device still
   * pointed at this port.
   */
  public async stop(): Promise<void> {
    const server = this.server;
    if (!server) {
      return;
    }
    this.server = null;
    this.port = 0;
    this.currentOptions = { mode: 'none' };

    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();

    for (const socket of this.sockets) {
      socket.destroy();
    }
    this.sockets.clear();

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, STOP_TIMEOUT_MS);
      try {
        // Node >= 18 closes idle keep-alive sockets here; older runtimes rely on
        // the destroy() loop above.
        (server as http.Server & { closeAllConnections?: () => void }).closeAllConnections?.();
      } catch {
        // Older runtimes without closeAllConnections are covered by the loop.
      }
      server.close(() => finish());
    });
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const { mode, delayMs = 3000, customStatusCode, customMessage } = this.currentOptions;

    const executeResponse = () => {
      if (res.writableEnded || (res as http.ServerResponse & { destroyed?: boolean }).destroyed) return;

      const status =
        mode === 'error_500' || (mode === 'none' && customStatusCode === 500)
          ? { code: 500, error: 'Internal Server Error' }
          : mode === 'error_404' || customStatusCode === 404
            ? { code: 404, error: 'Not Found' }
            : mode === 'error_401' || customStatusCode === 401
              ? { code: 401, error: 'Unauthorized' }
              : null;

      if (status) {
        res.writeHead(status.code, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: status.code,
            error: status.error,
            message: customMessage || `Simulated ${status.code} ${status.error} by Air Flutter`,
            timestamp: new Date().toISOString()
          })
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 200,
          message: 'Air Flutter Mock Proxy OK',
          delayedMs: mode === 'delay' ? delayMs : 0
        })
      );
    };

    if (mode === 'delay') {
      this.later(executeResponse, Math.max(100, delayMs));
    } else {
      executeResponse();
    }
  }

  /** setTimeout that stop() cancels, so a pending delay cannot outlive the server. */
  private later(run: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  /**
   * HTTPS arrives as a CONNECT tunnel. A proxy cannot hand a status code back
   * through an established tunnel, so the honest behaviours are:
   *  - error modes: refuse the tunnel with 502, and the app sees a handshake
   *    failure rather than the simulated status;
   *  - delay: open the tunnel to the real host only after the delay, so the
   *    latency is real;
   *  - no simulation: pass the tunnel straight through.
   */
  private handleHttpsConnect(req: http.IncomingMessage, clientSocket: stream.Duplex, head: Buffer): void {
    const { mode, delayMs = 3000 } = this.currentOptions;
    const socket = clientSocket as net.Socket;

    if (mode === 'error_500' || mode === 'error_404' || mode === 'error_401') {
      if (!socket.destroyed) {
        socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      }
      return;
    }

    const target = parseConnectTarget(req.url);
    if (!target) {
      if (!socket.destroyed) {
        socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      }
      return;
    }

    const open = () => this.tunnel(target, socket, head);
    if (mode === 'delay') {
      this.later(open, Math.max(100, delayMs));
    } else {
      open();
    }
  }

  private tunnel(target: { host: string; port: number }, clientSocket: net.Socket, head: Buffer): void {
    if (clientSocket.destroyed) {
      return;
    }
    const upstream = net.connect({ host: target.host, port: target.port });
    this.sockets.add(upstream);
    upstream.on('close', () => this.sockets.delete(upstream));

    upstream.on('connect', () => {
      if (clientSocket.destroyed) {
        upstream.destroy();
        return;
      }
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) {
        upstream.write(head);
      }
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });

    upstream.on('error', () => {
      if (!clientSocket.destroyed) {
        clientSocket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      }
    });

    clientSocket.on('error', () => upstream.destroy());
    clientSocket.on('close', () => upstream.destroy());
  }
}

/** `req.url` on a CONNECT request is `host:port`. */
function parseConnectTarget(url: string | undefined): { host: string; port: number } | null {
  const raw = (url || '').trim();
  const match = /^\[([^\]]+)\]:(\d{1,5})$/.exec(raw) || /^([^:]+):(\d{1,5})$/.exec(raw);
  if (!match) {
    return null;
  }
  const port = Number(match[2]);
  if (!(port >= 1 && port <= 65535)) {
    return null;
  }
  return { host: match[1], port };
}
