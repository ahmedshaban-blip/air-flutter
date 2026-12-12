/**
 * Icon & splash studio native writers - the Android adaptive icon sets, the iOS icon sets,
 * the package asset copies and the reusable-path resolution they share.
 *
 * Extracted verbatim from ./index.ts. IconSplashStudioService extends this class, so every
 * method keeps its name, its signature and its place in the public surface.
 */

import * as fs from 'fs';
import * as path from 'path';
import type {
  AndroidDensity,
  IconStudioApplyOptions,
  NativeIconPayload
} from './types';
import { DENSITIES, IOS_ICON_SLOTS, PACKAGE_ASSET_DIR } from './constants';
import { IconSplashStudioConfig } from './config-writers';
import { IconSplashStudioBase } from './discovery';

/** Project-relative paths of existing images the studio will reuse instead of duplicating. */
export interface ReusableIconPaths {
  androidLegacy?: string;
  androidForeground?: string;
  androidBackground?: string;
  androidMonochrome?: string;
  ios?: string;
}

export abstract class IconSplashStudioNative extends IconSplashStudioConfig {
  protected updateAndroidBackgroundColor(projectRoot: string, color: string): void {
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

  protected collectIconTargetFiles(options: IconStudioApplyOptions): string[] {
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

  protected writeNativeAndroid(options: IconStudioApplyOptions, writtenFiles: string[]): void {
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

  protected writeNativeIos(options: IconStudioApplyOptions, writtenFiles: string[]): void {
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
  protected resolveReusableIconPaths(options: IconStudioApplyOptions): ReusableIconPaths {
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

  protected writePackageIconAssets(options: IconStudioApplyOptions, writtenFiles: string[], reuse: ReusableIconPaths = {}): void {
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
}
