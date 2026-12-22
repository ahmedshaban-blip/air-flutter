import * as fs from 'fs';
import * as path from 'path';

import type { SplashConfig } from './index';

/**
 * Desktop splash support for the App Icon & Splash Studio.
 *
 * Android and iOS have an OS launch screen, and `flutter_native_splash` targets
 * them. Desktop has no launch-screen API, so three separate things are done here
 * and each one works on its own:
 *
 * 1. `window-background` — the runner paints the splash colour, so the window
 *    never flashes white before Flutter's first frame.
 * 2. `splash-window` — a small borderless window shows the same colour and logo
 *    from the runner, before Flutter runs, and closes on the first Flutter frame.
 * 3. `dart-splash` — a generated first route that paints the same colour and
 *    logo while the app initialises, so the hand-off from native to Flutter has
 *    no gap.
 *
 * Everything is native-mode only: parts 1 and 2 never touch `pubspec.yaml` and
 * never go through the package path. Every write is a marked block, so a second
 * run produces no diff and a revert restores the original bytes exactly.
 */

export type DesktopSplashPart = 'window-background' | 'splash-window' | 'dart-splash';
export type DesktopSplashPlatform = 'windows' | 'macos' | 'linux' | 'dart';
export type DesktopSplashStatus = 'applied' | 'unchanged' | 'skipped' | 'failed' | 'reverted';
export type DesktopSplashFileAction = 'created' | 'patched' | 'unchanged' | 'removed' | 'restored';

export interface DesktopSplashOptions {
  projectRoot: string;
  config: SplashConfig;
  /**
   * Which appearance the runner paints. The native window cannot follow the
   * system theme without extra work, so it is baked once; the Dart splash
   * always carries both colours and follows the platform brightness.
   */
  appearance?: 'light' | 'dark';
  /** Defaults to all three parts. */
  parts?: DesktopSplashPart[];
  /** Compute the changes and report them without writing anything. */
  dryRun?: boolean;
  /** Remove everything a previous run added, restoring the original bytes. */
  revert?: boolean;
  /**
   * How long the macOS splash window stays up. macOS exposes no first-frame
   * callback to the app, so that platform holds the splash for this long;
   * Windows and Linux close on the real first frame.
   */
  holdMilliseconds?: number;
  /**
   * Per-target artwork and scale for Windows, macOS and Linux.
   *
   * A target that carries its own image embeds that image instead of the shared
   * splash logo, and its `scalePercent` replaces the shared 45% box, so the three
   * desktop targets can ship different artwork at different sizes from one run.
   * Targets without an entry keep the shared logo and geometry.
   */
  platformLogos?: Partial<Record<DesktopSplashPlatform, DesktopSplashPlatformLogo>>;
}

export interface DesktopSplashPlatformLogo {
  /** Data URL or bare base64 PNG/JPEG for this target only. */
  imageBase64?: string;
  /** Share of the window's short side the logo fills, in percent. */
  scalePercent?: number;
}

export interface DesktopSplashFileReport {
  relativePath: string;
  action: DesktopSplashFileAction;
}

export interface DesktopSplashPartReport {
  part: DesktopSplashPart;
  platform: DesktopSplashPlatform;
  status: DesktopSplashStatus;
  /** Why the part was skipped or failed, in words a user can act on. */
  reason?: string;
  files: DesktopSplashFileReport[];
  warnings: string[];
}

export interface DesktopSplashResult {
  ok: boolean;
  parts: DesktopSplashPartReport[];
  writtenFiles: string[];
  warnings: string[];
  /** Exact manual steps for anything that could not be wired automatically. */
  instructions: string[];
  /** True when a failure rolled back files this call had already written. */
  rolledBack: boolean;
  error?: string;
}

const MARKER = 'air-flutter:splash';
const DEFAULT_HOLD_MS = 900;

/**
 * The splash window's geometry, in one place so the generated runner code and the
 * panel preview cannot drift apart. Every number here is used by the writers below
 * and is read back by the preview.
 */
export const DESKTOP_SPLASH_GEOMETRY = {
  /** Logical window size, before DPI scaling. */
  window: { width: 480, height: 320 },
  /** Windows: device pixels = logical * (dpi / 96). */
  referenceDpi: 96,
  /**
   * Windows and macOS: the logo fits inside this share of the shorter side.
   * This is the shared default; a per-target scale replaces it at plan time.
   */
  logoBoxRatio: 0.45,
  /** macOS: the logo view is centred in a frame of this share of the window. */
  macosLogoFrameRatio: 0.5,
  /** Linux scales the logo into a fixed box of this many pixels. */
  linuxLogoBox: 160
} as const;
const MAX_LOGO_BYTES = 256 * 1024;
const LOGO_EXTENSIONS = ['.png', '.jpg', '.jpeg'];
// ^9.0.0 resolves on current stable Flutter (Dart 3.6); 9.1.4 needs a much
// newer SDK and would fail `flutter pub get` on an ordinary stable install.
const FLUTTER_BLOC_VERSION = '^9.0.0';
const SPLASH_FEATURE_DIR = 'lib/features/splash';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface LogoAsset {
  relativePath: string;
  bytes: Buffer;
  base64: string;
}

interface PartContext {
  projectRoot: string;
  colour: Rgb;
  darkColour: Rgb;
  logo?: LogoAsset;
  /**
   * The share of the window's short side the logo fills for the part being
   * planned. Each target sets its own before its parts are planned, so a
   * per-target scale reaches the generated runner code.
   */
  ratio: number;
  holdMilliseconds: number;
  warnings: string[];
  instructions: string[];
}

interface PlannedFile {
  relativePath: string;
  /** Full new contents. Ignored when `remove` is set. */
  content?: string;
  remove?: boolean;
}

interface PartPlan {
  /** Edits to existing files, applied in order to the file's original bytes. */
  patches: TextPatch[];
  /** Marked blocks to remove when reverting. */
  reverts: { relativePath: string; blockIds: string[] }[];
  /** Files the part owns wholesale (generated sources). */
  create: PlannedFile[];
  /** Files the part deletes when reverting. */
  remove: string[];
  warnings: string[];
  instructions: string[];
}

function emptyPlan(): PartPlan {
  return { patches: [], reverts: [], create: [], remove: [], warnings: [], instructions: [] };
}

// ---------------------------------------------------------------------------
// Colour handling
// ---------------------------------------------------------------------------

/** Accepts `#rgb`, `rgb`, `#rrggbb`, `rrggbb` and `#aarrggbb`, with or without `#`. */
export function parseDesktopColour(value: string | undefined): Rgb | undefined {
  if (!value || typeof value !== 'string') {
    return undefined;
  }
  let hex = value.trim();
  if (hex.startsWith('#')) {
    hex = hex.slice(1);
  }
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    hex = hex
      .split('')
      .map(character => character + character)
      .join('');
  }
  if (/^[0-9a-f]{8}$/i.test(hex)) {
    hex = hex.slice(2);
  }
  if (!/^[0-9a-f]{6}$/i.test(hex)) {
    return undefined;
  }
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16)
  };
}

function cssColour(colour: Rgb): string {
  const hex = (value: number) => value.toString(16).padStart(2, '0');
  return `#${hex(colour.r)}${hex(colour.g)}${hex(colour.b)}`;
}

function rgbTuple(colour: Rgb): string {
  return `0x${colour.r.toString(16).padStart(2, '0')}, 0x${colour.g
    .toString(16)
    .padStart(2, '0')}, 0x${colour.b.toString(16).padStart(2, '0')}`;
}

function swiftColour(colour: Rgb): string {
  const channel = (value: number) => (value / 255).toFixed(6);
  return `NSColor(srgbRed: ${channel(colour.r)}, green: ${channel(
    colour.g
  )}, blue: ${channel(colour.b)}, alpha: 1.0)`;
}

function dartColour(colour: Rgb): string {
  const hex = (value: number) => value.toString(16).padStart(2, '0').toUpperCase();
  return `Color(0xFF${hex(colour.r)}${hex(colour.g)}${hex(colour.b)})`;
}

/**
 * The window colour for this run.
 *
 * An untouched colour field arrives as an empty string, which is not a mistake the
 * user made: it means "nothing chosen yet". That case falls back to white with a
 * warning instead of failing the whole run, and the message never interpolates an
 * empty value. A value that is present but unparseable is still an error, because
 * that one really is wrong.
 */
function resolveColour(config: SplashConfig, appearance: 'light' | 'dark', warnings: string[]): Rgb {
  const preferred = appearance === 'dark' ? config.color_dark : config.color;
  const fallback = appearance === 'dark' ? config.color : config.color_dark;
  const candidates = [preferred, fallback].map(value => (value === undefined || value === null ? '' : String(value).trim()));
  const chosen = candidates.find(value => value.length > 0);
  if (!chosen) {
    warnings.push('No splash colour is set yet, so the desktop splash uses white. Pick a colour above to change it.');
    return { r: 255, g: 255, b: 255 };
  }
  const parsed = parseDesktopColour(chosen);
  if (!parsed) {
    throw new Error(
      `Splash colour "${chosen}" is not a hex colour. Use #rgb or #rrggbb, with or without the leading #.`
    );
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// Logo handling
// ---------------------------------------------------------------------------

function readLogo(
  projectRoot: string,
  relativePath: string | undefined,
  warnings: string[]
): LogoAsset | undefined {
  if (!relativePath) {
    warnings.push('No splash logo is configured, so the desktop splash shows the colour only.');
    return undefined;
  }
  const segments = relativePath.replace(/\\/g, '/').split('/');
  if (segments.includes('..')) {
    warnings.push(`Splash logo path "${relativePath}" points outside the project, so it was ignored.`);
    return undefined;
  }
  const extension = path.extname(relativePath).toLowerCase();
  if (!LOGO_EXTENSIONS.includes(extension)) {
    warnings.push(
      `Splash logo "${relativePath}" is not a PNG or JPEG, and the desktop runners can only decode ` +
        'those without adding a dependency, so the splash shows the colour only.'
    );
    return undefined;
  }
  const absolute = path.join(projectRoot, ...segments);
  if (!fs.existsSync(absolute)) {
    warnings.push(`Splash logo "${relativePath}" does not exist, so the splash shows the colour only.`);
    return undefined;
  }
  const bytes = fs.readFileSync(absolute);
  if (bytes.length === 0) {
    warnings.push(`Splash logo "${relativePath}" is empty, so the splash shows the colour only.`);
    return undefined;
  }
  if (bytes.length > MAX_LOGO_BYTES) {
    warnings.push(
      `Splash logo "${relativePath}" is ${Math.round(bytes.length / 1024)} KB; the desktop splash ` +
        `embeds it in the runner source and only accepts up to ${MAX_LOGO_BYTES / 1024} KB, so the ` +
        'splash shows the colour only. Use a smaller logo for desktop.'
    );
    return undefined;
  }
  return { relativePath, bytes, base64: bytes.toString('base64') };
}

/**
 * The Linux logo box, in device-independent pixels, for a given short-side ratio.
 * The GTK writer scales the artwork into a fixed box, so the ratio has to be
 * turned into pixels here.
 */
function linuxLogoBox(ratio: number): number {
  return Math.max(1, Math.round(DESKTOP_SPLASH_GEOMETRY.window.height * ratio));
}

/**
 * Decodes artwork the studio baked for one desktop target. The studio sends a
 * data URL; anything the runner cannot embed is reported and skipped so that
 * target falls back to the shared logo instead of shipping a broken splash.
 */
function decodeStudioLogo(dataUrl: string, platform: DesktopSplashPlatform, warnings: string[]): LogoAsset | undefined {
  const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0) {
    warnings.push(`The ${platform} splash artwork is empty, so ${platform} falls back to the shared splash logo.`);
    return undefined;
  }
  if (bytes.length > MAX_LOGO_BYTES) {
    warnings.push(
      `The ${platform} splash artwork is ${Math.round(bytes.length / 1024)} KB; the runner embeds it in ` +
        `source and only accepts up to ${MAX_LOGO_BYTES / 1024} KB, so ${platform} falls back to the ` +
        'shared splash logo.'
    );
    return undefined;
  }
  return { relativePath: `studio:${platform}`, bytes, base64: bytes.toString('base64') };
}

/** C array of the logo bytes, 16 per line, so the generated header stays readable. */
function cByteArray(bytes: Buffer): string[] {
  const lines: string[] = [];
  for (let index = 0; index < bytes.length; index += 16) {
    const chunk = Array.from(bytes.subarray(index, index + 16))
      .map(byte => `0x${byte.toString(16).padStart(2, '0')}`)
      .join(', ');
    lines.push(`    ${chunk}${index + 16 < bytes.length ? ',' : ''}`);
  }
  return lines;
}

/** C string literal chunks joined by the compiler, so no line gets absurdly long. */
function cStringChunks(value: string, indent: string, width = 96): string[] {
  const lines: string[] = [];
  for (let index = 0; index < value.length; index += width) {
    const chunk = value.slice(index, index + width);
    lines.push(`${indent}"${chunk}"`);
  }
  return lines.length > 0 ? lines : [`${indent}""`];
}

/** Swift base64 chunks inside one multi-line literal; the decoder ignores the newlines. */
function swiftBase64Chunks(value: string, width = 96): string[] {
  const lines: string[] = [];
  for (let index = 0; index < value.length; index += width) {
    lines.push(value.slice(index, index + width));
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Marked-block patch engine
// ---------------------------------------------------------------------------

type PatchStyle = 'insert-after' | 'insert-before' | 'replace-line' | 'append';

interface TextPatch {
  relativePath: string;
  style: PatchStyle;
  /** Marker id; also the key used to find the block again. */
  blockId: string;
  /**
   * Candidate anchor lines, first match wins. Matching ignores indentation and
   * requires exactly one hit, so an edited runner stops the write instead of
   * being clobbered.
   */
  anchors?: string[];
  /**
   * Compare anchors byte for byte, indentation included. YAML needs this: a
   * pubspec has both a top-level `flutter:` and a nested one under
   * `dependencies:`.
   */
  exactAnchors?: boolean;
  /** Lines added inside the block, relative to the anchor's indentation. */
  lines: string[];
}

interface TextDocument {
  lines: string[];
  eol: string;
  finalNewline: boolean;
}

function toDocument(content: string): TextDocument {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const finalNewline = lines.length > 0 && lines[lines.length - 1] === '';
  if (finalNewline) {
    lines.pop();
  }
  return { lines, eol, finalNewline };
}

function fromDocument(document: TextDocument): string {
  return document.lines.join(document.eol) + (document.finalNewline ? document.eol : '');
}

function indentOf(line: string): string {
  const match = /^[ \t]*/.exec(line);
  return match ? match[0] : '';
}

function beginMarker(blockId: string, indent: string, replace: boolean, prefix: string): string {
  return `${indent}${prefix} ${MARKER}:${blockId}:begin${replace ? ' replace' : ''}`;
}

function endMarker(blockId: string, indent: string, prefix: string): string {
  return `${indent}${prefix} ${MARKER}:${blockId}:end`;
}

interface BlockLocation {
  start: number;
  end: number;
  indent: string;
  /** Comment syntax of the file the block lives in (`//` or `#`). */
  prefix: string;
}

/** YAML only knows `#` comments, so markers follow the file's own syntax. */
function markerPrefix(relativePath: string): string {
  return /\.ya?ml$/i.test(relativePath) ? '#' : '//';
}

function findBlock(document: TextDocument, blockId: string): BlockLocation | undefined {
  const beginPattern = new RegExp(`^(//|#) ${MARKER}:${blockId}:begin( replace)?$`);
  for (let index = 0; index < document.lines.length; index += 1) {
    const line = document.lines[index];
    const match = beginPattern.exec(line.trim());
    if (!match) {
      continue;
    }
    const prefix = match[1];
    const indent = indentOf(line);
    for (let cursor = index + 1; cursor < document.lines.length; cursor += 1) {
      if (document.lines[cursor].trim() === `${prefix} ${MARKER}:${blockId}:end`) {
        return { start: index, end: cursor, indent, prefix };
      }
    }
    return undefined;
  }
  return undefined;
}

function buildBlock(
  patch: TextPatch,
  indent: string,
  prefix: string,
  originalLine?: string
): string[] {
  const block: string[] = [
    beginMarker(patch.blockId, indent, patch.style === 'replace-line', prefix)
  ];
  if (originalLine !== undefined) {
    block.push(`${indent}${prefix} ${originalLine.trim()}`);
  }
  for (const line of patch.lines) {
    block.push(line.length > 0 ? `${indent}${line}` : '');
  }
  block.push(endMarker(patch.blockId, indent, prefix));
  return block;
}

function findAnchor(
  document: TextDocument,
  anchors: string[],
  relativePath: string,
  exact: boolean
): number {
  for (const anchor of anchors) {
    const wanted = anchor.trim();
    const matches: number[] = [];
    for (let index = 0; index < document.lines.length; index += 1) {
      const line = document.lines[index];
      const hit = exact ? line.replace(/\s+$/, '') === anchor : line.trim() === wanted;
      if (hit) {
        matches.push(index);
      }
    }
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length > 1) {
      throw new Error(
        `${relativePath} contains the line "${wanted}" ${matches.length} times, so Air Flutter ` +
          'cannot tell which one is the Flutter template anchor. Nothing was changed.'
      );
    }
  }
  throw new Error(
    `${relativePath} does not match the Flutter template this studio knows how to patch ` +
      `(looked for: ${anchors.map(anchor => `"${anchor.trim()}"`).join(', ')}). ` +
      'The file was probably edited by hand, so it was left untouched.'
  );
}

interface PatchResult {
  content: string;
  changed: boolean;
}

/** Applies one patch, or reports that the block is already exactly as generated. */
function applyPatch(content: string, patch: TextPatch): PatchResult {
  const document = toDocument(content);
  const existing = findBlock(document, patch.blockId);
  const prefix = markerPrefix(patch.relativePath);
  if (patch.style === 'append') {
    const block = buildBlock(patch, '', prefix);
    if (existing) {
      const current = document.lines.slice(existing.start, existing.end + 1);
      if (current.length === block.length && current.every((line, index) => line === block[index])) {
        return { content, changed: false };
      }
      document.lines.splice(existing.start, current.length, ...block);
      return { content: fromDocument(document), changed: true };
    }
    // No separator line and no final-newline change: the block carries its own
    // leading blank line, so removing it restores the file byte for byte.
    document.lines.push(...block);
    return { content: fromDocument(document), changed: true };
  }

  const anchorIndex = existing
    ? -1
    : findAnchor(document, patch.anchors ?? [], patch.relativePath, patch.exactAnchors === true);
  const indent = existing ? existing.indent : indentOf(document.lines[anchorIndex]);
  // A replaced line is kept commented out inside the block; reusing it keeps a
  // second run byte-identical to the first.
  let originalLine: string | undefined;
  if (patch.style === 'replace-line') {
    if (existing) {
      const first = document.lines[existing.start + 1] ?? '';
      originalLine = first.trim().startsWith(`${existing.prefix} `)
        ? first.trim().slice(existing.prefix.length + 1)
        : undefined;
    } else {
      originalLine = document.lines[anchorIndex];
    }
  }
  const block = buildBlock(patch, indent, existing ? existing.prefix : prefix, originalLine);

  if (existing) {
    const current = document.lines.slice(existing.start, existing.end + 1);
    if (current.length === block.length && current.every((line, index) => line === block[index])) {
      return { content, changed: false };
    }
    document.lines.splice(existing.start, current.length, ...block);
    return { content: fromDocument(document), changed: true };
  }

  switch (patch.style) {
    case 'insert-after':
      document.lines.splice(anchorIndex + 1, 0, ...block);
      break;
    case 'insert-before':
      document.lines.splice(anchorIndex, 0, ...block);
      break;
    case 'replace-line':
      document.lines.splice(anchorIndex, 1, ...block);
      break;
  }
  return { content: fromDocument(document), changed: true };
}

/** Removes a marked block, restoring a replaced line verbatim. */
function revertPatch(content: string, blockId: string): PatchResult {
  const document = toDocument(content);
  const existing = findBlock(document, blockId);
  if (!existing) {
    return { content, changed: false };
  }
  const block = document.lines.slice(existing.start, existing.end + 1);
  const body = block.slice(1, -1);
  const restored: string[] = [];
  // A replaced line is kept commented out inside the block, so reverting is exact.
  if (block[0].trim().endsWith(':begin replace') && body.length >= 2) {
    const commented = body[0];
    const comment = `${existing.prefix} `;
    const prefixIndex = commented.indexOf(comment);
    restored.push(`${indentOf(commented)}${commented.slice(prefixIndex + comment.length)}`);
  }
  document.lines.splice(existing.start, block.length, ...restored);
  return { content: fromDocument(document), changed: true };
}

function readProjectFile(projectRoot: string, relativePath: string): string | undefined {
  const absolute = path.join(projectRoot, ...relativePath.split('/'));
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : undefined;
}

// ---------------------------------------------------------------------------
// Windows: window background brush + borderless splash window
// ---------------------------------------------------------------------------

const WINDOWS_SPLASH_HEADER = 'windows/runner/air_flutter_splash.h';
const WINDOWS_MAIN = 'windows/runner/main.cpp';
const WINDOWS_FLUTTER_WINDOW = 'windows/runner/flutter_window.cpp';
const WINDOWS_WIN32_WINDOW = 'windows/runner/win32_window.cpp';

function windowsSplashHeader(colour: Rgb, logo: LogoAsset | undefined, logoBoxRatio: number): string {
  const logoLines = logo
    ? [
        'inline LogoData Logo() {',
        '  static const unsigned char kBytes[] = {',
        ...cByteArray(logo.bytes),
        '  };',
        '  return LogoData{kBytes, sizeof(kBytes)};',
        '}'
      ]
    : ['inline LogoData Logo() { return LogoData{nullptr, 0}; }'];

  return [
    '// Generated by the Air Flutter App Icon & Splash Studio.',
    '//',
    '// Desktop splash for Windows, in two parts:',
    '//   1. kSplashColour is the window class background brush the runner paints,',
    '//      so the window never flashes white before Flutter\'s first frame.',
    '//   2. SplashWindow shows the same colour and logo in a borderless window',
    '//      before Flutter runs, and closes on Flutter\'s first frame.',
    '//',
    '// Generated file: reverting the studio in Air Flutter removes it again.',
    '',
    '#ifndef RUNNER_AIR_FLUTTER_SPLASH_H_',
    '#define RUNNER_AIR_FLUTTER_SPLASH_H_',
    '',
    '#include <windows.h>',
    '',
    '#include <objidl.h>',
    '',
    '#include <algorithm>',
    '#include <cstring>',
    '// The runner is built with NOMINMAX and <gdiplus.h> uses min/max unqualified.',
    'namespace Gdiplus {',
    'using std::max;',
    'using std::min;',
    '}  // namespace Gdiplus',
    '#include <gdiplus.h>',
    '',
    '#ifdef _MSC_VER',
    '#pragma comment(lib, "gdiplus.lib")',
    '#endif',
    '',
    'namespace air_flutter_splash {',
    '',
    `constexpr COLORREF kSplashColour = RGB(${rgbTuple(colour)});`,
    '',
    'struct LogoData {',
    '  const unsigned char* bytes;',
    '  size_t size;',
    '};',
    '',
    '// The splash logo, embedded so the splash window needs no runtime asset.',
    ...logoLines,
    '',
    'class SplashWindow {',
    ' public:',
    '  // Creates and shows the splash window. Safe to call more than once.',
    '  static void Show() {',
    '    if (Handle() != nullptr) {',
    '      return;',
    '    }',
    '    Gdiplus::GdiplusStartupInput input;',
    '    if (Gdiplus::GdiplusStartup(&Token(), &input, nullptr) != Gdiplus::Ok) {',
    '      return;',
    '    }',
    '    Started() = true;',
    '',
    '    constexpr wchar_t kClassName[] = L"AIR_FLUTTER_SPLASH_WINDOW";',
    '    WNDCLASS window_class{};',
    '    window_class.hCursor = ::LoadCursor(nullptr, IDC_ARROW);',
    '    window_class.lpszClassName = kClassName;',
    '    window_class.style = CS_HREDRAW | CS_VREDRAW;',
    '    window_class.hInstance = ::GetModuleHandle(nullptr);',
    '    window_class.hbrBackground = ::CreateSolidBrush(kSplashColour);',
    '    window_class.lpfnWndProc = &SplashWindow::WindowProc;',
    '    if (::RegisterClass(&window_class) == 0 &&',
    '        ::GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {',
    '      return;',
    '    }',
    '',
    '    const double scale = DpiScale();',
    `    const int width = static_cast<int>(${DESKTOP_SPLASH_GEOMETRY.window.width} * scale);`,
    `    const int height = static_cast<int>(${DESKTOP_SPLASH_GEOMETRY.window.height} * scale);`,
    '',
    '    RECT work_area{};',
    '    if (!::SystemParametersInfo(SPI_GETWORKAREA, 0, &work_area, 0)) {',
    '      work_area = RECT{0, 0, ::GetSystemMetrics(SM_CXSCREEN),',
    '                       ::GetSystemMetrics(SM_CYSCREEN)};',
    '    }',
    '    const int x =',
    '        work_area.left + ((work_area.right - work_area.left) - width) / 2;',
    '    const int y =',
    '        work_area.top + ((work_area.bottom - work_area.top) - height) / 2;',
    '',
    '    Handle() = ::CreateWindowEx(WS_EX_TOOLWINDOW, kClassName, L"", WS_POPUP, x,',
    '                                y, width, height, nullptr, nullptr,',
    '                                ::GetModuleHandle(nullptr), nullptr);',
    '    if (Handle() == nullptr) {',
    '      return;',
    '    }',
    '    ::ShowWindow(Handle(), SW_SHOWNOACTIVATE);',
    '    ::UpdateWindow(Handle());',
    '  }',
    '',
    '  // Closes the splash window; the runner calls this from the first-frame',
    '  // callback, on the platform thread.',
    '  static void Close() {',
    '    if (Handle() != nullptr) {',
    '      ::DestroyWindow(Handle());',
    '      Handle() = nullptr;',
    '    }',
    '    if (Started()) {',
    '      Gdiplus::GdiplusShutdown(Token());',
    '      Started() = false;',
    '    }',
    '  }',
    '',
    ' private:',
    '  static HWND& Handle() {',
    '    static HWND handle = nullptr;',
    '    return handle;',
    '  }',
    '',
    '  static ULONG_PTR& Token() {',
    '    static ULONG_PTR token = 0;',
    '    return token;',
    '  }',
    '',
    '  static bool& Started() {',
    '    static bool started = false;',
    '    return started;',
    '  }',
    '',
    '  static double DpiScale() {',
    '    HDC screen = ::GetDC(nullptr);',
    '    if (screen == nullptr) {',
    '      return 1.0;',
    '    }',
    '    const int dpi = ::GetDeviceCaps(screen, LOGPIXELSX);',
    '    ::ReleaseDC(nullptr, screen);',
    '    return dpi > 0 ? static_cast<double>(dpi) / 96.0 : 1.0;',
    '  }',
    '',
    '  static LRESULT CALLBACK WindowProc(HWND window, UINT message, WPARAM wparam,',
    '                                     LPARAM lparam) {',
    '    switch (message) {',
    '      case WM_ERASEBKGND:',
    '        return 1;',
    '      case WM_PAINT:',
    '        Paint(window);',
    '        return 0;',
    '      default:',
    '        return ::DefWindowProc(window, message, wparam, lparam);',
    '    }',
    '  }',
    '',
    '  static void Paint(HWND window) {',
    '    PAINTSTRUCT paint{};',
    '    HDC dc = ::BeginPaint(window, &paint);',
    '    RECT area{};',
    '    ::GetClientRect(window, &area);',
    '    HBRUSH brush = ::CreateSolidBrush(kSplashColour);',
    '    ::FillRect(dc, &area, brush);',
    '    ::DeleteObject(brush);',
    '',
    '    const LogoData logo = Logo();',
    '    if (logo.bytes != nullptr && logo.size > 0) {',
    '      DrawLogo(dc, area, logo);',
    '    }',
    '    ::EndPaint(window, &paint);',
    '  }',
    '',
    '  static void DrawLogo(HDC dc, const RECT& area, const LogoData& logo) {',
    '    HGLOBAL memory = ::GlobalAlloc(GMEM_MOVEABLE, logo.size);',
    '    if (memory == nullptr) {',
    '      return;',
    '    }',
    '    void* target = ::GlobalLock(memory);',
    '    if (target == nullptr) {',
    '      ::GlobalFree(memory);',
    '      return;',
    '    }',
    '    std::memcpy(target, logo.bytes, logo.size);',
    '    ::GlobalUnlock(memory);',
    '',
    '    IStream* stream = nullptr;',
    '    if (::CreateStreamOnHGlobal(memory, TRUE, &stream) != S_OK) {',
    '      ::GlobalFree(memory);',
    '      return;',
    '    }',
    '    Gdiplus::Bitmap* bitmap = Gdiplus::Bitmap::FromStream(stream);',
    '    stream->Release();',
    '    if (bitmap == nullptr || bitmap->GetLastStatus() != Gdiplus::Ok) {',
    '      delete bitmap;',
    '      return;',
    '    }',
    '',
    '    const int width = area.right - area.left;',
    '    const int height = area.bottom - area.top;',
    `    const double box = std::min(width, height) * ${logoBoxRatio};`,
    '    const double source_width = static_cast<double>(bitmap->GetWidth());',
    '    const double source_height = static_cast<double>(bitmap->GetHeight());',
    '    double ratio = 1.0;',
    '    if (source_width > 0 && source_height > 0) {',
    '      ratio = std::min(box / source_width, box / source_height);',
    '    }',
    '    const int logo_width = std::max(1, static_cast<int>(source_width * ratio));',
    '    const int logo_height = std::max(1, static_cast<int>(source_height * ratio));',
    '    const Gdiplus::Rect destination((width - logo_width) / 2,',
    '                                   (height - logo_height) / 2, logo_width,',
    '                                   logo_height);',
    '',
    '    Gdiplus::Graphics graphics(dc);',
    '    graphics.SetCompositingMode(Gdiplus::CompositingModeSourceOver);',
    '    graphics.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);',
    '    graphics.SetSmoothingMode(Gdiplus::SmoothingModeHighQuality);',
    '    graphics.DrawImage(bitmap, destination, 0, 0, bitmap->GetWidth(),',
    '                       bitmap->GetHeight(), Gdiplus::UnitPixel);',
    '    delete bitmap;',
    '  }',
    '};',
    '',
    '}  // namespace air_flutter_splash',
    '',
    '#endif  // RUNNER_AIR_FLUTTER_SPLASH_H_',
    ''
  ].join('\n');
}

function planWindows(projectRoot: string, context: PartContext, part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();
  const colour = context.colour;

  if (part === 'window-background') {
    plan.patches.push({
      relativePath: WINDOWS_WIN32_WINDOW,
      style: 'replace-line',
      blockId: 'window-background',
      anchors: [
        'window_class.hbrBackground = 0;',
        'window_class.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);',
        'window_class_->hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);'
      ],
      lines: [`window_class.hbrBackground = ::CreateSolidBrush(RGB(${rgbTuple(colour)}));`]
    });
    return plan;
  }

  // Splash window: a generated header, plus two hooks in the runner.
  const flutterWindow = readProjectFile(projectRoot, WINDOWS_FLUTTER_WINDOW) ?? '';
  const patches = plan.patches;
  patches.push(
    {
      relativePath: WINDOWS_MAIN,
      style: 'insert-after',
      blockId: 'splash-include',
      anchors: ['#include "utils.h"'],
      lines: [`#include "${path.posix.basename(WINDOWS_SPLASH_HEADER)}"`]
    },
    {
      relativePath: WINDOWS_MAIN,
      style: 'insert-after',
      blockId: 'splash-show',
      anchors: ['::CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);'],
      lines: ['air_flutter_splash::SplashWindow::Show();']
    },
    {
      relativePath: WINDOWS_FLUTTER_WINDOW,
      style: 'insert-after',
      blockId: 'splash-close-include',
      anchors: ['#include "flutter_window.h"'],
      lines: [`#include "${path.posix.basename(WINDOWS_SPLASH_HEADER)}"`]
    }
  );

  if (flutterWindow.includes('SetNextFrameCallback')) {
    patches.push({
      relativePath: WINDOWS_FLUTTER_WINDOW,
      style: 'insert-after',
      blockId: 'splash-close',
      anchors: ['this->Show();'],
      lines: ['air_flutter_splash::SplashWindow::Close();']
    });
  } else {
    patches.push({
      relativePath: WINDOWS_FLUTTER_WINDOW,
      style: 'insert-after',
      blockId: 'splash-close-callback',
      anchors: ['SetChildContent(flutter_controller_->view()->GetNativeWindow());'],
      lines: [
        'flutter_controller_->engine()->SetNextFrameCallback([&]() {',
        '  air_flutter_splash::SplashWindow::Close();',
        '});'
      ]
    });
    plan.warnings.push(
      'The Windows runner has no first-frame callback, so one was added after the Flutter view is ' +
        'attached. That is how the splash window knows when to close.'
    );
  }

  plan.create.push({
    relativePath: WINDOWS_SPLASH_HEADER,
    content: windowsSplashHeader(colour, context.logo, context.ratio)
  });
  return plan;
}

function revertWindows(part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();
  if (part === 'window-background') {
    plan.reverts.push({ relativePath: WINDOWS_WIN32_WINDOW, blockIds: ['window-background'] });
    return plan;
  }
  plan.reverts.push(
    { relativePath: WINDOWS_MAIN, blockIds: ['splash-show', 'splash-include'] },
    {
      relativePath: WINDOWS_FLUTTER_WINDOW,
      blockIds: ['splash-close', 'splash-close-callback', 'splash-close-include']
    }
  );
  plan.remove.push(WINDOWS_SPLASH_HEADER);
  return plan;
}

// ---------------------------------------------------------------------------
// macOS: window background colour + borderless splash window
// ---------------------------------------------------------------------------

const MACOS_MAIN_WINDOW = 'macos/Runner/MainFlutterWindow.swift';
const MACOS_FRAME_ANCHOR = 'self.setFrame(windowFrame, display: true)';

function macosSplashClass(logoBoxRatio: number): string {
  // The macOS image view is centred in a frame slightly larger than the logo box,
  // exactly as the shared 0.45 box sits inside the 0.5 frame today.
  const frameRatio = logoBoxRatio * (DESKTOP_SPLASH_GEOMETRY.macosLogoFrameRatio / DESKTOP_SPLASH_GEOMETRY.logoBoxRatio);
  return [
    '',
    '// Generated by the Air Flutter App Icon & Splash Studio.',
    '//',
    '// macOS has no launch-screen API and the embedder exposes no first-frame',
    '// callback to the app, so this borderless window is held for a fixed time',
    '// while the engine starts, then ordered out. Reverting the studio in Air',
    '// Flutter removes it again.',
    'final class AirFlutterSplashWindow {',
    '  private static var window: NSWindow?',
    '',
    '  static func present(colour: NSColor, logoBase64: String?, holdMilliseconds: Int) {',
    '    guard window == nil else { return }',
    `    let size = NSSize(width: ${DESKTOP_SPLASH_GEOMETRY.window.width}, height: ${DESKTOP_SPLASH_GEOMETRY.window.height})`,
    '    let splash = NSWindow(contentRect: NSRect(origin: .zero, size: size),',
    '                          styleMask: .borderless,',
    '                          backing: .buffered,',
    '                          defer: false)',
    '    splash.backgroundColor = colour',
    '    splash.isOpaque = true',
    '    splash.hasShadow = true',
    '    splash.level = .floating',
    '    splash.ignoresMouseEvents = true',
    '',
    '    let container = NSView(frame: NSRect(origin: .zero, size: size))',
    '    container.wantsLayer = true',
    '    container.layer?.backgroundColor = colour.cgColor',
    '    splash.contentView = container',
    '',
    '    if let encoded = logoBase64,',
    '       let data = Data(base64Encoded: encoded, options: .ignoreUnknownCharacters),',
    '       let image = NSImage(data: data) {',
    `      let logo = NSImageView(frame: NSRect(x: size.width * ${(1 - frameRatio) / 2},`,
    `                                           y: size.height * ${(1 - frameRatio) / 2},`,
    `                                           width: size.width * ${frameRatio},`,
    `                                           height: size.height * ${frameRatio}))`,
    '      logo.image = image',
    '      logo.imageScaling = .scaleProportionallyUpOrDown',
    '      logo.imageAlignment = .alignCenter',
    '      container.addSubview(logo)',
    '    }',
    '',
    '    splash.center()',
    '    splash.orderFrontRegardless()',
    '    window = splash',
    '',
    '    let delay = Double(max(holdMilliseconds, 0)) / 1000.0',
    '    DispatchQueue.main.asyncAfter(deadline: .now() + delay) { close() }',
    '  }',
    '',
    '  static func close() {',
    '    window?.orderOut(nil)',
    '    window = nil',
    '  }',
    '}',
    ''
  ].join('\n');
}

function planMacos(context: PartContext, part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();

  if (part === 'window-background') {
    plan.patches.push({
      relativePath: MACOS_MAIN_WINDOW,
      style: 'insert-after',
      blockId: 'window-background',
      anchors: [MACOS_FRAME_ANCHOR],
      lines: [
        `self.backgroundColor = ${swiftColour(context.colour)}`,
        `flutterViewController.backgroundColor = ${swiftColour(context.colour)}`
      ]
    });
    return plan;
  }

  const present = context.logo
    ? [
        'AirFlutterSplashWindow.present(',
        `  colour: ${swiftColour(context.colour)},`,
        '  logoBase64: """',
        ...swiftBase64Chunks(context.logo.base64).map(chunk => `  ${chunk}`),
        '  """,',
        `  holdMilliseconds: ${context.holdMilliseconds})`
      ]
    : [
        'AirFlutterSplashWindow.present(',
        `  colour: ${swiftColour(context.colour)},`,
        '  logoBase64: nil,',
        `  holdMilliseconds: ${context.holdMilliseconds})`
      ];

  plan.patches.push(
    {
      relativePath: MACOS_MAIN_WINDOW,
      style: 'insert-after',
      blockId: 'splash-window',
      anchors: [MACOS_FRAME_ANCHOR],
      lines: present
    },
    {
      relativePath: MACOS_MAIN_WINDOW,
      style: 'append',
      blockId: 'splash-window-class',
      lines: macosSplashClass(context.ratio).split('\n')
    }
  );
  plan.warnings.push(
    'macOS has no first-frame callback in the embedder, so the splash window is held for ' +
      `${context.holdMilliseconds} ms instead of waiting for Flutter's first frame.`
  );
  return plan;
}

function revertMacos(part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();
  const blockIds =
    part === 'window-background' ? ['window-background'] : ['splash-window', 'splash-window-class'];
  plan.reverts.push({ relativePath: MACOS_MAIN_WINDOW, blockIds });
  return plan;
}

// ---------------------------------------------------------------------------
// Linux: GTK window background + GTK splash window
// ---------------------------------------------------------------------------

const LINUX_APPLICATION = 'linux/runner/my_application.cc';
const LINUX_DEFAULT_SIZE_ANCHOR = 'gtk_window_set_default_size(window, 1280, 720);';
const LINUX_VIEW_ANCHOR = 'FlView* view = fl_view_new(project);';
const LINUX_FIRST_FRAME_ANCHOR = 'gtk_widget_show(gtk_widget_get_toplevel(GTK_WIDGET(view)));';

function linuxSplashBlock(colour: Rgb, logo: LogoAsset | undefined, logoBox: number): string[] {
  const image = logo
    ? [
        'static const gchar kAirFlutterSplashLogo[] =',
        ...cStringChunks(logo.base64, '    ').map((line, index, all) =>
          index === all.length - 1 ? `${line};` : line
        )
      ]
    : ['static const gchar kAirFlutterSplashLogo[] = "";'];

  return [
    '// Air Flutter desktop splash: a borderless GTK window showing the splash',
    '// colour and logo until Flutter has rendered its first frame.',
    ...image,
    '',
    'static GtkWidget* air_flutter_splash_window = NULL;',
    '',
    'static void air_flutter_splash_close() {',
    '  if (air_flutter_splash_window == NULL) {',
    '    return;',
    '  }',
    '  gtk_widget_destroy(air_flutter_splash_window);',
    '  air_flutter_splash_window = NULL;',
    '}',
    '',
    'static gboolean air_flutter_splash_close_cb(gpointer user_data) {',
    '  (void)user_data;',
    '  air_flutter_splash_close();',
    '  return G_SOURCE_REMOVE;',
    '}',
    '',
    'static GdkPixbuf* air_flutter_splash_logo() {',
    '  if (kAirFlutterSplashLogo[0] == \'\\0\') {',
    '    return NULL;',
    '  }',
    '  gsize length = 0;',
    '  guchar* bytes = g_base64_decode(kAirFlutterSplashLogo, &length);',
    '  if (bytes == NULL || length == 0) {',
    '    g_free(bytes);',
    '    return NULL;',
    '  }',
    '  GdkPixbufLoader* loader = gdk_pixbuf_loader_new();',
    '  GdkPixbuf* pixbuf = NULL;',
    '  if (gdk_pixbuf_loader_write(loader, bytes, length, NULL) &&',
    '      gdk_pixbuf_loader_close(loader, NULL)) {',
    '    pixbuf = gdk_pixbuf_loader_get_pixbuf(loader);',
    '    if (pixbuf != NULL) {',
    '      g_object_ref(pixbuf);',
    '    }',
    '  }',
    '  g_object_unref(loader);',
    '  g_free(bytes);',
    '  return pixbuf;',
    '}',
    '',
    'static GtkWidget* air_flutter_splash_image() {',
    '  GdkPixbuf* pixbuf = air_flutter_splash_logo();',
    '  if (pixbuf == NULL) {',
    '    return NULL;',
    '  }',
    `  const int box = ${logoBox};`,
    '  const int width = gdk_pixbuf_get_width(pixbuf);',
    '  const int height = gdk_pixbuf_get_height(pixbuf);',
    '  double ratio = 1.0;',
    '  if (width > 0 && height > 0) {',
    '    ratio = MIN((double)box / width, (double)box / height);',
    '  }',
    '  GdkPixbuf* scaled =',
    '      gdk_pixbuf_scale_simple(pixbuf, MAX(1, (int)(width * ratio)),',
    '                             MAX(1, (int)(height * ratio)), GDK_INTERP_BILINEAR);',
    '  GtkWidget* image = NULL;',
    '  if (scaled != NULL) {',
    '    image = gtk_image_new_from_pixbuf(scaled);',
    '    g_object_unref(scaled);',
    '  }',
    '  g_object_unref(pixbuf);',
    '  return image;',
    '}',
    '',
    'static void air_flutter_splash_show() {',
    '  if (air_flutter_splash_window != NULL) {',
    '    return;',
    '  }',
    '  GtkWidget* splash = gtk_window_new(GTK_WINDOW_TOPLEVEL);',
    '  gtk_window_set_decorated(GTK_WINDOW(splash), FALSE);',
    '  gtk_window_set_position(GTK_WINDOW(splash), GTK_WIN_POS_CENTER);',
    '  gtk_window_set_skip_taskbar_hint(GTK_WINDOW(splash), TRUE);',
    '  gtk_window_set_resizable(GTK_WINDOW(splash), FALSE);',
    `  gtk_window_set_default_size(GTK_WINDOW(splash), ${DESKTOP_SPLASH_GEOMETRY.window.width}, ${DESKTOP_SPLASH_GEOMETRY.window.height});`,
    '',
    '  GtkCssProvider* provider = gtk_css_provider_new();',
    '  gtk_css_provider_load_from_data(',
    '      provider, "window { background-color: ' + cssColour(colour) + '; }", -1, NULL);',
    '  gtk_style_context_add_provider(gtk_widget_get_style_context(splash),',
    '                                 GTK_STYLE_PROVIDER(provider),',
    '                                 GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);',
    '  g_object_unref(provider);',
    '',
    '  GtkWidget* image = air_flutter_splash_image();',
    '  if (image != NULL) {',
    '    gtk_widget_set_halign(image, GTK_ALIGN_CENTER);',
    '    gtk_widget_set_valign(image, GTK_ALIGN_CENTER);',
    '    gtk_container_add(GTK_CONTAINER(splash), image);',
    '  }',
    '  gtk_widget_show_all(splash);',
    '  air_flutter_splash_window = splash;',
    '}',
    ''
  ];
}

function planLinux(projectRoot: string, context: PartContext, part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();
  const application = readProjectFile(projectRoot, LINUX_APPLICATION) ?? '';

  if (part === 'window-background') {
    if (application.includes('gdk_rgba_parse(&background_color,')) {
      plan.patches.push({
        relativePath: LINUX_APPLICATION,
        style: 'replace-line',
        blockId: 'window-background',
        anchors: ['gdk_rgba_parse(&background_color, "#000000");'],
        lines: [`gdk_rgba_parse(&background_color, "${cssColour(context.colour)}");`]
      });
    } else {
      plan.patches.push({
        relativePath: LINUX_APPLICATION,
        style: 'insert-after',
        blockId: 'window-background',
        anchors: [LINUX_DEFAULT_SIZE_ANCHOR],
        lines: [
          'GtkCssProvider* splash_background = gtk_css_provider_new();',
          'gtk_css_provider_load_from_data(',
          `    splash_background, "window { background-color: ${cssColour(context.colour)}; }",`,
          '    -1, NULL);',
          'gtk_style_context_add_provider_for_screen(',
          '    gdk_screen_get_default(), GTK_STYLE_PROVIDER(splash_background),',
          '    GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);',
          'g_object_unref(splash_background);'
        ]
      });
      plan.warnings.push(
        'The Linux runner does not set a Flutter view background colour, so the window background ' +
          'was set with a GTK style provider instead.'
      );
    }
    return plan;
  }

  const patches = plan.patches;
  patches.push(
    {
      relativePath: LINUX_APPLICATION,
      style: 'insert-after',
      blockId: 'splash-functions',
      anchors: ['G_DEFINE_TYPE(MyApplication, my_application, GTK_TYPE_APPLICATION)'],
      lines: linuxSplashBlock(context.colour, context.logo, linuxLogoBox(context.ratio))
    },
    {
      relativePath: LINUX_APPLICATION,
      style: 'insert-after',
      blockId: 'splash-show',
      anchors: [LINUX_VIEW_ANCHOR],
      lines: ['air_flutter_splash_show();']
    }
  );

  if (application.includes(LINUX_FIRST_FRAME_ANCHOR)) {
    patches.push({
      relativePath: LINUX_APPLICATION,
      style: 'insert-after',
      blockId: 'splash-close',
      anchors: [LINUX_FIRST_FRAME_ANCHOR],
      lines: ['air_flutter_splash_close();']
    });
  } else {
    patches.push({
      relativePath: LINUX_APPLICATION,
      style: 'insert-after',
      blockId: 'splash-close-timeout',
      anchors: ['air_flutter_splash_show();'],
      lines: [
        'g_timeout_add(' + context.holdMilliseconds + ', air_flutter_splash_close_cb, NULL);'
      ]
    });
    plan.warnings.push(
      'This Linux runner has no first-frame signal, so the splash window closes after ' +
        `${context.holdMilliseconds} ms instead of on Flutter's first frame.`
    );
  }

  return plan;
}

function revertLinux(part: DesktopSplashPart): PartPlan {
  const plan = emptyPlan();
  const blockIds =
    part === 'window-background'
      ? ['window-background']
      : ['splash-functions', 'splash-show', 'splash-close', 'splash-close-timeout'];
  plan.reverts.push({ relativePath: LINUX_APPLICATION, blockIds });
  return plan;
}

// ---------------------------------------------------------------------------
// Dart: generated first route that covers app initialisation
// ---------------------------------------------------------------------------

const DART_HEADER = '// Generated by the Air Flutter App Icon & Splash Studio.';
const DART_MAIN = 'lib/main.dart';
const DART_BOOTSTRAP = `${SPLASH_FEATURE_DIR}/splash_bootstrap.dart`;

function dartFiles(colour: Rgb, darkColour: Rgb, logoAsset: string | null): Record<string, string> {
  const files: Record<string, string> = {};

  files[`${SPLASH_FEATURE_DIR}/domain/entities/splash_task.dart`] = [
    DART_HEADER,
    '',
    '/// One piece of work that must finish before the app\'s first real screen.',
    'class SplashTask {',
    '  const SplashTask({',
    '    required this.name,',
    '    required this.run,',
    '    this.timeout = const Duration(seconds: 15),',
    '  });',
    '',
    '  /// Shown on the splash when [run] fails, so the user knows what stalled.',
    '  final String name;',
    '',
    '  /// The work itself, for example opening the database.',
    '  final Future<void> Function() run;',
    '',
    '  /// A task that never finishes would leave the splash up forever, so every',
    '  /// task is bounded.',
    '  final Duration timeout;',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/domain/usecases/run_splash_tasks.dart`] = [
    DART_HEADER,
    '',
    'import \'../entities/splash_task.dart\';',
    '',
    '/// The task that failed, and why.',
    'class SplashTaskFailure {',
    '  const SplashTaskFailure({required this.task, required this.error});',
    '',
    '  final String task;',
    '  final Object error;',
    '}',
    '',
    '/// Runs the app\'s start-up work in order and stops at the first failure.',
    'class RunSplashTasks {',
    '  const RunSplashTasks();',
    '',
    '  Future<SplashTaskFailure?> call(List<SplashTask> tasks) async {',
    '    for (final SplashTask task in tasks) {',
    '      try {',
    '        await task.run().timeout(task.timeout);',
    '      } catch (error) {',
    '        return SplashTaskFailure(task: task.name, error: error);',
    '      }',
    '    }',
    '    return null;',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/cubit/splash_state.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/foundation.dart\';',
    '',
    'import \'../../domain/usecases/run_splash_tasks.dart\';',
    '',
    '/// State of the splash route.',
    '@immutable',
    'abstract class SplashState {',
    '  const SplashState();',
    '}',
    '',
    '/// Start-up work is running.',
    'class SplashInitialising extends SplashState {',
    '  const SplashInitialising();',
    '}',
    '',
    '/// Every task finished, so the app can show its first real screen.',
    'class SplashReady extends SplashState {',
    '  const SplashReady();',
    '}',
    '',
    '/// A task failed; the splash offers a retry instead of trapping the user.',
    'class SplashFailed extends SplashState {',
    '  const SplashFailed(this.failure);',
    '',
    '  final SplashTaskFailure failure;',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/cubit/splash_cubit.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter_bloc/flutter_bloc.dart\';',
    '',
    'import \'../../domain/entities/splash_task.dart\';',
    'import \'../../domain/usecases/run_splash_tasks.dart\';',
    'import \'splash_state.dart\';',
    '',
    '/// Drives the splash route: runs the tasks once and reports the outcome.',
    'class SplashCubit extends Cubit<SplashState> {',
    '  SplashCubit({',
    '    required this.tasks,',
    '    RunSplashTasks runTasks = const RunSplashTasks(),',
    '  })  : _runTasks = runTasks,',
    '        super(const SplashInitialising());',
    '',
    '  final List<SplashTask> tasks;',
    '  final RunSplashTasks _runTasks;',
    '',
    '  Future<void> start() async {',
    '    emit(const SplashInitialising());',
    '    final SplashTaskFailure? failure = await _runTasks(tasks);',
    '    if (isClosed) {',
    '      return;',
    '    }',
    '    emit(failure == null ? const SplashReady() : SplashFailed(failure));',
    '  }',
    '',
    '  Future<void> retry() => start();',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/widgets/splash_background.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    '',
    '/// Full-bleed colour behind the splash content.',
    'class SplashBackground extends StatelessWidget {',
    '  const SplashBackground({super.key, required this.colour, required this.child});',
    '',
    '  final Color colour;',
    '  final Widget child;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    return ColoredBox(',
    '      color: colour,',
    '      child: SizedBox.expand(child: child),',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/widgets/splash_logo.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    '',
    '/// The splash logo, sized like the native splash so the hand-off is seamless.',
    'class SplashLogo extends StatelessWidget {',
    '  const SplashLogo({super.key, required this.asset, this.size = 160});',
    '',
    '  final String asset;',
    '  final double size;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    return Image.asset(',
    '      asset,',
    '      width: size,',
    '      height: size,',
    '      fit: BoxFit.contain,',
    '      filterQuality: FilterQuality.high,',
    '      errorBuilder: (BuildContext context, Object error, StackTrace? stack) {',
    '        return SizedBox(width: size, height: size);',
    '      },',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/widgets/splash_progress.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    '',
    '/// Quiet progress indicator for the splash, coloured for contrast.',
    'class SplashProgress extends StatelessWidget {',
    '  const SplashProgress({super.key, required this.colour});',
    '',
    '  final Color colour;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    return SizedBox(',
    '      width: 28,',
    '      height: 28,',
    '      child: CircularProgressIndicator(strokeWidth: 2.5, color: colour),',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/widgets/splash_error_panel.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    '',
    'import \'../../domain/usecases/run_splash_tasks.dart\';',
    '',
    '/// Shown when a start-up task failed, with a retry instead of a dead end.',
    'class SplashErrorPanel extends StatelessWidget {',
    '  const SplashErrorPanel({',
    '    super.key,',
    '    required this.failure,',
    '    required this.foreground,',
    '    required this.onRetry,',
    '  });',
    '',
    '  final SplashTaskFailure failure;',
    '  final Color foreground;',
    '  final VoidCallback onRetry;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    return Column(',
    '      mainAxisSize: MainAxisSize.min,',
    '      children: <Widget>[',
    '        Text(',
    '          \'Could not finish starting up: ${failure.task}\',',
    '          style: TextStyle(color: foreground, fontSize: 13),',
    '          textAlign: TextAlign.center,',
    '        ),',
    '        const SizedBox(height: 12),',
    '        TextButton(onPressed: onRetry, child: const Text(\'Retry\')),',
    '      ],',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/widgets/splash_view.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    'import \'package:flutter_bloc/flutter_bloc.dart\';',
    '',
    'import \'../cubit/splash_cubit.dart\';',
    'import \'../cubit/splash_state.dart\';',
    'import \'splash_background.dart\';',
    'import \'splash_error_panel.dart\';',
    'import \'splash_logo.dart\';',
    'import \'splash_progress.dart\';',
    '',
    '/// What the user sees on the splash route.',
    'class SplashView extends StatelessWidget {',
    '  const SplashView({',
    '    super.key,',
    '    required this.colour,',
    '    required this.darkColour,',
    '    this.logoAsset,',
    '  });',
    '',
    '  final Color colour;',
    '  final Color darkColour;',
    '  final String? logoAsset;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    final bool isDark =',
    '        MediaQuery.of(context).platformBrightness == Brightness.dark;',
    '    final Color background = isDark ? darkColour : colour;',
    '    final Color foreground =',
    '        background.computeLuminance() > 0.5 ? Colors.black87 : Colors.white;',
    '    return SplashBackground(',
    '      colour: background,',
    '      child: Center(',
    '        child: Column(',
    '          mainAxisSize: MainAxisSize.min,',
    '          children: <Widget>[',
    '            if (logoAsset != null) SplashLogo(asset: logoAsset!),',
    '            const SizedBox(height: 32),',
    '            BlocBuilder<SplashCubit, SplashState>(',
    '              builder: (BuildContext context, SplashState state) {',
    '                if (state is SplashFailed) {',
    '                  return SplashErrorPanel(',
    '                    failure: state.failure,',
    '                    foreground: foreground,',
    '                    onRetry: () => context.read<SplashCubit>().retry(),',
    '                  );',
    '                }',
    '                return SplashProgress(colour: foreground);',
    '              },',
    '            ),',
    '          ],',
    '        ),',
    '      ),',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[`${SPLASH_FEATURE_DIR}/presentation/pages/splash_page.dart`] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    'import \'package:flutter_bloc/flutter_bloc.dart\';',
    '',
    'import \'../../domain/entities/splash_task.dart\';',
    'import \'../cubit/splash_cubit.dart\';',
    'import \'../cubit/splash_state.dart\';',
    'import \'../widgets/splash_view.dart\';',
    '',
    '/// The app\'s first route: paints the same colour and logo as the native',
    '/// splash while [tasks] run, then replaces itself with [next].',
    'class SplashPage extends StatelessWidget {',
    '  const SplashPage({',
    '    super.key,',
    '    required this.next,',
    '    required this.colour,',
    '    required this.darkColour,',
    '    this.tasks = const <SplashTask>[],',
    '    this.logoAsset,',
    '  });',
    '',
    '  final WidgetBuilder next;',
    '  final Color colour;',
    '  final Color darkColour;',
    '  final List<SplashTask> tasks;',
    '  final String? logoAsset;',
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    '    return BlocProvider<SplashCubit>(',
    '      create: (BuildContext context) => SplashCubit(tasks: tasks)..start(),',
    '      child: BlocListener<SplashCubit, SplashState>(',
    '        listenWhen: (SplashState previous, SplashState current) =>',
    '            current is SplashReady,',
    '        listener: (BuildContext context, SplashState state) => _openNext(context),',
    '        child: SplashView(',
    '          colour: colour,',
    '          darkColour: darkColour,',
    '          logoAsset: logoAsset,',
    '        ),',
    '      ),',
    '    );',
    '  }',
    '',
    '  void _openNext(BuildContext context) {',
    '    Navigator.of(context).pushReplacement(',
    '      MaterialPageRoute<void>(builder: next),',
    '    );',
    '  }',
    '}',
    ''
  ].join('\n');

  files[DART_BOOTSTRAP] = [
    DART_HEADER,
    '',
    'import \'package:flutter/material.dart\';',
    '',
    'import \'domain/entities/splash_task.dart\';',
    'import \'presentation/pages/splash_page.dart\';',
    '',
    '/// Start-up work that must finish before the app\'s first real screen.',
    '///',
    '/// Add tasks here, for example opening the database or restoring a session:',
    '///',
    '///   SplashTask(name: \'Restore session\', run: authCubit.restore),',
    'const List<SplashTask> kSplashTasks = <SplashTask>[];',
    '',
    '/// Colours of the native desktop splash; Air Flutter keeps these in sync.',
    `const Color kSplashColour = ${dartColour(colour)};`,
    `const Color kSplashDarkColour = ${dartColour(darkColour)};`,
    '',
    logoAsset === null
      ? '/// Logo shown on the splash; null because the project declares no splash asset.'
      : '/// Logo shown on the splash.',
    `const ${logoAsset === null ? 'String?' : 'String'} kSplashLogoAsset = ${
      logoAsset === null ? 'null' : `'${logoAsset}'`
    };`,
    '',
    '/// Builds the app\'s first route: the splash, which runs [kSplashTasks] and',
    '/// then shows [next].',
    'Widget buildSplashFirstRoute({required WidgetBuilder next}) {',
    '  return SplashPage(',
    '    next: next,',
    '    tasks: kSplashTasks,',
    '    colour: kSplashColour,',
    '    darkColour: kSplashDarkColour,',
    '    logoAsset: kSplashLogoAsset,',
    '  );',
    '}',
    ''
  ].join('\n');

  return files;
}

/**
 * Adds the splash logo to the pubspec assets list. Returns undefined when the
 * file has no single list this can safely extend, so the caller can fall back
 * to a manual instruction instead of guessing at YAML structure.
 */
function planAssetDeclaration(pubspec: string, logoPath: string): TextPatch | undefined {
  const lines = pubspec.split(/\r?\n/);
  const count = (value: string) => lines.filter(line => line === value).length;
  const assetsKeys = lines.filter(line => line.trim() === 'assets:').length;

  // `  assets:` under the top-level `flutter:` block: add one list item.
  if (assetsKeys === 1 && count('  assets:') === 1) {
    return {
      relativePath: 'pubspec.yaml',
      style: 'insert-after',
      blockId: 'asset',
      anchors: ['  assets:'],
      exactAnchors: true,
      lines: [`  - ${logoPath}`]
    };
  }
  // A `flutter:` block with no assets list yet: add the list.
  if (assetsKeys === 0 && count('flutter:') === 1) {
    return {
      relativePath: 'pubspec.yaml',
      style: 'insert-after',
      blockId: 'asset',
      anchors: ['flutter:'],
      exactAnchors: true,
      lines: ['  assets:', `    - ${logoPath}`]
    };
  }
  return undefined;
}

function planDart(projectRoot: string, context: PartContext): PartPlan {
  const plan = emptyPlan();
  const pubspec = readProjectFile(projectRoot, 'pubspec.yaml');

  if (pubspec === undefined) {
    throw new Error('pubspec.yaml is missing, so the Dart splash route cannot be generated.');
  }

  // Cubit is the state management this studio writes, so the dependency has to
  // be there before the generated route compiles.
  if (!/^\s*flutter_bloc\s*:/m.test(pubspec)) {
    plan.patches.push({
      relativePath: 'pubspec.yaml',
      style: 'insert-after',
      blockId: 'dependency',
      anchors: ['dependencies:'],
      exactAnchors: true,
      lines: [`  flutter_bloc: ${FLUTTER_BLOC_VERSION}`]
    });
    plan.warnings.push(
      `flutter_bloc ${FLUTTER_BLOC_VERSION} was added to pubspec.yaml because the splash Cubit needs ` +
        'it. Run `flutter pub get`.'
    );
  }

  // The Dart route can only show the logo once the pubspec ships it as an asset.
  let logoAsset: string | null = null;
  if (context.logo) {
    const logoPath = context.logo.relativePath;
    if (pubspec.includes(logoPath)) {
      logoAsset = logoPath;
    } else {
      const assetPatch = planAssetDeclaration(pubspec, logoPath);
      if (assetPatch) {
        plan.patches.push(assetPatch);
        logoAsset = logoPath;
        plan.warnings.push(
          `Splash logo "${logoPath}" was added to the pubspec assets so the Dart splash can show ` +
            'it. Run `flutter pub get`.'
        );
      } else {
        plan.warnings.push(
          `Splash logo "${logoPath}" is not declared as an asset and the pubspec has no single ` +
            '`flutter:` assets list this studio can extend, so the Dart splash shows the colour only.'
        );
        plan.instructions.push(
          `Add this to pubspec.yaml so the Dart splash can show the logo:\n` +
            `flutter:\n  assets:\n    - ${logoPath}`
        );
      }
    }
  }

  const generated = dartFiles(context.colour, context.darkColour, logoAsset);
  for (const [relativePath, content] of Object.entries(generated)) {
    plan.create.push({ relativePath, content });
  }

  // Wire the splash as the first route when main.dart has the shape we know.
  const manual = () => {
    plan.instructions.push(
      `Make the splash the first route: home: buildSplashFirstRoute(next: (context) => const YourApp()), ` +
        `after importing 'features/splash/splash_bootstrap.dart' in ${DART_MAIN}.`
    );
  };
  const main = readProjectFile(projectRoot, DART_MAIN);
  if (main === undefined) {
    plan.warnings.push(
      `${DART_MAIN} is missing, so the splash route was generated but not wired as the first route.`
    );
    manual();
    return plan;
  }

  // On a second run the home line is already replaced, so the original is read
  // back from the block instead of wrapping the generated line again.
  let homeAnchor: string | undefined;
  let destination: string | undefined;
  if (main.includes(`// ${MARKER}:home:begin`)) {
    const block = new RegExp(
      `// ${MARKER}:home:begin replace\\r?\\n[ \\t]*// (home:.*)$`,
      'm'
    ).exec(main);
    if (block) {
      homeAnchor = block[1].trim();
      destination = homeAnchor.replace(/^home:\s*/, '').replace(/,\s*$/, '').trim();
    }
  } else {
    const homeMatch = /^(\s*)home:\s*(.+?),?\s*$/m.exec(main);
    if (homeMatch) {
      homeAnchor = homeMatch[0].trim();
      destination = homeMatch[2].replace(/,\s*$/, '').trim();
    }
  }
  const importMatch = /^import\s+.+;$/m.exec(main);
  if (!homeAnchor || !destination || !importMatch) {
    plan.warnings.push(
      `${DART_MAIN} does not set a MaterialApp home with a single widget, so the splash route was ` +
        'generated but not wired as the first route.'
    );
    manual();
    return plan;
  }

  plan.patches.push(
    {
      relativePath: DART_MAIN,
      style: 'insert-after',
      blockId: 'import',
      anchors: [importMatch[0]],
      lines: ["import 'features/splash/splash_bootstrap.dart';"]
    },
    {
      relativePath: DART_MAIN,
      style: 'replace-line',
      blockId: 'home',
      anchors: [homeAnchor],
      lines: [`home: buildSplashFirstRoute(next: (context) => ${destination}),`]
    }
  );
  return plan;
}

function revertDart(projectRoot: string, context: PartContext): PartPlan {
  const plan = emptyPlan();

  for (const relativePath of Object.keys(dartFiles(context.colour, context.darkColour, null))) {
    const content = readProjectFile(projectRoot, relativePath);
    if (content === undefined) {
      continue;
    }
    if (!content.startsWith(DART_HEADER)) {
      plan.warnings.push(`${relativePath} was edited since Air Flutter wrote it, so it was left in place.`);
      continue;
    }
    plan.remove.push(relativePath);
  }

  plan.reverts.push(
    { relativePath: DART_MAIN, blockIds: ['home', 'import'] },
    { relativePath: 'pubspec.yaml', blockIds: ['dependency', 'asset'] }
  );
  return plan;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

interface PlatformPart {
  part: DesktopSplashPart;
  platform: DesktopSplashPlatform;
  /** The runner files this part needs before it can do anything. */
  requires: string;
  plan(projectRoot: string, context: PartContext): PartPlan;
  revert(projectRoot: string, context: PartContext): PartPlan;
}

const PLATFORM_PARTS: PlatformPart[] = [
  {
    part: 'window-background',
    platform: 'windows',
    requires: WINDOWS_WIN32_WINDOW,
    plan: (root, context) => planWindows(root, context, 'window-background'),
    revert: () => revertWindows('window-background')
  },
  {
    part: 'window-background',
    platform: 'macos',
    requires: MACOS_MAIN_WINDOW,
    plan: (_root, context) => planMacos(context, 'window-background'),
    revert: () => revertMacos('window-background')
  },
  {
    part: 'window-background',
    platform: 'linux',
    requires: LINUX_APPLICATION,
    plan: (root, context) => planLinux(root, context, 'window-background'),
    revert: () => revertLinux('window-background')
  },
  {
    part: 'splash-window',
    platform: 'windows',
    requires: WINDOWS_MAIN,
    plan: (root, context) => planWindows(root, context, 'splash-window'),
    revert: () => revertWindows('splash-window')
  },
  {
    part: 'splash-window',
    platform: 'macos',
    requires: MACOS_MAIN_WINDOW,
    plan: (_root, context) => planMacos(context, 'splash-window'),
    revert: () => revertMacos('splash-window')
  },
  {
    part: 'splash-window',
    platform: 'linux',
    requires: LINUX_APPLICATION,
    plan: (root, context) => planLinux(root, context, 'splash-window'),
    revert: () => revertLinux('splash-window')
  },
  {
    part: 'dart-splash',
    platform: 'dart',
    requires: 'lib',
    plan: (root, context) => planDart(root, context),
    revert: (root, context) => revertDart(root, context)
  }
];

function fileExists(projectRoot: string, relativePath: string): boolean {
  return fs.existsSync(path.join(projectRoot, ...relativePath.split('/')));
}

function absolutePath(projectRoot: string, relativePath: string): string {
  return path.join(projectRoot, ...relativePath.split('/'));
}

/**
 * Removes the directories a revert leaves empty, deepest first, so a folder
 * emptied by another folder's removal still goes. Never touches a directory
 * that still holds anything.
 */
function removeEmptyDirectories(projectRoot: string, removedPaths: string[]): void {
  const directories = new Set<string>();
  for (const relativePath of removedPaths) {
    let current = path.posix.dirname(relativePath);
    while (current && current !== '.' && current !== '/') {
      directories.add(current);
      current = path.posix.dirname(current);
    }
  }
  const deepestFirst = Array.from(directories).sort((left, right) => right.length - left.length);
  for (const directory of deepestFirst) {
    const absolute = absolutePath(projectRoot, directory);
    try {
      if (!fs.statSync(absolute).isDirectory() || fs.readdirSync(absolute).length > 0) {
        continue;
      }
      fs.rmdirSync(absolute);
    } catch {
      // A directory that vanished or is not removable is not worth failing a revert.
    }
  }
}

function actionFor(
  projectRoot: string,
  relativePath: string,
  content: string | undefined,
  revert: boolean
): DesktopSplashFileAction {
  const absolute = absolutePath(projectRoot, relativePath);
  const exists = fs.existsSync(absolute);
  if (content === undefined) {
    return exists ? 'removed' : 'unchanged';
  }
  if (!exists) {
    return 'created';
  }
  // A directory where a file belongs cannot be compared; the write reports it.
  if (!fs.statSync(absolute).isFile()) {
    return revert ? 'restored' : 'patched';
  }
  if (fs.readFileSync(absolute, 'utf8') === content) {
    return 'unchanged';
  }
  return revert ? 'restored' : 'patched';
}

/**
 * Applies (or reverts) the desktop splash for a Flutter project.
 *
 * Everything is planned before anything is written, so a runner file that does
 * not match the template stops the whole call with the project untouched. Each
 * file is written once, with every part's edits applied in order, so two parts
 * that touch the same runner never overwrite each other. If a write fails part
 * way through, every file this call already wrote is restored.
 */
export async function applyNativeSplashDesktop(
  options: DesktopSplashOptions
): Promise<DesktopSplashResult> {
  const result: DesktopSplashResult = {
    ok: false,
    parts: [],
    writtenFiles: [],
    warnings: [],
    instructions: [],
    rolledBack: false
  };

  try {
    const projectRoot = path.resolve(options.projectRoot);
    if (!fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) {
      throw new Error(`Project root not found: ${options.projectRoot}`);
    }
    const appearance = options.appearance === 'dark' ? 'dark' : 'light';
    const colour = resolveColour(options.config, appearance, result.warnings);
    const darkColour = parseDesktopColour(options.config.color_dark) ?? colour;
    const context: PartContext = {
      projectRoot,
      colour,
      darkColour,
      holdMilliseconds: options.holdMilliseconds ?? DEFAULT_HOLD_MS,
      ratio: DESKTOP_SPLASH_GEOMETRY.logoBoxRatio,
      warnings: [],
      instructions: []
    };
    const logoPath =
      appearance === 'dark'
        ? options.config.image_dark ?? options.config.image
        : options.config.image ?? options.config.image_dark;
    const sharedLogo = readLogo(projectRoot, logoPath, context.warnings);
    context.logo = sharedLogo;
    context.ratio = DESKTOP_SPLASH_GEOMETRY.logoBoxRatio;
    // Per-target artwork and scale. Each entry is resolved once here and swapped
    // into the context as that target's parts are planned, so one run can write
    // three different splash logos at three different sizes.
    const targetOverrides = new Map<DesktopSplashPlatform, { logo?: LogoAsset; ratio?: number }>();
    for (const platform of ['windows', 'macos', 'linux'] as DesktopSplashPlatform[]) {
      const entry = options.platformLogos?.[platform];
      if (!entry) continue;
      const ratio =
        typeof entry.scalePercent === 'number' && Number.isFinite(entry.scalePercent)
          ? Math.min(0.9, Math.max(0.1, entry.scalePercent / 100))
          : undefined;
      const logo = entry.imageBase64 ? decodeStudioLogo(entry.imageBase64, platform, context.warnings) : undefined;
      targetOverrides.set(platform, { logo, ratio });
    }

    const selected =
      options.parts && options.parts.length > 0
        ? options.parts
        : (['window-background', 'splash-window', 'dart-splash'] as DesktopSplashPart[]);
    const revert = options.revert === true;

    // Plan every selected part before anything is written.
    const planned: { entry: PlatformPart; plan: PartPlan; ownedPaths: string[] }[] = [];
    const skipped: DesktopSplashPartReport[] = [];
    for (const entry of PLATFORM_PARTS) {
      if (!selected.includes(entry.part)) {
        continue;
      }
      if (!fileExists(projectRoot, entry.requires)) {
        skipped.push({
          part: entry.part,
          platform: entry.platform,
          status: 'skipped',
          reason: `This project has no ${entry.requires}, so there is no ${entry.platform} target to change.`,
          files: [],
          warnings: []
        });
        continue;
      }
      let plan: PartPlan;
      try {
        // Each target plans with its own artwork and scale, and falls back to the
        // shared logo and geometry when it carries neither.
        const override = targetOverrides.get(entry.platform);
        context.logo = override?.logo ?? sharedLogo;
        context.ratio = override?.ratio ?? DESKTOP_SPLASH_GEOMETRY.logoBoxRatio;
        plan = revert ? entry.revert(projectRoot, context) : entry.plan(projectRoot, context);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${entry.part} on ${entry.platform}: ${message}`);
      }
      const ownedPaths = revert
        ? [...plan.reverts.map(target => target.relativePath), ...plan.remove]
        : [...plan.patches.map(patch => patch.relativePath), ...plan.create.map(file => file.relativePath)];
      planned.push({ entry, plan, ownedPaths: Array.from(new Set(ownedPaths)) });
    }

    // One write per file, with every part's edits applied to the original bytes.
    const contents = new Map<string, string | undefined>();
    const patchGroups = new Map<string, TextPatch[]>();
    for (const { plan } of planned) {
      for (const patch of plan.patches) {
        const list = patchGroups.get(patch.relativePath) ?? [];
        list.push(patch);
        patchGroups.set(patch.relativePath, list);
      }
      for (const file of plan.create) {
        contents.set(file.relativePath, file.content ?? '');
      }
      for (const relativePath of plan.remove) {
        contents.set(relativePath, undefined);
      }
    }
    for (const [relativePath, list] of patchGroups) {
      const original = readProjectFile(projectRoot, relativePath);
      if (original === undefined) {
        throw new Error(
          `${relativePath} is missing, so this desktop splash part cannot be applied. ` +
            'Run `flutter create .` for that platform first.'
        );
      }
      let content = original;
      for (const patch of list) {
        content = applyPatch(content, patch).content;
      }
      contents.set(relativePath, content);
    }

    const revertGroups = new Map<string, string[]>();
    for (const { plan } of planned) {
      for (const target of plan.reverts) {
        const list = revertGroups.get(target.relativePath) ?? [];
        list.push(...target.blockIds);
        revertGroups.set(target.relativePath, list);
      }
    }
    for (const [relativePath, blockIds] of revertGroups) {
      const original = readProjectFile(projectRoot, relativePath);
      if (original === undefined) {
        continue;
      }
      let content = original;
      for (const blockId of blockIds) {
        content = revertPatch(content, blockId).content;
      }
      contents.set(relativePath, content);
    }

    const actions = new Map<string, DesktopSplashFileAction>();
    for (const [relativePath, content] of contents) {
      actions.set(relativePath, actionFor(projectRoot, relativePath, content, revert));
    }

    // Commit, restoring every touched file if a write fails part way through.
    const originals = new Map<string, Buffer | null>();
    try {
      if (!options.dryRun) {
        for (const [relativePath, content] of contents) {
          if (actions.get(relativePath) === 'unchanged') {
            continue;
          }
          const absolute = absolutePath(projectRoot, relativePath);
          originals.set(
            relativePath,
            fs.existsSync(absolute) ? fs.readFileSync(absolute) : null
          );
          if (content === undefined) {
            fs.rmSync(absolute);
          } else {
            fs.mkdirSync(path.dirname(absolute), { recursive: true });
            fs.writeFileSync(absolute, content, 'utf8');
          }
          result.writtenFiles.push(relativePath);
        }
      }
    } catch (error) {
      for (const [relativePath, original] of originals) {
        const absolute = absolutePath(projectRoot, relativePath);
        if (original === null) {
          if (fs.existsSync(absolute)) {
            fs.rmSync(absolute);
          }
        } else {
          fs.writeFileSync(absolute, original);
        }
      }
      result.rolledBack = originals.size > 0;
      throw error;
    }

    // A revert that only deleted files would leave the feature folders behind.
    if (revert && !options.dryRun) {
      removeEmptyDirectories(
        projectRoot,
        Array.from(contents.entries())
          .filter(([, content]) => content === undefined)
          .map(([relativePath]) => relativePath)
      );
    }

    // Report in a stable order: every selected part, in platform order.
    const reports: DesktopSplashPartReport[] = [];
    for (const entry of PLATFORM_PARTS) {
      if (!selected.includes(entry.part)) {
        continue;
      }
      const skip = skipped.find(
        report => report.part === entry.part && report.platform === entry.platform
      );
      if (skip) {
        reports.push(skip);
        continue;
      }
      const item = planned.find(
        plannedEntry =>
          plannedEntry.entry.part === entry.part && plannedEntry.entry.platform === entry.platform
      );
      if (!item) {
        continue;
      }
      const files = item.ownedPaths.map(relativePath => ({
        relativePath,
        action: actions.get(relativePath) ?? 'unchanged'
      }));
      const changed = files.some(file => file.action !== 'unchanged');
      reports.push({
        part: entry.part,
        platform: entry.platform,
        status: changed ? (revert ? 'reverted' : 'applied') : 'unchanged',
        files,
        warnings: item.plan.warnings
      });
      result.instructions.push(...item.plan.instructions);
    }

    result.parts = reports;
    // Keep the warnings raised before the plan (an unset colour, for example): they
    // are the ones a user is most likely to need.
    result.warnings = [
      ...result.warnings,
      ...context.warnings,
      ...planned.flatMap(item => item.plan.warnings)
    ];
    result.ok = true;
    return result;
  } catch (error) {
    result.ok = false;
    result.error = error instanceof Error ? error.message : String(error);
    return result;
  }
}
