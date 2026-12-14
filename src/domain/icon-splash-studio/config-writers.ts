/**
 * Icon & splash studio config writers - the launcher_icons and flutter_native_splash blocks,
 * the standalone config files, and the top-level pubspec block surgery they share.
 *
 * Extracted verbatim from ./index.ts. IconSplashStudioService extends this class, so every
 * method keeps its name, its signature and its place in the public surface.
 */

import * as fs from 'fs';
import * as path from 'path';
import { backupBeforeWriteSync } from '../../infra/fs-backup';

import type {
  Android12Config,
  ConfigConflict,
  ConfigTarget,
  LauncherIconsConfig,
  LauncherIconsConfigOptions,
  NativeSplashConfigOptions,
  SplashConfig
} from './types';
import { IconSplashStudioState } from './state';

export abstract class IconSplashStudioConfig extends IconSplashStudioState {
  /**
   * Serializes the flutter_launcher_icons block. Only defined keys are written, so
   * untouched options never clutter the pubspec. Booleans are written explicitly.
   */
  protected serializeLauncherIconsConfig(config: LauncherIconsConfig): string[] {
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
        // Guarantee the platform flags the package needs to generate at all. The
        // panel leaves `android`/`ios` blank unless the user typed a value, and an
        // absent flag makes `dart run flutter_launcher_icons` skip that platform
        // silently. Assert each flag to this run's intent so a blank field can
        // never disable a platform the user chose (or claim one they did not).
        if (merged.android === undefined) merged.android = options.android !== false;
        if (merged.ios === undefined) merged.ios = options.ios !== false;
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
          `  image_path_android: "${androidPath}"`,
          `  image_path_ios: "${iosPath}"`,
          '  remove_alpha_ios: true',
          '  min_sdk_android: 21',
          `  adaptive_icon_background: "${bg}"`,
          `  adaptive_icon_foreground: "${foregroundPath}"`,
          '  adaptive_icon_foreground_inset: 0',
          ...(options.adaptiveMonochromePath
            ? [`  adaptive_icon_monochrome: "${options.adaptiveMonochromePath}"`]
            : [])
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
  protected serializeSplashConfig(config: SplashConfig): string[] {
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
  protected mergeManagedSplashConfig(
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
    // A dark background image the user typed stays: the studio only owns this key
    // when it actually baked a dark background, and clearing it here silently
    // dropped a value that never had another home.
    else if (!merged.background_image_dark) delete merged.background_image_dark;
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
    // back to black. Mirror the dark color into the dark keys unless the user set them,
    // falling back to the light color only when no dark color was chosen at all.
    if (!managed.backgroundImagePath && merged.color) {
      if (!merged.color_dark) merged.color_dark = merged.color;
      const darkColor = merged.color_dark;
      if (!merged.android_12.color_dark) merged.android_12.color_dark = darkColor;
      if (!merged.android_12.icon_background_color_dark) {
        merged.android_12.icon_background_color_dark = darkColor;
      }
    }
    return merged;
  }

  /**
   * The minimal splash config written when the user never opened the advanced
   * options panel. Mirrors configureFlutterNativeSplash but as a SplashConfig so
   * the standalone-file reconciliation sees the same shape.
   */
  protected buildDefaultSplashConfig(managed: {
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
  protected hasTopLevelBlock(content: string, key: string): boolean {
    const pattern = new RegExp(`^${key}:[ \\t]*(?:#.*)?$`, 'm');
    return pattern.test(content);
  }

  /**
   * Every top-level `key:` start line, in order. A hand-edited or merged pubspec
   * can carry the same key twice, and YAML then rejects the file with a
   * "Duplicate mapping key" error, so the callers below operate on all of them.
   */
  protected topLevelBlockStarts(lines: string[], key: string): number[] {
    const startPattern = new RegExp(`^${key}:[ \\t]*(?:#.*)?$`);
    const starts: number[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      if (startPattern.test(lines[index])) starts.push(index);
    }
    return starts;
  }

  /** The exclusive end of the block beginning at `start` (next top-level line). */
  protected blockEnd(lines: string[], start: number): number {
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
  protected removeTopLevelBlock(content: string, key: string): string {
    const lines = content.split('\n');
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
    return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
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
  protected writeStandaloneConfigFile(projectRoot: string, relativePath: string, block: string): void {
    const destination = path.join(projectRoot, relativePath);
    const existing = fs.existsSync(destination) ? fs.readFileSync(destination, 'utf8') : '';
    const key = block.split(':', 1)[0];
    const updated = existing.trim()
      ? this.replaceTopLevelBlock(existing, key, block)
      : `${block}\n`;
    fs.writeFileSync(destination, updated, 'utf8');
  }

  protected replaceTopLevelBlock(content: string, key: string, block: string): string {
    const lines = content.split('\n');
    const starts = this.topLevelBlockStarts(lines, key);

    if (!starts.length) return `${content.trimEnd()}\n\n${block}\n`;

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
    return output.join('\n');
  }

  protected writePubspecSafely(pubspecPath: string, content: string): void {
    backupBeforeWriteSync(pubspecPath);
    fs.writeFileSync(pubspecPath, content, 'utf8');
  }
}
