import * as cp from 'child_process';
import { ToolPathResolver } from '../tool-path-resolver';

export interface ConnectedDevice {
  id: string;
  status: 'device' | 'offline' | 'unauthorized' | 'connecting' | string;
  model?: string;
}

export class AndroidDeviceManager {
  private resolver: ToolPathResolver;

  constructor(resolver: ToolPathResolver) {
    this.resolver = resolver;
  }

  private exec(args: string[], timeout = 10000): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      cp.execFile(
        this.resolver.getAdbPath(),
        args,
        { timeout, maxBuffer: 4 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) {
            const msg = (stderr || err.message || 'adb command failed').trim();
            reject(new Error(msg));
            return;
          }
          resolve({ stdout: stdout || '', stderr: stderr || '' });
        },
      );
    });
  }

  async getDevices(): Promise<ConnectedDevice[]> {
    const { stdout } = await this.exec(['devices', '-l']);
    const lines = stdout.split(/\r?\n/).slice(1);
    const devices: ConnectedDevice[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      const id = parts[0];
      const status = parts[1] || 'unknown';
      const modelToken = parts.find((p) => p.startsWith('model:'));
      const model = modelToken ? modelToken.slice('model:'.length).replace(/_/g, ' ') : undefined;
      devices.push({ id, status, model });
    }
    return devices;
  }

  async getDeviceSerial(deviceId: string): Promise<string | undefined> {
    const trimmedId = deviceId.trim();
    if (!trimmedId) {
      return undefined;
    }
    try {
      const { stdout } = await this.exec(['-s', trimmedId, 'shell', 'getprop', 'ro.serialno'], 3000);
      const serial = stdout.trim();
      if (!serial || serial.toLowerCase() === 'unknown') {
        return undefined;
      }
      return serial;
    } catch {
      return undefined;
    }
  }

  async pair(ip: string, port: number, pairingCode: string): Promise<string> {
    const target = `${ip}:${port}`;
    const { stdout, stderr } = await this.exec(['pair', target, pairingCode], 15000);
    const out = `${stdout}\n${stderr}`.trim();
    if (/failed|error|unable|refused|wrong/i.test(out) && !/successfully paired/i.test(out)) {
      throw new Error(out || `Failed to pair with ${target}`);
    }
    return out || `Paired with ${target}`;
  }

  async connect(ip: string, port: number): Promise<string> {
    const target = `${ip}:${port}`;
    const { stdout, stderr } = await this.exec(['connect', target], 12000);
    const out = `${stdout}\n${stderr}`.trim();
    if (/failed|unable to connect|cannot connect|refused|no route/i.test(out) && !/connected to/i.test(out)) {
      throw new Error(out || `Failed to connect to ${target}`);
    }
    return out || `Connected to ${target}`;
  }

  async disconnect(ip?: string, port?: number): Promise<string> {
    const args = ip && port ? ['disconnect', `${ip}:${port}`] : ['disconnect'];
    const { stdout, stderr } = await this.exec(args, 8000);
    return `${stdout}\n${stderr}`.trim() || 'Disconnected';
  }

  async tcpip(port = 5555, deviceId?: string): Promise<string> {
    const args = deviceId ? ['-s', deviceId, 'tcpip', String(port)] : ['tcpip', String(port)];
    const { stdout, stderr } = await this.exec(args, 10000);
    const out = `${stdout}\n${stderr}`.trim();
    if (/error|no devices|offline|unauthorized/i.test(out)) {
      throw new Error(out || 'Failed to enable TCP/IP mode');
    }
    return out || `restarting in TCP mode port: ${port}`;
  }

  async getDeviceIp(deviceId: string): Promise<string | undefined> {
    try {
      const { stdout } = await this.exec(['-s', deviceId, 'shell', 'ip', 'route'], 6000);
      const match = stdout.match(/src\s+(\d+\.\d+\.\d+\.\d+)/);
      if (match) return match[1];
    } catch {
      // fall through
    }
    try {
      const { stdout } = await this.exec(['-s', deviceId, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0'], 6000);
      const match = stdout.match(/inet\s+(\d+\.\d+\.\d+\.\d+)/);
      if (match) return match[1];
    } catch {
      // ignore
    }
    return undefined;
  }

  async resolveDeviceEndpoint(deviceId: string): Promise<string> {
    if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(deviceId)) {
      return deviceId;
    }
    const mdnsMatch = deviceId.match(/^adb-[^-]+-[^._]+/);
    if (mdnsMatch) {
      const ip = await this.getDeviceIp(deviceId);
      if (ip) {
        const port = await this.getAdbWifiPort(deviceId);
        return `${ip}:${port || 5555}`;
      }
    }
    return deviceId;
  }

  async getAdbWifiPort(deviceId: string): Promise<number | undefined> {
    try {
      const { stdout } = await this.exec(
        ['-s', deviceId, 'shell', 'getprop', 'service.adb.tls.port'],
        5000,
      );
      const port = parseInt(stdout.trim(), 10);
      if (port > 0 && port < 65536) return port;
    } catch {
      // ignore
    }
    try {
      const { stdout } = await this.exec(
        ['-s', deviceId, 'shell', 'getprop', 'service.adb.tcp.port'],
        5000,
      );
      const port = parseInt(stdout.trim(), 10);
      if (port > 0 && port < 65536) return port;
    } catch {
      // ignore
    }
    return undefined;
  }

  async enableWirelessDebugging(deviceId: string): Promise<boolean> {
    try {
      await this.exec(
        ['-s', deviceId, 'shell', 'settings', 'put', 'global', 'adb_wifi_enabled', '1'],
        5000,
      );
      return true;
    } catch {
      return false;
    }
  }

  async getWirelessDebuggingPort(deviceId: string): Promise<number | undefined> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const port = await this.getAdbWifiPort(deviceId);
      if (port && port > 0 && port !== 5555) {
        return port;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    return this.getAdbWifiPort(deviceId);
  }

  async wakeScreen(deviceId: string): Promise<void> {
    await this.exec(['-s', deviceId, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], 4000);
  }

  async sleepScreen(deviceId: string): Promise<void> {
    await this.exec(['-s', deviceId, 'shell', 'input', 'keyevent', 'KEYCODE_SLEEP'], 4000);
  }

  async togglePower(deviceId: string): Promise<void> {
    await this.exec(['-s', deviceId, 'shell', 'input', 'keyevent', 'KEYCODE_POWER'], 4000);
  }

  async setStayAwakeWhileCharging(deviceId: string, enabled: boolean): Promise<void> {
    // 7 = USB (1) | AC (2) | Wireless (4)
    const value = enabled ? '7' : '0';
    await this.exec(['-s', deviceId, 'shell', 'settings', 'put', 'global', 'stay_on_while_plugged_in', value], 4000);
  }

  async getStayAwakeWhileCharging(deviceId: string): Promise<boolean> {
    try {
      const { stdout } = await this.exec(['-s', deviceId, 'shell', 'settings', 'get', 'global', 'stay_on_while_plugged_in'], 4000);
      const val = parseInt(stdout.trim(), 10);
      return !isNaN(val) && val > 0;
    } catch {
      return false;
    }
  }

  async isScreenAwake(deviceId: string): Promise<boolean> {
    try {
      const { stdout } = await this.exec(['-s', deviceId, 'shell', 'dumpsys', 'power'], 4000);
      const mWakefulness = stdout.match(/mWakefulness=(\w+)/);
      if (mWakefulness) return mWakefulness[1] === 'Awake';
      const displayPower = stdout.match(/Display Power: state=(\w+)/);
      if (displayPower) return displayPower[1] === 'ON';
    } catch {
      // ignore
    }
    return true;
  }
}
