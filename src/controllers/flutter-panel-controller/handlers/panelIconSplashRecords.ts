/**
 * Icon & splash panel saved records - reading the studio's saved icon and splash records out
 * of the project state and writing them back when the user applies the studio.
 *
 * Extracted verbatim from ./panelIconSplashHandler.ts. The handler extends this class, so the
 * methods the controller calls keep their names and signatures.
 */

import { PanelHandlerContext } from './panelCompatHandler';
import {
  IconSplashStudioService,
  IconStudioApplyOptions,
  SplashStudioApplyOptions,
  IconAssetRecord,
  SplashAssetRecord,
  SplashCornerMode,
  SplashCornerRadii
} from '../../../domain/icon-splash-studio';
import { PanelIconSplashPackageConfig } from './panelIconSplashPackageConfig';

export abstract class PanelIconSplashRecords extends PanelIconSplashPackageConfig {
  /**
   * Reads the persisted studio state and resolves each stored source image to a
   * data URL so the webview can render thumbnails without extra round-trips.
   */
  protected buildSavedAssetsPayload(cwd: string): { savedIcon?: unknown; savedSplash?: unknown } {
    const state = this.service.readState(cwd);
    const discovered = this.service.discoverProjectAssets(cwd);
    const toDataUrl = (relativePath?: string): string | undefined => {
      const image = this.service.readStateImage(cwd, relativePath);
      return image.base64 ? `data:image/png;base64,${image.base64}` : undefined;
    };
    const savedIcon = state.icon
      ? {
          ...state.icon,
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

  protected persistIconRecord(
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
          : undefined
      });
    } catch (error) {
      this.ctx.postStatus(`Icon applied, but the saved preview could not be stored: ${error instanceof Error ? error.message : String(error)}`, 'info');
    }
  }

  protected persistSplashRecord(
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
      splashPlatformTransforms?: Record<string, { scale: number; offsetX?: number; offsetY?: number; linked?: boolean; cornerMode?: string; cornerRadius?: number; cornerRadii?: Record<string, number> }>;
      artworkBase64?: string;
      darkArtworkBase64?: string;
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
        platformTransforms: record?.splashPlatformTransforms,
        configTarget: options.configTarget ?? 'pubspec',
        artworkImagePath: undefined,
        backgroundImagePath: undefined
      };
      this.service.saveSplashRecord(cwd, assetRecord, {
        artworkBase64: record?.artworkBase64,
        backgroundBase64: options.backgroundImageBase64,
        darkArtworkBase64: record?.darkArtworkBase64,
        darkBackgroundBase64: options.darkBackgroundImageBase64
      });
    } catch (error) {
      this.ctx.postStatus(`Splash applied, but the saved preview could not be stored: ${error instanceof Error ? error.message : String(error)}`, 'info');
    }
  }
}
