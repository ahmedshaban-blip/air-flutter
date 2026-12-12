/**
 * Icon & splash studio state - the on-disk record of what the studio has saved: the state
 * file, the stored images, the icon and splash records, and the asset card the panel reads.
 *
 * Extracted verbatim from ./index.ts. IconSplashStudioService extends this class, so every
 * method keeps its name, its signature and its place in the public surface.
 */

import * as fs from 'fs';
import * as path from 'path';
import type {
  IconAssetRecord,
  IconSplashState,
  SplashAssetRecord
} from './types';
import { STATE_DIR, STATE_FILE, STATE_IMAGE_DIR } from './constants';
import { IconSplashStudioBase } from './discovery';

export abstract class IconSplashStudioState extends IconSplashStudioBase {
  // --- Persisted studio state (re-editable "Your current assets") -----------------

  protected stateFilePath(projectRoot: string): string {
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

  protected writeState(projectRoot: string, state: IconSplashState): void {
    const file = this.stateFilePath(projectRoot);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    this.ensureStateIgnored(projectRoot);
  }

  /**
   * Copies an uploaded base64 image into the state folder and returns its
   * project-relative path, so thumbnails and re-edit survive panel reloads.
   */
  protected storeStateImage(projectRoot: string, slot: string, data: string): string {
    const safeSlot = slot.replace(/[^\w-]/g, '');
    IconSplashStudioBase.writeBase64File(projectRoot, `${STATE_DIR}/${STATE_IMAGE_DIR}/${safeSlot}.png`, data);
    return `${STATE_DIR}/${STATE_IMAGE_DIR}/${safeSlot}.png`;
  }

  protected removeStateImages(projectRoot: string, keep: Array<string | undefined>): void {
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

  protected ensureStateIgnored(projectRoot: string): void {
    const gitignorePath = path.join(projectRoot, '.gitignore');
    const rule = '.air-flutter/icon-splash/';
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const lines = content.split(/\r?\n/).map(line => line.trim());
    if (!lines.includes(rule)) {
      fs.writeFileSync(gitignorePath, `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`, 'utf8');
    }
  }

  /** Byte size of a project-relative file, when it exists. */
  protected stateImageSize(projectRoot: string, relativePath?: string): number {
    if (!relativePath) return 0;
    const file = path.join(projectRoot, ...relativePath.split('/'));
    return fs.existsSync(file) ? fs.statSync(file).size : 0;
  }

  public saveIconRecord(projectRoot: string, record: Omit<IconAssetRecord, 'generatedAt'>, images: {
    foregroundBase64?: string;
    backgroundBase64?: string;
    monochromeBase64?: string;
    /** Per-appearance iOS artwork, keyed by appearance. */
    appearanceBase64?: Partial<Record<'dark' | 'tinted', string>>;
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
      generatedAt: new Date().toISOString()
    };
    state.icon = stored;
    this.writeState(projectRoot, state);
    this.removeStateImages(projectRoot, [
      stored.foregroundImagePath,
      stored.backgroundImagePath,
      stored.monochromeImagePath,
      stored.appearanceSlots?.dark?.foregroundImagePath,
      stored.appearanceSlots?.tinted?.foregroundImagePath,
      state.splash?.artworkImagePath,
      state.splash?.backgroundImagePath
    ]);
  }

  public saveSplashRecord(projectRoot: string, record: Omit<SplashAssetRecord, 'generatedAt'>, images: {
    artworkBase64?: string;
    backgroundBase64?: string;
    darkArtworkBase64?: string;
    darkBackgroundBase64?: string;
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
      generatedAt: new Date().toISOString()
    };
    state.splash = stored;
    this.writeState(projectRoot, state);
    this.removeStateImages(projectRoot, [
      stored.artworkImagePath,
      stored.backgroundImagePath,
      stored.darkArtworkImagePath,
      stored.darkBackgroundImagePath,
      state.icon?.foregroundImagePath,
      state.icon?.backgroundImagePath,
      state.icon?.monochromeImagePath
    ]);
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
    this.removeStateImages(projectRoot, [
      state.icon?.foregroundImagePath,
      state.icon?.backgroundImagePath,
      state.icon?.monochromeImagePath,
      state.splash?.artworkImagePath,
      state.splash?.backgroundImagePath
    ]);
  }

  /** Base64 payload + byte size for a stored source image, for webview thumbnails. */
  public readStateImage(projectRoot: string, relativePath?: string): { base64?: string; bytes: number } {
    if (!relativePath) return { bytes: 0 };
    const file = path.join(projectRoot, ...relativePath.split('/'));
    if (!fs.existsSync(file)) return { bytes: 0 };
    return { base64: fs.readFileSync(file).toString('base64'), bytes: this.stateImageSize(projectRoot, relativePath) };
  }
}
