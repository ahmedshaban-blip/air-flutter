export type MirrorAudioRoute = 'computer' | 'phone'
export type MirrorPerformanceProfile = 'speed' | 'balanced' | 'ultra'
export type MirrorDisplayMode = 'classic' | 'embedded' | 'floating'
export type DeviceSkinId =
  | 's24-ultra'
  | 'pixel-8-pro'
  | 'iphone-15-pro-max'
  | 'galaxy-s23'
  | 'frameless'

export const DEFAULT_MIRROR_DISPLAY_MODE: MirrorDisplayMode = 'classic'
export const DEFAULT_DEVICE_SKIN: DeviceSkinId = 's24-ultra'

/**
 * Display buffer every profile asks scrcpy for, in milliseconds: none.
 *
 * 30 ms was added earlier to absorb Wi-Fi jitter. His own diagnostics then
 * showed zero dropped frames in every second of a session, so the jitter it
 * was meant to absorb is not happening on his link - it was 30 ms of pure
 * latency. It is now 0, and it is still passed explicitly so the log shows the
 * choice instead of leaving a reader to wonder whether the flag was forgotten.
 */
export const MIRROR_DISPLAY_BUFFER_MS = 0

export interface MirrorLaunchPreferences {
  audioRoute: MirrorAudioRoute
  performanceProfile: MirrorPerformanceProfile
  displayMode?: MirrorDisplayMode
  deviceSkin?: DeviceSkinId
  alwaysOnTop?: boolean
  borderless?: boolean
}

export interface MirroringState {
  isMirroring: boolean
  displayOff: boolean
  serial?: string
}

interface MirrorProfile {
  maxSize?: number
  /**
   * A fixed frame cap, or undefined to follow the panel. Undefined is the
   * default for the light profiles: the phone's own panel rate is the right
   * ceiling, and a hardcoded 60 on a 90 Hz panel left him at two thirds of what
   * the screen could show.
   */
  maxFps?: number
  videoBitRate: string
}

const PROFILES: Record<MirrorPerformanceProfile, MirrorProfile> = {
  // "Fast" is the profile chosen when the link is the weak point, so it trades
  // resolution first and never trades frame rate: 60 fps is the target and the
  // cap, and the size is the largest that still fits a Wi-Fi budget.
  //
  // A 1080x2400 phone at a 1024 px cap streams 460x1024 (0.47 Mpx). At 60 fps
  // that is ~28 Mpx/s, and 8 Mbps leaves ~0.28 bit per pixel, which is generous
  // for phone UI content and still leaves the link headroom for adb traffic.
  // The old 768 px / 5 Mbps pair streamed 345x768 with no buffer at all, so
  // any Wi-Fi jitter went straight to the screen as a hitch; the extra pixels
  // here are 2.4x fewer than Balanced's 1600 px cap, so Fast stays the light
  // profile. 8 Mbps also stays far below a home Wi-Fi link's real throughput,
  // so the stream never queues behind itself (a queue is what a very high
  // bitrate buys you: latency and stutter, not quality).
  speed: { maxSize: 1024, videoBitRate: '8M' },
  balanced: { maxSize: 1600, videoBitRate: '12M' },
  // The only profile that asks for 120 fps, with the bitrate to feed it:
  // native resolution. The device encoder, panel refresh rate and Wi-Fi
  // decide what actually arrives — FPS is a cap, never a guarantee.
  ultra: { maxFps: 120, videoBitRate: '20M' }
}

/**
 * The tuning arguments for a profile.
 *
 * `panelHz` is the phone's own panel rate, read before the stream starts. The
 * light profiles cap at that rate rather than at a hardcoded number, so a
 * 90 Hz phone is not held at 60; when the rate could not be read the cap is
 * left out entirely and the encoder follows the panel.
 */
export function buildMirrorTuningArguments(
  profileName: MirrorPerformanceProfile,
  panelHz?: number
): string[] {
  const profile = PROFILES[profileName]
  const frameCap =
    profile.maxFps ?? (panelHz && panelHz >= 24 && panelHz <= 240 ? Math.round(panelHz) : undefined)

  const args = [
    `--video-bit-rate=${profile.videoBitRate}`,
    `--video-buffer=${MIRROR_DISPLAY_BUFFER_MS}`,
    // Explicit instead of implied: the first available hardware decoder is
    // what scrcpy already prefers, and saying so keeps a machine that quietly
    // fell back to software decoding from being mistaken for a link problem.
    '--hwdec=auto'
  ]
  if (frameCap) {
    args.unshift(`--max-fps=${frameCap}`)
  }
  if (profile.maxSize) {
    args.unshift(`--max-size=${profile.maxSize}`)
  }
  return args
}

/**
 * scrcpy's own fps counter, which prints "NN fps" (and, when the client had to
 * skip frames, "NN fps (+N frames skipped)") once per second to stderr.
 */
export function buildMirrorStatsArguments(enabled: boolean): string[] {
  return enabled ? ['--print-fps'] : []
}

export function buildMirrorAudioArguments(audioRoute: MirrorAudioRoute): string[] {
  return audioRoute === 'computer' ? ['--audio-source=output'] : ['--no-audio']
}

export function isMirrorAudioRoute(value: unknown): value is MirrorAudioRoute {
  return value === 'computer' || value === 'phone'
}

export function isMirrorPerformanceProfile(value: unknown): value is MirrorPerformanceProfile | 'quality' {
  return value === 'speed' || value === 'balanced' || value === 'ultra' || value === 'quality'
}

export function isMirrorDisplayMode(value: unknown): value is MirrorDisplayMode {
  return value === 'classic' || value === 'embedded' || value === 'floating'
}

export function isDeviceSkinId(value: unknown): value is DeviceSkinId {
  return (
    value === 's24-ultra' ||
    value === 'pixel-8-pro' ||
    value === 'iphone-15-pro-max' ||
    value === 'galaxy-s23' ||
    value === 'frameless'
  )
}

/** Legacy saved preferences used 'quality' (a low-FPS profile); map it to ultra. */
export function normalizeMirrorPerformanceProfile(
  value: MirrorPerformanceProfile | 'quality'
): MirrorPerformanceProfile {
  return value === 'quality' ? 'ultra' : value
}

/**
 * Options that every scrcpy the extension has shipped against accepts.
 *
 * Used only when the probe cannot read `--help`: passing a flag an older
 * binary does not know makes scrcpy exit at startup, and a mirror that does
 * not start is worse than a mirror with one tuning flag missing.
 */
const SAFE_SCRCPY_OPTIONS = new Set([
  '--serial',
  '--video-codec',
  '--max-size',
  '--max-fps',
  '--video-bit-rate',
  '--video-buffer',
  '--print-fps',
  '--stay-awake',
  '--window-title',
  '--always-on-top',
  '--window-borderless',
  '--turn-screen-off',
  '--no-audio',
  '--audio-source',
  '--keyboard',
  '--start-app',
  '--new-display',
  '--no-vd-system-decorations'
])

/**
 * The tuning set to fall back to when the probe returns nothing: the flags the
 * shipped builds have always accepted, at the retuned Fast values.
 */
export const SAFE_SCRCPY_TUNING_ARGUMENTS = [
  '--max-size=1024',
  '--video-bit-rate=8M',
  '--video-buffer=0'
]

/** The long option of an argument, without any `=value` part. */
export function scrcpyOptionOf(argument: string): string | undefined {
  if (!argument.startsWith('--')) {
    return undefined
  }
  const equals = argument.indexOf('=')
  return equals === -1 ? argument : argument.slice(0, equals)
}

/** Every long option a `scrcpy --help` text advertises. */
export function parseScrcpyHelpOptions(help: string): Set<string> {
  const options = new Set<string>()
  for (const match of help.matchAll(/--([a-z0-9][a-z0-9-]*)/g)) {
    options.add(`--${match[1]}`)
  }
  return options
}

/**
 * Keeps only the arguments this scrcpy advertises.
 *
 * `supported` is the probe's answer; `undefined` or empty means the probe
 * could not tell, and then the long-standing safe set is the filter instead of
 * no filter at all. A dropped tuning flag costs a little smoothness; a kept
 * unknown flag costs the whole mirror.
 */
/** The filtered arguments, plus what the filter removed and why. */
export interface FilteredArguments {
  args: string[]
  dropped: string[]
}

export function filterScrcpyArgumentsWithDropped(
  args: string[],
  supported: Set<string> | undefined
): FilteredArguments {
  const filtered = filterScrcpyArguments(args, supported)
  const kept = new Set(filtered)
  const dropped = args.filter(argument => {
    if (kept.has(argument)) {
      return false
    }
    const option = scrcpyOptionOf(argument)
    return Boolean(option)
  })
  return { args: filtered, dropped }
}

export function filterScrcpyArguments(
  args: string[],
  supported: Set<string> | undefined
): string[] {
  const allowed = supported && supported.size > 0 ? supported : SAFE_SCRCPY_OPTIONS
  return args.filter(argument => {
    const option = scrcpyOptionOf(argument)
    if (!option) {
      // A bare value (the serial after --serial, the title after
      // --window-title): it belongs to the option before it.
      return true
    }
    // These two decide which device is mirrored and what the window is called;
    // every scrcpy release the extension supports has them.
    if (option === '--serial' || option === '--window-title') {
      return true
    }
    return allowed.has(option)
  })
}
