import { spawn, ChildProcess } from 'child_process'

export interface EmbeddedStreamCallbacks {
  onFrame: (base64Png: string) => void
  onError: (message: string) => void
  onStop: () => void
}

/**
 * Streams live frames from an Android device over ADB for the Embedded Studio
 * webview without requiring external native or npm decoders.
 */
export class EmbeddedMirrorStream {
  private running = false
  private paused = false
  private activeChild: ChildProcess | undefined
  private timer: NodeJS.Timeout | undefined
  private consecutiveErrors = 0

  constructor(
    private readonly adbPath: string,
    private readonly serial: string,
    private readonly frameIntervalMs: number,
    private readonly callbacks: EmbeddedStreamCallbacks
  ) {}

  public start(): void {
    if (this.running) {
      return
    }
    this.running = true
    this.consecutiveErrors = 0
    this.scheduleNext(0)
  }

  public setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused && this.running && !this.activeChild && !this.timer) {
      this.scheduleNext(30)
    }
  }

  public stop(): void {
    if (!this.running) {
      return
    }
    this.running = false
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.activeChild) {
      try {
        this.activeChild.kill()
      } catch {
        // ignore
      }
      this.activeChild = undefined
    }
    this.callbacks.onStop()
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running || this.paused) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.captureFrame()
    }, delayMs)
  }

  private captureFrame(): void {
    if (!this.running || this.paused) {
      return
    }

    const startedAt = Date.now()
    const chunks: Buffer[] = []
    let errorText = ''

    const child = spawn(this.adbPath, ['-s', this.serial, 'exec-out', 'screencap', '-p'], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    this.activeChild = child

    child.stdout?.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })

    child.stderr?.on('data', (chunk: Buffer) => {
      errorText += chunk.toString('utf8')
    })

    child.once('error', error => {
      if (this.activeChild === child) {
        this.activeChild = undefined
      }
      this.handleFailure(error.message)
    })

    child.once('close', code => {
      if (this.activeChild === child) {
        this.activeChild = undefined
      }
      if (!this.running) {
        return
      }

      if (code === 0 && chunks.length > 0) {
        const buffer = Buffer.concat(chunks)
        // Verify PNG magic signature before emitting to the webview.
        if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50) {
          this.consecutiveErrors = 0
          this.callbacks.onFrame(buffer.toString('base64'))
          const elapsed = Date.now() - startedAt
          const nextDelay = Math.max(25, this.frameIntervalMs - elapsed)
          this.scheduleNext(nextDelay)
          return
        }
      }

      this.handleFailure(errorText.trim() || `Frame capture exited with code ${code ?? 'unknown'}`)
    })
  }

  private handleFailure(reason: string): void {
    this.consecutiveErrors += 1
    if (this.consecutiveErrors >= 5) {
      this.callbacks.onError(`Stream interrupted: ${reason}`)
      this.stop()
      return
    }
    this.scheduleNext(450)
  }
}
