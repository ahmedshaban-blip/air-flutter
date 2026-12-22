import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { backupBeforeWriteSync } from '../../infra/fs-backup';
import type { SplashConfig } from './index';

/**
 * Native (package-free) iOS splash writer.
 *
 * Writes the same files `flutter_native_splash` generates for iOS, without the
 * package and without touching `pubspec.yaml`:
 *
 *  - `ios/Runner/Assets.xcassets/LaunchImage.imageset/` (LaunchImage.png,
 *    LaunchImage@2x.png, LaunchImage@3x.png, plus the LaunchImageDark* trio and
 *    a `Contents.json` carrying a `luminosity: dark` appearance when a dark
 *    image is configured)
 *  - `ios/Runner/Assets.xcassets/LaunchBackground.imageset/` (the background
 *    colour as a 1x1 PNG, or the configured background image, plus a
 *    `darkbackground.png` appearance variant)
 *  - `ios/Runner/Assets.xcassets/BrandingImage.imageset/` when branding is set
 *  - `ios/Runner/Base.lproj/LaunchScreen.storyboard`
 *  - `UIStatusBarHidden` / `UIViewControllerBasedStatusBarAppearance` in the
 *    Info.plist files (fullscreen behaviour)
 *
 * Every shape below mirrors `flutter_native_splash` 2.4.x (`lib/ios.dart` and
 * `lib/templates.dart`): the launch images are the source artwork scaled by
 * `density / 4` with an area-average resample, the storyboard pins both image
 * views edge to edge, and the background colour reaches iOS through the
 * LaunchBackground asset catalog rather than the storyboard's own colour.
 */

export interface NativeIosSplashResult {
  /** Project-relative paths this run wrote. */
  writtenFiles: string[];
  /** Project-relative paths this run deleted (stale dark/branding artwork). */
  removedFiles: string[];
  /** Backups of user-authored files that were rewritten in place. */
  backups: string[];
  /** Non-fatal notes the caller should surface next to the success message. */
  warnings: string[];
  /** True when iOS was not applicable (config disabled it or `ios/` is missing). */
  skipped?: boolean;
}

interface RasterImage {
  width: number;
  height: number;
  /** RGBA, 8 bits per channel, row-major. */
  rgba: Uint8Array;
}

interface ResolvedImages {
  image?: RasterImage;
  darkImage?: RasterImage;
  branding?: RasterImage;
  darkBranding?: RasterImage;
  backgroundPath?: string;
  darkBackgroundPath?: string;
  color?: string;
  darkColor?: string;
  contentMode: string;
  brandingMode: 'bottom' | 'bottomRight' | 'bottomLeft';
  brandingPadding: number;
  fullscreen: boolean;
  plistFiles: string[];
}

const ASSET_CATALOG = 'ios/Runner/Assets.xcassets';
const LAUNCH_IMAGE_DIR = `${ASSET_CATALOG}/LaunchImage.imageset`;
const LAUNCH_BACKGROUND_DIR = `${ASSET_CATALOG}/LaunchBackground.imageset`;
const BRANDING_DIR = `${ASSET_CATALOG}/BrandingImage.imageset`;
const STORYBOARD = 'ios/Runner/Base.lproj/LaunchScreen.storyboard';
const DEFAULT_PLIST = 'ios/Runner/Info.plist';
const IOS_CONTENT_MODES = new Set([
  'scaleToFill',
  'scaleAspectFit',
  'scaleAspectFill',
  'redraw',
  'center',
  'top',
  'bottom',
  'left',
  'right',
  'topLeft',
  'topRight',
  'bottomLeft',
  'bottomRight'
]);

/**
 * Write the iOS half of the studio's native splash mode.
 *
 * `config` is the studio's own `SplashConfig`; the same object the package mode
 * serialises into `pubspec.yaml`. Paths inside it are project-relative (an
 * absolute path is honoured too). iOS-specific keys win over the shared keys,
 * exactly like `flutter_native_splash` resolves them.
 */
export async function writeNativeIosSplash(
  projectRoot: string,
  config: SplashConfig
): Promise<NativeIosSplashResult> {
  const result: NativeIosSplashResult = {
    writtenFiles: [],
    removedFiles: [],
    backups: [],
    warnings: []
  };
  if (config.ios === false) {
    result.skipped = true;
    result.warnings.push('iOS splash skipped: the configuration disables iOS.');
    return result;
  }
  if (!fs.existsSync(path.join(projectRoot, 'ios'))) {
    result.skipped = true;
    result.warnings.push('iOS splash skipped: no ios/ folder in this project.');
    return result;
  }

  const resolved = resolveImages(projectRoot, config, result.warnings);
  validate(projectRoot, resolved);
  warnAboutInvisibleArtwork(resolved, result.warnings);
  const writer = new SplashWriter(projectRoot, result);

  await writer.writeLaunchImages(resolved);
  await writer.writeLaunchBackground(resolved);
  await writer.writeBranding(resolved);
  await writer.writeStoryboard(resolved);
  writer.writePlist(resolved);

  return result;
}

/**
 * A master whose every pixel is transparent is written as-is (that is what
 * flutter_native_splash does, and "background colour only" is a legitimate
 * choice), but the launch screen will then show no artwork at all, so the
 * caller gets told rather than discovering it on a device.
 */
function warnAboutInvisibleArtwork(resolved: ResolvedImages, warnings: string[]): void {
  const slots: Array<[string, RasterImage | undefined]> = [
    ['image', resolved.image],
    ['image_dark', resolved.darkImage],
    ['branding', resolved.branding],
    ['branding_dark', resolved.darkBranding]
  ];
  for (const [slot, image] of slots) {
    if (!image || !isFullyTransparent(image)) continue;
    warnings.push(
      `The ${slot} artwork is fully transparent, so the launch screen shows only the background. ` +
        'It was written as-is; pick artwork with visible pixels if that was not intended.'
    );
  }
}

function isFullyTransparent(image: RasterImage): boolean {
  for (let index = 3; index < image.rgba.length; index += 4) {
    if (image.rgba[index] !== 0) return false;
  }
  return true;
}

/**
 * Rejects unusable input before the first byte is written, so a bad config
 * never leaves a half-written asset catalog behind.
 */
function validate(projectRoot: string, resolved: ResolvedImages): void {
  if (!resolved.color && !resolved.backgroundPath) {
    throw new Error('No iOS background: set a background colour or a background image.');
  }
  for (const relativePath of resolved.plistFiles) {
    const destination = path.join(projectRoot, ...relativePath.split('/'));
    if (!fs.existsSync(destination)) {
      throw new Error(`Info.plist not found: ${relativePath}`);
    }
  }
}

// --- configuration resolution ---------------------------------------------

function resolveImages(
  projectRoot: string,
  config: SplashConfig,
  warnings: string[]
): ResolvedImages {
  const file = (relativePath?: string): string | undefined => {
    if (!relativePath) return undefined;
    const absolute = path.isAbsolute(relativePath)
      ? relativePath
      : path.resolve(projectRoot, relativePath);
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
      throw new Error(`iOS splash image not found: ${relativePath}`);
    }
    return absolute;
  };
  const raster = (relativePath?: string): RasterImage | undefined => {
    const absolute = file(relativePath);
    if (!absolute) return undefined;
    try {
      return decodePng(fs.readFileSync(absolute));
    } catch (error) {
      throw new Error(
        `Could not read iOS splash image ${relativePath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  };

  const contentMode = (config.ios_content_mode || '').trim() || 'center';
  if (!IOS_CONTENT_MODES.has(contentMode)) {
    warnings.push(`Unknown ios_content_mode "${contentMode}"; using "center".`);
  }
  const brandingMode = config.branding_mode === 'bottomRight' || config.branding_mode === 'bottomLeft'
    ? config.branding_mode
    : 'bottom';
  const padding = Number.isFinite(config.branding_bottom_padding_ios)
    ? Number(config.branding_bottom_padding_ios)
    : Number.isFinite(config.branding_bottom_padding)
      ? Number(config.branding_bottom_padding)
      : 0;

  return {
    image: raster(config.image_ios || config.image),
    darkImage: raster(config.image_dark_ios || config.image_dark),
    branding: raster(config.branding_ios || config.branding),
    darkBranding: raster(config.branding_dark_ios || config.branding_dark),
    backgroundPath: file(config.background_image_ios || config.background_image),
    darkBackgroundPath: file(config.background_image_dark_ios || config.background_image_dark),
    color: parseColor(config.color_ios ?? config.color, 'color'),
    darkColor: parseColor(config.color_dark_ios ?? config.color_dark, 'color_dark'),
    contentMode: IOS_CONTENT_MODES.has(contentMode) ? contentMode : 'center',
    brandingMode,
    brandingPadding: Math.max(0, padding),
    fullscreen: config.fullscreen === true,
    plistFiles: (config.info_plist_files && config.info_plist_files.length
      ? config.info_plist_files
      : [DEFAULT_PLIST]
    ).map(entry => entry.replace(/\\/g, '/'))
  };
}

/** `#RRGGBB` / `RRGGBB` → `RRGGBB`, like flutter_native_splash's parseColor. */
function parseColor(value: string | undefined, key: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const cleaned = value.replace(/#/g, '').replace(/\s/g, '').toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(cleaned)) {
    throw new Error(`Invalid iOS splash ${key} "${value}"; expected a #RRGGBB colour.`);
  }
  return cleaned;
}

// --- writer ---------------------------------------------------------------

class SplashWriter {
  constructor(private readonly projectRoot: string, private readonly result: NativeIosSplashResult) {}

  private relative(absolute: string): string {
    return path.relative(this.projectRoot, absolute).replace(/\\/g, '/');
  }

  private write(relativePath: string, data: Buffer | string): void {
    const destination = path.join(this.projectRoot, ...relativePath.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, data);
    this.result.writtenFiles.push(relativePath);
  }

  private remove(relativePath: string): void {
    const destination = path.join(this.projectRoot, ...relativePath.split('/'));
    if (!fs.existsSync(destination)) return;
    fs.rmSync(destination, { recursive: true, force: true });
    this.result.removedFiles.push(relativePath);
  }

  /** Writes the 1x/2x/3x trio for a slot. */
  private writeImageTrio(folder: string, baseName: string, source: RasterImage): void {
    for (const density of [1, 2, 3]) {
      const fileName = density === 1 ? `${baseName}.png` : `${baseName}@${density}x.png`;
      const target = scaleToDensity(source, density);
      this.write(`${folder}/${fileName}`, encodePng(target.width, target.height, target.rgba));
    }
  }

  async writeLaunchImages(resolved: ResolvedImages): Promise<void> {
    const source = resolved.image ?? transparentPixel();
    this.writeImageTrio(LAUNCH_IMAGE_DIR, 'LaunchImage', source);
    if (resolved.darkImage) {
      this.writeImageTrio(LAUNCH_IMAGE_DIR, 'LaunchImageDark', resolved.darkImage);
    } else {
      for (const fileName of ['LaunchImageDark.png', 'LaunchImageDark@2x.png', 'LaunchImageDark@3x.png']) {
        this.remove(`${LAUNCH_IMAGE_DIR}/${fileName}`);
      }
    }
    this.write(
      `${LAUNCH_IMAGE_DIR}/Contents.json`,
      `${JSON.stringify(launchImageContents(Boolean(resolved.darkImage)), null, 2)}\n`
    );
  }

  async writeLaunchBackground(resolved: ResolvedImages): Promise<void> {
    const light = backgroundPixel(resolved.backgroundPath, resolved.color);
    if (!light) {
      throw new Error('No iOS background: set a background colour or a background image.');
    }
    this.write(`${LAUNCH_BACKGROUND_DIR}/background.png`, light);
    const dark = backgroundPixel(resolved.darkBackgroundPath, resolved.darkColor);
    if (dark) {
      this.write(`${LAUNCH_BACKGROUND_DIR}/darkbackground.png`, dark);
    } else {
      this.remove(`${LAUNCH_BACKGROUND_DIR}/darkbackground.png`);
    }
    this.write(
      `${LAUNCH_BACKGROUND_DIR}/Contents.json`,
      `${JSON.stringify(launchBackgroundContents(Boolean(dark)), null, 2)}\n`
    );
  }

  async writeBranding(resolved: ResolvedImages): Promise<void> {
    if (!resolved.branding) {
      this.remove(BRANDING_DIR);
      return;
    }
    this.writeImageTrio(BRANDING_DIR, 'BrandingImage', resolved.branding);
    if (resolved.darkBranding) {
      this.writeImageTrio(BRANDING_DIR, 'BrandingImageDark', resolved.darkBranding);
    } else {
      for (const fileName of ['BrandingImageDark.png', 'BrandingImageDark@2x.png', 'BrandingImageDark@3x.png']) {
        this.remove(`${BRANDING_DIR}/${fileName}`);
      }
    }
    this.write(
      `${BRANDING_DIR}/Contents.json`,
      `${JSON.stringify(launchImageContents(Boolean(resolved.darkBranding), 'BrandingImage'), null, 2)}\n`
    );
  }

  async writeStoryboard(resolved: ResolvedImages): Promise<void> {
    const destination = path.join(this.projectRoot, ...STORYBOARD.split('/'));
    const backup = backupBeforeWriteSync(destination);
    if (backup) this.result.backups.push(this.relative(backup));
    const image = resolved.image ?? transparentPixel();
    this.write(
      STORYBOARD,
      buildStoryboard({
        contentMode: resolved.contentMode,
        imageWidth: image.width,
        imageHeight: image.height,
        branding: resolved.branding
          ? {
              width: resolved.branding.width,
              height: resolved.branding.height,
              mode: resolved.brandingMode,
              padding: resolved.brandingPadding
            }
          : undefined
      })
    );
  }

  writePlist(resolved: ResolvedImages): void {
    for (const relativePath of resolved.plistFiles) {
      const destination = path.join(this.projectRoot, ...relativePath.split('/'));
      if (!fs.existsSync(destination)) {
        throw new Error(`Info.plist not found: ${relativePath}`);
      }
      const original = fs.readFileSync(destination, 'utf8');
      let next = setPlistBoolean(original, 'UIStatusBarHidden', resolved.fullscreen);
      if (resolved.fullscreen) {
        next = setPlistBoolean(next, 'UIViewControllerBasedStatusBarAppearance', false);
      }
      if (next === original) continue;
      const backup = backupBeforeWriteSync(destination);
      if (backup) this.result.backups.push(this.relative(backup));
      fs.writeFileSync(destination, next, 'utf8');
      this.result.writtenFiles.push(relativePath);
    }
  }
}

// --- asset catalog JSON ---------------------------------------------------

function launchImageContents(hasDark: boolean, baseName = 'LaunchImage'): object {
  const images: Array<Record<string, unknown>> = [];
  for (const density of [1, 2, 3]) {
    const scale = `${density}x`;
    const suffix = density === 1 ? '' : `@${density}x`;
    images.push({ filename: `${baseName}${suffix}.png`, idiom: 'universal', scale });
    if (hasDark) {
      images.push({
        appearances: [{ appearance: 'luminosity', value: 'dark' }],
        filename: `${baseName}Dark${suffix}.png`,
        idiom: 'universal',
        scale
      });
    }
  }
  return { images, info: { author: 'xcode', version: 1 } };
}

function launchBackgroundContents(hasDark: boolean): object {
  if (!hasDark) {
    return {
      images: [
        { filename: 'background.png', idiom: 'universal', scale: '1x' },
        { idiom: 'universal', scale: '2x' },
        { idiom: 'universal', scale: '3x' }
      ],
      info: { author: 'xcode', version: 1 }
    };
  }
  return {
    images: [
      { filename: 'background.png', idiom: 'universal' },
      {
        appearances: [{ appearance: 'luminosity', value: 'dark' }],
        filename: 'darkbackground.png',
        idiom: 'universal'
      }
    ],
    info: { author: 'xcode', version: 1 }
  };
}

// --- storyboard -----------------------------------------------------------

function buildStoryboard(options: {
  contentMode: string;
  imageWidth: number;
  imageHeight: number;
  branding?: { width: number; height: number; mode: 'bottom' | 'bottomRight' | 'bottomLeft'; padding: number };
}): string {
  const brandingView = options.branding
    ? `\n                            <imageView clipsSubviews="YES" userInteractionEnabled="NO" contentMode="scaleToFill" image="BrandingImage" translatesAutoresizingMaskIntoConstraints="NO" id="Uyq-Kz-ftE"/>`
    : '';
  const brandingConstraint = options.branding ? brandingConstraints(options.branding) : '';
  const brandingResource = options.branding
    ? `\n        <image name="BrandingImage" width="${options.branding.width}" height="${options.branding.height}"/>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<document type="com.apple.InterfaceBuilder3.CocoaTouch.Storyboard.XIB" version="3.0" toolsVersion="12121" systemVersion="16G29" targetRuntime="iOS.CocoaTouch" propertyAccessControl="none" useAutolayout="YES" launchScreen="YES" colorMatched="YES" initialViewController="01J-lp-oVM">
    <dependencies>
        <deployment identifier="iOS"/>
        <plugIn identifier="com.apple.InterfaceBuilder.IBCocoaTouchPlugin" version="12089"/>
    </dependencies>
    <scenes>
        <!--View Controller-->
        <scene sceneID="EHf-IW-A2E">
            <objects>
                <viewController id="01J-lp-oVM" sceneMemberID="viewController">
                    <layoutGuides>
                        <viewControllerLayoutGuide type="top" id="Ydg-fD-yQy"/>
                        <viewControllerLayoutGuide type="bottom" id="xbc-2k-c8Z"/>
                    </layoutGuides>
                    <view key="view" contentMode="scaleToFill" id="Ze5-6b-2t3">
                        <autoresizingMask key="autoresizingMask" widthSizable="YES" heightSizable="YES"/>
                        <subviews>
                            <imageView clipsSubviews="YES" userInteractionEnabled="NO" contentMode="scaleToFill" image="LaunchBackground" translatesAutoresizingMaskIntoConstraints="NO" id="tWc-Dq-wcI"/>
                            <imageView opaque="NO" clipsSubviews="YES" multipleTouchEnabled="YES" contentMode="${options.contentMode}" image="LaunchImage" translatesAutoresizingMaskIntoConstraints="NO" id="YRO-k0-Ey4"/>${brandingView}
                        </subviews>
                        <color key="backgroundColor" red="1" green="1" blue="1" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>
                        <constraints>${brandingConstraint}
                            <constraint firstItem="YRO-k0-Ey4" firstAttribute="leading" secondItem="Ze5-6b-2t3" secondAttribute="leading" id="3T2-ad-Qdv"/>
                            <constraint firstItem="tWc-Dq-wcI" firstAttribute="bottom" secondItem="Ze5-6b-2t3" secondAttribute="bottom" id="RPx-PI-7Xg"/>
                            <constraint firstItem="tWc-Dq-wcI" firstAttribute="top" secondItem="Ze5-6b-2t3" secondAttribute="top" id="SdS-ul-q2q"/>
                            <constraint firstAttribute="trailing" secondItem="tWc-Dq-wcI" secondAttribute="trailing" id="Swv-Gf-Rwn"/>
                            <constraint firstAttribute="trailing" secondItem="YRO-k0-Ey4" secondAttribute="trailing" id="TQA-XW-tRk"/>
                            <constraint firstItem="YRO-k0-Ey4" firstAttribute="bottom" secondItem="Ze5-6b-2t3" secondAttribute="bottom" id="duK-uY-Gun"/>
                            <constraint firstItem="tWc-Dq-wcI" firstAttribute="leading" secondItem="Ze5-6b-2t3" secondAttribute="leading" id="kV7-tw-vXt"/>
                            <constraint firstItem="YRO-k0-Ey4" firstAttribute="top" secondItem="Ze5-6b-2t3" secondAttribute="top" id="xPn-NY-SIU"/>
                        </constraints>
                    </view>
                </viewController>
                <placeholder placeholderIdentifier="IBFirstResponder" id="iYj-Kq-Ea1" userLabel="First Responder" sceneMemberID="firstResponder"/>
            </objects>
            <point key="canvasLocation" x="53" y="375"/>
        </scene>
    </scenes>
    <resources>
        <image name="LaunchImage" width="${options.imageWidth}" height="${options.imageHeight}"/>
        <image name="LaunchBackground" width="1" height="1"/>${brandingResource}
    </resources>
</document>
`;
}

function brandingConstraints(branding: {
  mode: 'bottom' | 'bottomRight' | 'bottomLeft';
  padding: number;
}): string {
  const anchor =
    branding.mode === 'bottomLeft'
      ? '<constraint firstAttribute="leading" secondItem="Uyq-Kz-ftE" firstAttribute="leading" id="3kg-TC-cPP"/>'
      : branding.mode === 'bottomRight'
        ? '<constraint firstAttribute="trailing" secondItem="Uyq-Kz-ftE" firstAttribute="trailing" id="3kg-TC-cPP"/>'
        : '<constraint firstItem="Uyq-Kz-ftE" firstAttribute="centerX" secondItem="YRO-k0-Ey4" secondAttribute="centerX" id="3kg-TC-cPP"/>';
  return `
                            ${anchor}
                            <constraint firstAttribute="bottom" secondItem="Uyq-Kz-ftE" secondAttribute="bottom" constant="${branding.padding}" id="8Yb-q4-8bl"/>`;
}

// --- Info.plist -----------------------------------------------------------

function setPlistBoolean(content: string, key: string, value: boolean): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(<key>\\s*${escaped}\\s*</key>\\s*)(<true\\s*/>|<false\\s*/>|<string>[^<]*</string>)`,
    'i'
  );
  if (pattern.test(content)) return content.replace(pattern, `$1<${value}/>`);
  const insertion = `\t<key>${key}</key>\n\t<${value}/>\n`;
  return content.replace(/<\/dict>\s*<\/plist>/, `${insertion}</dict>\n</plist>`);
}

// --- raster helpers -------------------------------------------------------

function transparentPixel(): RasterImage {
  return { width: 1, height: 1, rgba: new Uint8Array(4) };
}

/**
 * The background layer as a PNG. A configured background image wins over the
 * colour and is written at its own size; the colour is only the fallback, as a
 * 1x1 PNG. `flutter_native_splash._createBackground` tests the colour first, but
 * it never sees both keys from the studio: package mode deletes `color` once a
 * background image takes over the layer. The native caller keeps the colour in
 * the merged config (it is still the fallback for the other platform), so the
 * image has to be tested first here or the artwork silently becomes 1x1.
 */
function backgroundPixel(imagePath?: string, color?: string): Buffer | undefined {
  if (imagePath) {
    const bytes = fs.readFileSync(imagePath);
    if (path.extname(imagePath).toLowerCase() === '.png') return bytes;
    const image = decodePng(bytes);
    return encodePng(image.width, image.height, image.rgba);
  }
  if (!color) return undefined;
  return encodePng(1, 1, new Uint8Array([
    parseInt(color.slice(0, 2), 16),
    parseInt(color.slice(2, 4), 16),
    parseInt(color.slice(4, 6), 16),
    255
  ]));
}

/** flutter_native_splash's rule: `source * density / 4`, area-averaged. */
function scaleToDensity(source: RasterImage, density: number): RasterImage {
  const width = Math.max(1, Math.floor((source.width * density) / 4));
  const height = Math.max(1, Math.floor((source.height * density) / 4));
  if (width === source.width && height === source.height) return source;
  return resizeRgba(source, width, height);
}

interface Span {
  indices: number[];
  weights: number[];
}

function axisSpans(sourceSize: number, targetSize: number): Span[] {
  const scale = sourceSize / targetSize;
  const spans: Span[] = [];
  for (let target = 0; target < targetSize; target += 1) {
    const from = target * scale;
    const to = (target + 1) * scale;
    const indices: number[] = [];
    const weights: number[] = [];
    let total = 0;
    for (let source = Math.floor(from); source < Math.min(sourceSize, Math.ceil(to)); source += 1) {
      const weight = Math.min(to, source + 1) - Math.max(from, source);
      if (weight <= 0) continue;
      indices.push(source);
      weights.push(weight);
      total += weight;
    }
    spans.push({ indices, weights: weights.map(weight => weight / total) });
  }
  return spans;
}

function resizeRgba(source: RasterImage, width: number, height: number): RasterImage {
  const columns = axisSpans(source.width, width);
  const rows = axisSpans(source.height, height);
  const horizontal = new Float64Array(width * source.height * 4);
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const span = columns[x];
      const target = (y * width + x) * 4;
      for (let index = 0; index < span.indices.length; index += 1) {
        const sourceOffset = (y * source.width + span.indices[index]) * 4;
        const weight = span.weights[index];
        horizontal[target] += source.rgba[sourceOffset] * weight;
        horizontal[target + 1] += source.rgba[sourceOffset + 1] * weight;
        horizontal[target + 2] += source.rgba[sourceOffset + 2] * weight;
        horizontal[target + 3] += source.rgba[sourceOffset + 3] * weight;
      }
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const span = rows[y];
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      const accumulated = [0, 0, 0, 0];
      for (let index = 0; index < span.indices.length; index += 1) {
        const sourceOffset = (span.indices[index] * width + x) * 4;
        const weight = span.weights[index];
        for (let channel = 0; channel < 4; channel += 1) {
          accumulated[channel] += horizontal[sourceOffset + channel] * weight;
        }
      }
      for (let channel = 0; channel < 4; channel += 1) {
        rgba[target + channel] = Math.min(255, Math.max(0, Math.round(accumulated[channel])));
      }
    }
  }
  return { width, height, rgba };
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Minimal PNG reader: 8-bit, non-interlaced, colour types 0/2/3/4/6. */
function decodePng(buffer: Buffer): RasterImage {
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Not a PNG file.');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | undefined;
  let transparency: Buffer | undefined;
  const data: Buffer[] = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    offset += length + 12;
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
    } else if (type === 'PLTE') {
      palette = Buffer.from(chunk);
    } else if (type === 'tRNS') {
      transparency = Buffer.from(chunk);
    } else if (type === 'IDAT') {
      data.push(Buffer.from(chunk));
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!width || !height) throw new Error('PNG header missing.');
  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG (bit depth ${bitDepth}, interlace ${interlace}); export an 8-bit PNG.`);
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
  if (!channels) throw new Error(`Unsupported PNG colour type ${colorType}.`);
  if (colorType === 3 && !palette) throw new Error('Palette PNG without PLTE chunk.');

  const raw = zlib.inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  let position = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[position];
    position += 1;
    const rowStart = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[position + x];
      const left = x >= channels ? pixels[rowStart + x - channels] : 0;
      const up = y > 0 ? pixels[rowStart - stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[rowStart - stride + x - channels] : 0;
      let decoded: number;
      switch (filter) {
        case 0: decoded = value; break;
        case 1: decoded = value + left; break;
        case 2: decoded = value + up; break;
        case 3: decoded = value + ((left + up) >> 1); break;
        case 4: decoded = value + paeth(left, up, upLeft); break;
        default: throw new Error(`Unknown PNG filter ${filter}.`);
      }
      pixels[rowStart + x] = decoded & 0xff;
    }
    position += stride;
  }

  const rgba = new Uint8Array(width * height * 4);
  const transparentGray = colorType === 0 && transparency ? transparency.readUInt16BE(0) : -1;
  const transparentRgb = colorType === 2 && transparency
    ? [transparency.readUInt16BE(0), transparency.readUInt16BE(2), transparency.readUInt16BE(4)]
    : undefined;
  for (let index = 0; index < width * height; index += 1) {
    const source = index * channels;
    const target = index * 4;
    if (colorType === 3) {
      const paletteIndex = pixels[source];
      rgba[target] = palette ? palette[paletteIndex * 3] : 0;
      rgba[target + 1] = palette ? palette[paletteIndex * 3 + 1] : 0;
      rgba[target + 2] = palette ? palette[paletteIndex * 3 + 2] : 0;
      rgba[target + 3] = transparency && paletteIndex < transparency.length ? transparency[paletteIndex] : 255;
    } else if (colorType === 0 || colorType === 4) {
      const gray = pixels[source];
      rgba[target] = gray;
      rgba[target + 1] = gray;
      rgba[target + 2] = gray;
      rgba[target + 3] = colorType === 4
        ? pixels[source + 1]
        : gray === transparentGray ? 0 : 255;
    } else {
      rgba[target] = pixels[source];
      rgba[target + 1] = pixels[source + 1];
      rgba[target + 2] = pixels[source + 2];
      rgba[target + 3] = colorType === 6
        ? pixels[source + 3]
        : transparentRgb && transparentRgb[0] === pixels[source] &&
          transparentRgb[1] === pixels[source + 1] && transparentRgb[2] === pixels[source + 2]
          ? 0
          : 255;
    }
  }
  return { width, height, rgba };
}

/** RGBA, 8-bit, filter type 0 on every row — what Xcode reads back losslessly. */
function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

let crcTable: Uint32Array | undefined;

function crc32(buffer: Buffer): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      crcTable[index] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = crcTable[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}
