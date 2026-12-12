const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing iOS appearance assets (record + asset catalog)...');

function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-appearance-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: demo\nversion: 1.0.0+1\n', 'utf8');
  fs.mkdirSync(path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset'), { recursive: true });
  return root;
}
// A valid PNG of the requested size (the service validates dimensions on write).
function pngBase64(width, height) {
  const png = Buffer.alloc(32);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const IOS_SLOTS = [
  ['Icon-App-20x20@2x.png', 'iphone', '20x20', '2x', 40],
  ['Icon-App-20x20@3x.png', 'iphone', '20x20', '3x', 60],
  ['Icon-App-29x29@2x.png', 'iphone', '29x29', '2x', 58],
  ['Icon-App-29x29@3x.png', 'iphone', '29x29', '3x', 87],
  ['Icon-App-40x40@2x.png', 'iphone', '40x40', '2x', 80],
  ['Icon-App-40x40@3x.png', 'iphone', '40x40', '3x', 120],
  ['Icon-App-60x60@2x.png', 'iphone', '60x60', '2x', 120],
  ['Icon-App-60x60@3x.png', 'iphone', '60x60', '3x', 180],
  ['Icon-App-20x20@1x.png', 'ipad', '20x20', '1x', 20],
  ['Icon-App-20x20@2x-ipad.png', 'ipad', '20x20', '2x', 40],
  ['Icon-App-29x29@1x.png', 'ipad', '29x29', '1x', 29],
  ['Icon-App-29x29@2x-ipad.png', 'ipad', '29x29', '2x', 58],
  ['Icon-App-40x40@1x.png', 'ipad', '40x40', '1x', 40],
  ['Icon-App-40x40@2x-ipad.png', 'ipad', '40x40', '2x', 80],
  ['Icon-App-76x76@1x.png', 'ipad', '76x76', '1x', 76],
  ['Icon-App-76x76@2x.png', 'ipad', '76x76', '2x', 152],
  ['Icon-App-83.5x83.5@2x.png', 'ipad', '83.5x83.5', '2x', 167],
  ['Icon-App-1024x1024@1x.png', 'ios-marketing', '1024x1024', '1x', 1024]
];

function catalog(suffix, appearance) {
  return IOS_SLOTS.map(([filename, idiom, size, scale, pixels]) => {
    const name = suffix ? filename.replace(/\.png$/, `${suffix}.png`) : filename;
    return { filename: name, idiom, size, scale, base64Png: pngBase64(pixels, pixels), ...(appearance ? { appearance } : {}) };
  });
}

const service = new IconSplashStudioService();
let failed = false;

// 1. Appearance artwork round-trips through the persisted record, independently.
try {
  const root = makeProject();
  service.saveIconRecord(root, {
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    backgroundMode: 'color',
    backgroundColorHex: '#FFFFFF',
    gradientStops: [],
    gradientAngle: 180,
    foregroundImagePath: undefined,
    backgroundImagePath: undefined,
    monochromeImagePath: undefined,
    appearanceSlots: {
      dark: { scale: 120, offsetX: 4, offsetY: -6 },
      tinted: { scale: 80, offsetX: 0, offsetY: 0 }
    }
  }, {
    foregroundBase64: pngBase64(1024, 1024),
    appearanceBase64: { dark: pngBase64(1024, 1024), tinted: pngBase64(1024, 1024) }
  });

  const state = service.readState(root);
  assert.ok(state.icon.appearanceSlots, 'appearance slots are persisted');
  assert.strictEqual(state.icon.appearanceSlots.dark.scale, 120, 'the dark transform is stored');
  assert.strictEqual(state.icon.appearanceSlots.dark.offsetY, -6, 'the dark offset is stored');
  assert.strictEqual(state.icon.appearanceSlots.tinted.scale, 80, 'the tinted transform is stored independently');
  assert.ok(state.icon.appearanceSlots.dark.foregroundImagePath, 'dark artwork is copied next to the sidecar');
  assert.ok(state.icon.appearanceSlots.tinted.foregroundImagePath, 'tinted artwork is copied next to the sidecar');
  assert.notStrictEqual(
    state.icon.appearanceSlots.dark.foregroundImagePath,
    state.icon.appearanceSlots.tinted.foregroundImagePath,
    'each appearance keeps its own artwork file'
  );
  console.log('  ✓ appearance artwork and transforms round-trip independently');
} catch (error) {
  failed = true;
  console.error(`  ✗ appearance record round-trip: ${error.message}`);
}

// 2. A record without appearance data stays valid and unchanged (backward compat).
try {
  const root = makeProject();
  service.saveIconRecord(root, {
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    backgroundMode: 'color',
    backgroundColorHex: '#FFFFFF',
    gradientStops: [],
    gradientAngle: 180,
    foregroundImagePath: undefined,
    backgroundImagePath: undefined,
    monochromeImagePath: undefined
  }, { foregroundBase64: pngBase64(1024, 1024) });
  const state = service.readState(root);
  assert.strictEqual(state.icon.appearanceSlots, undefined, 'no absent appearance slots are invented');
  assert.ok(state.icon.foregroundImagePath, 'the base record still works');
  console.log('  ✓ records without appearance data stay backward compatible');
} catch (error) {
  failed = true;
  console.error(`  ✗ legacy record: ${error.message}`);
}

// 3. The native iOS write emits appearance metadata in Contents.json.
try {
  const root = makeProject();
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'native',
    applyAndroid: false,
    applyIos: true,
    backgroundColorHex: '#FFFFFF',
    iosIcons: catalog('', undefined),
    iosDarkIcons: catalog('-dark', 'dark'),
    iosTintedIcons: catalog('-tinted', 'tinted')
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);

  const contentsPath = path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset', 'Contents.json');
  const contents = JSON.parse(fs.readFileSync(contentsPath, 'utf8'));

  const dark = contents.images.filter(image => image.filename.includes('-dark'));
  const tinted = contents.images.filter(image => image.filename.includes('-tinted'));
  assert.strictEqual(dark.length, 18, '18 dark slots are written');
  assert.strictEqual(tinted.length, 18, '18 tinted slots are written');
  assert.ok(dark.every(image => image.appearances?.[0]?.value === 'dark'), 'dark slots carry the dark appearance marker');
  assert.ok(tinted.every(image => image.appearances?.[0]?.value === 'tinted'), 'tinted slots carry the tinted appearance marker');
  assert.ok(dark.every(image => image.appearances?.[0]?.appearance === 'luminosity'), 'the marker uses the luminosity appearance key');
  const base = contents.images.filter(image => !image.filename.includes('-dark') && !image.filename.includes('-tinted'));
  assert.strictEqual(base.length, 18, 'the base catalog keeps its 18 slots');
  assert.ok(base.every(image => image.appearances === undefined), 'base slots stay untagged');

  const darkFile = path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset', dark[0].filename);
  assert.ok(fs.existsSync(darkFile), 'the dark PNG is written to the asset catalog');
  console.log('  ✓ native iOS write emits appearance-tagged Contents.json');
} catch (error) {
  failed = true;
  console.error(`  ✗ native appearance asset catalog: ${error.message}`);
}

// 4. A partial appearance catalog is rejected instead of writing a broken asset.
try {
  const root = makeProject();
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'native',
    applyAndroid: false,
    applyIos: true,
    backgroundColorHex: '#FFFFFF',
    iosIcons: catalog('', undefined),
    iosDarkIcons: catalog('-dark', 'dark').slice(0, 5)
  });
  assert.strictEqual(result.ok, false, 'an incomplete dark catalog is rejected');
  assert.match(result.message, /complete AppIcon asset catalog/, 'the error names the incomplete catalog');
  console.log('  ✓ an incomplete appearance catalog is rejected');
} catch (error) {
  failed = true;
  console.error(`  ✗ partial catalog guard: ${error.message}`);
}

// 5. Package mode writes the appearance masters referenced by the config.
try {
  const root = makeProject();
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: false,
    applyIos: true,
    backgroundColorHex: '#FFFFFF',
    iosIcons: catalog('', undefined),
    iosMasterBase64: pngBase64(1024, 1024),
    platformBakedIcons: {
      ios: { filename: 'icon_ios.png', base64Png: pngBase64(1024, 1024) },
      ios_dark: { filename: 'icon_ios_dark.png', base64Png: pngBase64(1024, 1024) },
      ios_tinted: { filename: 'icon_ios_tinted.png', base64Png: pngBase64(1024, 1024) }
    },
    launcherIconsConfig: {
      image_path_ios_dark_transparent: 'assets/air_flutter_icon/icon_ios_dark.png',
      image_path_ios_tinted_grayscale: 'assets/air_flutter_icon/icon_ios_tinted.png'
    }
  });
  assert.strictEqual(result.ok, true, `package apply should succeed: ${result.message}`);
  const assetDir = path.join(root, 'assets', 'air_flutter_icon');
  assert.ok(fs.existsSync(path.join(assetDir, 'icon_ios_dark.png')), 'the dark master is written');
  assert.ok(fs.existsSync(path.join(assetDir, 'icon_ios_tinted.png')), 'the tinted master is written');
  const pubspec = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, /image_path_ios_dark_transparent: "assets\/air_flutter_icon\/icon_ios_dark\.png"/, 'the dark path reaches the config');
  assert.match(pubspec, /image_path_ios_tinted_grayscale: "assets\/air_flutter_icon\/icon_ios_tinted\.png"/, 'the tinted path reaches the config');
  console.log('  ✓ package mode writes the appearance masters and config keys');
} catch (error) {
  failed = true;
  console.error(`  ✗ package appearance write: ${error.message}`);
}

if (failed) {
  console.error('❌ appearance assets test failed');
  process.exit(1);
}
console.log('✅ appearance assets test passed');
