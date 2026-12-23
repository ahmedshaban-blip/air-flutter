import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import {
  IconSplashStudioService,
  IconDensityData,
  IconStudioApplyOptions,
  IosIconData,
  LauncherIconsConfig,
  SplashStudioApplyOptions,
  SplashConfig,
  IconAssetRecord,
  SplashAssetRecord,
  SplashBackgroundFit,
  SplashCornerMode,
  SplashCornerRadii,
  ConfigTarget,
  ConfigConflict
} from '../../../domain/icon-splash-studio';
import { PanelHandlerContext } from './panelCompatHandler';
import { applyNativeSplashDesktop, DESKTOP_SPLASH_GEOMETRY } from '../../../domain/icon-splash-studio/native-splash-desktop';
import type { DesktopSplashPart } from '../../../domain/icon-splash-studio/native-splash-desktop';
import { runVisibleTask } from '../../../infra/vscode/run-visible-task';
import { PubPackageRegistry } from '../../../domain/pub-package-registry';

export class PanelIconSplashHandler {
  private readonly service: IconSplashStudioService;

  constructor(private readonly ctx: PanelHandlerContext) {
    this.service = new IconSplashStudioService();
  }

  /**
   * Explains a `flutter_launcher_icons` / `flutter_native_splash` source clash in a
   * modal and offers to remove the shadowed block for the user. Returns true when
   * the caller should retry the write with `replaceConflictingBlock`.
   *
   * The `removable-block` clash (a pubspec block shadowing the standalone file the
   * user asked for) is auto-fixable and reversible: the apply already restored its
   * backup before reaching here, and removal only touches the pubspec block. The
   * `shadowing-file` clash is not touched: the user is told exactly what to move.
   */
  private async promptConfigConflict(cwd: string, conflict: ConfigConflict, asset: 'icon' | 'splash'): Promise<boolean> {
    const autoFixable = conflict.kind === 'removable-block' && conflict.sourceFile === 'pubspec.yaml';
    if (!autoFixable) {
      await vscode.window.showWarningMessage(
        `Air Flutter found a conflicting ${conflict.packageName} configuration.\n\n`
        + `${conflict.sourceFile} already exists and takes precedence over ${conflict.targetFile}, so the requested file would be ignored.\n`
        + `Move or delete ${conflict.sourceFile}, then generate again.`,
        { modal: true },
        'OK'
      );
      return false;
    }
    const noun = asset === 'splash' ? 'splash' : 'icon';
    const choice = await vscode.window.showWarningMessage(
      `Air Flutter found a conflicting ${conflict.packageName} configuration while generating ${noun} assets.\n\n`
      + `pubspec.yaml already contains a ${conflict.packageName} block. `
      + `The package prefers ${conflict.targetFile}, so that block would be ignored and the two sources would contradict each other.`,
      { modal: true },
      'Remove the pubspec block automatically',
      'I will remove it myself'
    );
    if (choice !== 'Remove the pubspec block automatically') return false;
    const removal = this.service.removeConflictingBlock(cwd, conflict);
    if (!removal.ok) {
      this.ctx.showErrorMessage(removal.message);
      return false;
    }
    this.ctx.postStatus(removal.message, 'info');
    return true;
  }

  /** Validates a PNG produced by the webview conversion step. */
  public validateIconAsset(payload: { requestId?: string; base64Png?: string }): void {
    const requestId = payload.requestId;
    const reply = (ok: boolean, message?: string) => {
      this.ctx.getPanel()?.webview.postMessage({
        command: 'iconAssetValidated',
        requestId,
        ok,
        message
      });
    };
    if (!payload.base64Png) {
      reply(false, 'No image payload was provided.');
      return;
    }
    try {
      this.service.validateConvertedIcon(payload.base64Png);
      reply(true);
    } catch (error) {
      reply(false, error instanceof Error ? error.message : String(error));
    }
  }

  public sendProjectInfo(): void {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.getPanel()?.webview.postMessage({
        command: 'iconStudioProjectInfo',
        error: 'No Flutter project workspace is open.'
      });
      return;
    }
    this.ctx.getPanel()?.webview.postMessage({
      command: 'iconStudioProjectInfo',
      ...this.service.getProjectInfo(cwd),
      // The desktop splash preview draws the same numbers the writer emits, so the
      // panel cannot drift from the generated code.
      desktopSplashGeometry: DESKTOP_SPLASH_GEOMETRY,
      // The images the project already contains, so a platform can use one of them
      // as its artwork source instead of a fresh upload.
      projectImages: this.service.listProjectImageAssets(cwd).map(entry => {
        const image = entry.bytes <= 2 * 1024 * 1024 ? this.service.readStateImage(cwd, entry.path) : { base64: undefined };
        return {
          ...entry,
          dataUrl: image.base64 ? `data:image/png;base64,${image.base64}` : undefined
        };
      }),
      ...this.buildSavedAssetsPayload(cwd)
    });
  }

  /**
   * Reads the persisted studio state and resolves each stored source image to a
   * data URL so the webview can render thumbnails without extra round-trips.
   */
  private buildSavedAssetsPayload(cwd: string): { savedIcon?: unknown; savedSplash?: unknown } {
    const state = this.service.readState(cwd);
    const discovered = this.service.discoverProjectAssets(cwd);
    const toDataUrl = (relativePath?: string): string | undefined => {
      const image = this.service.readStateImage(cwd, relativePath);
      return image.base64 ? `data:image/png;base64,${image.base64}` : undefined;
    };
    const platformArtworkDataUrls = (
      entries?: Partial<Record<string, { imagePath: string }>>
    ): Record<string, { path: string; name: string; dataUrl?: string }> => {
      const resolved: Record<string, { path: string; name: string; dataUrl?: string }> = {};
      for (const [target, entry] of Object.entries(entries || {})) {
        if (!entry?.imagePath) continue;
        resolved[target] = {
          path: entry.imagePath,
          name: entry.imagePath.split('/').pop() || entry.imagePath,
          dataUrl: toDataUrl(entry.imagePath)
        };
      }
      return resolved;
    };
    const savedIcon = state.icon
      ? {
          ...state.icon,
          platformArtworkDataUrls: platformArtworkDataUrls(state.icon.platformArtwork),
          foregroundDataUrl: toDataUrl(state.icon.foregroundImagePath),
          backgroundDataUrl: toDataUrl(state.icon.backgroundImagePath),
          monochromeDataUrl: toDataUrl(state.icon.monochromeImagePath),
          appearanceDataUrls: state.icon.appearanceSlots
            ? {
                dark: toDataUrl(state.icon.appearanceSlots.dark?.foregroundImagePath),
                tinted: toDataUrl(state.icon.appearanceSlots.tinted?.foregroundImagePath)
              }
            : undefined
        }
      : discovered.icon
        ? {
            source: 'project',
            mode: 'packages',
            applyAndroid: discovered.icon.applyAndroid,
            applyIos: discovered.icon.applyIos,
            backgroundMode: 'color',
            backgroundColorHex: discovered.icon.backgroundColorHex,
            gradientStops: [],
            gradientAngle: 180,
            foregroundImagePath: discovered.icon.imagePath,
            foregroundDataUrl: discovered.icon.dataUrl,
            config: discovered.icon.config,
            detectedFrom: discovered.icon.detectedFrom,
            generatedAt: discovered.icon.modifiedAt
          }
        : undefined;
    const savedSplash = state.splash
      ? {
          ...state.splash,
          platformArtworkDataUrls: platformArtworkDataUrls(state.splash.platformArtwork),
          artworkDataUrl: toDataUrl(state.splash.artworkImagePath),
          backgroundDataUrl: toDataUrl(state.splash.backgroundImagePath)
        }
      : discovered.splash
        ? {
            source: 'project',
            backgroundColorHex: discovered.splash.backgroundColorHex,
            fullscreen: discovered.splash.fullscreen,
            useAppIcon: false,
            splashScale: 45,
            backgroundFit: 'cover',
            artworkImagePath: discovered.splash.imagePath,
            artworkDataUrl: discovered.splash.dataUrl,
            backgroundImagePath: discovered.splash.backgroundImagePath,
            backgroundDataUrl: discovered.splash.backgroundDataUrl,
            config: discovered.splash.config,
            detectedFrom: discovered.splash.detectedFrom,
            generatedAt: discovered.splash.modifiedAt
          }
        : undefined;
    return { savedIcon, savedSplash };
  }

  public async applyIconStudio(payload: {
    mode?: 'native' | 'packages';
    applyAndroid?: boolean;
    applyIos?: boolean;
    /** Windows, macOS, Web and Linux beyond the two mobile targets. */
    applyWindows?: boolean;
    applyMacos?: boolean;
    applyWeb?: boolean;
    applyLinux?: boolean;
    windowsIcons?: Array<{ size: number; base64Png: string }>;
    macosIcons?: Array<{ filename: string; size: number; scale: 1 | 2; base64Png: string }>;
    webIcons?: { icon192: string; icon512: string; maskable192: string; maskable512: string; favicon: string };
    linuxIcons?: Array<{ size: number; base64Png: string }>;
    linuxIconDir?: string;
    backgroundColorHex?: string;
    legacyIcons?: IconDensityData[];
    adaptiveForegroundIcons?: IconDensityData[];
    adaptiveBackgroundIcons?: IconDensityData[];
    adaptiveMonochromeIcons?: IconDensityData[];
    iosIcons?: IosIconData[];
    /** iOS 18+ appearance catalogs, already tagged with their appearance. */
    iosDarkIcons?: IosIconData[];
    iosTintedIcons?: IosIconData[];
    androidLegacyMasterBase64?: string;
    androidForegroundMasterBase64?: string;
    androidBackgroundMasterBase64?: string;
    androidMonochromeMasterBase64?: string;
    iosMasterBase64?: string;
    /** Full flutter_launcher_icons option set. Written verbatim in packages mode. */
    launcherIconsConfig?: LauncherIconsConfig;
    /** Per-platform baked 1024×1024 masters, each carrying its own transform. */
    platformBakedIcons?: Record<string, { filename: string; base64Png: string } | undefined>;
    /** Project-relative paths the config references for the baked masters. */
    platformBakePaths?: Record<string, string | undefined>;
    /** Live source images the panel selected that already exist in the project. */
    reusePaths?: {
      androidLegacy?: string;
      androidForeground?: string;
      androidBackground?: string;
      androidMonochrome?: string;
      ios?: string;
    };
    /** Where package config is written: pubspec (default) or a standalone flutter_launcher_icons.yaml. */
    configTarget?: ConfigTarget;
    /** Re-editable record persisted after a successful apply. */
    record?: {
      backgroundMode?: 'color' | 'gradient' | 'image';
      gradientStops?: Array<{ color: string; position: number }>;
      gradientAngle?: number;
      foregroundBase64?: string;
      backgroundBase64?: string;
      monochromeBase64?: string;
      /** Independent iOS 18+ Dark / Tinted artwork and transforms. */
      appearanceSlots?: Partial<Record<'dark' | 'tinted', { foregroundBase64?: string; scale: number; offsetX: number; offsetY: number }>>;
    };
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const mode = payload.mode === 'packages' ? 'packages' : 'native';
    const selectedPlatforms = [
      payload.applyAndroid !== false ? 'Android' : '',
      payload.applyIos !== false ? 'iOS' : '',
      payload.applyWindows === true ? 'Windows' : '',
      payload.applyMacos === true ? 'macOS' : '',
      payload.applyWeb === true ? 'Web' : '',
      payload.applyLinux === true ? 'Linux' : ''
    ].filter(Boolean);
    const platforms = selectedPlatforms.join(' + ');
    const linuxNote = payload.applyLinux === true
      ? '\n\nLinux: the PNG set is written to the folder you chose as a freedesktop hicolor tree. Flutter Linux takes its icon from the .desktop file used at packaging time, so nothing is wired into the build automatically.'
      : '';
    const commandSummary = mode === 'packages'
      ? 'This will save generated assets, add flutter_launcher_icons, run flutter pub get, and generate platform icons.'
      : 'This will replace native launcher assets in the selected platforms.';
    const choice = await vscode.window.showWarningMessage(
      `${commandSummary}\n\nTarget: ${platforms || 'No platform selected'}\nA restorable backup will be created first.${linuxNote}`,
      { modal: true },
      'Generate & Apply'
    );
    if (choice !== 'Generate & Apply') {
      this.ctx.getPanel()?.webview.postMessage({ command: 'iconStudioApplyCancelled' });
      return;
    }

    const options: IconStudioApplyOptions = {
      projectRoot: cwd,
      mode,
      applyAndroid: payload.applyAndroid !== false,
      applyIos: payload.applyIos !== false,
      applyWindows: payload.applyWindows === true,
      applyMacos: payload.applyMacos === true,
      applyWeb: payload.applyWeb === true,
      applyLinux: payload.applyLinux === true,
      windowsIcons: payload.windowsIcons,
      macosIcons: payload.macosIcons,
      webIcons: payload.webIcons,
      linuxIcons: payload.linuxIcons,
      linuxIconDir: payload.linuxIconDir,
      backgroundColorHex: /^#[0-9a-f]{6}$/i.test(payload.backgroundColorHex || '')
        ? payload.backgroundColorHex!
        : '#FFFFFF',
      legacyIcons: payload.legacyIcons,
      adaptiveForegroundIcons: payload.adaptiveForegroundIcons,
      adaptiveBackgroundIcons: payload.adaptiveBackgroundIcons,
      adaptiveMonochromeIcons: payload.adaptiveMonochromeIcons,
      iosIcons: payload.iosIcons,
      iosDarkIcons: payload.iosDarkIcons,
      iosTintedIcons: payload.iosTintedIcons,
      androidLegacyMasterBase64: payload.androidLegacyMasterBase64,
      androidForegroundMasterBase64: payload.androidForegroundMasterBase64,
      androidBackgroundMasterBase64: payload.androidBackgroundMasterBase64,
      androidMonochromeMasterBase64: payload.androidMonochromeMasterBase64,
      iosMasterBase64: payload.iosMasterBase64,
      launcherIconsConfig: payload.launcherIconsConfig,
      platformBakedIcons: payload.platformBakedIcons,
      platformBakePaths: payload.platformBakePaths,
      reusePaths: payload.reusePaths,
      configTarget: payload.configTarget === 'file' ? 'file' : 'pubspec'
    };

    this.ctx.postStatus('Creating icon backup and applying generated assets...', 'info');
    let result = this.service.applyIconStudio(options);
    if (!result.ok && result.conflict) {
      const resolved = await this.promptConfigConflict(cwd, result.conflict, 'icon');
      if (!resolved) {
        this.ctx.getPanel()?.webview.postMessage({ command: 'iconStudioApplyCancelled' });
        return;
      }
      result = this.service.applyIconStudio({ ...options, replaceConflictingBlock: true });
    }
    if (!result.ok) {
      this.ctx.showErrorMessage(`App Icon Studio: ${result.message}`);
      this.ctx.getPanel()?.webview.postMessage({ command: 'iconStudioApplied', success: false, message: result.message });
      return;
    }

    try {
      let packageWindowsNote = '';
      if (mode === 'packages') {
        await runVisibleTask('Install Launcher Icon Generator', 'flutter pub add --dev flutter_launcher_icons', cwd);
        await runVisibleTask('Generate Launcher Icons', 'dart run flutter_launcher_icons', cwd);
        // The package takes one icon_size for Windows, so its .ico holds a single
        // image. Write ours over it, in the same shape native mode produces, and
        // say which one the project now has.
        const windowsIcon = this.service.writePackageWindowsIcon(options);
        if (windowsIcon.ok && windowsIcon.path) {
          result.writtenFiles.push(windowsIcon.path);
          packageWindowsNote = ' The Windows .ico was written by Air Flutter with all its sizes; flutter_launcher_icons only produces a single-size one.';
        } else {
          this.ctx.showErrorMessage(`App Icon Studio: ${windowsIcon.message}`);
          this.ctx.postStatus(`⚠️ ${windowsIcon.message}`, 'warning');
          packageWindowsNote = ` ⚠️ ${windowsIcon.message}`;
        }
      }
      this.persistIconRecord(cwd, options, payload.record);
      const message = `${result.message} Backup: ${result.backupPath}${packageWindowsNote}`;
      this.ctx.showSuccessMessage('App icons generated successfully.');
      this.ctx.postStatus(message, 'success');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'iconStudioApplied',
        success: true,
        message: `${result.message}${packageWindowsNote}`,
        writtenFiles: result.writtenFiles,
        backupPath: result.backupPath,
        mode,
        ...this.buildSavedAssetsPayload(cwd)
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const rollback = result.backupPath ? this.service.restoreBackup(cwd, result.backupPath) : undefined;
      const recoveryMessage = rollback?.ok
        ? 'Project files were restored from backup.'
        : `Automatic rollback failed${rollback ? `: ${rollback.message}` : '.'}`;
      this.ctx.showErrorMessage(`${message} ${recoveryMessage}`);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'iconStudioApplied',
        success: false,
        message: `${message} ${recoveryMessage}`
      });
    }
  }

  private persistIconRecord(
    cwd: string,
    options: IconStudioApplyOptions,
    record?: {
      backgroundMode?: 'color' | 'gradient' | 'image';
      gradientStops?: Array<{ color: string; position: number }>;
      gradientAngle?: number;
      foregroundBase64?: string;
      backgroundBase64?: string;
      monochromeBase64?: string;
      /** Independent iOS 18+ Dark / Tinted artwork and transforms. */
      appearanceSlots?: Partial<Record<'dark' | 'tinted', { foregroundBase64?: string; scale: number; offsetX: number; offsetY: number }>>;
      /** Per-platform artwork picks: an uploaded base64, or the project path it came from. */
      platformArtwork?: Record<string, { base64?: string; projectPath?: string; linked?: boolean }>;
    }
  ): void {
    try {
      const assetRecord: Omit<IconAssetRecord, 'generatedAt'> = {
        mode: options.mode,
        applyAndroid: options.applyAndroid,
        applyIos: options.applyIos,
        backgroundMode: record?.backgroundMode ?? 'color',
        backgroundColorHex: options.backgroundColorHex,
        gradientStops: record?.gradientStops ?? [],
        gradientAngle: record?.gradientAngle ?? 180,
        foregroundImagePath: undefined,
        backgroundImagePath: undefined,
        monochromeImagePath: undefined,
        appearanceSlots: record?.appearanceSlots
          ? Object.fromEntries(
              Object.entries(record.appearanceSlots).map(([key, slot]) => [
                key,
                { scale: slot.scale, offsetX: slot.offsetX, offsetY: slot.offsetY }
              ])
            )
          : undefined,
        config: options.launcherIconsConfig,
        configTarget: options.configTarget ?? 'pubspec'
      };
      this.service.saveIconRecord(cwd, assetRecord, {
        foregroundBase64: record?.foregroundBase64,
        backgroundBase64: record?.backgroundBase64,
        monochromeBase64: record?.monochromeBase64,
        appearanceBase64: record?.appearanceSlots
          ? {
              dark: record.appearanceSlots.dark?.foregroundBase64,
              tinted: record.appearanceSlots.tinted?.foregroundBase64
            }
          : undefined,
        platformArtwork: record?.platformArtwork as never
      });
    } catch (error) {
      this.ctx.postStatus(`Icon applied, but the saved preview could not be stored: ${error instanceof Error ? error.message : String(error)}`, 'info');
    }
  }

  private persistSplashRecord(
    cwd: string,
    options: SplashStudioApplyOptions,
    record?: {
      useAppIcon?: boolean;
      splashScale?: number;
      splashCornerMode?: SplashCornerMode;
      splashUniformRadius?: number;
      splashCornerRadii?: SplashCornerRadii;
      splashDarkScale?: number;
      splashDarkCornerMode?: SplashCornerMode;
      splashDarkUniformRadius?: number;
      splashDarkCornerRadii?: SplashCornerRadii;
      artworkBase64?: string;
      darkArtworkBase64?: string;
      /** Per-target splash artwork picks: an uploaded base64, or the project path. */
      platformArtwork?: Record<string, { base64?: string; projectPath?: string; linked?: boolean }>;
    }
  ): void {
    try {
      const assetRecord: Omit<SplashAssetRecord, 'generatedAt'> = {
        backgroundColorHex: options.backgroundColorHex,
        fullscreen: options.fullscreen === true,
        useAppIcon: record?.useAppIcon !== false,
        splashScale: record?.splashScale ?? 45,
        splashCornerMode: record?.splashCornerMode ?? 'original',
        splashUniformRadius: record?.splashUniformRadius ?? 16,
        splashCornerRadii: record?.splashCornerRadii ?? { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
        splashDarkScale: record?.splashDarkScale,
        splashDarkCornerMode: record?.splashDarkCornerMode,
        splashDarkUniformRadius: record?.splashDarkUniformRadius,
        splashDarkCornerRadii: record?.splashDarkCornerRadii,
        backgroundFit: options.backgroundFit ?? 'cover',
        config: options.config,
        configTarget: options.configTarget ?? 'pubspec',
        artworkImagePath: undefined,
        backgroundImagePath: undefined
      };
      this.service.saveSplashRecord(cwd, assetRecord, {
        artworkBase64: record?.artworkBase64,
        backgroundBase64: options.backgroundImageBase64,
        darkArtworkBase64: record?.darkArtworkBase64,
        darkBackgroundBase64: options.darkBackgroundImageBase64,
        platformArtwork: record?.platformArtwork as never
      });
    } catch (error) {
      this.ctx.postStatus(`Splash applied, but the saved preview could not be stored: ${error instanceof Error ? error.message : String(error)}`, 'info');
    }
  }

  /** Deletes one asset: reverts generated files via the newest backup, clears the record. */
  public async deleteAsset(payload: { asset?: 'icon' | 'splash' | 'both' }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }
    const asset = payload.asset === 'splash' ? 'splash' : payload.asset === 'both' ? 'both' : 'icon';
    const label = asset === 'both' ? 'icon and splash assets' : `${asset} assets`;
    const choice = await vscode.window.showWarningMessage(
      `Delete the generated ${label}? This restores the previous project files from the latest backup for ${asset === 'both' ? 'these assets' : `the ${asset}`} and clears the saved studio record.`,
      { modal: true },
      'Delete'
    );
    if (choice !== 'Delete') {
      this.ctx.getPanel()?.webview.postMessage({ command: 'iconSplashDeleteCancelled' });
      return;
    }

    // Restore the newest backup taken for this asset: deleting the icon must
    // not put back whichever splash run happened to be generated last.
    const backup = this.service.restoreLatestBackup(cwd, asset === 'both' ? undefined : asset);
    this.service.clearAssetRecord(cwd, asset);
    const message = backup.ok
      ? `Deleted ${label}. ${backup.message}`
      : `Cleared the saved ${label} record, but no backup was available to revert files.`;
    if (backup.ok) this.ctx.showSuccessMessage(message);
    else this.ctx.showErrorMessage(message);
    this.ctx.getPanel()?.webview.postMessage({
      command: 'iconSplashDeleted',
      success: true,
      asset,
      message,
      ...this.buildSavedAssetsPayload(cwd)
    });
  }

  public restoreLatestIcons(): void {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }
    const result = this.service.restoreLatestBackup(cwd);
    if (result.ok) this.ctx.showSuccessMessage(result.message);
    else this.ctx.showErrorMessage(result.message);
    this.ctx.getPanel()?.webview.postMessage({
      command: 'iconStudioRestoreResult',
      success: result.ok,
      message: result.message
    });
  }

  /**
   * Desktop splash (Windows, macOS, Linux). The module owns the plan and the
   * revert, so this method forwards its result verbatim: the panel renders the
   * part rows, reasons, file actions and manual instructions it returns.
   */
  public async applyDesktopSplash(payload: {
    dryRun?: boolean;
    revert?: boolean;
    parts?: DesktopSplashPart[];
    appearance?: 'light' | 'dark';
    holdMilliseconds?: number;
    config?: SplashConfig;
    /** Per-target artwork and scale for the desktop splash windows. */
    platformLogos?: Partial<Record<'windows' | 'macos' | 'linux', { imageBase64?: string; scalePercent?: number }>>;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }
    this.ctx.postStatus(
      payload.revert ? 'Reverting desktop splash...' : payload.dryRun ? 'Planning desktop splash...' : 'Applying desktop splash...',
      'info'
    );
    try {
      // An untouched colour field arrives empty; seed it from the studio's own
      // splash colour, then white, so the run never starts from "nothing chosen".
      const desktopConfig = { ...(payload.config || {}) } as SplashConfig;
      if (!desktopConfig.color || !String(desktopConfig.color).trim()) {
        const state = this.service.readState(cwd);
        const fromStudio = state?.splash?.backgroundColorHex;
        desktopConfig.color = typeof fromStudio === 'string' && fromStudio.trim() ? fromStudio.trim() : '#FFFFFF';
      }
      const result = await applyNativeSplashDesktop({
        projectRoot: cwd,
        config: desktopConfig,
        parts: payload.parts,
        appearance: payload.appearance === 'dark' ? 'dark' : 'light',
        dryRun: payload.dryRun === true,
        revert: payload.revert === true,
        holdMilliseconds: typeof payload.holdMilliseconds === 'number' ? payload.holdMilliseconds : undefined,
        platformLogos: payload.platformLogos
      });
      this.ctx.getPanel()?.webview.postMessage({
        command: 'desktopSplashResult',
        result,
        mode: payload.revert ? 'revert' : payload.dryRun ? 'preview' : 'apply'
      });
      if (!result.ok) {
        this.ctx.showErrorMessage(result.error || 'Desktop splash could not be applied.');
      } else if (!payload.dryRun) {
        this.ctx.showSuccessMessage(payload.revert ? 'Desktop splash reverted.' : 'Desktop splash applied.');
      }
      this.ctx.postStatus(
        result.ok
          ? `Desktop splash ${payload.revert ? 'reverted' : payload.dryRun ? 'planned' : 'applied'}: ${result.parts.reduce((total, part) => total + part.files.length, 0) || result.writtenFiles.length} file(s).`
          : result.error || 'Desktop splash failed.',
        result.ok ? 'success' : 'error'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(message);
      this.ctx.getPanel()?.webview.postMessage({ command: 'desktopSplashResult', result: { ok: false, error: message, parts: [], writtenFiles: [], warnings: [], instructions: [], rolledBack: false }, mode: 'apply' });
    }
  }

  public async applySplashStudio(payload: {
    imageBase64?: string;
    /** Dedicated Android 12+ master (1152 or 960 px), when it differs from the base image. */
    android12ImageBase64?: string;
    android12ImageSize?: number;
    /** Dark-mode masters baked from the dark logo. */
    darkImageBase64?: string;
    darkAndroid12ImageBase64?: string;
    darkAndroid12ImageSize?: number;
    backgroundColorHex?: string;
    fullscreen?: boolean;
    backgroundImageBase64?: string;
    darkBackgroundImageBase64?: string;
    backgroundFit?: SplashBackgroundFit;
    config?: SplashConfig;
    /** Live splash source images the panel selected that already exist in the project. */
    reusePaths?: {
      artwork?: string;
      background?: string;
    };
    /** Where splash config is written: pubspec (default) or a standalone flutter_native_splash.yaml. */
    configTarget?: ConfigTarget;
    /**
     * How the splash is generated: `native` writes the platform files itself with no
     * dependency, `packages` configures flutter_native_splash and runs its CLI.
     */
    mode?: 'native' | 'packages';
    record?: {
      useAppIcon?: boolean;
      splashScale?: number;
      splashCornerMode?: SplashCornerMode;
      splashUniformRadius?: number;
      splashCornerRadii?: SplashCornerRadii;
      splashDarkScale?: number;
      splashDarkCornerMode?: SplashCornerMode;
      splashDarkUniformRadius?: number;
      splashDarkCornerRadii?: SplashCornerRadii;
      artworkBase64?: string;
      darkArtworkBase64?: string;
    };
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }
    if (!payload.imageBase64) {
      this.ctx.showErrorMessage('Choose or reuse a valid splash image first.');
      return;
    }
    const choice = await vscode.window.showWarningMessage(
      'Generate Android and iOS native splash screens from the approved preview? A restorable platform snapshot will be created first.',
      { modal: true },
      'Generate Splash'
    );
    if (choice !== 'Generate Splash') {
      this.ctx.getPanel()?.webview.postMessage({ command: 'splashStudioApplyCancelled' });
      return;
    }

    const options: SplashStudioApplyOptions = {
      projectRoot: cwd,
      imageBase64: payload.imageBase64,
      android12ImageBase64: payload.android12ImageBase64,
      android12ImageSize: payload.android12ImageSize,
      darkImageBase64: payload.darkImageBase64,
      darkAndroid12ImageBase64: payload.darkAndroid12ImageBase64,
      darkAndroid12ImageSize: payload.darkAndroid12ImageSize,
      backgroundColorHex: /^#[0-9a-f]{6}$/i.test(payload.backgroundColorHex || '')
        ? payload.backgroundColorHex!
        : '#FFFFFF',
      fullscreen: payload.fullscreen !== false,
      backgroundImageBase64: payload.backgroundImageBase64,
      darkBackgroundImageBase64: payload.darkBackgroundImageBase64,
      backgroundFit: payload.backgroundFit,
      config: payload.config,
      reusePaths: payload.reusePaths,
      configTarget: payload.configTarget === 'file' ? 'file' : 'pubspec'
    };
    if (payload.mode === 'native') {
      // Native mode: no dependency, no CLI. The writer produces the same platform
      // files flutter_native_splash would, from the same approved preview.
      this.ctx.postStatus('Writing native splash resources...', 'info');
      const native = await this.service.applyNativeSplash({
        projectRoot: cwd,
        applyAndroid: true,
        applyIos: true,
        imageBase64: payload.imageBase64,
        android12ImageBase64: payload.android12ImageBase64,
        android12ImageSize: payload.android12ImageSize,
        darkImageBase64: payload.darkImageBase64,
        darkAndroid12ImageBase64: payload.darkAndroid12ImageBase64,
        darkAndroid12ImageSize: payload.darkAndroid12ImageSize,
        backgroundColorHex: /^#[0-9a-f]{6}$/i.test(payload.backgroundColorHex || '') ? payload.backgroundColorHex! : '#FFFFFF',
        fullscreen: payload.fullscreen !== false,
        backgroundImageBase64: payload.backgroundImageBase64,
        darkBackgroundImageBase64: payload.darkBackgroundImageBase64,
        config: payload.config
      });
      if (!native.ok) {
        this.ctx.showErrorMessage(native.message);
        this.ctx.getPanel()?.webview.postMessage({ command: 'splashStudioApplied', success: false, message: native.message });
        return;
      }
      this.persistSplashRecord(cwd, options, payload.record);
      const nativeMessage = 'Android and iOS splash screens generated natively, with no package added.';
      this.ctx.showSuccessMessage(nativeMessage);
      this.ctx.postStatus(`${nativeMessage} Backup: ${native.backupPath}`, 'success');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'splashStudioApplied',
        success: true,
        message: nativeMessage,
        writtenFiles: native.writtenFiles,
        backupPath: native.backupPath,
        mode: 'native'
      });
      return;
    }
    this.ctx.postStatus('Creating splash snapshot and preparing flutter_native_splash...', 'info');
    let result = this.service.prepareSplashStudio(options);
    if (!result.ok && result.conflict) {
      const resolved = await this.promptConfigConflict(cwd, result.conflict, 'splash');
      if (!resolved) {
        this.ctx.getPanel()?.webview.postMessage({ command: 'splashStudioApplyCancelled' });
        return;
      }
      result = this.service.prepareSplashStudio({ ...options, replaceConflictingBlock: true });
    }
    if (!result.ok) {
      this.ctx.showErrorMessage(result.message);
      this.ctx.getPanel()?.webview.postMessage({ command: 'splashStudioApplied', success: false, message: result.message });
      return;
    }
    try {
      await runVisibleTask('Install Native Splash Generator', 'flutter pub add --dev flutter_native_splash', cwd);
      await runVisibleTask('Generate Native Splash', 'dart run flutter_native_splash:create', cwd);
      this.persistSplashRecord(cwd, options, payload.record);
      const message = 'Android and iOS splash screens generated successfully.';
      this.ctx.showSuccessMessage(message);
      this.ctx.postStatus(`${message} Backup: ${result.backupPath}`, 'success');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'splashStudioApplied',
        success: true,
        message,
        writtenFiles: result.writtenFiles,
        backupPath: result.backupPath,
        ...this.buildSavedAssetsPayload(cwd)
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const rollback = result.backupPath ? this.service.restoreBackup(cwd, result.backupPath) : undefined;
      const recoveryMessage = rollback?.ok
        ? 'Platform files were restored from the splash snapshot.'
        : `Automatic rollback failed${rollback ? `: ${rollback.message}` : '.'}`;
      this.ctx.showErrorMessage(`${message} ${recoveryMessage}`);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'splashStudioApplied',
        success: false,
        message: `${message} ${recoveryMessage}`
      });
    }
  }

  public async saveNativeIcons(payload: {
    master1024Base64?: string;
    densities?: IconDensityData[];
    backgroundColorHex?: string;
    applyAndroid?: boolean;
    applyIos?: boolean;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    let androidOk = true;
    let iosOk = true;

    if (payload.applyAndroid !== false) {
      const androidRes = this.service.writeAndroidIcons({
        projectRoot: cwd,
        densities: payload.densities,
        backgroundColorHex: payload.backgroundColorHex
      });
      androidOk = androidRes.ok;
      if (!androidOk) {
        this.ctx.showErrorMessage(`Android icon error: ${androidRes.error}`);
      }
    }

    if (payload.applyIos !== false && payload.master1024Base64) {
      const iosRes = this.service.writeIosIcons({
        projectRoot: cwd,
        master1024Base64: payload.master1024Base64
      });
      iosOk = iosRes.ok;
      if (!iosOk) {
        this.ctx.showErrorMessage(`iOS icon error: ${iosRes.error}`);
      }
    }

    if (androidOk && iosOk) {
      const msg = 'Successfully generated and deployed native App Icons!';
      this.ctx.showSuccessMessage(msg);
      this.ctx.postStatus(msg, 'success');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'iconSplashSaved',
        success: true
      });
    }
  }

  public async configureLauncherIconsYaml(options: {
    imagePath: string;
    backgroundColorHex?: string;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const res = this.service.configureFlutterLauncherIcons({
      projectRoot: cwd,
      imagePath: options.imagePath,
      backgroundColorHex: options.backgroundColorHex
    });

    if (res.ok) {
      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');
    } else {
      this.ctx.showErrorMessage(res.message);
    }
  }

  public async runLauncherIconsCli(): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    try {
      await this.maybeOfferPackageUpdate(cwd, 'flutter_launcher_icons');
      this.ctx.postStatus('Running flutter_launcher_icons...', 'info');
      await runVisibleTask('Flutter Launcher Icons', 'dart run flutter_launcher_icons', cwd);
      this.ctx.showSuccessMessage('Launcher icons generated via CLI successfully!');
      this.ctx.postStatus('Launcher icons generated via CLI successfully!', 'success');
    } catch (err: any) {
      this.ctx.showErrorMessage(err.message);
    }
  }

  public async configureNativeSplashYaml(options: {
    imagePath: string;
    backgroundColorHex: string;
    fullscreen?: boolean;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const res = this.service.configureFlutterNativeSplash({
      projectRoot: cwd,
      imagePath: options.imagePath,
      backgroundColorHex: options.backgroundColorHex,
      fullscreen: options.fullscreen
    });

    if (res.ok) {
      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');
    } else {
      this.ctx.showErrorMessage(res.message);
    }
  }

  public async runNativeSplashCli(): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    try {
      await this.maybeOfferPackageUpdate(cwd, 'flutter_native_splash');
      this.ctx.postStatus('Running flutter_native_splash:create...', 'info');
      await runVisibleTask('Flutter Native Splash', 'dart run flutter_native_splash:create', cwd);
      this.ctx.showSuccessMessage('Native splash screens generated via CLI successfully!');
      this.ctx.postStatus('Native splash screens generated via CLI successfully!', 'success');
    } catch (err: any) {
      this.ctx.showErrorMessage(err.message);
    }
  }

  /**
   * Best-effort update prompt before running a generator CLI.
   *
   * Queries pub.dev for the latest published version of the generator, compares
   * it with the version the project currently pins, and offers a one-click update.
   * Every failure path (no network, timeout, malformed data, unknown current
   * version) silently continues so generation is never blocked.
   */
  private async maybeOfferPackageUpdate(cwd: string, packageName: string): Promise<void> {
    const latest = await PubPackageRegistry.fetchLatest(packageName);
    if (!latest) return;

    const current = this.readInstalledConstraint(cwd, packageName);
    if (current && !PubPackageRegistry.isNewer(latest.latestVersion, current)) {
      return;
    }

    const isMajor = current ? PubPackageRegistry.isMajorUpdate(latest.latestVersion, current) : false;
    const currentLabel = current ? `v${current}` : 'an older version';
    const detail = isMajor
      ? 'This is a major update and may change its configuration format. Review the changelog before updating.'
      : 'Updating keeps the generator working with the latest options.';

    const choice = await vscode.window.showWarningMessage(
      `${packageName} ${currentLabel} is installed; latest is v${latest.latestVersion}. ${detail}`,
      { modal: true, detail: isMajor ? 'Major version update' : undefined },
      `Update to v${latest.latestVersion} & Run`,
      'Keep current & Run'
    );

    if (choice === `Update to v${latest.latestVersion} & Run`) {
      await runVisibleTask(
        `Update ${packageName}`,
        `flutter pub add --dev ${packageName}:^${latest.latestVersion}`,
        cwd
      );
    }
  }

  /**
   * Reads the currently pinned version constraint for `packageName` from
   * `pubspec.yaml` (dependencies and dev_dependencies). Returns the bare version
   * when a caret/exact/range constraint is found, otherwise undefined.
   */
  private readInstalledConstraint(cwd: string, packageName: string): string | undefined {
    let raw: string;
    try {
      raw = fs.readFileSync(path.join(cwd, 'pubspec.yaml'), 'utf8');
    } catch {
      return undefined;
    }

    const line = raw.match(new RegExp(`^\\s{2,}${packageName}\\s*:\\s*(.+)$`, 'm'));
    if (!line) return undefined;

    const value = line[1].trim().replace(/^["']|["']$/g, '');
    if (value.startsWith('^') || value.startsWith('>=') || value.startsWith('~')) {
      const version = value.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/);
      return version ? version[0] : undefined;
    }
    if (/^\d+\.\d+\.\d+/.test(value)) {
      return value.match(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/)?.[0];
    }
    return undefined;
  }
}
