/**
 * One line, once every few seconds, while a mirror is running: what the stream
 * is actually delivering and what the extension itself was doing to the phone
 * at the time. It is the difference between "it stutters" and "the mirror ran
 * at 41 fps while we made 0.6 adb calls a second and one dumpsys took 210 ms".
 */
import { AdbMetricsSnapshot } from './adb-metrics'
import { MirrorStats } from '../mirror-stats'

export interface MirrorDiagnosticsInput {
  serial: string
  /** Latest numbers scrcpy printed, when it printed any. */
  stats: MirrorStats
  /** adb calls the extension made in the window that just closed. */
  adb: AdbMetricsSnapshot
  /** Length of that window, for the fps figure's context. */
  windowMs: number
  /** The phone's own panel refresh rate, when it could be read. */
  panelHz?: number
  /**
   * Whether scrcpy was actually started with its fps flag. When it was not,
   * the line says so instead of leaving a bare "n/a" that reads like a bug.
   */
  statsAvailable?: boolean
}

/** The line as the user reads it. Pure, so it can be tested exactly. */
export function formatDiagnosticsLine(input: MirrorDiagnosticsInput): string {
  const parts: string[] = []
  if (input.stats.fps !== undefined) {
    // scrcpy only encodes a frame when the screen changes, so this counts the
    // frames the screen produced, not the frames the mirror was capable of. A
    // still screen reads low and that is not a fault; the label says so.
    parts.push(`${input.stats.fps} fps (screen-driven)`)
  } else if (input.statsAvailable === false) {
    parts.push('fps n/a (this scrcpy has no fps counter)')
  } else {
    parts.push('fps n/a (not reported yet)')
  }

  if (input.stats.skippedFrames !== undefined) {
    // Drops are the trustworthy signal: a frame the client could not render is
    // a frame the user did not see. It goes straight after the frame rate and
    // is shouted, so a hitch is not buried among healthy numbers.
    parts.push(
      input.stats.skippedFrames > 0
        ? `${input.stats.skippedFrames} DROPPED`
        : 'no drops'
    )
  }
  if (input.stats.width && input.stats.height) {
    parts.push(`${input.stats.width}x${input.stats.height}`)
  }
  if (input.stats.softwareDecoding) {
    parts.push('software decode')
  }
  if (input.panelHz) {
    // The number the frame rate has to be judged against: a phone panel at
    // 60 Hz cannot give 60 frames of a screen that only changes 38 times a
    // second, and an encoder that cannot keep up shows here too.
    parts.push(`panel ${Math.round(input.panelHz)}Hz`)
  }

  const calls = input.adb.count === 1 ? '1 call' : `${input.adb.count} calls`
  parts.push(`adb ${input.adb.perSecond}/s (${calls})`)
  if (input.adb.slowest) {
    parts.push(`slowest adb ${Math.round(input.adb.slowest.durationMs)} ms (${input.adb.slowest.label})`)
  }

  return `mirror diag ${input.serial}: ${parts.join(' | ')}`
}

export class MirrorDiagnostics {
  private timer?: NodeJS.Timeout
  private serial?: string
  private panelHz?: number
  private stats: MirrorStats = {}
  private statsAvailable: boolean | undefined

  constructor(
    private readonly log: (line: string) => void,
    private readonly consumeAdb: (windowMs: number) => AdbMetricsSnapshot,
    private readonly intervalMs = 5000
  ) {}

  /** Starts the readout for a session; calling it again just re-targets it. */
  public start(serial: string, panelHz?: number): void {
    this.serial = serial
    this.panelHz = panelHz
    this.stats = {}
    if (this.timer) {
      return
    }
    this.timer = setInterval(() => this.tick(), this.intervalMs)
    // Never hold the extension host open for a log line.
    this.timer.unref?.()
  }

  /** Whether the running scrcpy was given its fps flag at all. */
  public setStatsAvailable(available: boolean): void {
    this.statsAvailable = available
  }

  /** The latest scrcpy numbers, pushed in as they arrive. */
  public updateStats(stats: MirrorStats): void {
    this.stats = { ...this.stats, ...stats }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = undefined
    }
    this.serial = undefined
    this.stats = {}
    this.statsAvailable = undefined
    this.panelHz = undefined
  }

  public get isRunning(): boolean {
    return Boolean(this.timer)
  }

  private tick(): void {
    if (!this.serial) {
      return
    }
    const adb = this.consumeAdb(this.intervalMs)
    this.log(
      formatDiagnosticsLine({
        serial: this.serial,
        stats: this.stats,
        adb,
        windowMs: this.intervalMs,
        statsAvailable: this.statsAvailable,
        panelHz: this.panelHz
      })
    )
  }
}

/**
 * The panel's refresh rate out of whatever the device could report.
 *
 * Android versions and OEM skins name it differently (`fps=` in the active
 * display mode, `mRefreshRate=` in older builds, `refresh-rate` in
 * SurfaceFlinger, and `peak_refresh_rate` as a user setting that is often
 * null), so every line is scanned for a plausible rate rather than assuming
 * one key exists.
 */
export function parsePanelRefreshRate(output: string): number | undefined {
  for (const line of String(output || '').split(/\r?\n/)) {
    const keyed = /(?:mRefreshRate|fps|refreshRate|refresh-rate)\s*[=:]?\s*([0-9]+(?:\.[0-9]+)?)/i.exec(line)
    const bare = /^\s*([0-9]+(?:\.[0-9]+)?)\s*$/.exec(line)
    const raw = keyed ? keyed[1] : bare ? bare[1] : undefined
    if (raw === undefined) {
      continue
    }
    const value = Number(raw)
    if (Number.isFinite(value) && value >= 24 && value <= 240) {
      // Panel rates are whole numbers; 60.000004 is 60 Hz.
      return Math.round(value)
    }
  }
  return undefined
}
