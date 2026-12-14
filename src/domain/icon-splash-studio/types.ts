/**
 * Icon & splash studio domain types - the config shapes, the studio state, the asset
 * records and the apply options the service reads and writes.
 *
 * Extracted verbatim from ./index.ts, which re-exports every name so importers are
 * unaffected.
 */

export type AndroidDensity = 'mdpi' | 'hdpi' | 'xhdpi' | 'xxhdpi' | 'xxxhdpi';

export interface IconDensityData {
  density: AndroidDensity;
  base64Png: string;
}

export type IconAppearance = 'default' | 'dark' | 'tinted';

export interface IosIconData {
  filename: string;
  idiom: 'iphone' | 'ipad' | 'ios-marketing';
  size: string;
  scale: string;
  base64Png: string;
  /**
   * iOS 18+ appearance this slot belongs to. Absent means the base (light)
   * icon. `dark`/`tinted` slots are written into Contents.json with an
   * `appearances` entry so iOS picks them when the home screen tint changes.
   */
  appearance?: Exclude<IconAppearance, 'default'>;
}

export interface NativeIconPayload {
  projectRoot: string;
  master1024Base64?: string;
  densities?: IconDensityData[];
  backgroundColorHex?: string;
}

export interface LauncherIconsConfigOptions {
  projectRoot: string;
  imagePath: string;
  android?: boolean;
  ios?: boolean;
  backgroundColorHex?: string;
  adaptiveIconBackground?: string;
  androidImagePath?: string;
  iosImagePath?: string;
  adaptiveForegroundPath?: string;
  adaptiveMonochromePath?: string;
  /** Absolute asset path used when the adaptive background is an image or a rasterized gradient. */
  adaptiveBackgroundPath?: string;
  /** True when the adaptive background is image/gradient, so a PNG must be referenced instead of a color. */
  adaptiveBackgroundIsRaster?: boolean;
  /**
   * Full flutter_launcher_icons configuration. When present every defined key is
   * written verbatim, giving the panel complete control over the generated block.
   * Studio-owned image paths are still injected as defaults for any path the user
   * left blank, so a generated icon set always resolves.
   */
  config?: LauncherIconsConfig;
  /** Where the block is written: the pubspec (default) or a standalone `flutter_launcher_icons.yaml`. */
  configTarget?: ConfigTarget;
  /**
   * When writing to a standalone file while the pubspec already carries the block,
   * remove the pubspec block first instead of refusing the write. The caller is
   * expected to have taken a backup so the removal is reversible.
   */
  replaceConflictingBlock?: boolean;
  /**
   * Existing project images to reference for blank roles instead of the studio
   * masters, so artwork the project already ships is never duplicated.
   */
  reusePaths?: {
    androidLegacy?: string;
    androidForeground?: string;
    androidBackground?: string;
    androidMonochrome?: string;
    ios?: string;
  };
  /**
   * When true, studio-owned image keys (image_path*, adaptive_icon_foreground,
   * adaptive_icon_background, adaptive_icon_monochrome) are derived from the
   * effective source rather than kept from `config`. Used in packages mode, where
   * the studio regenerates those paths and a stale hydrated value must not win.
   */
  overwriteStudioPaths?: boolean;
}

export interface NativeSplashConfigOptions {
  projectRoot: string;
  imagePath: string;
  backgroundColorHex: string;
  fullscreen?: boolean;
  /** Optional full-screen background image (legacy Android + iOS only). */
  backgroundImagePath?: string;
}

/** Web platform block of flutter_launcher_icons. */
export interface LauncherIconsWebConfig {
  generate?: boolean;
  image_path?: string;
  background_color?: string;
  theme_color?: string;
}

/** Windows platform block of flutter_launcher_icons. */
export interface LauncherIconsWindowsConfig {
  generate?: boolean;
  image_path?: string;
  /** 48 <= icon_size <= 256. */
  icon_size?: number;
}

/** macOS platform block of flutter_launcher_icons. */
export interface LauncherIconsMacosConfig {
  generate?: boolean;
  image_path?: string;
}

/**
 * The complete flutter_launcher_icons 0.14.x configuration surface. Every field is
 * optional; undefined means "not written", so the generated pubspec stays minimal.
 * Keys mirror the package's own key names so the mapping is obvious.
 */
export interface LauncherIconsConfig {
  image_path?: string;
  android?: boolean | string;
  ios?: boolean | string;
  image_path_android?: string;
  image_path_ios?: string;
  min_sdk_android?: number;
  adaptive_icon_background?: string;
  adaptive_icon_foreground?: string;
  adaptive_icon_foreground_inset?: number;
  adaptive_icon_monochrome?: string;
  remove_alpha_ios?: boolean;
  background_color_ios?: string;
  desaturate_tinted_to_grayscale_ios?: boolean;
  image_path_ios_dark_transparent?: string;
  image_path_ios_tinted_grayscale?: string;
  web?: LauncherIconsWebConfig;
  windows?: LauncherIconsWindowsConfig;
  macos?: LauncherIconsMacosConfig;
}

/** Android 12+ splash sub-block (icon-background model, no background image). */
export interface Android12Config {
  color?: string;
  color_dark?: string;
  image?: string;
  image_dark?: string;
  icon_background_color?: string;
  icon_background_color_dark?: string;
  branding?: string;
  branding_dark?: string;
}

/**
 * The complete flutter_native_splash 2.4.x configuration surface. Every field is
 * optional; undefined means "not written", so the generated pubspec stays minimal.
 * Keys mirror the package's own key names so the mapping is obvious.
 */
export interface SplashConfig {
  // Platform toggles
  android?: boolean;
  ios?: boolean;
  web?: boolean;
  // General appearance (all platforms except Android 12+)
  color?: string;
  color_dark?: string;
  background_image?: string;
  background_image_dark?: string;
  image?: string;
  image_dark?: string;
  branding?: string;
  branding_dark?: string;
  branding_mode?: 'bottom' | 'bottomRight' | 'bottomLeft';
  branding_bottom_padding?: number;
  fullscreen?: boolean;
  android_gravity?: string;
  ios_content_mode?: string;
  web_image_mode?: string;
  android_screen_orientation?: string;
  android_min_sdk?: number;
  info_plist_files?: string[];
  // Platform-specific color overrides
  color_android?: string;
  color_dark_android?: string;
  color_ios?: string;
  color_dark_ios?: string;
  color_web?: string;
  color_dark_web?: string;
  // Platform-specific background-image overrides
  background_image_android?: string;
  background_image_dark_android?: string;
  background_image_ios?: string;
  background_image_dark_ios?: string;
  background_image_web?: string;
  background_image_dark_web?: string;
  // Platform-specific image overrides
  image_android?: string;
  image_dark_android?: string;
  image_ios?: string;
  image_dark_ios?: string;
  image_web?: string;
  image_dark_web?: string;
  // Platform-specific branding overrides
  branding_android?: string;
  branding_dark_android?: string;
  branding_ios?: string;
  branding_dark_ios?: string;
  branding_web?: string;
  branding_dark_web?: string;
  branding_bottom_padding_android?: number;
  branding_bottom_padding_ios?: number;
  // Android 12+ block
  android_12?: Android12Config;
}

export interface IconStudioApplyOptions {
  projectRoot: string;
  mode: 'native' | 'packages';
  applyAndroid: boolean;
  applyIos: boolean;
  backgroundColorHex: string;
  /** Full flutter_launcher_icons option set, used in `packages` mode. */
  launcherIconsConfig?: LauncherIconsConfig;
  /**
   * Per-platform baked `1024×1024` masters. Each entry is written verbatim to
   * `assets/air_flutter_icon/<filename>`, so every platform can ship artwork
   * with its own baked transform.
   */
  platformBakedIcons?: Record<string, { filename: string; base64Png: string } | undefined>;
  /** Project-relative paths the launcher config references for those masters. */
  platformBakePaths?: Record<string, string | undefined>;
  /**
   * Where `flutter_launcher_icons` configuration is written in package mode:
   * `pubspec` (default) edits the pubspec block, `file` creates/updates a
   * standalone `flutter_launcher_icons.yaml`.
   */
  configTarget?: ConfigTarget;
  /** Remove a conflicting pubspec block before writing the standalone file. */
  replaceConflictingBlock?: boolean;
  /**
   * When true (default), masters whose effective config path already points at an
   * existing project image are not rewritten: the existing file is referenced
   * instead of duplicating it under assets/air_flutter_icon/.
   */
  reuseProjectImages?: boolean;
  /**
   * The live source images the panel selected, when they are files already in the
   * project. Only these paths are eligible for reuse, so a freshly chosen source
   * is never shadowed by a stale path from an older config.
   */
  reusePaths?: {
    androidLegacy?: string;
    androidForeground?: string;
    androidBackground?: string;
    androidMonochrome?: string;
    ios?: string;
  };
  legacyIcons?: IconDensityData[];
  adaptiveForegroundIcons?: IconDensityData[];
  adaptiveBackgroundIcons?: IconDensityData[];
  adaptiveMonochromeIcons?: IconDensityData[];
  iosIcons?: IosIconData[];
  /**
   * iOS 18+ Dark and Tinted appearance catalogs (18 slots each), already tagged
   * with their `appearance`. Written into the same AppIcon.appiconset with the
   * matching `appearances` entry. Absent means the user generated no variant.
   */
  iosDarkIcons?: IosIconData[];
  iosTintedIcons?: IosIconData[];
  androidLegacyMasterBase64?: string;
  androidForegroundMasterBase64?: string;
  androidBackgroundMasterBase64?: string;
  androidMonochromeMasterBase64?: string;
  iosMasterBase64?: string;
}

export interface IconStudioApplyResult {
  ok: boolean;
  message: string;
  backupPath?: string;
  writtenFiles: string[];
  error?: string;
  /** Set when the write stopped because two config sources would shadow each other. */
  conflict?: ConfigConflict;
}

export interface SplashStudioApplyOptions {
  projectRoot: string;
  imageBase64: string;
  /** Dedicated Android 12+ master, baked with its own per-platform scale. */
  android12ImageBase64?: string;
  /** Native square size of the Android 12+ master (1152, or 960 with an icon background). */
  android12ImageSize?: number;
  /** Dark-mode Legacy / iOS master (1024 px), baked from the dark logo. */
  darkImageBase64?: string;
  /** Dark-mode Android 12+ master, baked from the dark logo. */
  darkAndroid12ImageBase64?: string;
  /** Native square size of the dark Android 12+ master. */
  darkAndroid12ImageSize?: number;
  backgroundColorHex: string;
  fullscreen?: boolean;
  /** Optional background-image layer, distinct from the centered splash artwork. */
  backgroundImageBase64?: string;
  /** Optional dark-mode background-image layer. */
  darkBackgroundImageBase64?: string;
  /** How the splash background image is baked into the exported PNG. */
  backgroundFit?: SplashBackgroundFit;
  /** Full flutter_native_splash option set. Studio-managed keys (image paths, color, fullscreen) are overridden automatically. */
  config?: SplashConfig;
  /**
   * Where `flutter_native_splash` configuration is written: `pubspec` (default)
   * edits the pubspec block, `file` creates/updates a standalone
   * `flutter_native_splash.yaml`.
   */
  configTarget?: ConfigTarget;
  /** Remove a conflicting pubspec block before writing the standalone file. */
  replaceConflictingBlock?: boolean;
  /**
   * When true (default), a splash artwork/background whose live source is a file
   * already in the project is referenced in place instead of being copied into
   * assets/air_flutter_icon/.
   */
  reuseProjectImages?: boolean;
  /** The live splash source images the panel selected, when they are project files. */
  reusePaths?: {
    artwork?: string;
    background?: string;
  };
}

/** Destination for package configuration: the pubspec block, or a standalone yaml file. */
export type ConfigTarget = 'pubspec' | 'file';

/**
 * Describes why a package-config write could not proceed when both a pubspec
 * block and a standalone yaml exist. The panel turns this into a modal that can
 * resolve the clash (remove the shadowed block) on the user's behalf.
 */
export interface ConfigConflict {
  /**
   * `removable-block`: a pubspec block shadows the standalone file the user
   * asked for. `shadowing-file`: a standalone file exists and would shadow the
   * pubspec block the user asked for.
   */
  kind: 'removable-block' | 'shadowing-file';
  /** Package name, e.g. flutter_launcher_icons. */
  packageName: string;
  /** The file that currently holds the conflicting config. */
  sourceFile: string;
  /** The file the user is trying to write to. */
  targetFile: string;
}

export type SplashBackgroundFit = 'cover' | 'contain' | 'center';

export type SplashCornerMode = 'original' | 'uniform' | 'custom';

export interface SplashCornerRadii {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

export type IconBackgroundMode = 'color' | 'gradient' | 'image';

export interface GradientStopRecord {
  color: string;
  position: number;
}

/**
 * A re-editable record of one asset the studio generated, persisted as a JSON
 * sidecar so the panel can show and re-open the last icon/splash after reload.
 * Source images are copied next to the sidecar so thumbnails survive.
 */
export interface IconAssetRecord {
  mode: 'native' | 'packages';
  applyAndroid: boolean;
  applyIos: boolean;
  backgroundMode: IconBackgroundMode;
  backgroundColorHex: string;
  gradientStops: GradientStopRecord[];
  gradientAngle: number;
  /** Source images stored relative to the project root. */
  backgroundImagePath?: string;
  monochromeImagePath?: string;
  /** Source image used for the icon foreground, stored relative to the project root. */
  foregroundImagePath?: string;
  /** The complete flutter_launcher_icons option set, so every field can be restored. */
  config?: LauncherIconsConfig;
  /** Chosen config destination, restored so the radio reopens where the user left it. */
  configTarget?: ConfigTarget;
  /**
   * Independent artwork for the iOS 18+ Dark and Tinted appearances. Optional:
   * a record written before appearances existed simply has none, and opens as a
   * single Default appearance (backward compatible).
   */
  appearanceSlots?: Partial<Record<Exclude<IconAppearance, 'default'>, IconAppearanceSlotRecord>>;
  generatedAt: string;
}

/**
 * One non-default appearance's re-editable state. Mirrors the Default icon
 * editor: its own artwork, transform, and background, kept independent so
 * editing Dark never disturbs Default or Tinted. Source images are stored
 * relative to the project root alongside the sidecar.
 */
export interface IconAppearanceSlotRecord {
  foregroundImagePath?: string;
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * One platform's splash transform as the studio authored it: scale, the optical
 * nudge baked into the asset, and the corner treatment. Stored so a saved
 * splash reopens exactly as it was generated.
 */
export interface SplashTransformRecord {
  scale: number;
  offsetX?: number;
  offsetY?: number;
  linked?: boolean;
  cornerMode?: string;
  cornerRadius?: number;
  cornerRadii?: Record<string, number>;
}

export interface SplashAssetRecord {
  backgroundColorHex: string;
  fullscreen: boolean;
  useAppIcon: boolean;
  splashScale: number;
  /**
   * Corner treatment baked into the exported splash artwork. Percentages are
   * relative to the visible artwork square so every exported density matches.
   */
  splashCornerMode?: SplashCornerMode;
  splashUniformRadius?: number;
  splashCornerRadii?: SplashCornerRadii;
  /**
   * Dark-mode artwork transform. Parallel to the light fields above; every value
   * is optional because dark inherits from light until the user overrides it.
   */
  splashDarkScale?: number;
  splashDarkCornerMode?: SplashCornerMode;
  splashDarkUniformRadius?: number;
  splashDarkCornerRadii?: SplashCornerRadii;
  backgroundFit: SplashBackgroundFit;
  /** Centered splash artwork, stored relative to the project root. */
  artworkImagePath?: string;
  /** Full-screen background layer, stored relative to the project root. */
  backgroundImagePath?: string;
  /** Dark-mode centered splash artwork, stored relative to the project root. */
  darkArtworkImagePath?: string;
  /** Dark-mode full-screen background layer, stored relative to the project root. */
  darkBackgroundImagePath?: string;
  /** The complete flutter_native_splash option set, so every field can be restored. */
  config?: SplashConfig;
  /** Per-platform transforms (all / android12 / legacyIos) so the nudge persists. */
  platformTransforms?: Record<string, SplashTransformRecord>;
  /** Chosen config destination, restored so the radio reopens where the user left it. */
  configTarget?: ConfigTarget;
  generatedAt: string;
}

export interface IconSplashState {
  version: 1;
  icon?: IconAssetRecord;
  splash?: SplashAssetRecord;
}

export interface DiscoveredProjectIcon {
  source: 'project';
  imagePath: string;
  dataUrl: string;
  backgroundColorHex: string;
  applyAndroid: boolean;
  applyIos: boolean;
  config?: LauncherIconsConfig;
  detectedFrom: string;
  modifiedAt: string;
}

export interface DiscoveredProjectSplash {
  source: 'project';
  imagePath: string;
  dataUrl: string;
  backgroundImagePath?: string;
  backgroundDataUrl?: string;
  backgroundColorHex: string;
  fullscreen: boolean;
  config?: SplashConfig;
  detectedFrom: string;
  modifiedAt: string;
}

export interface DiscoveredProjectAssets {
  icon?: DiscoveredProjectIcon;
  splash?: DiscoveredProjectSplash;
}
