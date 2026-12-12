/**
 * Icon & splash studio project discovery - reading the pubspec, resolving the configured
 * icon and splash paths, and the small file and path helpers the service leans on.
 *
 * Extracted verbatim from ./index.ts. IconSplashStudioService extends this class, so every
 * method keeps its name, its signature and its place in the public surface.
 */

import * as fs from 'fs';
import * as path from 'path';
import { load as loadYaml } from 'js-yaml';
import { DENSITIES } from './constants';
import type {
  LauncherIconsConfig,
  SplashConfig,
  AndroidDensity,
  DiscoveredProjectAssets,
  DiscoveredProjectIcon,
  DiscoveredProjectSplash,
  IconDensityData
} from './types';

export abstract class IconSplashStudioBase {
  protected static stripBase64Header(data: string): Buffer {
    const cleaned = data.replace(/^data:image\/\w+;base64,/, '');
    const png = Buffer.from(cleaned, 'base64');
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (png.length < 24 || !png.subarray(0, 8).equals(signature)) {
      throw new Error('Generated image payload is not a valid PNG.');
    }
    return png;
  }

  protected static assertPngSize(data: string, expectedWidth: number, expectedHeight = expectedWidth): void {
    const png = IconSplashStudioBase.stripBase64Header(data);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== expectedWidth || height !== expectedHeight) {
      throw new Error(`Generated PNG is ${width}×${height}; expected ${expectedWidth}×${expectedHeight}.`);
    }
  }

  protected static normalizeRelativePath(relativePath: string): string {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.split('/').includes('..')) {
      throw new Error(`Unsafe generated path: ${relativePath}`);
    }
    return normalized;
  }

  protected static writeBase64File(projectRoot: string, relativePath: string, data: string): void {
    const safePath = IconSplashStudioBase.normalizeRelativePath(relativePath);
    const destination = path.join(projectRoot, ...safePath.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, IconSplashStudioBase.stripBase64Header(data));
  }

  protected static writeTextFile(projectRoot: string, relativePath: string, content: string): void {
    const safePath = IconSplashStudioBase.normalizeRelativePath(relativePath);
    const destination = path.join(projectRoot, ...safePath.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content, 'utf8');
  }

  protected static androidIconPath(density: AndroidDensity, filename: string): string {
    return `android/app/src/main/res/mipmap-${density}/${filename}`;
  }

  protected static adaptiveXml(backgroundResource: string, includeMonochrome: boolean): string {
    const monochrome = includeMonochrome
      ? '\n    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />'
      : '';
    return `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="${backgroundResource}" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />${monochrome}\n</adaptive-icon>\n`;
  }

  protected static assertDensitySet(icons: IconDensityData[], label: string): void {
    const received = icons.map(icon => icon.density);
    const missing = DENSITIES.filter(density => !received.includes(density));
    const duplicates = received.filter((density, index) => received.indexOf(density) !== index);
    if (missing.length || duplicates.length || icons.length !== DENSITIES.length) {
      throw new Error(`${label} must contain exactly one PNG for every Android density.`);
    }
  }

  /**
   * Single source of truth for the platform targets a project can actually
   * generate into. The UI gates its platform checkboxes on this and the apply
   * guards re-use it, so a project can never be offered a target the native
   * writer would then reject (the two used to test different paths, which is
   * what produced the late "no iOS Runner target" failure).
   */
  public getPlatformTargets(projectRoot: string): { android: boolean; ios: boolean } {
    return {
      android: fs.existsSync(path.join(projectRoot, 'android', 'app', 'src', 'main')),
      ios: fs.existsSync(path.join(projectRoot, 'ios', 'Runner'))
    };
  }

  public getProjectInfo(projectRoot: string): {
    appName: string;
    latestBackupPath?: string;
    hasAndroidTarget: boolean;
    hasIosTarget: boolean;
  } {
    let appName = path.basename(projectRoot);
    const pubspecPath = path.join(projectRoot, 'pubspec.yaml');
    if (fs.existsSync(pubspecPath)) {
      const match = fs.readFileSync(pubspecPath, 'utf8').match(/^name:\s*([\w-]+)/m);
      if (match?.[1]) appName = match[1];
    }
    const backups = this.listBackups(projectRoot);
    const targets = this.getPlatformTargets(projectRoot);
    return {
      appName,
      latestBackupPath: backups[0],
      hasAndroidTarget: targets.android,
      hasIosTarget: targets.ios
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

  protected readYamlFile(file: string): Record<string, unknown> {
    if (!fs.existsSync(file)) return {};
    try {
      return this.asRecord(loadYaml(fs.readFileSync(file, 'utf8')));
    } catch {
      return {};
    }
  }

  protected asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {};
  }

  protected configuredPath(config: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      const value = config[key];
      if (typeof value === 'string' && value.trim()) return value.trim().replace(/\\/g, '/');
    }
    return undefined;
  }

  protected resolveProjectFile(projectRoot: string, relativePath?: string): string | undefined {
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
  protected reuseExistingPath(projectRoot: string, configuredPath: string | undefined, studioMasterPath: string): string | undefined {
    if (!configuredPath) return undefined;
    const normalized = configuredPath.replace(/\\/g, '/');
    if (normalized === studioMasterPath) return undefined;
    const resolved = this.resolveProjectFile(projectRoot, normalized);
    return resolved ? normalized : undefined;
  }

  protected imageDataUrl(file: string): string | undefined {
    const mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[path.extname(file).toLowerCase()]
      ?? 'image/png';
    try {
      return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
    } catch {
      return undefined;
    }
  }

  protected isMeaningfulNativeSplash(file: string): boolean {
    try {
      const header = fs.readFileSync(file).subarray(0, 24);
      const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
      if (header.length < 24 || !header.subarray(0, 8).equals(pngSignature)) return true;
      return header.readUInt32BE(16) > 1 && header.readUInt32BE(20) > 1;
    } catch {
      return false;
    }
  }

  protected normalizeHexColor(value: unknown, fallback = '#FFFFFF'): string {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())
      ? value.trim().toUpperCase()
      : fallback;
  }

  protected projectRelativePath(projectRoot: string, file: string): string {
    return path.relative(projectRoot, file).replace(/\\/g, '/');
  }

  protected discoverProjectIcon(projectRoot: string, config: Record<string, unknown>): DiscoveredProjectIcon | undefined {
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

  protected discoverProjectSplash(projectRoot: string, config: Record<string, unknown>): DiscoveredProjectSplash | undefined {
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

  protected listBackups(projectRoot: string): string[] {
    const root = path.join(projectRoot, '.air-flutter', 'backups', 'icons');
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root)
      .map(name => path.join(root, name))
      .filter(candidate => fs.statSync(candidate).isDirectory() && fs.existsSync(path.join(candidate, 'manifest.json')))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  }
}
