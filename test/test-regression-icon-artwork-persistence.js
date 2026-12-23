'use strict';
/**
 * Regression: saving one asset must not delete the other asset's stored
 * artwork.
 *
 * Defect (todo Package 2i): saveIconRecord's removeStateImages() keep-list
 * omitted the splash's dark artwork and per-splash-target artwork, and
 * saveSplashRecord's keep-list omitted the icon's per-appearance and
 * per-platform artwork, so saving one asset pruned the other's stored images
 * while its record still pointed at them.
 *
 * Run: node test/test-regression-icon-artwork-persistence.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

// A PNG header the studio accepts for splash writes (it validates dimensions).
function pngBase64(width, height, fill) {
  const png = Buffer.alloc(32);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png.writeUInt8(fill || 1, 24);
  return `data:image/png;base64,${png.toString('base64')}`;
}

function makeProject() {
  const root = harnessLib.tmpDir('air-flutter-icon-artwork');
  harnessLib.write(root, 'pubspec.yaml', 'name: artwork_demo\nversion: 1.0.0+1\n');
  return root;
}

function iconRecord() {
  return {
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    backgroundMode: 'gradient',
    backgroundColorHex: '#4C6EF5',
    gradientStops: [{ color: '#4C6EF5', position: 0 }, { color: '#15276F', position: 78 }],
    gradientAngle: 20,
    foregroundImagePath: undefined,
    backgroundImagePath: undefined,
    monochromeImagePath: undefined
  };
}

function splashRecord() {
  return {
    backgroundColorHex: '#493058',
    fullscreen: true,
    useAppIcon: false,
    splashScale: 60,
    splashCornerMode: 'custom',
    splashUniformRadius: 16,
    splashCornerRadii: { topLeft: 4, topRight: 12, bottomRight: 28, bottomLeft: 40 },
    backgroundFit: 'contain',
    artworkImagePath: undefined,
    backgroundImagePath: undefined
  };
}

function storedFile(root, relativePath) {
  return path.join(root, ...String(relativePath).split('/'));
}

(async () => {
  console.log('Icon studio artwork persistence');

  await harnessLib.check("saving the icon must not remove the splash's dark artwork", async () => {
    const root = makeProject();
    const service = new IconSplashStudioService();
    service.saveSplashRecord(root, splashRecord(), {
      artworkBase64: pngBase64(1024, 1024, 1),
      darkArtworkBase64: pngBase64(1024, 1024, 2)
    });
    const before = service.readState(root).splash.darkArtworkImagePath;
    assert.ok(before, 'fixture: the splash dark artwork must be stored');
    assert.ok(fs.existsSync(storedFile(root, before)), 'fixture: the dark artwork file must exist');

    service.saveIconRecord(root, iconRecord(), { foregroundBase64: pngBase64(1024, 1024, 3) });

    const state = service.readState(root);
    assert.ok(state.splash && state.splash.darkArtworkImagePath, 'the splash record lost its dark artwork reference');
    assert.ok(
      fs.existsSync(storedFile(root, state.splash.darkArtworkImagePath)),
      "saving the icon deleted the splash's stored dark artwork file"
    );
  });

  await harnessLib.check("saving the splash must not remove the icon's appearance or platform artwork", async () => {
    const root = makeProject();
    const service = new IconSplashStudioService();
    service.saveIconRecord(root, iconRecord(), {
      foregroundBase64: pngBase64(1024, 1024, 4),
      appearanceBase64: { dark: pngBase64(1024, 1024, 5) },
      platformArtwork: { android: { base64: pngBase64(1024, 1024, 6) } }
    });
    const iconState = service.readState(root).icon;
    const darkAppearance = iconState.appearanceSlots && iconState.appearanceSlots.dark
      ? iconState.appearanceSlots.dark.foregroundImagePath
      : undefined;
    const platformPaths = Object.values(iconState.platformArtwork || {}).map((entry) => entry.imagePath);
    assert.ok(darkAppearance, 'fixture: the dark icon appearance must be stored');
    assert.ok(platformPaths.length > 0, 'fixture: the per-platform icon artwork must be stored');

    service.saveSplashRecord(root, splashRecord(), { artworkBase64: pngBase64(1024, 1024, 7) });

    assert.ok(
      fs.existsSync(storedFile(root, darkAppearance)),
      "saving the splash deleted the icon's stored dark-appearance artwork"
    );
    for (const platformPath of platformPaths) {
      assert.ok(
        fs.existsSync(storedFile(root, platformPath)),
        `saving the splash deleted the icon's stored per-platform artwork (${platformPath})`
      );
    }
  });

  harnessLib.finish('icon artwork persistence');
})();
