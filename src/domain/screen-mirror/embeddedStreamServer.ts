import { spawn, ChildProcess } from 'child_process'

export interface H264VideoChunk {
  data: string
  isKey: boolean
  codec: string
  timestampUs: number
}

export interface EmbeddedStreamCallbacks {
  onH264Chunk: (chunk: H264VideoChunk) => void
  onFallbackFrame: (base64Png: string) => void
  onError: (message: string) => void
  onStop: () => void
}

export interface EmbeddedStreamConfig {
  adbPath: string
  serial: string
  width: number
  height: number
  bitRate: number
  fallbackIntervalMs: number
}

/**
 * Streams real-time hardware-encoded H.264 video from Android via
 * `adb exec-out screenrecord --output-format=h264 -` for 30–60 FPS decoding
 * inside VS Code's WebCodecs VideoDecoder. Automatically captures an initial
 * PNG frame for instant first paint and falls back to PNG polling only if
 * H.264 streaming is unsupported on the device.
 */
export class EmbeddedMirrorStream {
  private running = false
  private paused = false
  private h264Child: ChildProcess | undefined
  private fallbackChild: ChildProcess | undefined
  private fallbackTimer: NodeJS.Timeout | undefined
  private restartTimer: NodeJS.Timeout | undefined
  private usingFallback = false
  private producedH264Frame = false
  private consecutiveErrors = 0
  private buffer: Buffer = Buffer.alloc(0)
  private sps: Buffer | undefined
  private pps: Buffer | undefined
  private codecString = 'avc1.42E01E'
  private startEpochMs = 0

  constructor(
    private readonly config: EmbeddedStreamConfig,
    private readonly callbacks: EmbeddedStreamCallbacks
  ) {}

  public start(): void {
    if (this.running) {
      return
    }
    this.running = true
    this.usingFallback = false
    this.producedH264Frame = false
    this.consecutiveErrors = 0
    this.startEpochMs = Date.now()

    // Paint an immediate first frame while screenrecord initializes
    this.captureSinglePng()
    this.startH264Process()
  }

  public setPaused(paused: boolean): void {
    this.paused = paused
    if (!this.running) {
      return
    }
    if (paused) {
      this.killH264Process()
      this.clearTimers()
    } else if (this.usingFallback) {
      this.scheduleFallbackCapture(50)
    } else if (!this.h264Child) {
      this.startH264Process()
    }
  }

  public stop(): void {
    if (!this.running) {
      return
    }
    this.running = false
    this.clearTimers()
    this.killH264Process()
    if (this.fallbackChild) {
      try {
        this.fallbackChild.kill()
      } catch {
        // ignore
      }
      this.fallbackChild = undefined
    }
    this.callbacks.onStop()
  }

  private clearTimers(): void {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer)
      this.fallbackTimer = undefined
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = undefined
    }
  }

  private killH264Process(): void {
    if (this.h264Child) {
      try {
        this.h264Child.kill()
      } catch {
        // ignore
      }
      this.h264Child = undefined
    }
    this.buffer = Buffer.alloc(0)
  }

  private computeStreamSize(): string {
    // Keep dimensions <= 720px on short edge and aligned to multiples of 16
    // so Android's hardware MediaCodec encoder accepts them reliably.
    const maxShort = 544
    const scale = Math.min(1, maxShort / Math.min(this.config.width, this.config.height))
    const w = Math.max(256, Math.round((this.config.width * scale) / 16) * 16)
    const h = Math.max(256, Math.round((this.config.height * scale) / 16) * 16)
    return `${w}x${h}`
  }

  private startH264Process(): void {
    if (!this.running || this.paused) {
      return
    }

    this.killH264Process()
    const sizeArg = this.computeStreamSize()
    let stderrText = ''

    const child = spawn(
      this.config.adbPath,
      [
        '-s',
        this.config.serial,
        'exec-out',
        'screenrecord',
        '--output-format=h264',
        `--size=${sizeArg}`,
        `--bit-rate=${this.config.bitRate}`,
        '--time-limit=180',
        '-'
      ],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )

    this.h264Child = child

    child.stdout?.on('data', (chunk: Buffer) => {
      if (!this.running || this.paused) {
        return
      }
      this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
      this.drainNalUnits()
    })

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrText += chunk.toString('utf8')
    })

    child.once('error', () => {
      if (this.h264Child === child) {
        this.h264Child = undefined
      }
      this.switchToFallback()
    })

    child.once('close', () => {
      if (this.h264Child === child) {
        this.h264Child = undefined
      }
      if (!this.running || this.paused) {
        return
      }

      if (this.producedH264Frame) {
        // Android screenrecord hits its 180s cap — restart seamlessly.
        this.restartTimer = setTimeout(() => {
          this.restartTimer = undefined
          this.startH264Process()
        }, 120)
      } else {
        // Device does not support raw h264 screenrecord; fall back cleanly.
        if (stderrText.trim()) {
          // Ignore stderr silently and switch to fallback capture
        }
        this.switchToFallback()
      }
    })
  }

  private drainNalUnits(): void {
    const startCodes: Array<{ offset: number; length: number }> = []
    const buf = this.buffer
    const len = buf.length

    for (let i = 0; i < len - 3; i++) {
      if (buf[i] === 0 && buf[i + 1] === 0) {
        if (buf[i + 2] === 1) {
          startCodes.push({ offset: i, length: 3 })
          i += 2
        } else if (buf[i + 2] === 0 && buf[i + 3] === 1) {
          startCodes.push({ offset: i, length: 4 })
          i += 3
        }
      }
    }

    if (startCodes.length < 2) {
      return
    }

    for (let idx = 0; idx < startCodes.length - 1; idx++) {
      const curr = startCodes[idx]
      const next = startCodes[idx + 1]
      const nalWithStartCode = buf.subarray(curr.offset, next.offset)
      const headerByte = buf[curr.offset + curr.length]
      const nalType = headerByte & 0x1f

      if (nalType === 7) {
        // SPS
        this.sps = Buffer.from(nalWithStartCode)
        const spsPayloadOffset = curr.offset + curr.length
        if (spsPayloadOffset + 3 < next.offset) {
          const p = buf[spsPayloadOffset + 1].toString(16).padStart(2, '0')
          const c = buf[spsPayloadOffset + 2].toString(16).padStart(2, '0')
          const l = buf[spsPayloadOffset + 3].toString(16).padStart(2, '0')
          this.codecString = `avc1.${p}${c}${l}`.toUpperCase()
        }
      } else if (nalType === 8) {
        // PPS
        this.pps = Buffer.from(nalWithStartCode)
      } else if (nalType === 5) {
        // IDR keyframe — prepend SPS + PPS so WebCodecs VideoDecoder can decode immediately
        const parts: Buffer[] = []
        if (this.sps) parts.push(this.sps)
        if (this.pps) parts.push(this.pps)
        parts.push(nalWithStartCode)
        const payload = Buffer.concat(parts)
        this.producedH264Frame = true
        this.callbacks.onH264Chunk({
          data: payload.toString('base64'),
          isKey: true,
          codec: this.codecString,
          timestampUs: (Date.now() - this.startEpochMs) * 1000
        })
      } else if (nalType === 1 && this.producedH264Frame) {
        // Non-IDR P-frame
        this.callbacks.onH264Chunk({
          data: nalWithStartCode.toString('base64'),
          isKey: false,
          codec: this.codecString,
          timestampUs: (Date.now() - this.startEpochMs) * 1000
        })
      }
    }

    // Keep the last (potentially incomplete) NAL unit in the buffer
    const lastOffset = startCodes[startCodes.length - 1].offset
    this.buffer = Buffer.from(buf.subarray(lastOffset))
  }

  private switchToFallback(): void {
    if (this.usingFallback || !this.running) {
      return
    }
    this.usingFallback = true
    this.scheduleFallbackCapture(50)
  }

  private scheduleFallbackCapture(delayMs: number): void {
    if (!this.running || this.paused || !this.usingFallback) {
      return
    }
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = undefined
      this.captureSinglePng(true)
    }, delayMs)
  }

  private captureSinglePng(continueLoop = false): void {
    if (!this.running || this.paused) {
      return
    }

    const startedAt = Date.now()
    const chunks: Buffer[] = []
    let errorText = ''

    const child = spawn(this.config.adbPath, ['-s', this.config.serial, 'exec-out', 'screencap', '-p'], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    this.fallbackChild = child

    child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr?.on('data', (chunk: Buffer) => {
      errorText += chunk.toString('utf8')
    })

    child.once('error', error => {
      if (this.fallbackChild === child) {
        this.fallbackChild = undefined
      }
      if (continueLoop) {
        this.handleFallbackFailure(error.message)
      }
    })

    child.once('close', code => {
      if (this.fallbackChild === child) {
        this.fallbackChild = undefined
      }
      if (!this.running) {
        return
      }

      if (code === 0 && chunks.length > 0) {
        const buf = Buffer.concat(chunks)
        if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50) {
          this.consecutiveErrors = 0
          if (!this.producedH264Frame || this.usingFallback) {
            this.callbacks.onFallbackFrame(buf.toString('base64'))
          }
          if (continueLoop) {
            const elapsed = Date.now() - startedAt
            this.scheduleFallbackCapture(Math.max(40, this.config.fallbackIntervalMs - elapsed))
          }
          return
        }
      }

      if (continueLoop) {
        this.handleFallbackFailure(errorText.trim() || `Frame capture exited with code ${code ?? 'unknown'}`)
      }
    })
  }

  private handleFallbackFailure(reason: string): void {
    this.consecutiveErrors += 1
    if (this.consecutiveErrors >= 5) {
      this.callbacks.onError(`Stream interrupted: ${reason}`)
      this.stop()
      return
    }
    this.scheduleFallbackCapture(450)
  }
}
