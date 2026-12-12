export type MirrorAudioRoute = 'computer' | 'phone'
export type MirrorPerformanceProfile = 'speed' | 'balanced' | 'ultra'

export interface MirrorLaunchPreferences {
  audioRoute: MirrorAudioRoute
  performanceProfile: MirrorPerformanceProfile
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
  disableMipmaps: boolean
}

const PROFILES: Record<MirrorPerformanceProfile, MirrorProfile> = {
  // Encoder load scales with pixels × fps. At a 768 px cap a 1080×2400 panel
  // encodes ~0.27M px per frame, so 60 fps keeps "Fast" at roughly a third of
  // the load of "Balanced" — the lightest profile and the smoothest on weak
  // Wi-Fi. The 5 Mbps rate matches the smaller frame area, so per-pixel
  // quality is preserved while the network carries ~40% fewer bytes. Asking a
  // tiny stream for 120 fps or extra bitrate only heated the device encoder.
  speed: { maxSize: 768, maxFps: 60, videoBitRate: '5M', disableMipmaps: true },
  balanced: { maxSize: 1600, maxFps: 60, videoBitRate: '12M', disableMipmaps: false },
  // The only profile that asks for 120 fps, with the bitrate to feed it:
  // native resolution. The device encoder, panel refresh rate and Wi-Fi
  // decide what actually arrives — FPS is a cap, never a guarantee.
  ultra: { maxFps: 120, videoBitRate: '20M', disableMipmaps: false }
}

export function buildMirrorTuningArguments(profileName: MirrorPerformanceProfile): string[] {
  const profile = PROFILES[profileName]
  const args = [
    `--max-fps=${profile.maxFps}`,
    `--video-bit-rate=${profile.videoBitRate}`,
    '--video-buffer=0'
  ]
  if (profile.maxSize) {
    args.unshift(`--max-size=${profile.maxSize}`)
  }
  if (profile.disableMipmaps) {
    args.push('--no-mipmaps')
  }
  return args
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

/** Legacy saved preferences used 'quality' (a low-FPS profile); map it to ultra. */
export function normalizeMirrorPerformanceProfile(
  value: MirrorPerformanceProfile | 'quality'
): MirrorPerformanceProfile {
  return value === 'quality' ? 'ultra' : value
}
