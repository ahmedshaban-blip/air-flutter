/**
 * How much adb traffic the extension makes, and how slow it was.
 *
 * A mirror runs its video over the same transport as every adb call, so the
 * number that explains a lag spike is not "the Wi-Fi" but "how many adb calls
 * did we make in the last second, and which one took longest". Pure bookkeeping
 * so it can be tested and reported without a device.
 */

export interface AdbCallRecord {
  /** Short, human label such as "dumpsys connectivity". */
  label: string
  durationMs: number
}

export interface AdbMetricsSnapshot {
  /** Calls recorded inside the window. */
  count: number
  /** Calls per second over the window. */
  perSecond: number
  /** The call that took longest in the window. */
  slowest?: AdbCallRecord
}

/**
 * A short label for an adb command line: the shell command when there is one,
 * otherwise the adb verb. The serial is dropped because it is always the same
 * and tells the reader nothing.
 */
export function adbCallLabel(args: string[]): string {
  const withoutSerial: string[] = []
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '-s' || args[index] === '-t') {
      index++ // skip the value that follows
      continue
    }
    withoutSerial.push(args[index])
  }

  const shellIndex = withoutSerial.indexOf('shell')
  if (shellIndex !== -1) {
    const command = withoutSerial
      .slice(shellIndex + 1)
      .join(' ')
      .trim()
    // A long shell command is cut so the log line stays readable.
    return command.length > 40 ? `${command.slice(0, 40)}…` : command || 'shell'
  }

  return withoutSerial.join(' ').trim() || 'adb'
}

export class AdbMetrics {
  private calls: Array<{ at: number; record: AdbCallRecord }> = []

  constructor(private readonly now: () => number = () => Date.now()) {}

  public record(label: string, durationMs: number): void {
    this.calls.push({ at: this.now(), record: { label, durationMs } })
    // A minute of history is plenty; drop anything older so a long session
    // cannot grow the array without bound.
    const cutoff = this.now() - 60000
    if (this.calls.length > 512) {
      this.calls = this.calls.filter(call => call.at >= cutoff)
    }
  }

  /** Everything inside the window, then forget it so windows do not overlap. */
  public consume(windowMs: number): AdbMetricsSnapshot {
    const cutoff = this.now() - windowMs
    const inside = this.calls.filter(call => call.at >= cutoff)
    this.calls = this.calls.filter(call => call.at < cutoff)

    const slowest = inside.reduce<AdbCallRecord | undefined>((worst, call) => {
      if (!worst || call.record.durationMs > worst.durationMs) {
        return call.record
      }
      return worst
    }, undefined)

    const seconds = Math.max(windowMs, 1) / 1000
    return {
      count: inside.length,
      perSecond: Math.round((inside.length / seconds) * 10) / 10,
      slowest
    }
  }
}

/** The extension's own adb calls, recorded where they are spawned. */
export const adbMetrics = new AdbMetrics()
