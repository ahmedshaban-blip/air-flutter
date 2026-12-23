import * as fs from 'fs';
import * as path from 'path';
import { load as loadYaml } from 'js-yaml';
import { backupBeforeWriteSync } from '../../infra/fs-backup';
import { NativeSplashWriter, NATIVE_SPLASH_ANDROID_DIRS } from './native-splash';
import type { NativeSplashOptions } from './native-splash';

export type { NativeSplashOptions } from './native-splash';
import { detectPlatformTargets, PlatformTargetReport, StudioPlatform, STUDIO_PLATFORMS } from './platform-targets';
import {
  LINUX_ICON_SIZES,
  MACOS_APPSET_DIR,
  MACOS_ICON_FILES,
  MacosIconFile,
  NativeDesktopIconWriter,
  SizedPng,
  WEB_ICON_SPECS,
  WEB_MANIFEST_PATH,
  WebIconPayload,
  WINDOWS_ICON_PATH,
  linuxIconFileName,
  normalizeLinuxIconDir,
  readPngDimensions
} from './native-icons-desktop';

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
  /**
   * Desktop platforms this run generates. A platform listed as false is switched
   * off explicitly in the written config, so a block hydrated from the project's
   * own config cannot make the package regenerate icons the user did not select.
   */
  desktopPlatforms?: { windows?: boolean; macos?: boolean; web?: boolean };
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
  /**
   * The platforms beyond Android and iOS. Each is written by the native writer in
   * `native` mode and by `flutter_launcher_icons` in `packages` mode, from the
   * same baked masters, so both modes ship the same artwork.
   */
  applyWindows?: boolean;
  applyMacos?: boolean;
  applyWeb?: boolean;
  /** Native only: flutter_launcher_icons has no Linux target. */
  applyLinux?: boolean;
  /** Windows .ico images, one PNG per size (16 … 256). */
  windowsIcons?: SizedPng[];
  /** macOS AppIcon slots, each already baked at `size × scale` pixels. */
  macosIcons?: MacosIconFile[];
  /** The four PWA icons plus the favicon. */
  webIcons?: WebIconPayload;
  /** Linux PNGs, written as a freedesktop hicolor tree. */
  linuxIcons?: SizedPng[];
  /** Project-relative folder for the Linux hicolor tree. Defaults to linux/icons. */
  linuxIconDir?: string;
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

interface BackupManifestEntry {
  relativePath: string;
  existed: boolean;
}

interface BackupManifest {
  createdAt: string;
  entries: BackupManifestEntry[];
  directories?: BackupManifestEntry[];
  /** Which asset this backup was taken for, so a delete restores the right one. */
  asset?: 'icon' | 'splash';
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

/** Project-relative paths of existing images the studio will reuse instead of duplicating. */
interface ReusableIconPaths {
  androidLegacy?: string;
  androidForeground?: string;
  androidBackground?: string;
  androidMonochrome?: string;
  ios?: string;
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
  /**
   * Artwork each platform uses instead of the shared foreground. A pick made
   * here survives a reload: the panel restores it from this path on open.
   */
  platformArtwork?: Partial<Record<StudioPlatform, PlatformArtworkRecord>>;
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
 * One platform's own artwork. The path is relative to the project root: either a
 * copy the studio stored under `.air-flutter/icon-splash/`, or the project file
 * the user picked, which is referenced in place rather than duplicated.
 * A platform with no entry follows the shared artwork.
 */
export interface PlatformArtworkRecord {
  imagePath: string;
}

/** The splash targets that can carry their own artwork. */
export type SplashArtworkTarget = 'android12' | 'legacyIos' | 'windows' | 'macos' | 'linux';

/** Every splash target, in the order the panel shows them. */
export const SPLASH_ARTWORK_TARGETS: readonly SplashArtworkTarget[] = [
  'android12',
  'legacyIos',
  'windows',
  'macos',
  'linux'
];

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
  /** Artwork each splash target uses instead of the shared splash artwork. */
  platformArtwork?: Partial<Record<SplashArtworkTarget, PlatformArtworkRecord>>;
  /** The complete flutter_native_splash option set, so every field can be restored. */
  config?: SplashConfig;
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

const DENSITIES: AndroidDensity[] = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
const PACKAGE_ASSET_DIR = 'assets/air_flutter_icon';
/** Why a requested platform was refused, phrased for the panel's error line. */
const PLATFORM_MISSING_MESSAGES: Record<StudioPlatform, string> = {
  android: 'The selected project does not contain an Android app (android/app/src/main is missing).',
  ios: 'The selected project does not contain an iOS Runner target (ios/Runner is missing).',
  windows: 'The selected project does not contain a Windows runner (windows/runner/resources is missing).',
  macos: 'The selected project does not contain a macOS asset catalog (macos/Runner/Assets.xcassets is missing).',
  web: 'The selected project does not contain a web/ folder.',
  linux: 'The selected project does not contain a linux/ folder.'
};
const STATE_DIR = '.air-flutter';
const STATE_FILE = 'icon-splash-state.json';
const STATE_IMAGE_DIR = 'icon-splash';
const IOS_ICON_SLOTS = [
  'iphone:20x20:2x', 'iphone:20x20:3x', 'iphone:29x29:2x', 'iphone:29x29:3x',
  'iphone:40x40:2x', 'iphone:40x40:3x', 'iphone:60x60:2x', 'iphone:60x60:3x',
  'ipad:20x20:1x', 'ipad:20x20:2x', 'ipad:29x29:1x', 'ipad:29x29:2x',
  'ipad:40x40:1x', 'ipad:40x40:2x', 'ipad:76x76:1x', 'ipad:76x76:2x',
  'ipad:83.5x83.5:2x', 'ios-marketing:1024x1024:1x'
];

export class IconSplashStudioService {
  private static stripBase64Header(data: string): Buffer {
    const cleaned = data.replace(/^data:image\/\w+;base64,/, '');
    const png = Buffer.from(cleaned, 'base64');
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (png.length < 24 || !png.subarray(0, 8).equals(signature)) {
      throw new Error('Generated image payload is not a valid PNG.');
    }
    return png;
  }

  private static assertPngSize(data: string, expectedWidth: number, expectedHeight = expectedWidth): void {
    const png = IconSplashStudioService.stripBase64Header(data);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== expectedWidth || height !== expectedHeight) {
      throw new Error(`Generated PNG is ${width}×${height}; expected ${expectedWidth}×${expectedHeight}.`);
    }
  }

  /** Verifies a browser-converted payload before the studio accepts it as a source. */
  public validateConvertedIcon(data: string): { ok: true; width: number; height: number } {
    IconSplashStudioService.assertPngSize(data, 1024);
    return { ok: true, width: 1024, height: 1024 };
  }

  private static normalizeRelativePath(relativePath: string): string {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.split('/').includes('..')) {
      throw new Error(`Unsafe generated path: ${relativePath}`);
    }
    return normalized;
  }

  private static writeBase64File(projectRoot: string, relativePath: string, data: string): void {
    const safePath = IconSplashStudioService.normalizeRelativePath(relativePath);
    const destination = path.join(projectRoot, ...safePath.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, IconSplashStudioService.stripBase64Header(data));
  }

  private static writeTextFile(projectRoot: string, relativePath: string, content: string): void {
    const safePath = IconSplashStudioService.normalizeRelativePath(relativePath);
    const destination = path.join(projectRoot, ...safePath.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content, 'utf8');
  }

  private static androidIconPath(density: AndroidDensity, filename: string): string {
    return `android/app/src/main/res/mipmap-${density}/${filename}`;
  }

  private static adaptiveXml(backgroundResource: string, includeMonochrome: boolean): string {
    const monochrome = includeMonochrome
      ? '\n    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />'
      : '';
    return `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="${backgroundResource}" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />${monochrome}\n</adaptive-icon>\n`;
  }

  private static assertDensitySet(icons: IconDensityData[], label: string): void {
    const received = icons.map(icon => icon.density);
    const missing = DENSITIES.filter(density => !received.includes(density));
    const duplicates = received.filter((density, index) => received.indexOf(density) !== index);
    if (missing.length || duplicates.length || icons.length !== DENSITIES.length) {
      throw new Error(`${label} must contain exactly one PNG for every Android density.`);
    }
  }

  private updateAndroidBackgroundColor(projectRoot: string, color: string): void {
    const relativePath = 'android/app/src/main/res/values/colors.xml';
    const destination = path.join(projectRoot, ...relativePath.split('/'));
    const colorEntry = `<color name="ic_launcher_background">${color}</color>`;
    let content = fs.existsSync(destination)
      ? fs.readFileSync(destination, 'utf8')
      : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';

    if (content.includes('name="ic_launcher_background"')) {
      content = content.replace(/<color\s+name="ic_launcher_background">.*?<\/color>/, colorEntry);
    } else if (content.includes('</resources>')) {
      content = content.replace('</resources>', `    ${colorEntry}\n</resources>`);
    } else {
      throw new Error('android colors.xml does not contain a closing </resources> element.');
    }
    IconSplashStudioService.writeTextFile(projectRoot, relativePath, content);
  }

  /**
   * Single source of truth for the platform targets a project can actually
   * generate into. The UI gates its platform checkboxes on this and the apply
   * guards re-use it, so a project can never be offered a target the native
   * writer would then reject (the two used to test different paths, which is
   * what produced the late "no iOS Runner target" failure).
   */
  public getPlatformTargets(projectRoot: string): Record<StudioPlatform, boolean> {
    return detectPlatformTargets(projectRoot).targets;
  }

  /**
   * The same answer, with the reasons behind it: which platform folders exist,
   * which of them are missing the path the writer needs, and one plain sentence
   * the panel shows so the user knows what can be generated for this project.
   */
  public getPlatformTargetReport(projectRoot: string): PlatformTargetReport {
    return detectPlatformTargets(projectRoot);
  }

  /**
   * Every platform folder the open project actually carries. The UI shows only
   * these, so a Windows-only or web-only project is never offered an Android
   * checkbox it cannot use. Presence is a folder check on purpose: it stays true
   * while the per-platform writers are still landing, so the availability logic
   * does not depend on which writers exist.
   */
  /**
   * Which platform folders the project carries. Delegates to the shared
   * `detectPlatformTargets` so there is one detector, not two: that one also
   * separates "no folder" from "folder present but the writer's target path is
   * missing", which is what the panel's support line reports.
   */
  public getProjectPlatforms(projectRoot: string): {
    android: boolean;
    ios: boolean;
    windows: boolean;
    macos: boolean;
    web: boolean;
    linux: boolean;
  } {
    const report = detectPlatformTargets(projectRoot);
    return {
      android: report.folders.android,
      ios: report.folders.ios,
      windows: report.folders.windows,
      macos: report.folders.macos,
      web: report.folders.web,
      linux: report.folders.linux
    };
  }

  public getProjectInfo(projectRoot: string): {
    appName: string;
    latestBackupPath?: string;
    hasAndroidTarget: boolean;
    hasIosTarget: boolean;
    hasWindowsTarget: boolean;
    hasMacosTarget: boolean;
    hasWebTarget: boolean;
    hasLinuxTarget: boolean;
    platformTargets: Record<StudioPlatform, boolean>;
    platformReport: PlatformTargetReport;
  } {
    const appName = this.readAppName(projectRoot);
    const backups = this.listBackups(projectRoot);
    const report = detectPlatformTargets(projectRoot);
    return {
      appName,
      latestBackupPath: backups[0],
      hasAndroidTarget: report.targets.android,
      hasIosTarget: report.targets.ios,
      hasWindowsTarget: report.targets.windows,
      hasMacosTarget: report.targets.macos,
      hasWebTarget: report.targets.web,
      hasLinuxTarget: report.targets.linux,
      platformTargets: report.targets,
      platformReport: report
    };
  }

  /** Finds assets already configured/generated by the project, not only assets created by Air Flutter. */
  public discoverProjectAssets(projectRoot: string): DiscoveredProjectAssets {
    const pubspec = this.readYamlFile(path.join(projectRoot, 'pubspec.yaml'));
    const launcherFile = this.readYamlFile(path.join(projectRoot, 'flutter_launcher_icons.yaml'));
    const splashFile = this.readYamlFile(path.join(projectRoot, 'flutter_native_splash.yaml'));
    const launcherConfig = this.asRecord(
      launcherFile.flutter_launcher_icons
      ?? pubspec.flutter_launcher_icons
      ?? pubspec.flutter_icons
    );
    const splashConfig = this.asRecord(splashFile.flutter_native_splash ?? pubspec.flutter_native_splash);

    return {
      icon: this.discoverProjectIcon(projectRoot, launcherConfig),
      splash: this.discoverProjectSplash(projectRoot, splashConfig)
    };
  }

  /**
   * Lists the images the project already contains, so a platform can use one of
   * them as its artwork source instead of a fresh upload.
   *
   * The scan covers the folders artwork realistically lives in and skips build
   * output, dependencies and the studio's own sidecar, so a project with a large
   * build directory does not turn the picker into a file dump. Paths come back
   * project-relative and are what a per-platform pick is remembered as.
   */
  public listProjectImageAssets(projectRoot: string, limit = 80): Array<{ path: string; width?: number; height?: number; bytes: number }> {
    const roots = ['assets', 'images', 'img', 'web', 'artwork', 'graphics'];
    const extensions = ['.png', '.jpg', '.jpeg', '.webp'];
    const found: Array<{ path: string; width?: number; height?: number; bytes: number }> = [];
    const seen = new Set<string>();
    const walk = (relative: string, depth: number): void => {
      if (found.length >= limit || depth > 4) return;
      const absolute = path.join(projectRoot, ...relative.split('/'));
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(absolute, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (found.length >= limit) return;
        if (entry.name.startsWith('.')) continue;
        const childRelative = `${relative}/${entry.name}`;
        if (entry.isDirectory()) {
          walk(childRelative, depth + 1);
          continue;
        }
        const extension = path.extname(entry.name).toLowerCase();
        if (!extensions.includes(extension)) continue;
        if (seen.has(childRelative)) continue;
        seen.add(childRelative);
        const file = path.join(projectRoot, ...childRelative.split('/'));
        let bytes = 0;
        let width: number | undefined;
        let height: number | undefined;
        try {
          const stat = fs.statSync(file);
          bytes = stat.size;
          if (extension === '.png') {
            const dimensions = readPngDimensions(fs.readFileSync(file));
            width = dimensions.width;
            height = dimensions.height;
          }
        } catch {
          continue;
        }
        found.push({ path: childRelative, width, height, bytes });
      }
    };
    for (const root of roots) {
      if (fs.existsSync(path.join(projectRoot, root))) walk(root, 0);
    }
    // The project icon and splash artwork the config already points at are the
    // most useful picks, so they lead the list.
    const discovered = this.discoverProjectAssets(projectRoot);
    const preferred = [discovered.icon?.imagePath, discovered.splash?.imagePath].filter(
      (value): value is string => typeof value === 'string' && value.length > 0
    );
    const ordered = [
      ...preferred.map(preferredPath => found.find(item => item.path === preferredPath)).filter(
        (item): item is { path: string; width?: number; height?: number; bytes: number } => item !== undefined
      ),
      ...found.filter(item => !preferred.includes(item.path))
    ];
    return ordered.slice(0, limit);
  }

  private readYamlFile(file: string): Record<string, unknown> {
    if (!fs.existsSync(file)) return {};
    try {
      return this.asRecord(loadYaml(fs.readFileSync(file, 'utf8')));
    } catch {
      return {};
    }
  }

  private asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  }

  private configuredPath(config: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      const value = config[key];
      if (typeof value === 'string' && value.trim()) return value.trim().replace(/\\/g, '/');
    }
    return undefined;
  }

  private resolveProjectFile(projectRoot: string, relativePath?: string): string | undefined {
    if (!relativePath || path.isAbsolute(relativePath)) return undefined;
    const root = path.resolve(projectRoot);
    const resolved = path.resolve(root, ...relativePath.split('/'));
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) return undefined;
    return fs.existsSync(resolved) && fs.statSync(resolved).isFile() ? resolved : undefined;
  }

  /**
   * Returns the project-relative path of an existing image the config already
   * references, when it is not one of the studio's own generated masters. This is
   * how the studio honors "don't duplicate images already in the project": the
   * user's own artwork keeps its original location and the master is left alone.
   */
  private reuseExistingPath(projectRoot: string, configuredPath: string | undefined, studioMasterPath: string): string | undefined {
    if (!configuredPath) return undefined;
    const normalized = configuredPath.replace(/\\/g, '/');
    if (normalized === studioMasterPath) return undefined;
    const resolved = this.resolveProjectFile(projectRoot, normalized);
    return resolved ? normalized : undefined;
  }

  private imageDataUrl(file: string): string | undefined {
    const mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[path.extname(file).toLowerCase()]
      ?? 'image/png';
    try {
      return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
    } catch {
      return undefined;
    }
  }

  private isMeaningfulNativeSplash(file: string): boolean {
    try {
      const header = fs.readFileSync(file).subarray(0, 24);
      const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
      if (header.length < 24 || !header.subarray(0, 8).equals(pngSignature)) return true;
      return header.readUInt32BE(16) > 1 && header.readUInt32BE(20) > 1;
    } catch {
      return false;
    }
  }

  private normalizeHexColor(value: unknown, fallback = '#FFFFFF'): string {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())
      ? value.trim().toUpperCase()
      : fallback;
  }

  private projectRelativePath(projectRoot: string, file: string): string {
    return path.relative(projectRoot, file).replace(/\\/g, '/');
  }

  private discoverProjectIcon(projectRoot: string, config: Record<string, unknown>): DiscoveredProjectIcon | undefined {
    const configured = this.configuredPath(config, [
      'image_path_android', 'adaptive_icon_foreground', 'image_path', 'image_path_ios'
    ]);
    const candidates: Array<{ relativePath: string; detectedFrom: string }> = [
      ...(configured ? [{ relativePath: configured, detectedFrom: 'flutter_launcher_icons' }] : []),
      { relativePath: 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', detectedFrom: 'Android native assets' },
      { relativePath: 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png', detectedFrom: 'iOS asset catalog' }
    ];
    for (const candidate of candidates) {
      const file = this.resolveProjectFile(projectRoot, candidate.relativePath);
      if (!file) continue;
      const dataUrl = this.imageDataUrl(file);
      if (!dataUrl) continue;
      const background = config.adaptive_icon_background;
      const targets = this.getPlatformTargets(projectRoot);
      return {
        source: 'project',
        imagePath: this.projectRelativePath(projectRoot, file),
        dataUrl,
        backgroundColorHex: this.normalizeHexColor(background),
        applyAndroid: config.android !== false && targets.android,
        applyIos: config.ios !== false && targets.ios,
        config: Object.keys(config).length ? config as LauncherIconsConfig : undefined,
        detectedFrom: candidate.detectedFrom,
        modifiedAt: fs.statSync(file).mtime.toISOString()
      };
    }
    return undefined;
  }

  private discoverProjectSplash(projectRoot: string, config: Record<string, unknown>): DiscoveredProjectSplash | undefined {
    const android12 = this.asRecord(config.android_12);
    const configured = this.configuredPath(config, ['image', 'image_android', 'image_ios'])
      ?? this.configuredPath(android12, ['image']);
    const candidates: Array<{ relativePath: string; detectedFrom: string }> = [
      ...(configured ? [{ relativePath: configured, detectedFrom: 'flutter_native_splash' }] : []),
      { relativePath: 'ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png', detectedFrom: 'iOS launch assets' },
      { relativePath: 'ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@2x.png', detectedFrom: 'iOS launch assets' },
      { relativePath: 'ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage.png', detectedFrom: 'iOS launch assets' }
    ];
    for (const candidate of candidates) {
      const file = this.resolveProjectFile(projectRoot, candidate.relativePath);
      if (!file) continue;
      if (candidate.detectedFrom === 'iOS launch assets' && !this.isMeaningfulNativeSplash(file)) continue;
      const dataUrl = this.imageDataUrl(file);
      if (!dataUrl) continue;
      const backgroundPath = this.configuredPath(config, ['background_image', 'background_image_android', 'background_image_ios']);
      const backgroundFile = this.resolveProjectFile(projectRoot, backgroundPath);
      return {
        source: 'project',
        imagePath: this.projectRelativePath(projectRoot, file),
        dataUrl,
        backgroundImagePath: backgroundFile ? this.projectRelativePath(projectRoot, backgroundFile) : undefined,
        backgroundDataUrl: backgroundFile ? this.imageDataUrl(backgroundFile) : undefined,
        backgroundColorHex: this.normalizeHexColor(config.color ?? android12.color),
        fullscreen: config.fullscreen === true,
        config: Object.keys(config).length ? config as SplashConfig : undefined,
        detectedFrom: candidate.detectedFrom,
        modifiedAt: fs.statSync(file).mtime.toISOString()
      };
    }
    return undefined;
  }

  // --- Persisted studio state (re-editable "Your current assets") -----------------

  private stateFilePath(projectRoot: string): string {
    return path.join(projectRoot, STATE_DIR, STATE_FILE);
  }

  /** Reads the persisted studio state, returning an empty object when absent/corrupt. */
  public readState(projectRoot: string): IconSplashState {
    const file = this.stateFilePath(projectRoot);
    if (!fs.existsSync(file)) return { version: 1 };
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as IconSplashState;
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return { version: 1 };
      return parsed;
    } catch {
      return { version: 1 };
    }
  }

  private writeState(projectRoot: string, state: IconSplashState): void {
    const file = this.stateFilePath(projectRoot);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    this.ensureStateIgnored(projectRoot);
  }

  /**
   * Copies an uploaded base64 image into the state folder and returns its
   * project-relative path, so thumbnails and re-edit survive panel reloads.
   */
  private storeStateImage(projectRoot: string, slot: string, data: string): string {
    const safeSlot = slot.replace(/[^\w-]/g, '');
    IconSplashStudioService.writeBase64File(projectRoot, `${STATE_DIR}/${STATE_IMAGE_DIR}/${safeSlot}.png`, data);
    return `${STATE_DIR}/${STATE_IMAGE_DIR}/${safeSlot}.png`;
  }

  /**
   * Every image the persisted state still points at, for both assets.
   *
   * The pruning below may only delete files no record references, so this walks
   * the whole state instead of a hand-written list: a keep-list that forgot the
   * splash's dark artwork (or the icon's appearance slots) deleted a file the
   * other asset still pointed at.
   */
  private collectStateImagePaths(state: IconSplashState): string[] {
    const paths: Array<string | undefined> = [];
    const icon = state.icon;
    if (icon) {
      paths.push(icon.foregroundImagePath, icon.backgroundImagePath, icon.monochromeImagePath);
      for (const slot of Object.values(icon.appearanceSlots || {})) {
        paths.push(slot?.foregroundImagePath);
      }
      for (const entry of Object.values(icon.platformArtwork || {})) {
        paths.push(entry?.imagePath);
      }
    }
    const splash = state.splash;
    if (splash) {
      paths.push(
        splash.artworkImagePath,
        splash.backgroundImagePath,
        splash.darkArtworkImagePath,
        splash.darkBackgroundImagePath
      );
      for (const entry of Object.values(splash.platformArtwork || {})) {
        paths.push(entry?.imagePath);
      }
    }
    return paths.filter((entry): entry is string => Boolean(entry));
  }

  private removeStateImages(projectRoot: string, keep: Array<string | undefined>): void {
    const dir = path.join(projectRoot, STATE_DIR, STATE_IMAGE_DIR);
    if (!fs.existsSync(dir)) return;
    const keepNames = new Set(
      keep.filter((entry): entry is string => Boolean(entry)).map(entry => path.basename(entry))
    );
    for (const name of fs.readdirSync(dir)) {
      if (!keepNames.has(name)) fs.rmSync(path.join(dir, name), { force: true });
    }
    if (!fs.readdirSync(dir).length) fs.rmSync(dir, { recursive: true, force: true });
  }

  private ensureStateIgnored(projectRoot: string): void {
    const gitignorePath = path.join(projectRoot, '.gitignore');
    const rule = '.air-flutter/icon-splash/';
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const lines = content.split(/\r?\n/).map(line => line.trim());
    if (!lines.includes(rule)) {
      fs.writeFileSync(gitignorePath, `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`, 'utf8');
    }
  }

  /** Byte size of a project-relative file, when it exists. */
  private stateImageSize(projectRoot: string, relativePath?: string): number {
    if (!relativePath) return 0;
    const file = path.join(projectRoot, ...relativePath.split('/'));
    return fs.existsSync(file) ? fs.statSync(file).size : 0;
  }

  /**
   * Merges per-platform artwork picks into the stored record.
   *
   * A pick replaces that platform's image: a project file is referenced in place,
   * so the studio never copies or rewrites it, while an upload is stored next to
   * the sidecar. A target the panel reports as linked loses its entry, so linking
   * back to All really does reset that platform's artwork.
   */
  private mergePlatformArtwork<T extends string>(
    projectRoot: string,
    targets: readonly T[],
    incoming: Partial<Record<T, { base64?: string; projectPath?: string; linked?: boolean }>> | undefined,
    existing: Partial<Record<T, PlatformArtworkRecord>> | undefined,
    slotPrefix: string
  ): Partial<Record<T, PlatformArtworkRecord>> | undefined {
    const merged: Partial<Record<T, PlatformArtworkRecord>> = {};
    for (const target of targets) {
      const next = incoming?.[target];
      const previous = existing?.[target];
      let imagePath = previous?.imagePath;
      if (next?.linked === true) {
        imagePath = undefined;
      } else if (next?.projectPath) {
        imagePath = next.projectPath;
      } else if (next?.base64) {
        imagePath = this.storeStateImage(projectRoot, `${slotPrefix}-${target}`, next.base64);
      }
      if (imagePath) merged[target] = { imagePath };
    }
    return Object.keys(merged).length ? merged : undefined;
  }

  public saveIconRecord(projectRoot: string, record: Omit<IconAssetRecord, 'generatedAt'>, images: {
    foregroundBase64?: string;
    backgroundBase64?: string;
    monochromeBase64?: string;
    /** Per-appearance iOS artwork, keyed by appearance. */
    appearanceBase64?: Partial<Record<'dark' | 'tinted', string>>;
    /** Per-platform artwork picks, keyed by platform. */
    platformArtwork?: Partial<Record<StudioPlatform, { base64?: string; projectPath?: string; linked?: boolean }>>;
  }): void {
    const state = this.readState(projectRoot);
    // Persist each appearance's own artwork next to the sidecar; an appearance
    // without a fresh upload keeps the image it already had.
    const appearanceSlots: IconAssetRecord['appearanceSlots'] = {};
    for (const key of ['dark', 'tinted'] as const) {
      const existing = state.icon?.appearanceSlots?.[key];
      const fresh = images.appearanceBase64?.[key];
      if (!fresh && !existing) continue;
      appearanceSlots[key] = {
        ...(record.appearanceSlots?.[key] || existing || { scale: 100, offsetX: 0, offsetY: 0 }),
        foregroundImagePath: fresh
          ? this.storeStateImage(projectRoot, `icon-foreground-${key}`, fresh)
          : existing?.foregroundImagePath
      };
    }
    // Any appearance the caller no longer sends and that has no stored image is
    // dropped, so switching a variant off does not leave a stale slot behind.
    const stored: IconAssetRecord = {
      ...record,
      appearanceSlots: Object.keys(appearanceSlots).length ? appearanceSlots : undefined,
      gradientStops: record.gradientStops.map(stop => ({ color: stop.color, position: stop.position })),
      foregroundImagePath: images.foregroundBase64
        ? this.storeStateImage(projectRoot, 'icon-foreground', images.foregroundBase64)
        : state.icon?.foregroundImagePath,
      backgroundImagePath: images.backgroundBase64
        ? this.storeStateImage(projectRoot, 'icon-background', images.backgroundBase64)
        : record.backgroundMode === 'image'
          ? state.icon?.backgroundImagePath
          : undefined,
      monochromeImagePath: images.monochromeBase64
        ? this.storeStateImage(projectRoot, 'icon-monochrome', images.monochromeBase64)
        : state.icon?.monochromeImagePath,
      platformArtwork: this.mergePlatformArtwork(
        projectRoot,
        STUDIO_PLATFORMS,
        images.platformArtwork,
        state.icon?.platformArtwork,
        'icon-foreground'
      ),
      generatedAt: new Date().toISOString()
    };
    state.icon = stored;
    this.writeState(projectRoot, state);
    // Keep whatever the whole state still references, the splash included.
    this.removeStateImages(projectRoot, this.collectStateImagePaths(state));
  }

  public saveSplashRecord(projectRoot: string, record: Omit<SplashAssetRecord, 'generatedAt'>, images: {
    artworkBase64?: string;
    backgroundBase64?: string;
    darkArtworkBase64?: string;
    darkBackgroundBase64?: string;
    /** Per-target splash artwork picks, keyed by target. */
    platformArtwork?: Partial<Record<SplashArtworkTarget, { base64?: string; projectPath?: string; linked?: boolean }>>;
  }): void {
    const state = this.readState(projectRoot);
    const stored: SplashAssetRecord = {
      ...record,
      artworkImagePath: images.artworkBase64
        ? this.storeStateImage(projectRoot, 'splash-artwork', images.artworkBase64)
        : record.useAppIcon
          ? state.splash?.artworkImagePath
          : undefined,
      backgroundImagePath: images.backgroundBase64
        ? this.storeStateImage(projectRoot, 'splash-background', images.backgroundBase64)
        : state.splash?.backgroundImagePath,
      darkArtworkImagePath: images.darkArtworkBase64
        ? this.storeStateImage(projectRoot, 'splash-artwork-dark', images.darkArtworkBase64)
        : state.splash?.darkArtworkImagePath,
      darkBackgroundImagePath: images.darkBackgroundBase64
        ? this.storeStateImage(projectRoot, 'splash-background-dark', images.darkBackgroundBase64)
        : state.splash?.darkBackgroundImagePath,
      platformArtwork: this.mergePlatformArtwork(
        projectRoot,
        SPLASH_ARTWORK_TARGETS,
        images.platformArtwork,
        state.splash?.platformArtwork,
        'splash-artwork'
      ),
      generatedAt: new Date().toISOString()
    };
    state.splash = stored;
    this.writeState(projectRoot, state);
    // Keep whatever the whole state still references, the icon included.
    this.removeStateImages(projectRoot, this.collectStateImagePaths(state));
  }

  /** Clears one asset from the persisted state, pruning now-unused source images. */
  public clearAssetRecord(projectRoot: string, asset: 'icon' | 'splash' | 'both'): void {
    const state = this.readState(projectRoot);
    if (asset === 'icon' || asset === 'both') delete state.icon;
    if (asset === 'splash' || asset === 'both') delete state.splash;
    if (asset === 'both') {
      this.writeState(projectRoot, { version: 1 });
      this.removeStateImages(projectRoot, []);
      return;
    }
    this.writeState(projectRoot, state);
    // Only the remaining asset's images are kept; nothing it still references
    // may be pruned.
    this.removeStateImages(projectRoot, this.collectStateImagePaths(state));
  }

  /** Base64 payload + byte size for a stored source image, for webview thumbnails. */
  public readStateImage(projectRoot: string, relativePath?: string): { base64?: string; bytes: number } {
    if (!relativePath) return { bytes: 0 };
    const file = path.join(projectRoot, ...relativePath.split('/'));
    if (!fs.existsSync(file)) return { bytes: 0 };
    return { base64: fs.readFileSync(file).toString('base64'), bytes: this.stateImageSize(projectRoot, relativePath) };
  }

  public applyIconStudio(options: IconStudioApplyOptions): IconStudioApplyResult {
    const writtenFiles: string[] = [];
    let backupPath: string | undefined;
    try {
      if (!fs.existsSync(path.join(options.projectRoot, 'pubspec.yaml'))) {
        return { ok: false, message: 'pubspec.yaml not found', writtenFiles };
      }
      const applyWindows = options.applyWindows === true;
      const applyMacos = options.applyMacos === true;
      const applyWeb = options.applyWeb === true;
      const applyLinux = options.applyLinux === true;
      if (!options.applyAndroid && !options.applyIos && !applyWindows && !applyMacos && !applyWeb && !applyLinux) {
        return { ok: false, message: 'Select at least one platform.', writtenFiles };
      }
      if (applyLinux && options.mode !== 'native') {
        // The package has no Linux target at all, so offering it here would be a
        // silent no-op. Say why instead.
        return {
          ok: false,
          message: 'Linux icons are native-mode only: flutter_launcher_icons has no Linux target, and Flutter Linux takes its icon from the .desktop file used at packaging time. Switch to Direct native assets.',
          writtenFiles
        };
      }
      const targets = this.getPlatformTargets(options.projectRoot);
      const missing = ([['android', options.applyAndroid], ['ios', options.applyIos], ['windows', applyWindows], ['macos', applyMacos], ['web', applyWeb], ['linux', applyLinux]] as Array<[StudioPlatform, boolean]>)
        .filter(([platform, wanted]) => wanted && !targets[platform])
        .map(([platform]) => platform);
      if (missing.length) {
        return { ok: false, message: `${missing.map(platform => PLATFORM_MISSING_MESSAGES[platform]).join(' ')}`, writtenFiles };
      }

      const targetFiles = this.collectIconTargetFiles(options);
      backupPath = this.createBackup(
        options.projectRoot,
        targetFiles,
        this.collectIconTargetDirectories(options),
        'icon'
      );
      this.ensureBackupIgnored(options.projectRoot);

      if (options.mode === 'native') {
        if (options.applyAndroid) this.writeNativeAndroid(options, writtenFiles);
        if (options.applyIos) this.writeNativeIos(options, writtenFiles);
        this.writeNativeDesktopPlatforms(options, writtenFiles);
      } else {
        const reuse = options.reuseProjectImages !== false
          ? this.resolveReusableIconPaths(options)
          : {};
        this.writePackageIconAssets(options, writtenFiles, reuse);
        // Every path the config writes must resolve to a file that exists. With
        // Android deselected there is no android_legacy.png to fall back to, and
        // `image_path` is derived from the Android path, so an unselected platform
        // points at the first master this run actually wrote instead.
        const fallbackMaster = reuse.androidLegacy
          || (options.applyIos ? reuse.ios : undefined)
          || options.platformBakePaths?.windows
          || options.platformBakePaths?.macos
          || options.platformBakePaths?.web
          || `${PACKAGE_ASSET_DIR}/android_legacy.png`;
        const configResult = this.configureFlutterLauncherIcons({
          projectRoot: options.projectRoot,
          imagePath: fallbackMaster,
          android: options.applyAndroid,
          ios: options.applyIos,
          androidImagePath: options.applyAndroid
            ? (reuse.androidLegacy || `${PACKAGE_ASSET_DIR}/android_legacy.png`)
            : fallbackMaster,
          iosImagePath: options.applyIos
            ? (reuse.ios || `${PACKAGE_ASSET_DIR}/ios_icon.png`)
            : fallbackMaster,
          adaptiveForegroundPath: reuse.androidForeground || `${PACKAGE_ASSET_DIR}/android_foreground.png`,
          adaptiveIconBackground: reuse.androidBackground
            || (options.androidBackgroundMasterBase64
              ? `${PACKAGE_ASSET_DIR}/android_background.png`
              : options.backgroundColorHex),
          adaptiveBackgroundPath: reuse.androidBackground || `${PACKAGE_ASSET_DIR}/android_background.png`,
          adaptiveBackgroundIsRaster: Boolean(reuse.androidBackground || options.androidBackgroundMasterBase64),
          adaptiveMonochromePath: reuse.androidMonochrome || `${PACKAGE_ASSET_DIR}/android_monochrome.png`,
          backgroundColorHex: options.backgroundColorHex,
          config: this.withDesktopPlatformConfig(options),
          desktopPlatforms: {
            windows: options.applyWindows === true,
            macos: options.applyMacos === true,
            web: options.applyWeb === true
          },
          configTarget: options.configTarget,
          replaceConflictingBlock: options.replaceConflictingBlock === true,
          reusePaths: reuse,
          overwriteStudioPaths: true
        });
        if (!configResult.ok) {
          if (configResult.conflict) {
            // Nothing was committed: the config write is the last step, so undo the
            // asset masters written above before reporting the clash to the panel.
            if (backupPath) this.restoreBackup(options.projectRoot, backupPath);
            return {
              ok: false,
              message: configResult.message,
              conflict: configResult.conflict,
              backupPath,
              writtenFiles: []
            };
          }
          throw new Error(configResult.message);
        }
        writtenFiles.push(options.configTarget === 'file' ? 'flutter_launcher_icons.yaml' : 'pubspec.yaml');
      }

      this.pruneBackups(options.projectRoot, 5);
      return {
        ok: true,
        message: `Generated ${writtenFiles.length} icon files.`,
        backupPath,
        writtenFiles
      };
    } catch (error) {
      if (backupPath) this.restoreBackup(options.projectRoot, backupPath);
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        error: error instanceof Error ? error.message : String(error),
        writtenFiles,
        backupPath
      };
    }
  }

  private collectIconTargetFiles(options: IconStudioApplyOptions): string[] {
    const targets = new Set<string>(['.gitignore']);
    if (options.mode === 'packages') {
      // The standalone path strips the pubspec block before writing the file, so the
      // pubspec is a rollback target for either destination — the splash flow already
      // backs it up unconditionally for the same reason.
      targets.add('pubspec.yaml');
      if (options.configTarget === 'file') targets.add('flutter_launcher_icons.yaml');
      targets.add('pubspec.lock');
      if (options.applyAndroid) {
        targets.add(`${PACKAGE_ASSET_DIR}/android_legacy.png`);
        targets.add(`${PACKAGE_ASSET_DIR}/android_foreground.png`);
        targets.add(`${PACKAGE_ASSET_DIR}/android_monochrome.png`);
        if (options.androidBackgroundMasterBase64) targets.add(`${PACKAGE_ASSET_DIR}/android_background.png`);
      }
      if (options.applyIos) targets.add(`${PACKAGE_ASSET_DIR}/ios_icon.png`);
      return [...targets];
    }

    if (options.applyAndroid) {
      for (const density of DENSITIES) {
        targets.add(IconSplashStudioService.androidIconPath(density, 'ic_launcher.png'));
        targets.add(IconSplashStudioService.androidIconPath(density, 'ic_launcher_round.png'));
        targets.add(IconSplashStudioService.androidIconPath(density, 'ic_launcher_foreground.png'));
        if (options.adaptiveBackgroundIcons?.length) {
          targets.add(IconSplashStudioService.androidIconPath(density, 'ic_launcher_background.png'));
        }
        targets.add(IconSplashStudioService.androidIconPath(density, 'ic_launcher_monochrome.png'));
      }
      targets.add('android/app/src/main/res/values/colors.xml');
      targets.add('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml');
      targets.add('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml');
      targets.add('android/app/src/main/res/mipmap-anydpi-v33/ic_launcher.xml');
      targets.add('android/app/src/main/res/mipmap-anydpi-v33/ic_launcher_round.xml');
    }
    if (options.applyIos) {
      for (const icon of [
        ...(options.iosIcons || []),
        ...(options.iosDarkIcons || []),
        ...(options.iosTintedIcons || [])
      ]) {
        targets.add(`ios/Runner/Assets.xcassets/AppIcon.appiconset/${icon.filename}`);
      }
      targets.add('ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json');
    }
    if (options.applyWindows) {
      targets.add(WINDOWS_ICON_PATH);
    }
    if (options.applyMacos) {
      for (const filename of MACOS_ICON_FILES) targets.add(`${MACOS_APPSET_DIR}/${filename}`);
      targets.add(`${MACOS_APPSET_DIR}/Contents.json`);
    }
    if (options.applyWeb) {
      for (const spec of WEB_ICON_SPECS) targets.add(spec.relativePath);
      targets.add(WEB_MANIFEST_PATH);
    }
    return [...targets];
  }

  /**
   * Whole directories the write owns, so a rollback can remove a tree it created
   * (the Linux hicolor folder) or restore one that was already there. Files inside
   * are not listed separately: the directory snapshot already covers them.
   */
  private collectIconTargetDirectories(options: IconStudioApplyOptions): string[] {
    if (!options.applyLinux || options.mode !== 'native') return [];
    return [`${this.resolveLinuxIconDir(options)}/hicolor`];
  }

  private resolveLinuxIconDir(options: IconStudioApplyOptions): string {
    return normalizeLinuxIconDir(options.linuxIconDir);
  }

  private readAppName(projectRoot: string): string {
    let appName = path.basename(projectRoot);
    const pubspecPath = path.join(projectRoot, 'pubspec.yaml');
    if (fs.existsSync(pubspecPath)) {
      const match = fs.readFileSync(pubspecPath, 'utf8').match(/^name:\s*([\w-]+)/m);
      if (match?.[1]) appName = match[1];
    }
    return appName;
  }

  /**
   * Windows, macOS, Web and Linux in native mode: the studio's baked PNGs are
   * written straight into the platform folders, with no package and no CLI.
   *
   * Every platform is written from the same bake the package mode references, so
   * switching modes cannot change the artwork.
   */
  private writeNativeDesktopPlatforms(options: IconStudioApplyOptions, writtenFiles: string[]): void {
    const writer = new NativeDesktopIconWriter();
    if (options.applyWindows) {
      writtenFiles.push(...writer.writeWindows(options.projectRoot, options.windowsIcons || []));
    }
    if (options.applyMacos) {
      writtenFiles.push(...writer.writeMacos(options.projectRoot, options.macosIcons || []));
    }
    if (options.applyWeb) {
      if (!options.webIcons) throw new Error('Web icon export is incomplete. Re-open the preview and try again.');
      writtenFiles.push(...writer.writeWeb(options.projectRoot, options.webIcons, {
        backgroundColorHex: options.backgroundColorHex,
        appName: this.readAppName(options.projectRoot)
      }));
    }
    if (options.applyLinux) {
      writtenFiles.push(...writer.writeLinux(
        options.projectRoot,
        this.resolveLinuxIconDir(options),
        this.readAppName(options.projectRoot),
        options.linuxIcons || []
      ));
    }
  }

  /**
   * Writes the Windows .ico for a package-mode run.
   *
   * `flutter_launcher_icons` takes one `icon_size` for Windows, so its own
   * output is a single image. The studio writes the same multi-size file in both
   * modes instead, after the package has run, so a project never depends on
   * which mode was used for a complete icon.
   */
  public writePackageWindowsIcon(options: IconStudioApplyOptions): { ok: boolean; path?: string; message: string } {
    if (!options.applyWindows) {
      return { ok: true, message: 'Windows was not selected, so no .ico was written.' };
    }
    const icons = options.windowsIcons || [];
    if (!icons.length) {
      return {
        ok: false,
        message: 'Windows was selected but no Windows icon was sent, so the .ico was not written and the package\'s single-size file may be in place. Re-open the preview and generate again.'
      };
    }
    try {
      const written = new NativeDesktopIconWriter().writeWindows(options.projectRoot, icons);
      return { ok: true, path: written[0], message: `Wrote ${written[0]} with ${icons.length} images.` };
    } catch (error) {
      return {
        ok: false,
        message: `The Windows .ico could not be written: ${error instanceof Error ? error.message : String(error)}.`
      };
    }
  }

  /**
   * Folds the selected desktop and web platforms into the flutter_launcher_icons
   * config used by package mode.
   *
   * The generation-plan checkboxes are the primary control, so they set
   * `generate` and point each platform at the master the studio baked for it; an
   * `icon_size` the user typed survives. Windows gets 256 by default because the
   * package's own default (48) would produce a smaller .ico than the native
   * writer's multi-size file from the same artwork.
   */
  private withDesktopPlatformConfig(options: IconStudioApplyOptions): LauncherIconsConfig {
    const config: LauncherIconsConfig = { ...(options.launcherIconsConfig || {}) };
    const baked = options.platformBakePaths || {};
    // A desktop platform this run does not generate is switched off explicitly.
    // The package honours `generate: false`; a stale block left enabled would
    // regenerate that platform's icons from the studio's master.
    const desktopSelection: Array<['windows' | 'macos' | 'web', boolean]> = [
      ['windows', options.applyWindows === true],
      ['macos', options.applyMacos === true],
      ['web', options.applyWeb === true]
    ];
    for (const [platform, selected] of desktopSelection) {
      if (selected) continue;
      if (config[platform]) config[platform] = { ...config[platform], generate: false };
    }
    if (options.applyWindows) {
      const imagePath = baked.windows || config.windows?.image_path;
      if (!imagePath) throw new Error('Windows package asset is incomplete. Re-open the preview and try again.');
      config.windows = { generate: true, image_path: imagePath, icon_size: config.windows?.icon_size ?? 256 };
    }
    if (options.applyMacos) {
      const imagePath = baked.macos || config.macos?.image_path;
      if (!imagePath) throw new Error('macOS package asset is incomplete. Re-open the preview and try again.');
      config.macos = { generate: true, image_path: imagePath };
    }
    if (options.applyWeb) {
      const imagePath = baked.web || config.web?.image_path;
      if (!imagePath) throw new Error('Web package asset is incomplete. Re-open the preview and try again.');
      config.web = { generate: true, image_path: imagePath, background_color: options.backgroundColorHex };
    }
    return config;
  }

  private writeNativeAndroid(options: IconStudioApplyOptions, writtenFiles: string[]): void {
    if (!options.legacyIcons?.length || !options.adaptiveForegroundIcons?.length) {
      throw new Error('Android icon exports are incomplete. Re-open the preview and try again.');
    }
    IconSplashStudioService.assertDensitySet(options.legacyIcons, 'Legacy icons');
    IconSplashStudioService.assertDensitySet(options.adaptiveForegroundIcons, 'Adaptive foreground icons');
    if (options.adaptiveBackgroundIcons?.length) {
      IconSplashStudioService.assertDensitySet(options.adaptiveBackgroundIcons, 'Adaptive background icons');
    }
    if (options.adaptiveMonochromeIcons?.length) {
      IconSplashStudioService.assertDensitySet(options.adaptiveMonochromeIcons, 'Adaptive monochrome icons');
    }
    const legacySizes: Record<AndroidDensity, number> = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
    const adaptiveSizes: Record<AndroidDensity, number> = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
    for (const icon of options.legacyIcons) {
      IconSplashStudioService.assertPngSize(icon.base64Png, legacySizes[icon.density]);
      for (const filename of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const relativePath = IconSplashStudioService.androidIconPath(icon.density, filename);
        IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
        writtenFiles.push(relativePath);
      }
    }
    for (const icon of options.adaptiveForegroundIcons) {
      IconSplashStudioService.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioService.androidIconPath(icon.density, 'ic_launcher_foreground.png');
      IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    for (const icon of options.adaptiveBackgroundIcons || []) {
      IconSplashStudioService.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioService.androidIconPath(icon.density, 'ic_launcher_background.png');
      IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    const monochromeIcons = options.adaptiveMonochromeIcons || options.adaptiveForegroundIcons;
    for (const icon of monochromeIcons) {
      IconSplashStudioService.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioService.androidIconPath(icon.density, 'ic_launcher_monochrome.png');
      IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    const backgroundResource = options.adaptiveBackgroundIcons?.length
      ? '@mipmap/ic_launcher_background'
      : '@color/ic_launcher_background';
    if (!options.adaptiveBackgroundIcons?.length) {
      this.updateAndroidBackgroundColor(options.projectRoot, options.backgroundColorHex);
      writtenFiles.push('android/app/src/main/res/values/colors.xml');
    }

    const xml = IconSplashStudioService.adaptiveXml(backgroundResource, false);
    for (const filename of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const relativePath = `android/app/src/main/res/mipmap-anydpi-v26/${filename}`;
      IconSplashStudioService.writeTextFile(options.projectRoot, relativePath, xml);
      writtenFiles.push(relativePath);
    }
    const themedXml = IconSplashStudioService.adaptiveXml(backgroundResource, true);
    for (const filename of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const relativePath = `android/app/src/main/res/mipmap-anydpi-v33/${filename}`;
      IconSplashStudioService.writeTextFile(options.projectRoot, relativePath, themedXml);
      writtenFiles.push(relativePath);
    }
  }

  private writeNativeIos(options: IconStudioApplyOptions, writtenFiles: string[]): void {
    // Fold the optional Dark and Tinted catalogs into the same write so the
    // asset catalog, its backups, and Contents.json all stay in one place.
    const iosIcons = [
      ...(options.iosIcons || []),
      ...(options.iosDarkIcons || []),
      ...(options.iosTintedIcons || [])
    ];
    if (!iosIcons.length) {
      throw new Error('iOS icon exports are incomplete. Re-open the preview and try again.');
    }
    // Every appearance set (default, dark, tinted) must be a complete catalog on
    // its own; a partial extra appearance would produce an asset Xcode rejects.
    const byAppearance = new Map<string, string[]>();
    for (const icon of iosIcons) {
      const key = icon.appearance || 'default';
      const slots = byAppearance.get(key) || [];
      slots.push(`${icon.idiom}:${icon.size}:${icon.scale}`);
      byAppearance.set(key, slots);
    }
    for (const [appearance, slots] of byAppearance) {
      if (slots.length !== IOS_ICON_SLOTS.length || IOS_ICON_SLOTS.some(slot => !slots.includes(slot))) {
        throw new Error(`iOS ${appearance} export must contain the complete AppIcon asset catalog.`);
      }
    }
    const iconDir = 'ios/Runner/Assets.xcassets/AppIcon.appiconset';
    for (const icon of iosIcons) {
      const logicalSize = Number.parseFloat(icon.size.split('x')[0]);
      const scale = Number.parseInt(icon.scale, 10);
      IconSplashStudioService.assertPngSize(icon.base64Png, Math.round(logicalSize * scale));
      const relativePath = `${iconDir}/${icon.filename}`;
      IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    const contents = {
      images: iosIcons.map(({ filename, idiom, size, scale, appearance }) => {
        const entry: Record<string, unknown> = { filename, idiom, size, scale };
        // iOS 18+ dark and tinted slots carry an `appearances` marker. Dark maps
        // to luminosity:dark; tinted maps to luminosity:tinted.
        if (appearance) {
          entry.appearances = [{ appearance: 'luminosity', value: appearance }];
        }
        return entry;
      }),
      info: { author: 'xcode', version: 1 }
    };
    IconSplashStudioService.writeTextFile(
      options.projectRoot,
      `${iconDir}/Contents.json`,
      `${JSON.stringify(contents, null, 2)}\n`
    );
    writtenFiles.push(`${iconDir}/Contents.json`);
  }

  /**
   * Decides which studio masters can be reused from files already in the project.
   *
   * Only paths the panel explicitly reports as the live source are eligible: the
   * studio must never reuse a path merely because an older config mentioned it,
   * or a freshly chosen source would be silently ignored. Every other role gets a
   * freshly rendered master.
   */
  private resolveReusableIconPaths(options: IconStudioApplyOptions): ReusableIconPaths {
    const requested = options.reusePaths || {};
    const reuse: ReusableIconPaths = {};
    if (options.applyAndroid) {
      reuse.androidLegacy = this.reuseExistingPath(
        options.projectRoot,
        requested.androidLegacy,
        `${PACKAGE_ASSET_DIR}/android_legacy.png`
      );
      reuse.androidForeground = this.reuseExistingPath(
        options.projectRoot,
        requested.androidForeground ?? reuse.androidLegacy,
        `${PACKAGE_ASSET_DIR}/android_foreground.png`
      );
      reuse.androidBackground = this.reuseExistingPath(
        options.projectRoot,
        requested.androidBackground,
        `${PACKAGE_ASSET_DIR}/android_background.png`
      );
      reuse.androidMonochrome = this.reuseExistingPath(
        options.projectRoot,
        requested.androidMonochrome,
        `${PACKAGE_ASSET_DIR}/android_monochrome.png`
      );
    }
    if (options.applyIos) {
      reuse.ios = this.reuseExistingPath(
        options.projectRoot,
        requested.ios,
        `${PACKAGE_ASSET_DIR}/ios_icon.png`
      );
    }
    return reuse;
  }

  private writePackageIconAssets(options: IconStudioApplyOptions, writtenFiles: string[], reuse: ReusableIconPaths = {}): void {
    if (options.applyAndroid) {
      // A role the config points at an existing project image is skipped so the
      // studio never duplicates artwork the project already ships.
      if (!reuse.androidLegacy && !options.androidLegacyMasterBase64) {
        throw new Error('Android package assets are incomplete.');
      }
      if (!reuse.androidForeground && !options.androidForegroundMasterBase64) {
        throw new Error('Android package assets are incomplete.');
      }
      if (options.androidLegacyMasterBase64) IconSplashStudioService.assertPngSize(options.androidLegacyMasterBase64, 1024);
      if (options.androidForegroundMasterBase64) IconSplashStudioService.assertPngSize(options.androidForegroundMasterBase64, 1024);
      if (options.androidBackgroundMasterBase64) {
        IconSplashStudioService.assertPngSize(options.androidBackgroundMasterBase64, 1024);
      }
      if (options.androidMonochromeMasterBase64) {
        IconSplashStudioService.assertPngSize(options.androidMonochromeMasterBase64, 1024);
      }
      const monochrome = options.androidMonochromeMasterBase64 || options.androidForegroundMasterBase64;
      // Each master is written only when its role is not satisfied by an existing
      // project image, so artwork the project already ships is never duplicated.
      const assets: Array<[string, string | undefined, string | undefined]> = [
        [`${PACKAGE_ASSET_DIR}/android_legacy.png`, options.androidLegacyMasterBase64, reuse.androidLegacy],
        [`${PACKAGE_ASSET_DIR}/android_foreground.png`, options.androidForegroundMasterBase64, reuse.androidForeground],
        [`${PACKAGE_ASSET_DIR}/android_monochrome.png`, monochrome, reuse.androidMonochrome]
      ];
      if (options.androidBackgroundMasterBase64) {
        assets.push([`${PACKAGE_ASSET_DIR}/android_background.png`, options.androidBackgroundMasterBase64, reuse.androidBackground]);
      }
      for (const [relativePath, data, reusedPath] of assets) {
        if (!data || reusedPath) continue;
        IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, data);
        writtenFiles.push(relativePath);
      }
    }
    if (options.applyIos) {
      if (!reuse.ios && !options.iosMasterBase64) throw new Error('iOS package asset is incomplete.');
      if (options.iosMasterBase64) IconSplashStudioService.assertPngSize(options.iosMasterBase64, 1024);
      if (options.iosMasterBase64 && !reuse.ios) {
        const relativePath = `${PACKAGE_ASSET_DIR}/ios_icon.png`;
        IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, options.iosMasterBase64);
        writtenFiles.push(relativePath);
      }
    }
    // Per-platform baked masters. Each carries its own transform, so the config
    // references one distinct PNG per platform. Only the selected platforms are
    // written, so a project never gains artwork for a target it did not ask for.
    const baked = options.platformBakedIcons || {};
    const enabled: Record<string, boolean> = {
      android: options.applyAndroid,
      ios: options.applyIos,
      ios_dark: options.applyIos,
      ios_tinted: options.applyIos,
      macos: options.applyMacos === true,
      windows: options.applyWindows === true,
      web: options.applyWeb === true
    };
    for (const key of ['android', 'ios', 'ios_dark', 'ios_tinted', 'macos', 'windows', 'web']) {
      if (enabled[key] === false) continue;
      const entry = baked[key];
      if (!entry?.base64Png || !entry.filename) continue;
      IconSplashStudioService.assertPngSize(entry.base64Png, 1024);
      const relativePath = `${PACKAGE_ASSET_DIR}/${entry.filename}`;
      IconSplashStudioService.writeBase64File(options.projectRoot, relativePath, entry.base64Png);
      writtenFiles.push(relativePath);
    }
  }

  public writeAndroidIcons(payload: NativeIconPayload): { ok: boolean; count: number; error?: string } {
    try {
      const resDir = path.join(payload.projectRoot, 'android', 'app', 'src', 'main', 'res');
      if (!fs.existsSync(resDir)) {
        return { ok: false, count: 0, error: 'Could not find android/app/src/main/res directory.' };
      }
      let count = 0;
      for (const item of payload.densities || []) {
        const relativePath = IconSplashStudioService.androidIconPath(item.density, 'ic_launcher.png');
        IconSplashStudioService.writeBase64File(payload.projectRoot, relativePath, item.base64Png);
        count++;
      }
      if (payload.backgroundColorHex) this.updateAndroidBackgroundColor(payload.projectRoot, payload.backgroundColorHex);
      return { ok: true, count };
    } catch (error) {
      return { ok: false, count: 0, error: error instanceof Error ? error.message : String(error) };
    }
  }

  public writeIosIcons(payload: NativeIconPayload): { ok: boolean; error?: string } {
    try {
      if (payload.master1024Base64) {
        IconSplashStudioService.writeBase64File(
          payload.projectRoot,
          'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png',
          payload.master1024Base64
        );
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Serializes the flutter_launcher_icons block. Only defined keys are written, so
   * untouched options never clutter the pubspec. Booleans are written explicitly.
   */
  private serializeLauncherIconsConfig(config: LauncherIconsConfig): string[] {
    const lines: string[] = ['flutter_launcher_icons:'];
    const order: Array<keyof LauncherIconsConfig> = [
      'image_path',
      'android', 'ios',
      'image_path_android', 'image_path_ios',
      'min_sdk_android',
      'adaptive_icon_background', 'adaptive_icon_foreground',
      'adaptive_icon_foreground_inset', 'adaptive_icon_monochrome',
      'remove_alpha_ios', 'background_color_ios', 'desaturate_tinted_to_grayscale_ios',
      'image_path_ios_dark_transparent', 'image_path_ios_tinted_grayscale'
    ];
    for (const key of order) {
      const value = config[key];
      if (value === undefined || value === null || value === '') continue;
      const rendered = typeof value === 'string' ? `"${value}"` : String(value);
      lines.push(`  ${String(key)}: ${rendered}`);
    }
    for (const block of ['web', 'windows', 'macos'] as const) {
      const sub = config[block];
      if (!sub) continue;
      const entries = Object.entries(sub).filter(([, value]) => value !== undefined && value !== null && value !== '');
      if (!entries.length) continue;
      lines.push(`  ${block}:`);
      for (const [key, value] of entries) {
        const rendered = typeof value === 'string' ? `"${value}"` : String(value);
        lines.push(`    ${key}: ${rendered}`);
      }
    }
    return lines;
  }

  public configureFlutterLauncherIcons(options: LauncherIconsConfigOptions): { ok: boolean; message: string; conflict?: ConfigConflict } {
    try {
      const pubspecPath = path.join(options.projectRoot, 'pubspec.yaml');
      if (!fs.existsSync(pubspecPath)) return { ok: false, message: 'pubspec.yaml not found' };
      let content = fs.readFileSync(pubspecPath, 'utf8');
      const originalContent = content;
      const solidBackground = options.adaptiveIconBackground || options.backgroundColorHex || '#FFFFFF';
      const backgroundIsRaster = options.adaptiveBackgroundIsRaster === true && Boolean(options.adaptiveBackgroundPath);
      const bg = backgroundIsRaster ? options.adaptiveBackgroundPath! : solidBackground;
      // Roles the project already ships keep their existing image; blank keys fall
      // back to those paths so nothing is duplicated under assets/air_flutter_icon/.
      const reuse = options.reusePaths || {};
      const androidPath = reuse.androidLegacy || options.androidImagePath || options.imagePath;
      const iosPath = reuse.ios || options.iosImagePath || options.imagePath;
      const foregroundPath = reuse.androidForeground || options.adaptiveForegroundPath || options.imagePath;

      let configBlock: string;
      if (options.config) {
        // Full-control path: honor every user key, filling only blank image paths
        // with the studio-generated masters (or the reused project image) so the
        // referenced files always exist.
        const merged: LauncherIconsConfig = { ...options.config };
        // The package's own fallback inset is 16%; the studio standard is 0, so a
        // blank inset is written explicitly as 0 instead of being omitted and
        // silently picking up the package default.
        if (merged.adaptive_icon_foreground_inset === undefined) merged.adaptive_icon_foreground_inset = 0;
        const overwrite = options.overwriteStudioPaths === true;
        if (!merged.image_path || overwrite) merged.image_path = androidPath;
        // Guarantee the platform flags match this run's intent exactly. The package
        // regenerates every platform that is enabled, so a flag hydrated from an
        // older config (`android: true` is the value every flutter_launcher_icons
        // README example ships) must be turned OFF when this run does not generate
        // that platform. Leaving it set is what made a Windows-only run overwrite a
        // project's Android launcher icons.
        if (options.android === false) {
          merged.android = false;
          delete merged.image_path_android;
          delete merged.adaptive_icon_foreground;
          delete merged.adaptive_icon_background;
          delete merged.adaptive_icon_monochrome;
          delete merged.adaptive_icon_foreground_inset;
        } else if (merged.android === undefined || merged.android === false) {
          merged.android = true;
        }
        if (options.ios === false) {
          merged.ios = false;
          // Only the studio-owned path is dropped: every other key the user set is
          // theirs and stays in the file even while iOS is not generated.
          delete merged.image_path_ios;
        } else if (merged.ios === undefined) {
          merged.ios = true;
        }
        // Desktop platforms follow the same rule: off means off, explicitly. Only an
        // apply run states its selection; a direct caller that passes no selection
        // keeps whatever its own config says.
        const desktopSelection = options.desktopPlatforms;
        if (desktopSelection) {
          for (const platform of ['windows', 'macos', 'web'] as const) {
            if (desktopSelection[platform] === true) continue;
            const block = merged[platform];
            if (block) merged[platform] = { ...block, generate: false };
          }
        }
        if (options.android !== false) {
          if (!merged.image_path_android || overwrite) merged.image_path_android = androidPath;
          // The adaptive foreground is owned by the studio: it must always match the
          // effective Android foreground source (a reused project image, or the
          // freshly rendered master). A leftover value hydrated from an older config
          // is dropped so it can never diverge from the generated artwork.
          if (!merged.adaptive_icon_foreground || overwrite) {
            merged.adaptive_icon_foreground = (merged.image_path_android === androidPath && !reuse.androidForeground)
              ? foregroundPath
              : merged.image_path_android;
          }
          if (!merged.adaptive_icon_background || overwrite) {
            merged.adaptive_icon_background = reuse.androidBackground || bg;
          }
          if (options.adaptiveMonochromePath && (!merged.adaptive_icon_monochrome || overwrite)) {
            merged.adaptive_icon_monochrome = reuse.androidMonochrome || options.adaptiveMonochromePath;
          }
        }
        if (options.ios !== false && (!merged.image_path_ios || overwrite)) merged.image_path_ios = iosPath;
        configBlock = this.serializeLauncherIconsConfig(merged).join('\n');
      } else {
        configBlock = [
          'flutter_launcher_icons:',
          `  android: ${options.android === false ? 'false' : '"launcher_icon"'}`,
          `  ios: ${options.ios !== false}`,
          ...(options.android === false
            ? []
            : [
                `  image_path_android: "${androidPath}"`,
                '  min_sdk_android: 21',
                `  adaptive_icon_background: "${bg}"`,
                `  adaptive_icon_foreground: "${foregroundPath}"`,
                '  adaptive_icon_foreground_inset: 0',
                ...(options.adaptiveMonochromePath
                  ? [`  adaptive_icon_monochrome: "${options.adaptiveMonochromePath}"`]
                  : [])
              ]),
          ...(options.ios === false ? [] : [`  image_path_ios: "${iosPath}"`, '  remove_alpha_ios: true'])
        ].join('\n');
      }
      content = this.replaceTopLevelBlock(content, 'flutter_launcher_icons', configBlock);
      const target: ConfigTarget = options.configTarget === 'file' ? 'file' : 'pubspec';
      if (target === 'file') {
        // The package prefers a standalone flutter_launcher_icons.yaml over the
        // pubspec block, so a leftover pubspec block would be shadowed. When the
        // caller opted into conflict resolution, strip the pubspec block (the
        // caller has already backed it up); otherwise refuse so nothing is shadowed.
        const conflicts = this.hasTopLevelBlock(originalContent, 'flutter_launcher_icons');
        if (conflicts && !options.replaceConflictingBlock) {
          return {
            ok: false,
            conflict: {
              kind: 'removable-block',
              packageName: 'flutter_launcher_icons',
              sourceFile: 'pubspec.yaml',
              targetFile: 'flutter_launcher_icons.yaml'
            },
            message: 'pubspec.yaml already contains a flutter_launcher_icons block. Remove it (or choose "Write to pubspec.yaml") so the standalone flutter_launcher_icons.yaml is not shadowed.'
          };
        }
        // Replace the pubspec block before clearing when the caller opted in:
        // removing the whole block keeps the standalone file the only source.
        if (conflicts) {
          const stripped = this.removeTopLevelBlock(originalContent, 'flutter_launcher_icons');
          this.writePubspecSafely(pubspecPath, stripped);
        }
        this.writeStandaloneConfigFile(options.projectRoot, 'flutter_launcher_icons.yaml', configBlock);
        return { ok: true, message: 'Created flutter_launcher_icons.yaml with the launcher icon configuration.' };
      }
      if (fs.existsSync(path.join(options.projectRoot, 'flutter_launcher_icons.yaml'))) {
        return {
          ok: false,
          conflict: {
            kind: 'shadowing-file',
            packageName: 'flutter_launcher_icons',
            sourceFile: 'flutter_launcher_icons.yaml',
            targetFile: 'pubspec.yaml'
          },
          message: 'A flutter_launcher_icons.yaml already exists and takes precedence over pubspec.yaml. Choose "Write separate config file" or remove that file.'
        };
      }
      this.writePubspecSafely(pubspecPath, content);
      return { ok: true, message: 'Updated pubspec.yaml with flutter_launcher_icons configuration.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Serializes the full flutter_native_splash configuration into a YAML block.
   * Only defined keys are written, so untouched options never clutter the pubspec.
   * Booleans are written explicitly (true/false) so a deliberate `false` survives.
   */
  private serializeSplashConfig(config: SplashConfig): string[] {
    const lines: string[] = ['flutter_native_splash:'];
    const scalar = (key: keyof SplashConfig, value: unknown, quote = false): void => {
      if (value === undefined || value === null || value === '') return;
      const rendered = typeof value === 'string' && quote ? `"${value}"` : String(value);
      lines.push(`  ${String(key)}: ${rendered}`);
    };
    // Key order mirrors the package's documented order for familiarity.
    const order: Array<keyof SplashConfig> = [
      'android', 'ios', 'web',
      'color', 'color_dark',
      'background_image', 'background_image_dark',
      'image', 'image_dark',
      'branding', 'branding_dark', 'branding_mode', 'branding_bottom_padding',
      'fullscreen',
      'android_gravity', 'ios_content_mode', 'web_image_mode',
      'android_screen_orientation', 'android_min_sdk',
      'color_android', 'color_dark_android', 'color_ios', 'color_dark_ios', 'color_web', 'color_dark_web',
      'background_image_android', 'background_image_dark_android',
      'background_image_ios', 'background_image_dark_ios',
      'background_image_web', 'background_image_dark_web',
      'image_android', 'image_dark_android', 'image_ios', 'image_dark_ios', 'image_web', 'image_dark_web',
      'branding_android', 'branding_dark_android', 'branding_ios', 'branding_dark_ios', 'branding_web', 'branding_dark_web',
      'branding_bottom_padding_android', 'branding_bottom_padding_ios'
    ];
    const colorKeys = new Set<string>([
      'color', 'color_dark', 'color_android', 'color_dark_android', 'color_ios', 'color_dark_ios', 'color_web', 'color_dark_web'
    ]);
    for (const key of order) {
      const value = config[key];
      scalar(key, value, colorKeys.has(String(key)));
    }
    if (config.info_plist_files?.length) {
      lines.push('  info_plist_files:');
      for (const file of config.info_plist_files) lines.push(`    - '${file}'`);
    }
    const a12 = config.android_12;
    if (a12 && Object.values(a12).some(value => value !== undefined && value !== '')) {
      lines.push('  android_12:');
      const a12Order: Array<keyof Android12Config> = [
        'color', 'color_dark', 'image', 'image_dark',
        'icon_background_color', 'icon_background_color_dark', 'branding', 'branding_dark'
      ];
      const a12Colors = new Set(['color', 'color_dark', 'icon_background_color', 'icon_background_color_dark']);
      for (const key of a12Order) {
        const value = a12[key];
        if (value === undefined || value === null || value === '') continue;
        lines.push(`    ${String(key)}: ${a12Colors.has(String(key)) ? `"${value}"` : value}`);
      }
    }
    return lines;
  }

  /** Writes the complete splash configuration into the pubspec flutter_native_splash block. */
  public configureSplashConfig(
    projectRoot: string,
    config: SplashConfig,
    configTarget: ConfigTarget = 'pubspec',
    replaceConflictingBlock = false
  ): { ok: boolean; message: string; conflict?: ConfigConflict } {
    try {
      const pubspecPath = path.join(projectRoot, 'pubspec.yaml');
      if (!fs.existsSync(pubspecPath)) return { ok: false, message: 'pubspec.yaml not found' };
      const content = fs.readFileSync(pubspecPath, 'utf8');
      const block = this.serializeSplashConfig(config).join('\n');
      if (configTarget === 'file') {
        const conflicts = this.hasTopLevelBlock(content, 'flutter_native_splash');
        if (conflicts && !replaceConflictingBlock) {
          return {
            ok: false,
            conflict: {
              kind: 'removable-block',
              packageName: 'flutter_native_splash',
              sourceFile: 'pubspec.yaml',
              targetFile: 'flutter_native_splash.yaml'
            },
            message: 'pubspec.yaml already contains a flutter_native_splash block. Remove it (or choose "Write to pubspec.yaml") so the standalone flutter_native_splash.yaml is not shadowed.'
          };
        }
        if (conflicts) {
          this.writePubspecSafely(pubspecPath, this.removeTopLevelBlock(content, 'flutter_native_splash'));
        }
        this.writeStandaloneConfigFile(projectRoot, 'flutter_native_splash.yaml', block);
        return { ok: true, message: 'Created flutter_native_splash.yaml with the splash configuration.' };
      }
      if (fs.existsSync(path.join(projectRoot, 'flutter_native_splash.yaml'))) {
        return {
          ok: false,
          conflict: {
            kind: 'shadowing-file',
            packageName: 'flutter_native_splash',
            sourceFile: 'flutter_native_splash.yaml',
            targetFile: 'pubspec.yaml'
          },
          message: 'A flutter_native_splash.yaml already exists and takes precedence over pubspec.yaml. Choose "Write separate config file" or remove that file.'
        };
      }
      const updated = this.replaceTopLevelBlock(content, 'flutter_native_splash', block);
      this.writePubspecSafely(pubspecPath, updated);
      return { ok: true, message: 'Updated pubspec.yaml with flutter_native_splash configuration.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Native (no-package) splash apply: the writer produces the platform files
   * itself, with the same snapshot/rollback contract as the package path, without
   * touching pubspec.yaml and without running any CLI.
   */
  public async applyNativeSplash(options: NativeSplashOptions): Promise<{
    ok: boolean;
    message: string;
    writtenFiles: string[];
    warnings: string[];
    backupPath?: string;
  }> {
    let backupPath: string | undefined;
    try {
      // Platform switches may live on the payload or inside the config; the writer
      // resolves both, so this method must not pre-judge them.
      const configRecord = (options.config || {}) as { android?: boolean; ios?: boolean };
      const androidEnabled = options.applyAndroid ?? configRecord.android !== false;
      const iosEnabled = options.applyIos ?? configRecord.ios !== false;
      const bothDisabled = !androidEnabled && !iosEnabled;
      if (bothDisabled) {
        return { ok: true, message: 'Android and iOS are both disabled: nothing was written.', writtenFiles: [], warnings: [] };
      }
      const directories: string[] = [];
      if (options.applyAndroid) directories.push(...NATIVE_SPLASH_ANDROID_DIRS);
      if (options.applyIos) directories.push('ios/Runner/Assets.xcassets');
      if (options.applyIos) directories.push('ios/Runner/Base.lproj');
      backupPath = this.createBackup(
        options.projectRoot,
        ['ios/Runner/Base.lproj/LaunchScreen.storyboard'],
        directories,
        'splash'
      );
      this.ensureBackupIgnored(options.projectRoot);
      const result = await new NativeSplashWriter().write(options);
      const note = result.warnings.length ? ` ${result.warnings.join(' ')}` : '';
      return {
        ok: true,
        message: `Wrote ${result.writtenFiles.length} native splash files.${note}`,
        writtenFiles: result.writtenFiles,
        warnings: result.warnings,
        backupPath
      };
    } catch (error) {
      if (backupPath) this.restoreBackup(options.projectRoot, backupPath);
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        writtenFiles: [],
        warnings: [],
        backupPath
      };
    }
  }

  public configureFlutterNativeSplash(options: NativeSplashConfigOptions): { ok: boolean; message: string } {
    try {
      const pubspecPath = path.join(options.projectRoot, 'pubspec.yaml');
      if (!fs.existsSync(pubspecPath)) return { ok: false, message: 'pubspec.yaml not found' };
      let content = fs.readFileSync(pubspecPath, 'utf8');
      const color = options.backgroundColorHex || '#FFFFFF';
      const configBlock = [
        'flutter_native_splash:',
        `  color: "${color}"`,
        `  image: "${options.imagePath}"`,
        ...(options.backgroundImagePath ? [`  background_image: "${options.backgroundImagePath}"`] : []),
        '  android_12:',
        `    image: "${options.imagePath}"`,
        `    icon_background_color: "${color}"`,
        '  web: false',
        `  fullscreen: ${options.fullscreen === true}`
      ].join('\n');
      content = this.replaceTopLevelBlock(content, 'flutter_native_splash', configBlock);
      this.writePubspecSafely(pubspecPath, content);
      return { ok: true, message: 'Updated pubspec.yaml with flutter_native_splash configuration.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * The studio owns the foreground image, background image, base color and fullscreen
   * toggle, so their config values always reflect what was just rendered. Every other
   * key passes through untouched, giving the user full control of the rest.
   */
  private mergeManagedSplashConfig(
    config: SplashConfig,
    managed: {
      imagePath: string;
      backgroundColorHex: string;
      fullscreen?: boolean;
      backgroundImagePath?: string;
      android12ImagePath?: string;
      darkImagePath?: string;
      darkBackgroundImagePath?: string;
      darkAndroid12ImagePath?: string;
    }
  ): SplashConfig {
    const merged: SplashConfig = { ...config };
    merged.image = managed.imagePath;
    if (managed.backgroundImagePath) merged.background_image = managed.backgroundImagePath;
    else delete merged.background_image;
    // Dark artwork: only written when the studio baked a dark master, so an
    // untouched dark mode keeps flutter_native_splash's light fallback.
    if (managed.darkImagePath) merged.image_dark = managed.darkImagePath;
    if (managed.darkBackgroundImagePath) merged.background_image_dark = managed.darkBackgroundImagePath;
    else delete merged.background_image_dark;
    // Only set the base color when no background image takes over that layer.
    if (!managed.backgroundImagePath) merged.color = managed.backgroundColorHex;
    else delete merged.color;
    merged.fullscreen = managed.fullscreen === true;
    merged.android_12 = {
      ...(merged.android_12 || {}),
      // Android 12+ has its own baked master (1152 / 960 px) so its scale never
      // affects the Legacy / iOS artwork, and vice versa.
      image: managed.android12ImagePath || merged.android_12?.image || managed.imagePath,
      // Android 12+ uses the window color for its background. Prefer an explicit
      // android_12.color, then the studio color, so the layer never diverges from
      // android_12.icon_background_color.
      color: merged.android_12?.color || managed.backgroundColorHex,
      icon_background_color: merged.android_12?.icon_background_color || managed.backgroundColorHex
    };
    if (managed.darkAndroid12ImagePath) {
      merged.android_12.image_dark = managed.darkAndroid12ImagePath;
    }
    // Dark mode has no package default that matches the chosen color: Android falls
    // back to black. Mirror the light color into the dark keys unless the user set them.
    if (!managed.backgroundImagePath && merged.color) {
      if (!merged.color_dark) merged.color_dark = merged.color;
      if (!merged.android_12.color_dark) merged.android_12.color_dark = merged.android_12.color;
      if (!merged.android_12.icon_background_color_dark) {
        merged.android_12.icon_background_color_dark = merged.android_12.icon_background_color;
      }
    }
    return merged;
  }

  /**
   * The minimal splash config written when the user never opened the advanced
   * options panel. Mirrors configureFlutterNativeSplash but as a SplashConfig so
   * the standalone-file reconciliation sees the same shape.
   */
  private buildDefaultSplashConfig(managed: {
    imagePath: string;
    backgroundColorHex: string;
    fullscreen?: boolean;
    backgroundImagePath?: string;
    android12ImagePath?: string;
    darkImagePath?: string;
    darkBackgroundImagePath?: string;
    darkAndroid12ImagePath?: string;
  }): SplashConfig {
    return this.mergeManagedSplashConfig({ web: false }, managed);
  }

  public prepareSplashStudio(options: SplashStudioApplyOptions): IconStudioApplyResult {
    const writtenFiles: string[] = [];
    let backupPath: string | undefined;
    try {
      if (!fs.existsSync(path.join(options.projectRoot, 'pubspec.yaml'))) {
        return { ok: false, message: 'pubspec.yaml not found', writtenFiles };
      }
      IconSplashStudioService.assertPngSize(options.imageBase64, 1024);
      if (options.android12ImageBase64) {
        IconSplashStudioService.assertPngSize(options.android12ImageBase64, options.android12ImageSize || 1152);
      }
      if (options.backgroundImageBase64) {
        IconSplashStudioService.assertPngSize(options.backgroundImageBase64, 1024);
      }
      if (options.darkImageBase64) {
        IconSplashStudioService.assertPngSize(options.darkImageBase64, 1024);
      }
      if (options.darkAndroid12ImageBase64) {
        IconSplashStudioService.assertPngSize(options.darkAndroid12ImageBase64, options.darkAndroid12ImageSize || 1152);
      }
      if (options.darkBackgroundImageBase64) {
        IconSplashStudioService.assertPngSize(options.darkBackgroundImageBase64, 1024);
      }
      backupPath = this.createBackup(
        options.projectRoot,
        [
          'pubspec.yaml',
          'pubspec.lock',
          '.gitignore',
          `${PACKAGE_ASSET_DIR}/splash.png`,
          `${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`,
          `${PACKAGE_ASSET_DIR}/splash_android12.png`,
          `${PACKAGE_ASSET_DIR}/splash_background.png`,
          `${PACKAGE_ASSET_DIR}/splash_dark.png`,
          `${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`,
          `${PACKAGE_ASSET_DIR}/splash_dark_android12.png`,
          `${PACKAGE_ASSET_DIR}/splash_background_dark.png`,
          'flutter_native_splash.yaml',
          'ios/Runner/Base.lproj/LaunchScreen.storyboard',
          'ios/Runner/Info.plist'
        ],
        [
          'android/app/src/main/res',
          'ios/Runner/Assets.xcassets'
        ],
        'splash'
      );
      this.ensureBackupIgnored(options.projectRoot);
      const reuse = options.reuseProjectImages !== false;
      const requested = options.reusePaths || {};
      const existingArtwork = reuse
        ? this.reuseExistingPath(options.projectRoot, requested.artwork, `${PACKAGE_ASSET_DIR}/splash.png`)
        : undefined;
      const existingBackground = reuse
        ? this.reuseExistingPath(options.projectRoot, requested.background, `${PACKAGE_ASSET_DIR}/splash_background.png`)
        : undefined;
      if (!existingArtwork) {
        IconSplashStudioService.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash.png`,
          options.imageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash.png`);
        // The per-platform masters the config references. The Legacy / iOS bake is
        // the same 1024 px square as the shared master; the Android 12+ bake is
        // its own square authored at the platform's dp size.
        IconSplashStudioService.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`,
          options.imageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`);
        if (options.android12ImageBase64) {
          IconSplashStudioService.writeBase64File(
            options.projectRoot,
            `${PACKAGE_ASSET_DIR}/splash_android12.png`,
            options.android12ImageBase64
          );
          writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_android12.png`);
        }
      }
      if (options.backgroundImageBase64 && !existingBackground) {
        IconSplashStudioService.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_background.png`,
          options.backgroundImageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_background.png`);
      }
      // Dark masters are written only when the studio baked them.
      if (options.darkImageBase64) {
        IconSplashStudioService.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`,
          options.darkImageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`);
        if (options.darkAndroid12ImageBase64) {
          IconSplashStudioService.writeBase64File(
            options.projectRoot,
            `${PACKAGE_ASSET_DIR}/splash_dark_android12.png`,
            options.darkAndroid12ImageBase64
          );
          writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_dark_android12.png`);
        }
      }
      if (options.darkBackgroundImageBase64) {
        IconSplashStudioService.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_background_dark.png`,
          options.darkBackgroundImageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_background_dark.png`);
      }
      const imagePath = existingArtwork || (options.android12ImageBase64
        ? `${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`
        : `${PACKAGE_ASSET_DIR}/splash.png`);
      const android12ImagePath = options.android12ImageBase64
        ? `${PACKAGE_ASSET_DIR}/splash_android12.png`
        : undefined;
      const backgroundImagePath = options.backgroundImageBase64
        ? (existingBackground || `${PACKAGE_ASSET_DIR}/splash_background.png`)
        : undefined;
      const darkImagePath = options.darkImageBase64
        ? `${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`
        : undefined;
      const darkAndroid12ImagePath = options.darkImageBase64 && options.darkAndroid12ImageBase64
        ? `${PACKAGE_ASSET_DIR}/splash_dark_android12.png`
        : undefined;
      const darkBackgroundImagePath = options.darkBackgroundImageBase64
        ? `${PACKAGE_ASSET_DIR}/splash_background_dark.png`
        : undefined;
      const mergedConfig = options.config
        ? this.mergeManagedSplashConfig(options.config, {
            imagePath,
            backgroundColorHex: options.backgroundColorHex,
            fullscreen: options.fullscreen,
            backgroundImagePath,
            android12ImagePath,
            darkImagePath,
            darkBackgroundImagePath,
            darkAndroid12ImagePath
          })
        : this.buildDefaultSplashConfig({
            imagePath,
            backgroundColorHex: options.backgroundColorHex,
            fullscreen: options.fullscreen,
            backgroundImagePath,
            android12ImagePath,
            darkImagePath,
            darkBackgroundImagePath,
            darkAndroid12ImagePath
          });
      const target: ConfigTarget = options.configTarget === 'file' ? 'file' : 'pubspec';
      const configResult = this.configureSplashConfig(
        options.projectRoot,
        mergedConfig,
        target,
        options.replaceConflictingBlock === true
      );
      if (!configResult.ok) {
        if (configResult.conflict) {
          if (backupPath) this.restoreBackup(options.projectRoot, backupPath);
          return {
            ok: false,
            message: configResult.message,
            conflict: configResult.conflict,
            backupPath,
            writtenFiles: []
          };
        }
        throw new Error(configResult.message);
      }
      writtenFiles.push(target === 'file' ? 'flutter_native_splash.yaml' : 'pubspec.yaml');
      this.pruneBackups(options.projectRoot, 5);
      return {
        ok: true,
        message: 'Prepared flutter_native_splash assets and configuration.',
        backupPath,
        writtenFiles
      };
    } catch (error) {
      if (backupPath) this.restoreBackup(options.projectRoot, backupPath);
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        error: error instanceof Error ? error.message : String(error),
        writtenFiles,
        backupPath
      };
    }
  }

  /**
   * Insert or replace a top-level YAML mapping block (`key:` and its indented
   * body) while leaving every other top-level key untouched.
   *
   * Implemented as a line scan rather than a regex: a lazy `[\s\S]*?` lookahead
   * such as `(?=^\S|\s*$)` matches zero characters right after `key:`, so the
   * old regex replaced only the bare key line and orphaned the old body,
   * producing a "Duplicate mapping key" error in the resulting pubspec.yaml.
   */
  /**
   * True when `content` has a top-level `<key>:` mapping line. Used to detect a
   * pubspec block that would shadow (or be shadowed by) a standalone config file.
   */
  private hasTopLevelBlock(content: string, key: string): boolean {
    // `\\r?` keeps CRLF (Windows-authored) pubspecs detectable: the line ends in \r
    // before the \n, which `$` alone does not match. A single-line flow mapping
    // (`key: {…}`) is a top-level block too, even though it has no indented body.
    const pattern = new RegExp(`^${key}:[ \\t]*(?:#.*)?\\r?$|^${key}:[ \\t]*\\{.*\\}[ \\t]*\\r?$`, 'm');
    return pattern.test(content);
  }

  /**
   * Every top-level `key:` start line, in order. A hand-edited or merged pubspec
   * can carry the same key twice, and YAML then rejects the file with a
   * "Duplicate mapping key" error, so the callers below operate on all of them.
   */
  private topLevelBlockStarts(lines: string[], key: string): number[] {
    // A CRLF pubspec still carries its trailing \r on every line, and a flow mapping
    // is a top-level block with no indented body.
    const startPattern = new RegExp(`^${key}:[ \\t]*(?:#.*)?\\r?$|^${key}:[ \\t]*\\{.*\\}[ \\t]*\\r?$`);
    const starts: number[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      if (startPattern.test(lines[index])) starts.push(index);
    }
    return starts;
  }

  /** The exclusive end of the block beginning at `start` (next top-level line). */
  private blockEnd(lines: string[], start: number): number {
    let end = start + 1;
    while (end < lines.length && (lines[end].trim() === '' || /^[ \t]/.test(lines[end]))) {
      end += 1;
    }
    return end;
  }

  /**
   * Removes a top-level `key:` mapping block (the key line and its indented body,
   * leaving one blank separator line) and returns the remaining text unchanged for
   * every other key. Used to resolve a pubspec block that would shadow a
   * standalone config file, after the caller has taken a backup.
   */
  private removeTopLevelBlock(content: string, key: string): string {
    const crlf = content.includes('\r\n');
    const lines = (crlf ? content.replace(/\r\n/g, '\n') : content).split('\n');
    // Remove every occurrence so a duplicated block cannot survive as a YAML
    // "Duplicate mapping key" error. Iterate from the bottom so earlier indices
    // stay valid as lines are spliced out.
    const starts = this.topLevelBlockStarts(lines, key);
    if (!starts.length) return content;
    for (let index = starts.length - 1; index >= 0; index -= 1) {
      const start = starts[index];
      let end = this.blockEnd(lines, start);
      let endTrimmed = end;
      while (endTrimmed > start + 1 && lines[endTrimmed - 1].trim() === '') endTrimmed -= 1;
      if (end === endTrimmed && end < lines.length && lines[end].trim() === '') end += 1;
      lines.splice(start, end - start);
    }
    const stripped = `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
    return crlf ? stripped.replace(/\n/g, '\r\n') : stripped;
  }

  /**
   * Removes the conflicting config so the requested destination can be written.
   * Only the `removable-block` clash is auto-fixable: a standalone yaml that would
   * shadow a requested pubspec block is left for the user to move by hand.
   */
  public removeConflictingBlock(projectRoot: string, conflict: ConfigConflict): { ok: boolean; message: string } {
    try {
      if (conflict.kind !== 'removable-block' || conflict.sourceFile !== 'pubspec.yaml') {
        return { ok: false, message: `Cannot remove the ${conflict.packageName} block automatically.` };
      }
      const pubspecPath = path.join(projectRoot, 'pubspec.yaml');
      if (!fs.existsSync(pubspecPath)) return { ok: false, message: 'pubspec.yaml not found' };
      const content = fs.readFileSync(pubspecPath, 'utf8');
      if (!this.hasTopLevelBlock(content, conflict.packageName)) {
        return { ok: true, message: `No ${conflict.packageName} block was present in pubspec.yaml.` };
      }
      this.writePubspecSafely(pubspecPath, this.removeTopLevelBlock(content, conflict.packageName));
      return { ok: true, message: `Removed the ${conflict.packageName} block from pubspec.yaml.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Writes (or replaces) a top-level config block in a standalone yaml file,
   * creating the file when it does not exist yet.
   */
  private writeStandaloneConfigFile(projectRoot: string, relativePath: string, block: string): void {
    const destination = path.join(projectRoot, relativePath);
    const existing = fs.existsSync(destination) ? fs.readFileSync(destination, 'utf8') : '';
    const key = block.split(':', 1)[0];
    const updated = existing.trim()
      ? this.replaceTopLevelBlock(existing, key, block)
      : `${block}\n`;
    fs.writeFileSync(destination, updated, 'utf8');
  }

  private replaceTopLevelBlock(content: string, key: string, block: string): string {
    // Work in LF and restore the file's own line endings on the way out, so a
    // Windows pubspec keeps its CRLF instead of being silently rewritten.
    const crlf = content.includes('\r\n');
    const source = crlf ? content.replace(/\r\n/g, '\n') : content;
    const lines = source.split('\n');
    const starts = this.topLevelBlockStarts(lines, key);

    if (!starts.length) {
      const appended = `${source.trimEnd()}\n\n${block}\n`;
      return crlf ? appended.replace(/\n/g, '\r\n') : appended;
    }

    // Collect every block's line range in one pass, then rebuild the file with the
    // first range swapped for the new block and all later duplicates dropped. A
    // duplicated top-level key is invalid YAML ("Duplicate mapping key"), so every
    // occurrence must go, not just the one that happens to be found first.
    const ranges: Array<{ start: number; end: number }> = [];
    for (const start of starts) {
      const end = this.blockEnd(lines, start);
      let endTrimmed = end;
      while (endTrimmed > start + 1 && lines[endTrimmed - 1].trim() === '') endTrimmed -= 1;
      const dropTrailingBlank = end === endTrimmed && end < lines.length && lines[end].trim() === '';
      ranges.push({ start, end: dropTrailingBlank ? end + 1 : endTrimmed });
    }

    const replacement = block.split('\n').concat(['']);
    const output: string[] = [];
    let cursor = 0;
    ranges.forEach((range, index) => {
      output.push(...lines.slice(cursor, range.start));
      if (index === 0) output.push(...replacement);
      cursor = range.end;
    });
    output.push(...lines.slice(cursor));
    const rebuilt = output.join('\n');
    return crlf ? rebuilt.replace(/\n/g, '\r\n') : rebuilt;
  }

  /**
   * Restore the newest backup, or the newest one taken for a given asset.
   *
   * Deleting the icon must put back the icon's files, not whichever splash run
   * happened to be the last thing generated, so the caller passes the asset it
   * is deleting.
   */
  public restoreLatestBackup(
    projectRoot: string,
    asset?: 'icon' | 'splash'
  ): { ok: boolean; message: string; backupPath?: string } {
    const latest = this.latestBackupFor(projectRoot, asset);
    if (!latest) {
      return {
        ok: false,
        message: asset
          ? `No App Icon Studio backup is available for the ${asset}.`
          : 'No App Icon Studio backup is available.'
      };
    }
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(latest, 'manifest.json'), 'utf8')) as BackupManifest;
      this.restoreManifest(projectRoot, latest, manifest);
      return { ok: true, message: `Restored generated assets from ${path.basename(latest)}.`, backupPath: latest };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error), backupPath: latest };
    }
  }

  public restoreBackup(projectRoot: string, backupPath: string): { ok: boolean; message: string } {
    const backupRoot = path.resolve(projectRoot, '.air-flutter', 'backups', 'icons');
    const resolved = path.resolve(backupPath);
    if (!resolved.startsWith(`${backupRoot}${path.sep}`)) {
      return { ok: false, message: 'Backup path is outside this project.' };
    }
    const backups = this.listBackups(projectRoot);
    if (!backups.includes(resolved)) return { ok: false, message: 'Backup does not exist.' };
    const latestName = path.basename(resolved);
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(resolved, 'manifest.json'), 'utf8')) as BackupManifest;
      this.restoreManifest(projectRoot, resolved, manifest);
      return { ok: true, message: `Restored generated assets from ${latestName}.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  private restoreManifest(projectRoot: string, backupPath: string, manifest: BackupManifest): void {
    for (const entry of manifest.directories || []) {
      const safe = IconSplashStudioService.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      fs.rmSync(destination, { recursive: true, force: true });
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(path.join(backupPath, 'directories', ...safe.split('/')), destination, { recursive: true });
      }
    }
    for (const entry of manifest.entries) {
      const safe = IconSplashStudioService.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(path.join(backupPath, 'files', ...safe.split('/')), destination);
      } else if (fs.existsSync(destination) && !fs.statSync(destination).isDirectory()) {
        // `existed:false` only means "no file here before"; a directory that was
        // already there must never be wiped by a rollback that did not create it.
        fs.rmSync(destination, { force: true });
      }
    }
  }

  private writePubspecSafely(pubspecPath: string, content: string): void {
    backupBeforeWriteSync(pubspecPath);
    fs.writeFileSync(pubspecPath, content, 'utf8');
  }

  private createBackup(
    projectRoot: string,
    relativePaths: string[],
    directoryPaths: string[] = [],
    asset?: 'icon' | 'splash'
  ): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupRoot = path.join(projectRoot, '.air-flutter', 'backups', 'icons');
    let backupPath = path.join(backupRoot, stamp);
    let suffix = 1;
    while (fs.existsSync(backupPath)) {
      backupPath = path.join(backupRoot, `${stamp}-${suffix++}`);
    }
    const entries: BackupManifestEntry[] = [];
    const directories: BackupManifestEntry[] = [];
    for (const rawPath of relativePaths) {
      const relativePath = IconSplashStudioService.normalizeRelativePath(rawPath);
      const source = path.join(projectRoot, ...relativePath.split('/'));
      const existed = fs.existsSync(source) && fs.statSync(source).isFile();
      entries.push({ relativePath, existed });
      if (existed) {
        const destination = path.join(backupPath, 'files', ...relativePath.split('/'));
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(source, destination);
      }
    }
    for (const rawPath of directoryPaths) {
      const relativePath = IconSplashStudioService.normalizeRelativePath(rawPath);
      const source = path.join(projectRoot, ...relativePath.split('/'));
      const existed = fs.existsSync(source) && fs.statSync(source).isDirectory();
      directories.push({ relativePath, existed });
      if (existed) {
        const destination = path.join(backupPath, 'directories', ...relativePath.split('/'));
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(source, destination, { recursive: true });
      }
    }
    fs.mkdirSync(backupPath, { recursive: true });
    const manifest: BackupManifest = { createdAt: new Date().toISOString(), entries, directories, asset };
    fs.writeFileSync(path.join(backupPath, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return backupPath;
  }

  private ensureBackupIgnored(projectRoot: string): void {
    const gitignorePath = path.join(projectRoot, '.gitignore');
    const rule = '.air-flutter/backups/';
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const lines = content.split(/\r?\n/).map(line => line.trim());
    if (!lines.includes(rule)) {
      fs.writeFileSync(gitignorePath, `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`, 'utf8');
    }
  }

  private listBackups(projectRoot: string): string[] {
    const root = path.join(projectRoot, '.air-flutter', 'backups', 'icons');
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root)
      .map(name => path.join(root, name))
      .filter(candidate => fs.statSync(candidate).isDirectory() && fs.existsSync(path.join(candidate, 'manifest.json')))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  }

  /** Newest backup overall, or newest for one asset when `asset` is given. */
  private latestBackupFor(projectRoot: string, asset?: 'icon' | 'splash'): string | undefined {
    const backups = this.listBackups(projectRoot);
    if (!asset) return backups[0];
    for (const candidate of backups) {
      try {
        const manifest = JSON.parse(
          fs.readFileSync(path.join(candidate, 'manifest.json'), 'utf8')
        ) as BackupManifest;
        // Backups taken before this field existed carry no asset; they are the
        // best guess for whichever asset is asked for.
        if (!manifest.asset || manifest.asset === asset) return candidate;
      } catch {
        continue;
      }
    }
    return undefined;
  }

  private pruneBackups(projectRoot: string, keep: number): void {
    for (const backup of this.listBackups(projectRoot).slice(keep)) {
      fs.rmSync(backup, { recursive: true, force: true });
    }
  }
}
