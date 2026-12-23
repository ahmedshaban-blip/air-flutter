import * as fs from 'fs';
import * as path from 'path';

/**
 * Native (no-package) icon writer for Windows, macOS, Web and Linux.
 *
 * The package path hands a config to `flutter_launcher_icons` and lets it derive
 * every platform from one master. This writer produces the platform files itself,
 * from the exact-size PNGs the studio bakes, so a project that does not want the
 * dependency still gets real launcher icons on every desktop and web target.
 *
 * The output paths, file names and Contents.json/manifest.json shapes are the
 * ones `flutter_launcher_icons` writes (see its `constants.dart`,
 * `macos/macos_icon_template.dart` and `web/web_template.dart`), so the two modes
 * are interchangeable for the same configuration.
 *
 * It never touches pubspec.yaml and never runs a CLI.
 */

/** One PNG the studio baked at an exact pixel size. */
export interface SizedPng {
  size: number;
  base64Png: string;
}

/** One macOS AppIcon slot, already baked at `size × scale` pixels. */
export interface MacosIconFile {
  filename: string;
  size: number;
  scale: 1 | 2;
  base64Png: string;
}

/** The five web files `flutter_launcher_icons` writes, as baked PNGs. */
export interface WebIconPayload {
  icon192: string;
  icon512: string;
  maskable192: string;
  maskable512: string;
  favicon: string;
}

export interface WebManifestOptions {
  backgroundColorHex?: string;
  themeColorHex?: string;
  /** App name, used only when the project has no manifest.json yet. */
  appName?: string;
}

/** Windows picks the closest of these; 256 is the largest an .ico can carry. */
/**
 * The Windows .ico sizes, ascending.
 *
 * 20, 40 and 96 are here for the shell's odd DPI steps: Explorer asks for them
 * at 125%, 150% and 200% scaling, and without them Windows resamples 16, 32 and
 * 64 instead. The set stays small enough that the file is a few kilobytes.
 */
export const WINDOWS_ICO_SIZES: readonly number[] = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

/**
 * The macOS AppIcon slots, in the order Xcode and flutter_launcher_icons list
 * them. Two entries can share a file (`16@2x` and `32@1x` are both 32 px), which
 * is why the written file set is smaller than the slot set.
 */
export const MACOS_ICON_SLOTS: ReadonlyArray<{ filename: string; size: number; scale: 1 | 2; pixels: number }> = [
  { filename: 'app_icon_16.png', size: 16, scale: 1, pixels: 16 },
  { filename: 'app_icon_32.png', size: 16, scale: 2, pixels: 32 },
  { filename: 'app_icon_32.png', size: 32, scale: 1, pixels: 32 },
  { filename: 'app_icon_64.png', size: 32, scale: 2, pixels: 64 },
  { filename: 'app_icon_128.png', size: 128, scale: 1, pixels: 128 },
  { filename: 'app_icon_256.png', size: 128, scale: 2, pixels: 256 },
  { filename: 'app_icon_256.png', size: 256, scale: 1, pixels: 256 },
  { filename: 'app_icon_512.png', size: 256, scale: 2, pixels: 512 },
  { filename: 'app_icon_512.png', size: 512, scale: 1, pixels: 512 },
  { filename: 'app_icon_1024.png', size: 512, scale: 2, pixels: 1024 }
];

/** The distinct macOS PNG files the slots resolve to. */
export const MACOS_ICON_FILES: readonly string[] = [
  'app_icon_16.png',
  'app_icon_32.png',
  'app_icon_64.png',
  'app_icon_128.png',
  'app_icon_256.png',
  'app_icon_512.png',
  'app_icon_1024.png'
];

/** The web icon set: four PWA icons plus the 16 px favicon. */
export const WEB_ICON_SPECS: ReadonlyArray<{
  key: keyof WebIconPayload;
  relativePath: string;
  size: number;
  manifest: { src: string; sizes: string; type: string; purpose?: string } | null;
}> = [
  {
    key: 'icon192',
    relativePath: 'web/icons/Icon-192.png',
    size: 192,
    manifest: { src: 'icons/Icon-192.png', sizes: '192x192', type: 'image/png' }
  },
  {
    key: 'icon512',
    relativePath: 'web/icons/Icon-512.png',
    size: 512,
    manifest: { src: 'icons/Icon-512.png', sizes: '512x512', type: 'image/png' }
  },
  {
    key: 'maskable192',
    relativePath: 'web/icons/Icon-maskable-192.png',
    size: 192,
    manifest: { src: 'icons/Icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }
  },
  {
    key: 'maskable512',
    relativePath: 'web/icons/Icon-maskable-512.png',
    size: 512,
    manifest: { src: 'icons/Icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
  },
  // The favicon is written next to index.html, not inside icons/, and it is not
  // listed in manifest.json — that is what the Flutter template expects.
  { key: 'favicon', relativePath: 'web/favicon.png', size: 16, manifest: null }
];

/**
 * Sizes worth shipping for a Linux desktop icon. Freedesktop installs look for a
 * PNG per size under `hicolor/<N>x<N>/apps/`, so the tree mirrors that layout.
 */
export const LINUX_ICON_SIZES: readonly number[] = [16, 24, 32, 48, 64, 128, 256, 512];

export const WINDOWS_RESOURCES_DIR = 'windows/runner/resources';
export const WINDOWS_ICON_PATH = `${WINDOWS_RESOURCES_DIR}/app_icon.ico`;
export const MACOS_APPSET_DIR = 'macos/Runner/Assets.xcassets/AppIcon.appiconset';
export const MACOS_ASSETS_DIR = 'macos/Runner/Assets.xcassets';
export const WEB_MANIFEST_PATH = 'web/manifest.json';
export const DEFAULT_LINUX_ICON_DIR = 'linux/icons';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Decodes a base64 PNG payload, tolerating a data-URL prefix. */
export function pngBuffer(data: string): Buffer {
  const raw = data.startsWith('data:') ? data.slice(data.indexOf(',') + 1) : data;
  return Buffer.from(raw, 'base64');
}

/**
 * Reads a PNG's pixel dimensions straight from its IHDR chunk. Every caller that
 * writes a platform file validates its dimensions first, so a wrong-size or
 * non-square payload fails loudly instead of shipping a broken asset.
 */
export function readPngDimensions(data: string | Buffer): { width: number; height: number } {
  const buffer = typeof data === 'string' ? pngBuffer(data) : data;
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Icon payload is not a valid PNG.');
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('PNG payload has no IHDR header.');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** Throws unless the payload is a PNG of exactly `expected × expected` pixels. */
export function assertSquarePng(data: string, expected: number, label: string): void {
  const { width, height } = readPngDimensions(data);
  if (width !== expected || height !== expected) {
    throw new Error(`${label} must be ${expected}×${expected} px, got ${width}×${height}.`);
  }
}

/**
 * Builds a multi-size .ico from PNG entries.
 *
 * ICONDIR (6 bytes) + one 16-byte ICONDIRENTRY per image + the PNG payloads. The
 * entries are PNG-compressed, which is what `flutter_launcher_icons` writes
 * through the Dart `image` package's `encodeIco`; Windows Vista and later read
 * PNG entries at every size, so one file serves the taskbar, Explorer and the
 * Alt-Tab switcher without the bloat of uncompressed bitmaps.
 */
export function buildIco(entries: Array<{ size: number; png: Buffer }>): Buffer {
  if (!entries.length) throw new Error('An .ico needs at least one image.');
  const seen = new Set<number>();
  for (const entry of entries) {
    if (!Number.isInteger(entry.size) || entry.size < 1 || entry.size > 256) {
      throw new Error(`ICO image size ${entry.size} is outside 1–256 px.`);
    }
    if (seen.has(entry.size)) throw new Error(`ICO already has a ${entry.size} px image.`);
    seen.add(entry.size);
    const { width, height } = readPngDimensions(entry.png);
    if (width !== entry.size || height !== entry.size) {
      throw new Error(`ICO ${entry.size} px entry must be ${entry.size}×${entry.size} px, got ${width}×${height}.`);
    }
  }
  const sorted = [...entries].sort((a, b) => a.size - b.size);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(sorted.length, 4);
  const directory = Buffer.alloc(16 * sorted.length);
  let offset = 6 + directory.length;
  sorted.forEach((entry, index) => {
    const at = index * 16;
    // 256 is encoded as 0 in the single byte the format allows.
    directory.writeUInt8(entry.size === 256 ? 0 : entry.size, at);
    directory.writeUInt8(entry.size === 256 ? 0 : entry.size, at + 1);
    directory.writeUInt8(0, at + 2); // palette size
    directory.writeUInt8(0, at + 3); // reserved
    directory.writeUInt16LE(1, at + 4); // colour planes
    directory.writeUInt16LE(32, at + 6); // bits per pixel
    directory.writeUInt32LE(entry.png.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += entry.png.length;
  });
  return Buffer.concat([header, directory, ...sorted.map(entry => entry.png)]);
}

/**
 * Builds the macOS AppIcon `Contents.json`.
 *
 * Any other top-level key an existing catalog carries is preserved (Xcode writes
 * `info`, projects sometimes add `properties`); only `images` is replaced, which
 * is exactly what `flutter_launcher_icons` does to the file it finds.
 */
export function buildMacosContentsJson(icons: MacosIconFile[], existing?: string): string {
  const bySlot = new Map<string, MacosIconFile>();
  for (const icon of icons) bySlot.set(`${icon.size}:${icon.scale}`, icon);
  const missing = MACOS_ICON_SLOTS.filter(slot => !bySlot.has(`${slot.size}:${slot.scale}`));
  if (missing.length) {
    throw new Error(
      `macOS icon export is missing ${missing.map(slot => `${slot.size}x${slot.size}@${slot.scale}x`).join(', ')}.`
    );
  }
  const images = MACOS_ICON_SLOTS.map(slot => ({
    filename: slot.filename,
    idiom: 'mac',
    scale: `${slot.scale}x`,
    size: `${slot.size}x${slot.size}`
  }));
  let preserved: Record<string, unknown> = {};
  if (existing && existing.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(existing);
    } catch {
      throw new Error('macOS Contents.json is not valid JSON, so the catalog was left untouched.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('macOS Contents.json is not a JSON object, so the catalog was left untouched.');
    }
    preserved = { ...(parsed as Record<string, unknown>) };
    delete preserved.images;
  }
  const info = preserved.info ?? { author: 'xcode', version: 1 };
  delete preserved.info;
  return `${JSON.stringify({ images, info, ...preserved }, null, 2)}\n`;
}

/**
 * Rewrites `web/manifest.json` so it lists exactly the icons written.
 *
 * `flutter_launcher_icons` replaces the `icons` array wholesale and only touches
 * the colours when the config sets them; everything else (name, short_name,
 * start_url, display, orientation) is the project's and is preserved.
 */
export function buildWebManifest(existing: string | undefined, options: WebManifestOptions = {}): string {
  let manifest: Record<string, unknown> = {};
  if (existing && existing.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(existing);
    } catch {
      throw new Error('web/manifest.json is not valid JSON, so it was left untouched.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('web/manifest.json is not a JSON object, so it was left untouched.');
    }
    manifest = { ...(parsed as Record<string, unknown>) };
  } else {
    const name = options.appName || 'app';
    manifest = {
      name,
      short_name: name,
      start_url: '.',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#FFFFFF',
      description: '',
      orientation: 'portrait-primary',
      prefer_related_applications: false
    };
  }
  if (options.backgroundColorHex) manifest.background_color = options.backgroundColorHex.toUpperCase();
  if (options.themeColorHex) manifest.theme_color = options.themeColorHex.toUpperCase();
  const icons = WEB_ICON_SPECS
    .filter(spec => spec.manifest)
    .map(spec => ({ ...spec.manifest! }));
  manifest.icons = icons;
  return `${JSON.stringify(manifest, null, 4)}\n`;
}

/**
 * Normalizes the Linux output folder the user typed.
 *
 * The value comes from a text field, so it is treated as untrusted input: an
 * absolute path or one that climbs out of the project is rejected rather than
 * silently written somewhere unexpected.
 */
export function normalizeLinuxIconDir(input?: string): string {
  const raw = (input || '').trim().replace(/\\/g, '/');
  if (!raw) return DEFAULT_LINUX_ICON_DIR;
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) {
    throw new Error('The Linux icon folder must be relative to the project, not an absolute path.');
  }
  const parts = raw.split('/').filter(part => part !== '' && part !== '.');
  if (parts.includes('..')) {
    throw new Error('The Linux icon folder must stay inside the project (no "..").');
  }
  return parts.join('/');
}

/** Strips a project name down to something safe for a file name. */
export function linuxIconFileName(appName: string): string {
  const clean = (appName || 'app').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'app';
}

/** Writes the four platform file sets. Every path is project-relative. */
export class NativeDesktopIconWriter {
  /** Warnings from the last write, so a caller can surface a partial .ico. */
  public lastWarnings: string[] = [];
  /** `windows/runner/resources/app_icon.ico`, multi-size. */
  public writeWindows(projectRoot: string, icons: SizedPng[]): string[] {
    const resources = path.join(projectRoot, ...WINDOWS_RESOURCES_DIR.split('/'));
    if (!fs.existsSync(resources)) {
      throw new Error('Could not find windows/runner/resources, so the Windows .ico was not written.');
    }
    if (!icons.length) throw new Error('Windows icon export is incomplete. Re-open the preview and try again.');
    const entries = icons.map(icon => {
      assertSquarePng(icon.base64Png, icon.size, `Windows ${icon.size} px icon`);
      return { size: icon.size, png: pngBuffer(icon.base64Png) };
    });
    // A missing size is a warning, never a failure: an .ico with the sizes that
    // did arrive is always better than no icon at all, and the size list may grow
    // without every caller having to produce the new entry.
    const missing = WINDOWS_ICO_SIZES.filter(size => !icons.some(icon => icon.size === size));
    const ico = buildIco(entries);
    const destination = path.join(projectRoot, ...WINDOWS_ICON_PATH.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, ico);
    this.lastWarnings = missing.length
      ? [`The Windows .ico was written with ${entries.length} images; ${missing.join(', ')} px were not supplied.`]
      : [];
    return [WINDOWS_ICON_PATH];
  }

  /** `macos/Runner/Assets.xcassets/AppIcon.appiconset/` + Contents.json. */
  public writeMacos(projectRoot: string, icons: MacosIconFile[]): string[] {
    const assets = path.join(projectRoot, ...MACOS_ASSETS_DIR.split('/'));
    if (!fs.existsSync(assets)) {
      throw new Error('Could not find macos/Runner/Assets.xcassets, so the macOS icon set was not written.');
    }
    if (!icons.length) throw new Error('macOS icon export is incomplete. Re-open the preview and try again.');
    const dir = path.join(projectRoot, ...MACOS_APPSET_DIR.split('/'));
    const written: string[] = [];
    // Slots can share a file (16@2x and 32@1x are both 32 px); the first one wins
    // and the duplicate is verified to be byte-identical so a mismatch is caught.
    const byFile = new Map<string, MacosIconFile>();
    for (const icon of icons) {
      assertSquarePng(icon.base64Png, icon.size * icon.scale, `macOS ${icon.filename} (${icon.size}@${icon.scale}x)`);
      const existing = byFile.get(icon.filename);
      if (existing) {
        if (pngBuffer(existing.base64Png).compare(pngBuffer(icon.base64Png)) !== 0) {
          throw new Error(`macOS slots share ${icon.filename} but carry different pixels.`);
        }
        continue;
      }
      byFile.set(icon.filename, icon);
    }
    fs.mkdirSync(dir, { recursive: true });
    for (const [filename, icon] of byFile) {
      const destination = path.join(dir, filename);
      fs.writeFileSync(destination, pngBuffer(icon.base64Png));
      written.push(`${MACOS_APPSET_DIR}/${filename}`);
    }
    const contentsPath = path.join(dir, 'Contents.json');
    const existing = fs.existsSync(contentsPath) ? fs.readFileSync(contentsPath, 'utf8') : undefined;
    fs.writeFileSync(contentsPath, buildMacosContentsJson(icons, existing), 'utf8');
    written.push(`${MACOS_APPSET_DIR}/Contents.json`);
    return written;
  }

  /** The four PWA icons, the favicon, and a manifest.json that lists them. */
  public writeWeb(projectRoot: string, payload: WebIconPayload, options: WebManifestOptions = {}): string[] {
    const webDir = path.join(projectRoot, 'web');
    if (!fs.existsSync(webDir)) {
      throw new Error('Could not find the web/ folder, so the web icons were not written.');
    }
    const written: string[] = [];
    for (const spec of WEB_ICON_SPECS) {
      const data = payload[spec.key];
      if (!data) throw new Error(`Web icon export is missing ${spec.relativePath}.`);
      assertSquarePng(data, spec.size, `Web ${spec.relativePath}`);
      const destination = path.join(projectRoot, ...spec.relativePath.split('/'));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, pngBuffer(data));
      written.push(spec.relativePath);
    }
    const manifestPath = path.join(projectRoot, ...WEB_MANIFEST_PATH.split('/'));
    const existing = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : undefined;
    fs.writeFileSync(manifestPath, buildWebManifest(existing, options), 'utf8');
    written.push(WEB_MANIFEST_PATH);
    return written;
  }

  /**
   * Linux: PNGs only.
   *
   * `flutter_launcher_icons` has no Linux target and Flutter's Linux runner takes
   * its icon from the .desktop file used at packaging time, so nothing here can
   * be wired into the build. The studio says that plainly and writes a
   * freedesktop `hicolor/<N>x<N>/apps/<app>.png` tree the packaging step can copy.
   */
  public writeLinux(projectRoot: string, directory: string, appName: string, icons: SizedPng[]): string[] {
    const dir = normalizeLinuxIconDir(directory);
    if (!fs.existsSync(path.join(projectRoot, 'linux'))) {
      throw new Error('Could not find the linux/ folder, so the Linux icons were not written.');
    }
    if (!icons.length) throw new Error('Linux icon export is incomplete. Re-open the preview and try again.');
    const name = linuxIconFileName(appName);
    const written: string[] = [];
    for (const icon of icons) {
      assertSquarePng(icon.base64Png, icon.size, `Linux ${icon.size} px icon`);
      const relativePath = `${dir}/hicolor/${icon.size}x${icon.size}/apps/${name}.png`;
      const destination = path.join(projectRoot, ...relativePath.split('/'));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, pngBuffer(icon.base64Png));
      written.push(relativePath);
    }
    return written;
  }
}
