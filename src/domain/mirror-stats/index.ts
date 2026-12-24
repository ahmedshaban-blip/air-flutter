/**
 * Reads scrcpy's stderr into the numbers that make mirror smoothness
 * measurable: the frame rate it actually renders, how many frames the client
 * had to skip, the stream size it negotiated and whether it fell back to
 * software decoding.
 *
 * Everything here is pure parsing so it can be tested without a device.
 */

export interface MirrorStats {
  /** Frames per second scrcpy actually rendered in the last second. */
  fps?: number
  /** Frames the client skipped in that second because it could not keep up. */
  skippedFrames?: number
  /** Negotiated stream size, when scrcpy logged it. */
  width?: number
  height?: number
  /** scrcpy had to decode in software instead of on the GPU. */
  softwareDecoding?: boolean
}

export interface MirrorStatsUpdate extends MirrorStats {
  /** When this update was produced, from the caller's clock. */
  at: number
}

const FPS_PATTERN = /(\d{1,4})\s*fps(?:\s*\(\+(\d+)\s+frames?\s+skipped\))?/i
const SIZE_PATTERN = /(\d{3,4})\s*[x×]\s*(\d{3,4})/
const SOFTWARE_DECODING_PATTERN = /hardware decoding unavailable/i

/** Parses a single stderr line. Returns undefined when the line says nothing. */
export function parseMirrorStatsLine(line: string): MirrorStats | undefined {
  if (!line) {
    return undefined
  }

  const stats: MirrorStats = {}

  const fpsMatch = FPS_PATTERN.exec(line)
  if (fpsMatch) {
    const fps = Number(fpsMatch[1])
    if (Number.isFinite(fps)) {
      stats.fps = fps
    }
    if (fpsMatch[2] !== undefined) {
      stats.skippedFrames = Number(fpsMatch[2])
    } else {
      // scrcpy only prints the "(+N frames skipped)" tail when N > 0, so an fps
      // line without it means nothing was skipped in that second.
      stats.skippedFrames = 0
    }
  }

  const sizeMatch = SIZE_PATTERN.exec(line)
  if (sizeMatch) {
    const width = Number(sizeMatch[1])
    const height = Number(sizeMatch[2])
    if (width > 0 && height > 0) {
      stats.width = width
      stats.height = height
    }
  }

  if (SOFTWARE_DECODING_PATTERN.test(line)) {
    stats.softwareDecoding = true
  }

  return Object.keys(stats).length > 0 ? stats : undefined
}

/**
 * Accumulates chunks that may split a line in half, and hands back one merged
 * update per chunk that contained something worth showing.
 */
export class MirrorStatsParser {
  private pending = ''
  private latest: MirrorStats = {}

  constructor(private readonly now: () => number = () => Date.now()) {}

  public feed(chunk: string): MirrorStatsUpdate | undefined {
    if (!chunk) {
      return undefined
    }

    const text = this.pending + chunk
    const lines = text.split(/\r?\n/)
    // The last element is either empty (chunk ended on a newline) or a partial
    // line that the next chunk completes.
    this.pending = lines.pop() ?? ''

    let update: MirrorStats | undefined
    for (const line of lines) {
      const parsed = parseMirrorStatsLine(line)
      if (parsed) {
        update = { ...update, ...parsed }
      }
    }

    if (!update) {
      return undefined
    }

    this.latest = { ...this.latest, ...update }
    return { ...update, at: this.now() }
  }

  public get current(): MirrorStats {
    return { ...this.latest }
  }
}
