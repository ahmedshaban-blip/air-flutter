import * as fs from 'fs';
import * as path from 'path';
import {
  DeviceSkinId,
  DeviceSkinManifest,
  MirrorDisplayMode,
  MirrorWindowOptions,
} from './types';

export * from './types';

export const DEFAULT_MIRROR_WINDOW_OPTIONS: MirrorWindowOptions = {
  mode: 'classic',
  skinId: 'samsung-s24-ultra',
  alwaysOnTop: true,
  borderless: false,
};

export function loadDeviceSkins(extensionRoot: string): DeviceSkinManifest[] {
  const manifestPath = path.join(extensionRoot, 'media', 'skins', 'skins.json');
  if (!fs.existsSync(manifestPath)) {
    return [];
  }
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const parsed = JSON.parse(raw) as { skins?: DeviceSkinManifest[] };
  return Array.isArray(parsed.skins) ? parsed.skins : [];
}

export function resolveDeviceSkin(
  skins: DeviceSkinManifest[],
  skinId: DeviceSkinId | string | undefined
): DeviceSkinManifest | undefined {
  if (!skins.length) {
    return undefined;
  }
  return skins.find((skin) => skin.id === skinId) ?? skins[0];
}

export function isModeSupportedOnPlatform(
  mode: MirrorDisplayMode,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (mode === 'floating') {
    return platform === 'win32';
  }
  return true;
}

export function buildClassicWindowFlags(
  deviceName: string,
  options: Pick<MirrorWindowOptions, 'alwaysOnTop' | 'borderless' | 'customTitle'>
): string[] {
  const flags: string[] = [];
  const title = (options.customTitle || deviceName || 'Air Flutter Device').trim();
  flags.push('--window-title', title);

  if (options.alwaysOnTop) {
    flags.push('--always-on-top');
  }
  if (options.borderless) {
    flags.push('--window-borderless');
  }
  return flags;
}
