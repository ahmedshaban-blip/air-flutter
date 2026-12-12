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
import { IconSplashStudioBase } from './discovery';
import { IconSplashStudioState } from './state';
import { IconSplashStudioConfig } from './config-writers';
import { IconSplashStudioNative } from './native-writers';

export class IconSplashStudioService extends IconSplashStudioNative {
  /** Verifies a browser-converted payload before the studio accepts it as a source. */
  public validateConvertedIcon(data: string): { ok: true; width: number; height: number } {
    IconSplashStudioBase.assertPngSize(data, 1024);
    return { ok: true, width: 1024, height: 1024 };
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
