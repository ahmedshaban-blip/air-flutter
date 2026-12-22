import * as fs from 'fs';
import * as path from 'path';
import type { AndroidDensity, SplashConfig } from './index';
import { writeNativeIosSplash } from './native-splash-ios';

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
  applyAndroid: boolean;
  applyIos: boolean;
  backgroundColorHex: string;
  backgroundColorDarkHex?: string;
  /** Light-mode splash artwork per Android density. Omit to use the master in drawable-nodpi. */
  androidSplash?: NativeSplashDensityImage[];
  androidSplashDark?: NativeSplashDensityImage[];
  /** Android 12+ icon per density; must already be composed with the 2/3 circle safe zone. */
  android12Splash?: NativeSplashDensityImage[];
  android12SplashDark?: NativeSplashDensityImage[];
  masterSplashBase64?: string;
  masterSplashDarkBase64?: string;
  masterAndroid12Base64?: string;
  masterAndroid12DarkBase64?: string;
  /** iOS launch artwork; consumed by native-splash-ios.ts. */
  iosSplash?: NativeSplashIosImage[];
  iosSplashDark?: NativeSplashIosImage[];
  iosSplashLogicalSize?: number;
  /** Splash config the run came from, so native and package modes cannot drift. */
  config?: SplashConfig;
}

export interface NativeSplashResult {
  writtenFiles: string[];
  /** Paths the iOS writer deleted (stale dark/branding artwork). */
  removedFiles: string[];
  /** Non-fatal notes to show next to the success message. */
  warnings: string[];
}

const DENSITY_ORDER: AndroidDensity[] = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];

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
const SPLASH_ASSET_DIR = 'assets/air_flutter_splash';

export class NativeSplashWriter {
  public async write(options: NativeSplashOptions): Promise<NativeSplashResult> {
    const writtenFiles: string[] = [];
    const removedFiles: string[] = [];
    const warnings: string[] = [];
    const light = normalizeHex(options.backgroundColorHex, '#FFFFFF');
    const dark = options.backgroundColorDarkHex ? normalizeHex(options.backgroundColorDarkHex, light) : light;
    if (options.applyAndroid) this.writeAndroid(options, light, dark, writtenFiles);
    if (options.applyIos) {
      await this.writeIos(options, light, dark, writtenFiles, removedFiles, warnings);
    }
    if (!writtenFiles.length && !warnings.length) {
      throw new Error('Nothing to generate: choose Android, iOS, or both.');
    }
    return { writtenFiles, removedFiles, warnings };
  }

  private writeAndroid(
    options: NativeSplashOptions,
    light: string,
    dark: string,
    writtenFiles: string[]
  ): void {
    const root = options.projectRoot;
    const res = path.join(root, ...RES.split('/'));
    // Classic launch artwork: per density when the panel baked them, otherwise one
    // density-independent master that Android scales at draw time.
    this.writeDensitySet(root, 'drawable', 'splash.png', options.androidSplash, options.masterSplashBase64, NATIVE_SPLASH_SIZES, writtenFiles);
    this.writeDensitySet(root, 'drawable-night', 'splash.png', options.androidSplashDark, options.masterSplashDarkBase64, NATIVE_SPLASH_SIZES, writtenFiles);
    this.writeDensitySet(root, 'drawable', 'android12splash.png', options.android12Splash, options.masterAndroid12Base64, NATIVE_ANDROID12_SIZES, writtenFiles);
    this.writeDensitySet(root, 'drawable-night', 'android12splash.png', options.android12SplashDark, options.masterAndroid12DarkBase64, NATIVE_ANDROID12_SIZES, writtenFiles);

    this.put(root, `${RES}/drawable/launch_background.xml`, launchBackgroundXml(), writtenFiles);
    this.put(root, `${RES}/drawable-night/launch_background.xml`, launchBackgroundXml(), writtenFiles);

    this.put(root, `${RES}/values/colors.xml`, upsertColor(this.read(res, 'values/colors.xml'), 'splash_background', light), writtenFiles);
    this.put(root, `${RES}/values-night/colors.xml`, upsertColor(this.read(res, 'values-night/colors.xml'), 'splash_background', dark), writtenFiles);

    this.put(root, `${RES}/values/styles.xml`, upsertLaunchTheme(this.read(res, 'values/styles.xml'), '@drawable/launch_background', false), writtenFiles);
    this.put(root, `${RES}/values-night/styles.xml`, upsertLaunchTheme(this.read(res, 'values-night/styles.xml'), '@drawable/launch_background', true), writtenFiles);

    const hasAndroid12 = Boolean(options.android12Splash?.length || options.masterAndroid12Base64);
    this.put(root, `${RES}/values-v31/styles.xml`, v31Styles(hasAndroid12, false), writtenFiles);
    this.put(root, `${RES}/values-night-v31/styles.xml`, v31Styles(hasAndroid12, true), writtenFiles);
  }

  private writeDensitySet(
    root: string,
    bucket: 'drawable' | 'drawable-night',
    filename: string,
    images: NativeSplashDensityImage[] | undefined,
    master: string | undefined,
    sizes: Record<AndroidDensity, number>,
    writtenFiles: string[]
  ): void {
    if (images?.length) {
      assertDensitySet(images, `${bucket}/${filename}`);
      for (const image of images) {
        assertPngSize(image.base64Png, sizes[image.density], sizes[image.density], `${bucket}/${filename} (${image.density})`);
        this.put(root, `${RES}/${bucket}-${image.density}/${filename}`, stripBase64(image.base64Png), writtenFiles, true);
      }
      return;
    }
    if (!master) return;
    // No per-density artwork: one nodpi master keeps the file count honest and lets
    // Android scale it, instead of writing the same bytes into five buckets.
    this.put(root, `${RES}/${bucket}-nodpi/${filename}`, stripBase64(master), writtenFiles, true);
  }

  /**
   * iOS half. The module is written against the studio's own SplashConfig, so the
   * native run resolves the same config the package run would serialise: the
   * studio's masters are written first, then the config points at them.
   */
  private async writeIos(
    options: NativeSplashOptions,
    light: string,
    dark: string,
    writtenFiles: string[],
    removedFiles: string[],
    warnings: string[]
  ): Promise<void> {
    const config: SplashConfig = {
      ...(options.config || {}),
      ios: true,
      color: light,
      ...(options.backgroundColorDarkHex ? { color_dark: dark } : {})
    };
    const masterPath = this.writeIosMaster(options, 'splash.png', options.masterSplashBase64);
    if (masterPath) config.image = masterPath;
    const darkMasterPath = this.writeIosMaster(options, 'splash_dark.png', options.masterSplashDarkBase64);
    if (darkMasterPath) config.image_dark = darkMasterPath;
    if (!config.image) {
      throw new Error('No splash artwork for iOS: the run needs an approved splash image.');
    }
    const result = await writeNativeIosSplash(options.projectRoot, config);
    writtenFiles.push(...result.writtenFiles);
    removedFiles.push(...result.removedFiles);
    warnings.push(...result.warnings);
  }

  /** Writes one master the iOS config can point at, and returns its project-relative path. */
  private writeIosMaster(options: NativeSplashOptions, filename: string, base64Png?: string): string | undefined {
    if (!base64Png) return undefined;
    const relativePath = `${SPLASH_ASSET_DIR}/${filename}`;
    this.put(options.projectRoot, relativePath, stripBase64(base64Png), [], true);
    return relativePath;
  }

  private read(res: string, relative: string): string {
    const target = path.join(res, ...relative.split('/'));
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
    writtenFiles.push(safe);
  }
}

/** The classic launch layer-list: background colour plus a centred bitmap. */
export function launchBackgroundXml(): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <item android:drawable="@color/splash_background" />',
    '    <item>',
    '        <bitmap android:gravity="center" android:src="@drawable/splash" />',
    '    </item>',
    '</layer-list>',
    ''
  ].join('\n');
}

/**
 * Android 12+ launch theme. `windowSplashScreenAnimatedIcon` points at the
 * dedicated android12splash drawable so the mask-safe artwork is used instead of
 * the full-bleed classic image.
 */
export function v31Styles(hasAndroid12Icon: boolean, night: boolean): string {
  const icon = hasAndroid12Icon ? 'android12splash' : 'splash';
  const parent = `@android:style/Theme.${night ? 'Black' : 'Light'}.NoTitleBar`;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    `    <style name="LaunchTheme" parent="${parent}">`,
    '        <item name="android:windowSplashScreenBackground">@color/splash_background</item>',
    `        <item name="android:windowSplashScreenAnimatedIcon">@drawable/${icon}</item>`,
    '        <item name="android:windowSplashScreenIconBackgroundColor">@color/splash_background</item>',
    '        <item name="android:postSplashScreenTheme">@style/NormalTheme</item>',
    '    </style>',
    `    <style name="NormalTheme" parent="${parent}">`,
    '        <item name="android:windowBackground">?android:colorBackground</item>',
    '    </style>',
    '</resources>',
    ''
  ].join('\n');
}

/** Merges the launch windowBackground into an existing styles.xml instead of replacing the file. */
export function upsertLaunchTheme(existing: string, drawableRef: string, night: boolean): string {
  const parent = `@android:style/Theme.${night ? 'Black' : 'Light'}.NoTitleBar`;
  const item = `        <item name="android:windowBackground">${drawableRef}</item>`;
  if (!existing.trim()) {
    return [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      `    <style name="LaunchTheme" parent="${parent}">`,
      item,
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
    return existing.replace('</resources>', `    <style name="LaunchTheme" parent="${parent}">\n${item}\n    </style>\n</resources>`);
  }
  const inner = match[1];
  const withItem = /<item\s+name="android:windowBackground">[\s\S]*?<\/item>/.test(inner)
    ? inner.replace(/<item\s+name="android:windowBackground">[\s\S]*?<\/item>/, item.trim())
    : `${inner.replace(/\s*$/, '')}\n${item}\n    `;
  return existing.replace(match[0], match[0].replace(inner, withItem));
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

function assertPngSize(data: string, width: number, height: number, label: string): void {
  const png = stripBase64(data);
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47) {
    throw new Error(`${label}: not a PNG.`);
  }
  const actualWidth = png.readUInt32BE(16);
  const actualHeight = png.readUInt32BE(20);
  if (actualWidth !== width || actualHeight !== height) {
    throw new Error(`${label}: generated PNG is ${actualWidth}×${actualHeight}; expected ${width}×${height}.`);
  }
}

function assertDensitySet(images: NativeSplashDensityImage[], label: string): void {
  const seen = new Set<string>();
  for (const image of images) {
    if (!DENSITY_ORDER.includes(image.density)) throw new Error(`${label}: unknown density ${image.density}.`);
    if (seen.has(image.density)) throw new Error(`${label}: duplicate ${image.density}.`);
    seen.add(image.density);
  }
  for (const density of DENSITY_ORDER) {
    if (!seen.has(density)) throw new Error(`${label}: missing ${density}.`);
  }
}

function normalizeHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}
