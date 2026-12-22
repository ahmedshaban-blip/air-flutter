'use strict';
/**
 * Turns a splash configuration into the exact artifact tree the native writer
 * must produce, using the rules in docs/native-splash-parity-matrix.md.
 *
 * This module is the parity matrix in executable form: if a rule changes, it
 * changes here once and every case in run.js follows.
 */
const DENSITIES = [
  { name: 'mdpi', scale: 1 },
  { name: 'hdpi', scale: 1.5 },
  { name: 'xhdpi', scale: 2 },
  { name: 'xxhdpi', scale: 3 },
  { name: 'xxxhdpi', scale: 4 }
];

const RES = 'android/app/src/main/res';
const IOS_ASSETS = 'ios/Runner/Assets.xcassets';

/** flutter_native_splash's density rule: trunc(src * scale / 4), per axis. */
function scaled(value, scale) {
  return Math.trunc((value * scale) / 4);
}

function hexOf(value, fallback) {
  const clean = String(value || fallback || '').replace('#', '').toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? `#${clean}` : null;
}

/**
 * @param {object} spec
 * @param {object} spec.config     merged SplashConfig the studio would write
 * @param {object} spec.payload    { backgroundColorHex, fullscreen }
 * @param {object} spec.masters    pixel dimensions of every source image
 * @returns {{files: Array, notes: string[]}}
 */
function buildExpectations(spec) {
  const config = spec.config || {};
  const payload = spec.payload || {};
  const masters = spec.masters || {};
  const notes = [];
  const files = [];

  const androidOn = config.android !== false;
  const iosOn = config.ios !== false;
  const minSdk = Number.isInteger(config.android_min_sdk) ? config.android_min_sdk : 16;
  const usesV21 = minSdk < 21;
  const separateV31Styles = minSdk < 31;

  const artwork = masters.artwork;
  const darkArtwork = masters.darkArtwork;
  const android12 = masters.android12 || artwork;
  const darkAndroid12 = masters.darkAndroid12 || android12;
  const fullscreen = payload.fullscreen === true;
  const gravity = config.android_gravity || 'center';
  const iosContentMode = config.ios_content_mode || 'center';
  const hasDarkColour = !!hexOf(config.color_dark);
  const hasDarkBackground = !!config.background_image_dark;

  if (!androidOn) notes.push('android:false - no Android file may be written');
  if (!iosOn) notes.push('ios:false - no iOS file may be written');

  // ---------------------------------------------------------------- Android
  if (androidOn) {
    const lightColour = hexOf(config.color);
    const androidColour = hexOf(config.color_android) || lightColour;
    const androidDarkColour = hexOf(config.color_dark_android) || hexOf(config.color_dark);

    if (artwork) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-${density.name}/splash.png`,
          kind: 'png',
          width: scaled(artwork.width, density.scale),
          height: scaled(artwork.height, density.scale),
          from: 'image'
        });
      }
    }
    if (darkArtwork) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-night-${density.name}/splash.png`,
          kind: 'png',
          width: scaled(darkArtwork.width, density.scale),
          height: scaled(darkArtwork.height, density.scale),
          from: 'image_dark'
        });
      }
    }

    // Background layer: byte copy of a background image, else a 1x1 colour fill.
    const backgroundDirs = ['drawable'];
    if (usesV21) backgroundDirs.push('drawable-v21');
    const nightBackgroundDirs = [];
    if (hasDarkColour || hasDarkBackground) {
      nightBackgroundDirs.push('drawable-night');
      if (usesV21) nightBackgroundDirs.push('drawable-night-v21');
    }
    const backgroundLayer = (dirs, image, colour, from) => {
      for (const dir of dirs) {
        const path = `${RES}/${dir}/background.png`;
        if (image) {
          files.push({ path, kind: 'png', width: image.width, height: image.height, sameBytesAs: from, from });
        } else if (colour) {
          files.push({ path, kind: 'png', width: 1, height: 1, colorHex: colour, from });
        }
      }
    };
    backgroundLayer(backgroundDirs, config.background_image ? masters.background : null, androidColour, 'background_image');
    if (nightBackgroundDirs.length) {
      backgroundLayer(nightBackgroundDirs, hasDarkBackground ? masters.darkBackground : null, androidDarkColour, 'background_image_dark');
    }

    // launch_background.xml: background bitmap + splash bitmap + branding.
    const launchDirs = ['drawable'];
    if (usesV21) launchDirs.push('drawable-v21');
    const launchXml = [];
    if (artwork) launchXml.push('@drawable/splash', `android:gravity="${gravity}"`);
    if (config.branding) launchXml.push('@drawable/branding');
    if (config.branding_bottom_padding) launchXml.push('dp"');
    for (const dir of launchDirs) {
      files.push({ path: `${RES}/${dir}/launch_background.xml`, kind: 'xml', contains: ['@drawable/background', ...launchXml] });
    }
    const nightLaunchDirs = [];
    if (hasDarkColour || hasDarkBackground) {
      nightLaunchDirs.push('drawable-night');
      if (usesV21) nightLaunchDirs.push('drawable-night-v21');
    }
    for (const dir of nightLaunchDirs) {
      files.push({ path: `${RES}/${dir}/launch_background.xml`, kind: 'xml', contains: ['@drawable/background', ...launchXml] });
    }

    // styles.xml family
    const legacyStyleItems = {
      'android:windowBackground': '@drawable/launch_background',
      'android:forceDarkAllowed': 'false',
      'android:windowFullscreen': String(fullscreen),
      'android:windowDrawsSystemBarBackgrounds': String(fullscreen),
      'android:windowLayoutInDisplayCutoutMode': 'shortEdges'
    };
    const v31Items = {};
    const android12Colour = hexOf(config.android_12 && config.android_12.color) || androidColour;
    const android12IconBackground = hexOf(config.android_12 && config.android_12.icon_background_color);
    const android12ColourDark = hexOf(config.android_12 && config.android_12.color_dark) || android12Colour;
    const android12IconBackgroundDark = hexOf(config.android_12 && config.android_12.icon_background_color_dark) || android12IconBackground;
    if (android12Colour) v31Items['android:windowSplashScreenBackground'] = android12Colour;
    if (config.android_12 && config.android_12.image) v31Items['android:windowSplashScreenAnimatedIcon'] = '@drawable/android12splash';
    if (android12IconBackground) v31Items['android:windowSplashScreenIconBackgroundColor'] = android12IconBackground;
    if (config.android_12 && config.android_12.branding) v31Items['android:windowSplashScreenBrandingImage'] = '@drawable/android12branding';

    const xmlItems = items => Object.entries(items).map(([key, value]) => `${key}">${value}<`);
    if (separateV31Styles) {
      files.push({
        path: `${RES}/values/styles.xml`,
        kind: 'xml',
        contains: ['LaunchTheme', 'NormalTheme', ...xmlItems(legacyStyleItems)]
      });
      files.push({
        path: `${RES}/values-v31/styles.xml`,
        kind: 'xml',
        contains: ['LaunchTheme', ...xmlItems(v31Items)]
      });
    } else {
      files.push({
        path: `${RES}/values/styles.xml`,
        kind: 'xml',
        contains: ['LaunchTheme', ...xmlItems(v31Items), ...xmlItems(legacyStyleItems)]
      });
    }
    if (hasDarkColour || hasDarkBackground) {
      if (separateV31Styles) {
        files.push({
          path: `${RES}/values-night/styles.xml`,
          kind: 'xml',
          contains: ['LaunchTheme', ...xmlItems({ 'android:forceDarkAllowed': 'false' })]
        });
        const nightV31 = {};
        if (android12ColourDark) nightV31['android:windowSplashScreenBackground'] = android12ColourDark;
        if (config.android_12 && config.android_12.image_dark) nightV31['android:windowSplashScreenAnimatedIcon'] = '@drawable/android12splash';
        if (android12IconBackgroundDark) nightV31['android:windowSplashScreenIconBackgroundColor'] = android12IconBackgroundDark;
        files.push({
          path: `${RES}/values-night-v31/styles.xml`,
          kind: 'xml',
          contains: ['LaunchTheme', ...xmlItems(nightV31)]
        });
      } else {
        files.push({
          path: `${RES}/values-night/styles.xml`,
          kind: 'xml',
          contains: ['LaunchTheme']
        });
      }
    }

    // Android 12+ artwork, circle-masked by the platform.
    if (config.android_12 && config.android_12.image) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-${density.name}-v31/android12splash.png`,
          kind: 'png',
          width: scaled(android12.width, density.scale),
          height: scaled(android12.height, density.scale),
          safeZone: true,
          from: 'android_12.image'
        });
      }
    }
    if (config.android_12 && config.android_12.image_dark) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-night-${density.name}-v31/android12splash.png`,
          kind: 'png',
          width: scaled(darkAndroid12.width, density.scale),
          height: scaled(darkAndroid12.height, density.scale),
          safeZone: true,
          from: 'android_12.image_dark'
        });
      }
    }

    // Branding artwork.
    const branding = masters.branding;
    if (config.branding && branding) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-${density.name}/branding.png`,
          kind: 'png',
          width: scaled(branding.width, density.scale),
          height: scaled(branding.height, density.scale),
          from: 'branding'
        });
      }
    }
    if (config.branding_dark && masters.darkBranding) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-night-${density.name}/branding.png`,
          kind: 'png',
          width: scaled(masters.darkBranding.width, density.scale),
          height: scaled(masters.darkBranding.height, density.scale),
          from: 'branding_dark'
        });
      }
    }
    if (config.android_12 && config.android_12.branding && masters.android12Branding) {
      for (const density of DENSITIES) {
        files.push({
          path: `${RES}/drawable-${density.name}-v31/android12branding.png`,
          kind: 'png',
          width: scaled(masters.android12Branding.width, density.scale),
          height: scaled(masters.android12Branding.height, density.scale),
          from: 'android_12.branding'
        });
      }
    }
  }

  // -------------------------------------------------------------------- iOS
  if (iosOn) {
    const iosColour = hexOf(config.color_ios) || hexOf(config.color);
    const iosDarkColour = hexOf(config.color_dark_ios) || hexOf(config.color_dark);
    const hasIosDark = !!darkArtwork || !!hasDarkBackground || !!iosDarkColour;
    const launchSet = `${IOS_ASSETS}/LaunchImage.imageset`;

    if (artwork) {
      const scales = [
        { suffix: '', scale: 1, name: '1x' },
        { suffix: '@2x', scale: 2, name: '2x' },
        { suffix: '@3x', scale: 3, name: '3x' }
      ];
      const entries = [];
      for (const entry of scales) {
        files.push({
          path: `${launchSet}/LaunchImage${entry.suffix}.png`,
          kind: 'png',
          width: scaled(artwork.width, entry.scale),
          height: scaled(artwork.height, entry.scale),
          from: 'image'
        });
        entries.push({ filename: `LaunchImage${entry.suffix}.png`, scale: entry.name, dark: false });
      }
      if (darkArtwork) {
        for (const entry of scales) {
          files.push({
            path: `${launchSet}/LaunchImageDark${entry.suffix}.png`,
            kind: 'png',
            width: scaled(darkArtwork.width, entry.scale),
            height: scaled(darkArtwork.height, entry.scale),
            from: 'image_dark'
          });
          entries.push({ filename: `LaunchImageDark${entry.suffix}.png`, scale: entry.name, dark: true });
        }
      }
      files.push({ path: `${launchSet}/Contents.json`, kind: 'json', entries });
    }

    const backgroundSet = `${IOS_ASSETS}/LaunchBackground.imageset`;
    if (config.background_image) {
      files.push({
        path: `${backgroundSet}/background.png`,
        kind: 'png',
        width: masters.background.width,
        height: masters.background.height,
        sameBytesAs: 'background_image',
        from: 'background_image'
      });
    } else if (iosColour) {
      files.push({ path: `${backgroundSet}/background.png`, kind: 'png', width: 1, height: 1, colorHex: iosColour, from: 'color_ios' });
    }
    if (config.background_image_dark) {
      files.push({
        path: `${backgroundSet}/darkbackground.png`,
        kind: 'png',
        width: masters.darkBackground.width,
        height: masters.darkBackground.height,
        sameBytesAs: 'background_image_dark',
        from: 'background_image_dark'
      });
    } else if (iosDarkColour) {
      files.push({ path: `${backgroundSet}/darkbackground.png`, kind: 'png', width: 1, height: 1, colorHex: iosDarkColour, from: 'color_dark_ios' });
    }
    files.push({
      path: `${backgroundSet}/Contents.json`,
      kind: 'json',
      entries: hasIosDark
        ? [{ filename: 'background.png', dark: false }, { filename: 'darkbackground.png', dark: true }]
        : [{ filename: 'background.png', dark: false }]
    });

    if (config.branding && masters.branding) {
      const brandingSet = `${IOS_ASSETS}/BrandingImage.imageset`;
      const entries = [];
      for (const entry of [{ suffix: '', scale: 1, name: '1x' }, { suffix: '@2x', scale: 2, name: '2x' }, { suffix: '@3x', scale: 3, name: '3x' }]) {
        files.push({
          path: `${brandingSet}/BrandingImage${entry.suffix}.png`,
          kind: 'png',
          width: scaled(masters.branding.width, entry.scale),
          height: scaled(masters.branding.height, entry.scale),
          from: 'branding'
        });
        entries.push({ filename: `BrandingImage${entry.suffix}.png`, scale: entry.name, dark: false });
      }
      files.push({ path: `${brandingSet}/Contents.json`, kind: 'json', entries });
    }

    files.push({
      path: 'ios/Runner/Base.lproj/LaunchScreen.storyboard',
      kind: 'xml',
      contains: ['image="LaunchImage"', `contentMode="${iosContentMode}"`, 'image="LaunchBackground"']
    });
    files.push({
      path: 'ios/Runner/Info.plist',
      kind: 'xml',
      contains: [`<key>UIStatusBarHidden</key>`, `<${fullscreen ? 'true' : 'false'}/>`]
    });
  }

  return { files, notes };
}

module.exports = { buildExpectations, scaled, DENSITIES, RES, IOS_ASSETS };
