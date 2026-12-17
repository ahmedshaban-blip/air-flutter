export type MirrorDisplayMode = 'classic' | 'embedded' | 'floating';

export type DeviceSkinId =
  | 'samsung-s24-ultra'
  | 'google-pixel-8-pro'
  | 'google-pixel-8'
  | 'iphone-15-pro'
  | 'frameless';

export type DeviceOrientation = 'portrait' | 'landscape';

export interface SkinScreenRect {
  /** Left offset percentage relative to frame image width (0-100). */
  leftPct: number;
  /** Top offset percentage relative to frame image height (0-100). */
  topPct: number;
  /** Screen cutout width percentage (0-100). */
  widthPct: number;
  /** Screen cutout height percentage (0-100). */
  heightPct: number;
  /** Corner radius in px for clipping the video canvas inside the bezel. */
  borderRadiusPx: number;
}

export interface DeviceSkinManifest {
  id: DeviceSkinId;
  name: string;
  brand: string;
  aspectRatio: string;
  portraitImage: string | null;
  landscapeImage: string | null;
  screen: SkinScreenRect;
  license: string;
  sourceRepo: string;
}

export interface MirrorWindowOptions {
  mode: MirrorDisplayMode;
  skinId: DeviceSkinId;
  alwaysOnTop: boolean;
  borderless: boolean;
  customTitle?: string;
}
