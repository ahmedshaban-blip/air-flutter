import * as fs from 'fs';
import * as path from 'path';
import type { AndroidDensity, SplashConfig } from './index';
import { writeNativeIosSplash } from './native-splash-ios';
import { decodePng, densitySize, encodePng, resize, solidPng } from './native-splash-raster';

/**
 * Native (no-package) splash writer — Android half.
 *
 * The package path hands a config to `flutter_native_splash` and lets it generate.
 * This writer produces the platform files itself, so a project that does not want
 * the dependency still gets a real native splash: classic drawables, night
 * variants, the Android 12+ window attributes and the launch background.
 *
 * It never touches pubspec.yaml and never runs a CLI. The iOS half lives in
 * `native-splash-ios.ts` and is reached through `writeIos` below.
 */

export interface NativeSplashDensityImage {
  density: AndroidDensity;
  base64Png: string;
}

export interface NativeSplashIosImage {
  scale: '1x' | '2x' | '3x';
  base64Png: string;
}

export interface NativeSplashOptions {
  projectRoot: string;
  /** Platform switches. Default to the config's own `android` / `ios` keys. */
  applyAndroid?: boolean;
  applyIos?: boolean;
  /** 1024 px legacy/iOS master, the same payload package mode receives. */
  imageBase64?: string;
  android12ImageBase64?: string;
  android12ImageSize?: number;
  darkImageBase64?: string;
  darkAndroid12ImageBase64?: string;
  darkAndroid12ImageSize?: number;
  backgroundColorHex?: string;
  backgroundColorDarkHex?: string;
  fullscreen?: boolean;
  backgroundImageBase64?: string;
  darkBackgroundImageBase64?: string;
  /** The merged studio config: the same object package mode serialises. */
  config?: SplashConfig;
  /** Optional pre-baked per-density sets; when absent the writer derives them. */
  androidSplash?: NativeSplashDensityImage[];
  androidSplashDark?: NativeSplashDensityImage[];
  android12Splash?: NativeSplashDensityImage[];
  android12SplashDark?: NativeSplashDensityImage[];
}

export interface NativeSplashResult {
  writtenFiles: string[];
  /** Paths the iOS writer deleted (stale dark/branding artwork). */
  removedFiles: string[];
  /** Non-fatal notes to show next to the success message. */
  warnings: string[];
}

export const DENSITY_ORDER: AndroidDensity[] = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

/** Classic launch drawable width per density (the Android screen-width buckets). */
export const NATIVE_SPLASH_SIZES: Record<AndroidDensity, number> = {
  mdpi: 480, hdpi: 720, xhdpi: 960, xxhdpi: 1440, xxxhdpi: 1920
};

/** Android 12+ splash icon canvas per density: 288dp, the canvas that carries the 2/3 mask. */
export const NATIVE_ANDROID12_SIZES: Record<AndroidDensity, number> = {
  mdpi: 288, hdpi: 432, xhdpi: 576, xxhdpi: 864, xxxhdpi: 1152
};

/** Directories the native writer owns, used by the caller to snapshot before writing. */
export const NATIVE_SPLASH_ANDROID_DIRS = ['android/app/src/main/res'];

const RES = 'android/app/src/main/res';
const STAGE_DIR = '.air-flutter/native-splash';
const DENSITY_SCALE: Record<AndroidDensity, number> = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const SPLASH_ASSET_DIR = 'assets/air_flutter_splash';

export class NativeSplashWriter {
  public async write(options: NativeSplashOptions): Promise<NativeSplashResult> {
    const writtenFiles: string[] = [];
    const removedFiles: string[] = [];
    const warnings: string[] = [];
    const config = (options.config || {}) as SplashConfig;
    const applyAndroid = options.applyAndroid ?? config.android !== false;
    const applyIos = options.applyIos ?? config.ios !== false;
    if (applyAndroid) this.writeAndroid(options, config, writtenFiles);
    if (applyIos) await this.writeIos(options, config, writtenFiles, removedFiles, warnings);
    // Both platforms disabled is a legal run: it reports success and writes nothing.
    if (!applyAndroid && !applyIos) warnings.push('Android and iOS are both disabled: nothing was written.');
    return { writtenFiles, removedFiles, warnings };
  }

  private writeAndroid(options: NativeSplashOptions, config: SplashConfig, writtenFiles: string[]): void {
    const root = options.projectRoot;
    const light = normalizeHex(options.backgroundColorHex || config.color || '', '#FFFFFF');
    const darkColor = normalizeHex(options.backgroundColorDarkHex || config.color_dark || light, light);
    const gravity = config.android_gravity || 'center';
    const minSdk = Number(config.android_min_sdk ?? 16);
    const legacyV21 = Number.isFinite(minSdk) && minSdk < 21;
    const v31Styles = !(Number.isFinite(minSdk) && minSdk >= 31);
    const fullscreen = options.fullscreen ?? config.fullscreen === true;
    const hasDark = Boolean(
      options.darkImageBase64 || options.darkAndroid12ImageBase64 || options.darkBackgroundImageBase64 || config.color_dark
    );
    const master = options.imageBase64 ? decodePng(stripBase64(options.imageBase64)) : undefined;
    const darkMaster = options.darkImageBase64 ? decodePng(stripBase64(options.darkImageBase64)) : undefined;
    const android12Master = options.android12ImageBase64 ? decodePng(stripBase64(options.android12ImageBase64)) : undefined;
    const darkAndroid12Master = options.darkAndroid12ImageBase64
      ? decodePng(stripBase64(options.darkAndroid12ImageBase64))
      : undefined;

    // Backgrounds: a byte copy of the background image, or a 1x1 PNG of the colour.
    const lightBackground = options.backgroundImageBase64
      ? stripBase64(options.backgroundImageBase64)
      : solidPng(light);
    const darkBackground = options.darkBackgroundImageBase64
      ? stripBase64(options.darkBackgroundImageBase64)
      : solidPng(darkColor);
    this.put(root, `${RES}/drawable/background.png`, lightBackground, writtenFiles, true);
    if (legacyV21) this.put(root, `${RES}/drawable-v21/background.png`, lightBackground, writtenFiles, true);
    if (hasDark) {
      this.put(root, `${RES}/drawable-night/background.png`, darkBackground, writtenFiles, true);
      if (legacyV21) this.put(root, `${RES}/drawable-night-v21/background.png`, darkBackground, writtenFiles, true);
    }

    // Branding: a second image under every density plus a third layer-list item.
    const brandingPath = config.branding;
    const brandingSource = brandingPath ? this.readPng(root, brandingPath) : undefined;
    if (brandingSource) {
      for (const density of DENSITY_ORDER) {
        const size = densitySize(brandingSource.width, brandingSource.height, DENSITY_SCALE[density]);
        this.put(root, `${RES}/drawable-${density}/branding.png`, encodePng(resize(brandingSource, size.width, size.height)), writtenFiles, true);
      }
      const darkBrandingPath = config.branding_dark;
      const darkBrandingSource = (darkBrandingPath ? this.readPng(root, darkBrandingPath) : undefined) || brandingSource;
      for (const density of DENSITY_ORDER) {
        const size = densitySize(darkBrandingSource.width, darkBrandingSource.height, DENSITY_SCALE[density]);
        this.put(root, `${RES}/drawable-night-${density}/branding.png`, encodePng(resize(darkBrandingSource, size.width, size.height)), writtenFiles, true);
      }
    }
    const brandingLayer = brandingSource
      ? { gravity: brandingGravity(config.branding_mode), padding: brandingPadding(config as unknown as Record<string, unknown>) }
      : undefined;
    const android12BrandingPath = (config as Record<string, unknown>).android_12
      ? (((config as Record<string, unknown>).android_12 as Record<string, unknown>).branding as string | undefined)
      : undefined;
    const android12Branding = android12BrandingPath ? this.readPng(root, android12BrandingPath) : undefined;
    if (android12Branding) {
      for (const density of DENSITY_ORDER) {
        const size = densitySize(android12Branding.width, android12Branding.height, DENSITY_SCALE[density]);
        this.put(root, `${RES}/drawable-${density}-v31/android12branding.png`, encodePng(resize(android12Branding, size.width, size.height)), writtenFiles, true);
      }
    }

    this.put(root, `${RES}/drawable/launch_background.xml`, launchBackgroundXml(gravity, brandingLayer), writtenFiles);
    if (legacyV21) this.put(root, `${RES}/drawable-v21/launch_background.xml`, launchBackgroundXml(gravity, brandingLayer), writtenFiles);
    if (hasDark) {
      this.put(root, `${RES}/drawable-night/launch_background.xml`, launchBackgroundXml(gravity, brandingLayer), writtenFiles);
      if (legacyV21) {
        this.put(root, `${RES}/drawable-night-v21/launch_background.xml`, launchBackgroundXml(gravity, brandingLayer), writtenFiles);
      }
    }

    // Splash artwork: trunc(source * density / 4) per axis, never squared.
    if (master) {
      for (const density of DENSITY_ORDER) {
        const size = densitySize(master.width, master.height, DENSITY_SCALE[density]);
        this.put(root, `${RES}/drawable-${density}/splash.png`, encodePng(resize(master, size.width, size.height)), writtenFiles, true);
      }
      if (hasDark) {
        const source = darkMaster || master;
        for (const density of DENSITY_ORDER) {
          const size = densitySize(source.width, source.height, DENSITY_SCALE[density]);
          this.put(root, `${RES}/drawable-night-${density}/splash.png`, encodePng(resize(source, size.width, size.height)), writtenFiles, true);
        }
      }
    }

    if (android12Master) {
      for (const density of DENSITY_ORDER) {
        const size = densitySize(android12Master.width, android12Master.height, DENSITY_SCALE[density]);
        this.put(root, `${RES}/drawable-${density}-v31/android12splash.png`, encodePng(fitToMaskCircle(android12Master, size.width, size.height)), writtenFiles, true);
      }
      if (hasDark) {
        const source = darkAndroid12Master || android12Master;
        for (const density of DENSITY_ORDER) {
          const size = densitySize(source.width, source.height, DENSITY_SCALE[density]);
          this.put(root, `${RES}/drawable-night-${density}-v31/android12splash.png`, encodePng(fitToMaskCircle(source, size.width, size.height)), writtenFiles, true);
        }
      }
    }

    // Styles: below 31 the v31 attributes live in values-v31; at 31+ they must be in
    // values/styles.xml, and the v31 file must not exist at all.
    const lightStyles = upsertLaunchTheme(this.read(root, `${RES}/values/styles.xml`), '@drawable/launch_background', false, fullscreen, v31Styles ? undefined : {
      color: light,
      hasAndroid12: Boolean(android12Master),
      iconBackgroundColor: this.android12IconColor(config, light)
    });
    this.put(root, `${RES}/values/styles.xml`, lightStyles, writtenFiles);
    if (hasDark) {
      const nightStyles = upsertLaunchTheme(this.read(root, `${RES}/values-night/styles.xml`), '@drawable/launch_background', true, fullscreen, v31Styles ? undefined : {
        color: darkColor,
        hasAndroid12: Boolean(android12Master),
        iconBackgroundColor: this.android12IconColor(config, darkColor)
      });
      this.put(root, `${RES}/values-night/styles.xml`, nightStyles, writtenFiles);
    }
    if (v31Styles) {
      this.put(root, `${RES}/values-v31/styles.xml`, v31StylesXml(light, Boolean(android12Master), this.android12IconColor(config, light), false, Boolean(android12Branding)), writtenFiles);
      if (hasDark) {
        this.put(root, `${RES}/values-night-v31/styles.xml`, v31StylesXml(darkColor, Boolean(android12Master), this.android12IconColor(config, darkColor), true, Boolean(android12Branding)), writtenFiles);
      }
    } else {
      // A stale v31 file would win over the styles we just wrote.
      for (const stale of ['values-v31/styles.xml', 'values-night-v31/styles.xml']) {
        const target = path.join(root, ...`${RES}/${stale}`.split('/'));
        if (fs.existsSync(target)) {
          fs.rmSync(target);
          writtenFiles.push(`${RES}/${stale}`);
        }
      }
    }
  }

  private android12IconColor(config: SplashConfig, fallback: string): string | undefined {
    const block = (config as Record<string, unknown>).android_12 as Record<string, unknown> | undefined;
    const value = typeof block?.icon_background_color === 'string' ? block.icon_background_color : undefined;
    return value ? normalizeHex(value, fallback) : undefined;
  }
  /**
   * iOS half. The module is written against the studio's own SplashConfig, so the
   * native run resolves the same config the package run would serialise: the
   * masters are staged first, then the config points at them.
   */
  private async writeIos(
    options: NativeSplashOptions,
    config: SplashConfig,
    writtenFiles: string[],
    removedFiles: string[],
    warnings: string[]
  ): Promise<void> {
    const resolved: SplashConfig = {
      ...config,
      ios: true,
      color: normalizeHex(options.backgroundColorHex || config.color || '', '#FFFFFF')
    };
    if (options.backgroundColorDarkHex || config.color_dark) {
      resolved.color_dark = normalizeHex(options.backgroundColorDarkHex || config.color_dark || '', resolved.color as string);
    }
    const staged: string[] = [];
    const stage = (filename: string, base64?: string): string | undefined => {
      if (!base64) return undefined;
      const relativePath = `${STAGE_DIR}/${filename}`;
      this.put(options.projectRoot, relativePath, stripBase64(base64), [], true);
      staged.push(relativePath);
      return relativePath;
    };
    const image = stage('splash.png', options.imageBase64);
    if (image) resolved.image = image;
    const darkImage = stage('splash_dark.png', options.darkImageBase64);
    if (darkImage) resolved.image_dark = darkImage;
    const background = stage('splash_background.png', options.backgroundImageBase64);
    if (background) resolved.background_image = background;
    const darkBackground = stage('splash_background_dark.png', options.darkBackgroundImageBase64);
    if (darkBackground) resolved.background_image_dark = darkBackground;
    try {
      const result = await writeNativeIosSplash(options.projectRoot, resolved);
      writtenFiles.push(...result.writtenFiles);
      removedFiles.push(...result.removedFiles);
      warnings.push(...result.warnings);
    } finally {
      for (const relativePath of staged) {
        const target = path.join(options.projectRoot, ...relativePath.split('/'));
        if (fs.existsSync(target)) fs.rmSync(target);
      }
    }
  }

  private readPng(root: string, relativePath: string): ReturnType<typeof decodePng> | undefined {
    const target = path.isAbsolute(relativePath) ? relativePath : path.join(root, ...safeRelative(relativePath).split('/'));
    if (!fs.existsSync(target)) return undefined;
    try {
      return decodePng(fs.readFileSync(target));
    } catch {
      return undefined;
    }
  }

  private read(root: string, relativePath: string): string {
    const target = path.join(root, ...safeRelative(relativePath).split('/'));
    return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  }

  private put(
    root: string,
    relativePath: string,
    content: string | Buffer,
    writtenFiles: string[],
    binary = false
  ): void {
    const safe = safeRelative(relativePath);
    const destination = path.join(root, ...safe.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    if (binary) fs.writeFileSync(destination, content as Buffer);
    else fs.writeFileSync(destination, content as string, 'utf8');
    if (writtenFiles.length || writtenFiles !== undefined) writtenFiles.push(safe);
  }
}

/** The launch layer-list: the background bitmap, then the splash bitmap. */
export function launchBackgroundXml(
  gravity = 'center',
  branding?: { gravity: string; padding: number }
): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <item>',
    '        <bitmap android:gravity="fill" android:src="@drawable/background" />',
    '    </item>',
    '    <item>',
    `        <bitmap android:gravity="${gravity}" android:src="@drawable/splash" />`,
    '    </item>',
    ...(branding
      ? [
          `    <item android:gravity="${branding.gravity}"${branding.padding ? ` android:bottom="${branding.padding}dp"` : ''}>`,
          '        <bitmap android:gravity="fill" android:src="@drawable/branding" />',
          '    </item>'
        ]
      : []),
    '</layer-list>',
    ''
  ].join('\n');
}

/** `branding_mode` to Android layer-list gravity. */
export function brandingGravity(mode: string | undefined): string {
  if (mode === 'bottomRight') return 'bottom|right';
  if (mode === 'bottomLeft') return 'bottom|left';
  return 'bottom';
}

/** `branding_bottom_padding` (dp), with the Android override when present. */
export function brandingPadding(config: Record<string, unknown>): number {
  const value = config.branding_bottom_padding_android ?? config.branding_bottom_padding;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '0'));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/** Android 12+ launch theme. */
export function v31StylesXml(
  color: string,
  hasAndroid12Icon: boolean,
  iconBackgroundColor: string | undefined,
  night: boolean,
  hasBranding = false
): string {
  const icon = hasAndroid12Icon ? 'android12splash' : 'splash';
  const parent = `@android:style/Theme.${night ? 'Black' : 'Light'}.NoTitleBar`;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    `    <style name="LaunchTheme" parent="${parent}">`,
    `        <item name="android:windowSplashScreenBackground">${color}</item>`,
    `        <item name="android:windowSplashScreenAnimatedIcon">@drawable/${icon}</item>`,
    ...(iconBackgroundColor
      ? [`        <item name="android:windowSplashScreenIconBackgroundColor">${iconBackgroundColor}</item>`]
      : []),
    ...(hasBranding ? ['        <item name="android:windowSplashScreenBrandingImage">@drawable/android12branding</item>'] : []),
    '    </style>',
    `    <style name="NormalTheme" parent="${parent}">`,
    '        <item name="android:windowBackground">?android:colorBackground</item>',
    '    </style>',
    '</resources>',
    ''
  ].join('\n');
}

export interface LaunchThemeExtras {
  color: string;
  hasAndroid12: boolean;
  iconBackgroundColor?: string;
}

/**
 * Merges the launch theme into an existing styles.xml. `v31` items are folded in
 * only when the project's minSdk is 31 or higher, where the package stops writing
 * values-v31 and puts those attributes here instead.
 */
export function upsertLaunchTheme(
  existing: string,
  drawableRef: string,
  night: boolean,
  fullscreen: boolean,
  v31?: LaunchThemeExtras
): string {
  const parent = `@android:style/Theme.${night ? 'Black' : 'Light'}.NoTitleBar`;
  const items = [
    `        <item name="android:windowBackground">${drawableRef}</item>`,
    '        <item name="android:forceDarkAllowed">false</item>',
    `        <item name="android:windowFullscreen">${fullscreen ? 'true' : 'false'}</item>`,
    `        <item name="android:windowDrawsSystemBarBackgrounds">${fullscreen ? 'true' : 'false'}</item>`,
    '        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>',
    ...(v31
      ? [
          `        <item name="android:windowSplashScreenBackground">${v31.color}</item>`,
          `        <item name="android:windowSplashScreenAnimatedIcon">@drawable/${v31.hasAndroid12 ? 'android12splash' : 'splash'}</item>`,
          ...(v31.iconBackgroundColor
            ? [`        <item name="android:windowSplashScreenIconBackgroundColor">${v31.iconBackgroundColor}</item>`]
            : []),
        ]
      : [])
  ];
  if (!existing.trim()) {
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      `    <style name="LaunchTheme" parent="${parent}">`,
      ...items,
      '    </style>',
      `    <style name="NormalTheme" parent="${parent}">`,
      '        <item name="android:windowBackground">?android:colorBackground</item>',
      '    </style>',
      '</resources>',
      ''
    ].join('\n');
  }
  const block = /<style\s+name="LaunchTheme"[^>]*>([\s\S]*?)<\/style>/;
  const match = existing.match(block);
  if (!match) {
    return existing.replace(
      '</resources>',
      `    <style name="LaunchTheme" parent="${parent}">\n${items.join('\n')}\n    </style>\n</resources>`
    );
  }
  let inner = match[1];
  // Replace the attributes the writer owns, keep everything else the project had.
  const owned = [
    'android:windowBackground',
    'android:forceDarkAllowed',
    'android:windowFullscreen',
    'android:windowDrawsSystemBarBackgrounds',
    'android:windowLayoutInDisplayCutoutMode',
    'android:windowSplashScreenBackground',
    'android:windowSplashScreenAnimatedIcon',
    'android:windowSplashScreenIconBackgroundColor',
  ];
  for (const name of owned) {
    inner = inner.replace(new RegExp(`\\s*<item\\s+name="${name}">[\\s\\S]*?</item>`, 'g'), '');
  }
  const merged = `${inner.replace(/\s*$/, '')}\n${items.join('\n')}\n    `;
  return existing.replace(match[0], match[0].replace(match[1], merged));
}

/** Merges one colour into an existing colors.xml, keeping every other colour. */
export function upsertColor(existing: string, name: string, hex: string): string {
  const entry = `    <color name="${name}">${hex}</color>`;
  if (!existing.trim()) {
    return ['<?xml version="1.0" encoding="utf-8"?>', '<resources>', entry, '</resources>', ''].join('\n');
  }
  const pattern = new RegExp(`<color\\s+name="${name}">[\\s\\S]*?</color>`);
  if (pattern.test(existing)) return existing.replace(pattern, entry.trim());
  return existing.replace('</resources>', `${entry}\n</resources>`);
}

function safeRelative(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.split('/').includes('..')) {
    throw new Error(`Unsafe generated path: ${relativePath}`);
  }
  return normalized;
}

function stripBase64(data: string): Buffer {
  const comma = data.indexOf(',');
  return Buffer.from(comma >= 0 ? data.slice(comma + 1) : data, 'base64');
}

/**
 * Android 12 masks the splash icon to a circle that is 2/3 of the asset, so the
 * artwork is scaled into that circle on a transparent square canvas. A master the
 * studio already baked to the safe zone lands even further inside, which is safe.
 */
export function fitToMaskCircle(source: ReturnType<typeof decodePng>, width: number, height: number) {
  const canvas = new Uint8Array(width * height * 4);
  // A square of side d fits a circle of radius R when d <= R * sqrt(2); the Android 12
  // circle is S/3, so the largest square that stays inside is S * 0.471.
  const inner = Math.max(1, Math.floor(Math.min(width, height) * 0.471));
  const artwork = resize(source, inner, inner);
  const offsetX = Math.round((width - inner) / 2);
  const offsetY = Math.round((height - inner) / 2);
  for (let y = 0; y < inner; y += 1) {
    for (let x = 0; x < inner; x += 1) {
      const from = (y * inner + x) * 4;
      const to = ((y + offsetY) * width + (x + offsetX)) * 4;
      canvas[to] = artwork.rgba[from];
      canvas[to + 1] = artwork.rgba[from + 1];
      canvas[to + 2] = artwork.rgba[from + 2];
      canvas[to + 3] = artwork.rgba[from + 3];
    }
  }
  return { width, height, rgba: canvas };
}

function normalizeHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
