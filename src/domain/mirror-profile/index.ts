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
 * Display buffer every profile asks scrcpy for, in milliseconds.
 *
 * scrcpy defaults to no buffering, so every late frame is shown late and a
 * jittery Wi-Fi link turns into visible stutter. Over a home network the
 * round trip sits around 2-15 ms but spikes of 20-40 ms are normal, so 30 ms
 * covers the spikes that used to arrive as hitches. It costs 30 ms of added
 * latency, which is well under the ~100 ms where a mirrored touch starts to
 * feel laggy, and it is the same order as the phone's own touch-to-photon
 * delay, so the mirror still feels attached to the finger.
 */
export const MIRROR_DISPLAY_BUFFER_MS = 30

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
  maxFps: number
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
  speed: { maxSize: 1024, maxFps: 60, videoBitRate: '8M' },
  balanced: { maxSize: 1600, maxFps: 60, videoBitRate: '12M' },
  // The only profile that asks for 120 fps, with the bitrate to feed it:
  // native resolution. The device encoder, panel refresh rate and Wi-Fi
  // decide what actually arrives — FPS is a cap, never a guarantee.
  ultra: { maxFps: 120, videoBitRate: '20M' }
}

export function buildMirrorTuningArguments(profileName: MirrorPerformanceProfile): string[] {
  const profile = PROFILES[profileName]
  const args = [
    `--max-fps=${profile.maxFps}`,
    `--video-bit-rate=${profile.videoBitRate}`,
    `--video-buffer=${MIRROR_DISPLAY_BUFFER_MS}`,
    // Explicit instead of implied: the first available hardware decoder is
    // what scrcpy already prefers, and saying so keeps a machine that quietly
    // fell back to software decoding from being mistaken for a link problem.
    '--hwdec=auto'
  ]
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
