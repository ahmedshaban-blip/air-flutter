'use strict';
/**
 * Cases the native splash harness runs. Each one is a full studio payload plus
 * the pixel dimensions of every source master, so expected.js can derive the
 * artifact tree without touching the writer.
 */
const png = require('./png');

const ASSET_DIR = 'assets/air_flutter_icon';

/** Merged SplashConfig exactly as prepareSplashStudio would hand it to the writer. */
function baseConfig(overrides = {}) {
  const config = {
    android: true,
    ios: true,
    web: false,
    color: '#0EA5E9',
    color_dark: '#0EA5E9',
    image: `${ASSET_DIR}/splash_legacy_ios.png`,
    image_android: `${ASSET_DIR}/splash_legacy_ios.png`,
    image_ios: `${ASSET_DIR}/splash_legacy_ios.png`,
    android_12: {
      image: `${ASSET_DIR}/splash_android12.png`,
      color: '#0EA5E9',
      color_dark: '#0EA5E9'
    },
    fullscreen: true
  };
  const merged = { ...config, ...overrides };
  if (overrides.android_12) merged.android_12 = { ...config.android_12, ...overrides.android_12 };
  return merged;
}

const MASTER = {
  artwork: { width: 1024, height: 1024, colour: '#F97316', diameter: 620 },
  android12: { width: 1152, height: 1152, colour: '#F97316', diameter: 700 },
  darkArtwork: { width: 1024, height: 1024, colour: '#38BDF8', diameter: 620 },
  darkAndroid12: { width: 1152, height: 1152, colour: '#38BDF8', diameter: 700 },
  background: { width: 1080, height: 1920, colour: '#0F172A' },
  darkBackground: { width: 1080, height: 1920, colour: '#020617' },
  branding: { width: 800, height: 320, colour: '#E11D48' },
  darkBranding: { width: 800, height: 320, colour: '#7C3AED' },
  android12Branding: { width: 800, height: 320, colour: '#E11D48' }
};

function masterPng(spec) {
  if (spec.diameter) return png.discPng(spec.width, spec.height, spec.colour, spec.diameter);
  return png.solidPng(spec.width, spec.height, spec.colour);
}

/** Every case: { name, masters, config, payload, existing?, note } */
function cases() {
  const all = [];

  all.push({
    name: 'light-only',
    note: 'colour + one artwork, no dark masters, default minSdk',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'light-and-dark',
    note: 'dark artwork, dark colour and dark background image',
    masters: {
      artwork: MASTER.artwork,
      android12: MASTER.android12,
      darkArtwork: MASTER.darkArtwork,
      darkAndroid12: MASTER.darkAndroid12,
      background: MASTER.background,
      darkBackground: MASTER.darkBackground
    },
    config: baseConfig({
      color_dark: '#0B1120',
      background_image: `${ASSET_DIR}/splash_background.png`,
      background_image_dark: `${ASSET_DIR}/splash_background_dark.png`,
      image_dark: `${ASSET_DIR}/splash_dark_legacy_ios.png`,
      android_12: {
        image_dark: `${ASSET_DIR}/splash_dark_android12.png`,
        color_dark: '#0B1120'
      }
    }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'background-image-only',
    note: 'background image instead of a colour (the studio deletes color in that case)',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12, background: MASTER.background },
    config: (() => {
      const config = baseConfig({ background_image: `${ASSET_DIR}/splash_background.png` });
      delete config.color;
      delete config.color_dark;
      return config;
    })(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'branding-and-icon-background',
    note: 'branding on both platforms, 960 px Android 12 master (icon background colour set)',
    masters: {
      artwork: MASTER.artwork,
      android12: { width: 960, height: 960, colour: '#F97316', diameter: 580 },
      branding: MASTER.branding,
      darkBranding: MASTER.darkBranding,
      android12Branding: MASTER.android12Branding,
      darkArtwork: MASTER.darkArtwork,
      darkAndroid12: { width: 960, height: 960, colour: '#38BDF8', diameter: 580 }
    },
    config: baseConfig({
      branding: `${ASSET_DIR}/branding.png`,
      branding_dark: `${ASSET_DIR}/branding_dark.png`,
      branding_mode: 'bottomRight',
      branding_bottom_padding: 24,
      image_dark: `${ASSET_DIR}/splash_dark_legacy_ios.png`,
      android_12: {
        image: `${ASSET_DIR}/splash_android12.png`,
        image_dark: `${ASSET_DIR}/splash_dark_android12.png`,
        icon_background_color: '#111827',
        icon_background_color_dark: '#111827',
        branding: `${ASSET_DIR}/branding.png`
      }
    }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'min-sdk-21',
    note: 'no drawable-v21 files, still values-v31',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig({ android_min_sdk: 21 }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'min-sdk-31',
    note: 'v31 styles collapse into values/styles.xml, no values-v31',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig({ android_min_sdk: 31 }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'alignment-options',
    note: 'android_gravity, ios_content_mode and bottomLeft branding',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12, branding: MASTER.branding },
    config: baseConfig({
      android_gravity: 'fill',
      ios_content_mode: 'scaleAspectFit',
      branding: `${ASSET_DIR}/branding.png`,
      branding_mode: 'bottomLeft',
      branding_bottom_padding: 12
    }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: false }
  });

  all.push({
    name: 'platforms-off',
    note: 'both platforms disabled: nothing may be written',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig({ android: false, ios: false }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'ios-only',
    note: 'Android disabled',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig({ android: false }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'android-only',
    note: 'iOS disabled',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig({ ios: false }),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  // ------------------------------------------------------------ edge cases
  all.push({
    name: 'edge-extreme-wide',
    note: '2048x512 master: aspect must be preserved, no squaring',
    masters: {
      artwork: { width: 2048, height: 512, colour: '#F97316', diameter: 480 },
      android12: { width: 2048, height: 512, colour: '#F97316', diameter: 1200 }
    },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'edge-extreme-tall',
    note: '512x2048 master: aspect must be preserved, no squaring',
    masters: {
      artwork: { width: 512, height: 2048, colour: '#F97316', diameter: 480 },
      android12: { width: 512, height: 2048, colour: '#F97316', diameter: 300 }
    },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'edge-tiny-source',
    note: '16x16 master: trunc() density math must not round up or crash',
    masters: {
      artwork: { width: 16, height: 16, colour: '#F97316', diameter: 12 },
      android12: { width: 16, height: 16, colour: '#F97316', diameter: 10 }
    },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'edge-non-square',
    note: '1200x800 master: each axis scales independently',
    masters: {
      artwork: { width: 1200, height: 800, colour: '#F97316', diameter: 600 },
      android12: { width: 1200, height: 800, colour: '#F97316', diameter: 700 }
    },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'edge-transparent-source',
    note: 'fully transparent master: sizes still exact, no opaque pixels',
    masters: {
      artwork: { width: 1024, height: 1024, colour: '#F97316', diameter: 0 },
      android12: { width: 1024, height: 1024, colour: '#F97316', diameter: 0 }
    },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true }
  });

  all.push({
    name: 'edge-ios-1x-only-project',
    note: 'existing catalogue ships only a 1x launch image; all three scales must land',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true },
    existing: {
      iosLaunchImageEntries: [{ filename: 'LaunchImage.png', scale: '1x', width: 256, height: 256 }]
    }
  });

  all.push({
    name: 'edge-dark-only-project',
    note: 'project only has night resources today; light files must still be written',
    masters: { artwork: MASTER.artwork, android12: MASTER.android12 },
    config: baseConfig(),
    payload: { backgroundColorHex: '#0EA5E9', fullscreen: true },
    existing: { androidNightOnly: true }
  });

  return all;
}

module.exports = { cases, baseConfig, masterPng, MASTER, ASSET_DIR };
