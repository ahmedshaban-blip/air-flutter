import * as fs from 'fs';
import * as path from 'path';
import { load as loadYaml } from 'js-yaml';
import { backupBeforeWriteSync } from '../../infra/fs-backup';
export * from './types';
import type {
  AndroidDensity,
  IconDensityData,
  NativeIconPayload,
  LauncherIconsConfigOptions,
  NativeSplashConfigOptions,
  LauncherIconsConfig,
  Android12Config,
  SplashConfig,
  IconStudioApplyOptions,
  IconStudioApplyResult,
  SplashStudioApplyOptions,
  ConfigTarget,
  ConfigConflict,
  IconAssetRecord,
  SplashAssetRecord,
  IconSplashState,
  DiscoveredProjectIcon,
  DiscoveredProjectSplash,
  DiscoveredProjectAssets
} from './types';
import { DENSITIES, PACKAGE_ASSET_DIR, STATE_DIR, STATE_FILE, STATE_IMAGE_DIR, IOS_ICON_SLOTS } from './constants';
interface BackupManifestEntry {
  relativePath: string;
  existed: boolean;
}
interface BackupManifest {
  createdAt: string;
  entries: BackupManifestEntry[];
  directories?: BackupManifestEntry[];
}
/** Project-relative paths of existing images the studio will reuse instead of duplicating. */
interface ReusableIconPaths {
  androidLegacy?: string;
  androidForeground?: string;
  androidBackground?: string;
  androidMonochrome?: string;
  ios?: string;
}
import { IconSplashStudioBase } from './discovery';
import { IconSplashStudioState } from './state';
import { IconSplashStudioConfig } from './config-writers';

export class IconSplashStudioService extends IconSplashStudioConfig {
  /** Verifies a browser-converted payload before the studio accepts it as a source. */
  public validateConvertedIcon(data: string): { ok: true; width: number; height: number } {
    IconSplashStudioBase.assertPngSize(data, 1024);
    return { ok: true, width: 1024, height: 1024 };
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
    IconSplashStudioBase.writeTextFile(projectRoot, relativePath, content);
  }

  public applyIconStudio(options: IconStudioApplyOptions): IconStudioApplyResult {
    const writtenFiles: string[] = [];
    let backupPath: string | undefined;
    try {
      if (!fs.existsSync(path.join(options.projectRoot, 'pubspec.yaml'))) {
        return { ok: false, message: 'pubspec.yaml not found', writtenFiles };
      }
      if (!options.applyAndroid && !options.applyIos) {
        return { ok: false, message: 'Select Android, iOS, or both.', writtenFiles };
      }
      const targets = this.getPlatformTargets(options.projectRoot);
      if (options.applyAndroid && !targets.android) {
        return { ok: false, message: 'The selected project does not contain an Android app (android/app/src/main is missing).', writtenFiles };
      }
      if (options.applyIos && !targets.ios) {
        return { ok: false, message: 'The selected project does not contain an iOS Runner target (ios/Runner is missing).', writtenFiles };
      }

      const targetFiles = this.collectIconTargetFiles(options);
      backupPath = this.createBackup(options.projectRoot, targetFiles);
      this.ensureBackupIgnored(options.projectRoot);

      if (options.mode === 'native') {
        if (options.applyAndroid) this.writeNativeAndroid(options, writtenFiles);
        if (options.applyIos) this.writeNativeIos(options, writtenFiles);
      } else {
        const reuse = options.reuseProjectImages !== false
          ? this.resolveReusableIconPaths(options)
          : {};
        this.writePackageIconAssets(options, writtenFiles, reuse);
        const configResult = this.configureFlutterLauncherIcons({
          projectRoot: options.projectRoot,
          imagePath: `${PACKAGE_ASSET_DIR}/android_legacy.png`,
          android: options.applyAndroid,
          ios: options.applyIos,
          androidImagePath: reuse.androidLegacy || `${PACKAGE_ASSET_DIR}/android_legacy.png`,
          iosImagePath: reuse.ios || `${PACKAGE_ASSET_DIR}/ios_icon.png`,
          adaptiveForegroundPath: reuse.androidForeground || `${PACKAGE_ASSET_DIR}/android_foreground.png`,
          adaptiveIconBackground: reuse.androidBackground
            || (options.androidBackgroundMasterBase64
              ? `${PACKAGE_ASSET_DIR}/android_background.png`
              : options.backgroundColorHex),
          adaptiveBackgroundPath: reuse.androidBackground || `${PACKAGE_ASSET_DIR}/android_background.png`,
          adaptiveBackgroundIsRaster: Boolean(reuse.androidBackground || options.androidBackgroundMasterBase64),
          adaptiveMonochromePath: reuse.androidMonochrome || `${PACKAGE_ASSET_DIR}/android_monochrome.png`,
          backgroundColorHex: options.backgroundColorHex,
          config: options.launcherIconsConfig,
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
      targets.add(options.configTarget === 'file' ? 'flutter_launcher_icons.yaml' : 'pubspec.yaml');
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
        targets.add(IconSplashStudioBase.androidIconPath(density, 'ic_launcher.png'));
        targets.add(IconSplashStudioBase.androidIconPath(density, 'ic_launcher_round.png'));
        targets.add(IconSplashStudioBase.androidIconPath(density, 'ic_launcher_foreground.png'));
        if (options.adaptiveBackgroundIcons?.length) {
          targets.add(IconSplashStudioBase.androidIconPath(density, 'ic_launcher_background.png'));
        }
        targets.add(IconSplashStudioBase.androidIconPath(density, 'ic_launcher_monochrome.png'));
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
    return [...targets];
  }

  private writeNativeAndroid(options: IconStudioApplyOptions, writtenFiles: string[]): void {
    if (!options.legacyIcons?.length || !options.adaptiveForegroundIcons?.length) {
      throw new Error('Android icon exports are incomplete. Re-open the preview and try again.');
    }
    IconSplashStudioBase.assertDensitySet(options.legacyIcons, 'Legacy icons');
    IconSplashStudioBase.assertDensitySet(options.adaptiveForegroundIcons, 'Adaptive foreground icons');
    if (options.adaptiveBackgroundIcons?.length) {
      IconSplashStudioBase.assertDensitySet(options.adaptiveBackgroundIcons, 'Adaptive background icons');
    }
    if (options.adaptiveMonochromeIcons?.length) {
      IconSplashStudioBase.assertDensitySet(options.adaptiveMonochromeIcons, 'Adaptive monochrome icons');
    }
    const legacySizes: Record<AndroidDensity, number> = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
    const adaptiveSizes: Record<AndroidDensity, number> = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
    for (const icon of options.legacyIcons) {
      IconSplashStudioBase.assertPngSize(icon.base64Png, legacySizes[icon.density]);
      for (const filename of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const relativePath = IconSplashStudioBase.androidIconPath(icon.density, filename);
        IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
        writtenFiles.push(relativePath);
      }
    }
    for (const icon of options.adaptiveForegroundIcons) {
      IconSplashStudioBase.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioBase.androidIconPath(icon.density, 'ic_launcher_foreground.png');
      IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    for (const icon of options.adaptiveBackgroundIcons || []) {
      IconSplashStudioBase.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioBase.androidIconPath(icon.density, 'ic_launcher_background.png');
      IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    const monochromeIcons = options.adaptiveMonochromeIcons || options.adaptiveForegroundIcons;
    for (const icon of monochromeIcons) {
      IconSplashStudioBase.assertPngSize(icon.base64Png, adaptiveSizes[icon.density]);
      const relativePath = IconSplashStudioBase.androidIconPath(icon.density, 'ic_launcher_monochrome.png');
      IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
      writtenFiles.push(relativePath);
    }
    const backgroundResource = options.adaptiveBackgroundIcons?.length
      ? '@mipmap/ic_launcher_background'
      : '@color/ic_launcher_background';
    if (!options.adaptiveBackgroundIcons?.length) {
      this.updateAndroidBackgroundColor(options.projectRoot, options.backgroundColorHex);
      writtenFiles.push('android/app/src/main/res/values/colors.xml');
    }

    const xml = IconSplashStudioBase.adaptiveXml(backgroundResource, false);
    for (const filename of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const relativePath = `android/app/src/main/res/mipmap-anydpi-v26/${filename}`;
      IconSplashStudioBase.writeTextFile(options.projectRoot, relativePath, xml);
      writtenFiles.push(relativePath);
    }
    const themedXml = IconSplashStudioBase.adaptiveXml(backgroundResource, true);
    for (const filename of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const relativePath = `android/app/src/main/res/mipmap-anydpi-v33/${filename}`;
      IconSplashStudioBase.writeTextFile(options.projectRoot, relativePath, themedXml);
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
      IconSplashStudioBase.assertPngSize(icon.base64Png, Math.round(logicalSize * scale));
      const relativePath = `${iconDir}/${icon.filename}`;
      IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, icon.base64Png);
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
    IconSplashStudioBase.writeTextFile(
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
      if (options.androidLegacyMasterBase64) IconSplashStudioBase.assertPngSize(options.androidLegacyMasterBase64, 1024);
      if (options.androidForegroundMasterBase64) IconSplashStudioBase.assertPngSize(options.androidForegroundMasterBase64, 1024);
      if (options.androidBackgroundMasterBase64) {
        IconSplashStudioBase.assertPngSize(options.androidBackgroundMasterBase64, 1024);
      }
      if (options.androidMonochromeMasterBase64) {
        IconSplashStudioBase.assertPngSize(options.androidMonochromeMasterBase64, 1024);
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
        IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, data);
        writtenFiles.push(relativePath);
      }
    }
    if (options.applyIos) {
      if (!reuse.ios && !options.iosMasterBase64) throw new Error('iOS package asset is incomplete.');
      if (options.iosMasterBase64) IconSplashStudioBase.assertPngSize(options.iosMasterBase64, 1024);
      if (options.iosMasterBase64 && !reuse.ios) {
        const relativePath = `${PACKAGE_ASSET_DIR}/ios_icon.png`;
        IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, options.iosMasterBase64);
        writtenFiles.push(relativePath);
      }
    }
    // Per-platform baked masters. Each carries its own transform, so the config
    // references one distinct PNG per platform.
    const baked = options.platformBakedIcons || {};
    for (const key of ['android', 'ios', 'ios_dark', 'ios_tinted', 'macos', 'windows', 'web']) {
      const entry = baked[key];
      if (!entry?.base64Png || !entry.filename) continue;
      IconSplashStudioBase.assertPngSize(entry.base64Png, 1024);
      const relativePath = `${PACKAGE_ASSET_DIR}/${entry.filename}`;
      IconSplashStudioBase.writeBase64File(options.projectRoot, relativePath, entry.base64Png);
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
        const relativePath = IconSplashStudioBase.androidIconPath(item.density, 'ic_launcher.png');
        IconSplashStudioBase.writeBase64File(payload.projectRoot, relativePath, item.base64Png);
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
        IconSplashStudioBase.writeBase64File(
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

  public prepareSplashStudio(options: SplashStudioApplyOptions): IconStudioApplyResult {
    const writtenFiles: string[] = [];
    let backupPath: string | undefined;
    try {
      if (!fs.existsSync(path.join(options.projectRoot, 'pubspec.yaml'))) {
        return { ok: false, message: 'pubspec.yaml not found', writtenFiles };
      }
      IconSplashStudioBase.assertPngSize(options.imageBase64, 1024);
      if (options.android12ImageBase64) {
        IconSplashStudioBase.assertPngSize(options.android12ImageBase64, options.android12ImageSize || 1152);
      }
      if (options.backgroundImageBase64) {
        IconSplashStudioBase.assertPngSize(options.backgroundImageBase64, 1024);
      }
      if (options.darkImageBase64) {
        IconSplashStudioBase.assertPngSize(options.darkImageBase64, 1024);
      }
      if (options.darkAndroid12ImageBase64) {
        IconSplashStudioBase.assertPngSize(options.darkAndroid12ImageBase64, options.darkAndroid12ImageSize || 1152);
      }
      if (options.darkBackgroundImageBase64) {
        IconSplashStudioBase.assertPngSize(options.darkBackgroundImageBase64, 1024);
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
        ]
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
        IconSplashStudioBase.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash.png`,
          options.imageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash.png`);
        // The per-platform masters the config references. The Legacy / iOS bake is
        // the same 1024 px square as the shared master; the Android 12+ bake is
        // its own square authored at the platform's dp size.
        IconSplashStudioBase.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`,
          options.imageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_legacy_ios.png`);
        if (options.android12ImageBase64) {
          IconSplashStudioBase.writeBase64File(
            options.projectRoot,
            `${PACKAGE_ASSET_DIR}/splash_android12.png`,
            options.android12ImageBase64
          );
          writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_android12.png`);
        }
      }
      if (options.backgroundImageBase64 && !existingBackground) {
        IconSplashStudioBase.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_background.png`,
          options.backgroundImageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_background.png`);
      }
      // Dark masters are written only when the studio baked them.
      if (options.darkImageBase64) {
        IconSplashStudioBase.writeBase64File(
          options.projectRoot,
          `${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`,
          options.darkImageBase64
        );
        writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_dark_legacy_ios.png`);
        if (options.darkAndroid12ImageBase64) {
          IconSplashStudioBase.writeBase64File(
            options.projectRoot,
            `${PACKAGE_ASSET_DIR}/splash_dark_android12.png`,
            options.darkAndroid12ImageBase64
          );
          writtenFiles.push(`${PACKAGE_ASSET_DIR}/splash_dark_android12.png`);
        }
      }
      if (options.darkBackgroundImageBase64) {
        IconSplashStudioBase.writeBase64File(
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

  public restoreLatestBackup(projectRoot: string): { ok: boolean; message: string; backupPath?: string } {
    const latest = this.listBackups(projectRoot)[0];
    if (!latest) return { ok: false, message: 'No App Icon Studio backup is available.' };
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
      const safe = IconSplashStudioBase.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      fs.rmSync(destination, { recursive: true, force: true });
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(path.join(backupPath, 'directories', ...safe.split('/')), destination, { recursive: true });
      }
    }
    for (const entry of manifest.entries) {
      const safe = IconSplashStudioBase.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(path.join(backupPath, 'files', ...safe.split('/')), destination);
      } else if (fs.existsSync(destination)) {
        fs.rmSync(destination, { recursive: true, force: true });
      }
    }
  }

  private createBackup(projectRoot: string, relativePaths: string[], directoryPaths: string[] = []): string {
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
      const relativePath = IconSplashStudioBase.normalizeRelativePath(rawPath);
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
      const relativePath = IconSplashStudioBase.normalizeRelativePath(rawPath);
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
    const manifest: BackupManifest = { createdAt: new Date().toISOString(), entries, directories };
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

  private pruneBackups(projectRoot: string, keep: number): void {
    for (const backup of this.listBackups(projectRoot).slice(keep)) {
      fs.rmSync(backup, { recursive: true, force: true });
    }
  }
}
