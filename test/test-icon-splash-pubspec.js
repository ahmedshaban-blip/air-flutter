const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing flutter_native_splash pubspec block replacement...');

function makeProject(pubspec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-splash-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), pubspec, 'utf8');
  return root;
}

// A valid 1024x1024 RGBA PNG is required by prepareSplashStudio's size assertion.
let cachedSplashPng;
function makeSplashPngBase64() {
  if (cachedSplashPng) return cachedSplashPng;
  const zlib = require('zlib');
  const size = 1024;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = y * (size * 4 + 1) + 1 + x * 4;
      raw[offset] = 200; raw[offset + 1] = 50; raw[offset + 2] = 50; raw[offset + 3] = 255;
    }
  }
  const crc = buffer => {
    let c = ~0;
    for (const byte of buffer) {
      c ^= byte;
      for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const typed = Buffer.concat([Buffer.from(type), data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc(typed));
    return Buffer.concat([length, typed, checksum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  cachedSplashPng = png.toString('base64');
  return cachedSplashPng;
}

// A realistic pubspec where flutter_native_splash is the LAST top-level block
// (the exact shape that triggered "Duplicate mapping key").
const lastBlockPubspec = [
  'name: airflutter',
  'version: 1.0.0+1',
  'dev_dependencies:',
  '  flutter_lints: ^6.0.0',
  '  flutter_native_splash: ^2.4.8',
  '',
  'flutter:',
  '  uses-material-design: true',
  '',
  'flutter_native_splash:',
  '  color: "#493058"',
  '  image: "assets/air_flutter_icon/splash.png"',
  '  android_12:',
  '    image: "assets/air_flutter_icon/splash.png"',
  '    icon_background_color: "#493058"',
  '  web: false',
  '  fullscreen: true',
  ''
].join('\n');

// Same block but followed by another top-level key.
const middleBlockPubspec = lastBlockPubspec.replace(/fullscreen: true\n$/, 'fullscreen: true\n\nsome_other_tool:\n  enabled: false\n');

// A clean project: no flutter_native_splash block anywhere yet.
const cleanPubspec = [
  'name: airflutter',
  'version: 1.0.0+1',
  'dev_dependencies:',
  '  flutter_native_splash: ^2.4.8',
  '',
  'flutter:',
  '  uses-material-design: true',
  ''
].join('\n');

const scenarios = [
  { label: 'block is last top-level key', pubspec: lastBlockPubspec },
  { label: 'block is followed by another top-level key', pubspec: middleBlockPubspec }
];

let failed = false;
for (const scenario of scenarios) {
  const root = makeProject(scenario.pubspec);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/splash.png',
    backgroundColorHex: '#493058',
    fullscreen: true
  });

  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  const count = (after.match(/^flutter_native_splash:/gm) || []).length;

  try {
    assert.strictEqual(result.ok, true, `[${scenario.label}] config should succeed: ${result.message}`);
    assert.strictEqual(count, 1, `[${scenario.label}] expected exactly one flutter_native_splash block, found ${count}`);
    const parsed = yaml.load(after); // throws on duplicate keys
    assert.strictEqual(parsed.flutter_native_splash.color, '#493058', `[${scenario.label}] color preserved`);
    assert.strictEqual(parsed.flutter_native_splash.fullscreen, true, `[${scenario.label}] fullscreen preserved`);
    assert.ok(parsed.flutter_native_splash.android_12, `[${scenario.label}] android_12 preserved`);
    // Unrelated config must survive.
    assert.ok(parsed.flutter, `[${scenario.label}] flutter section preserved`);
    assert.ok(parsed.dev_dependencies, `[${scenario.label}] dev_dependencies preserved`);
    console.log(`  ✓ ${scenario.label}`);
  } catch (error) {
    failed = true;
    console.error(`  ✗ ${scenario.label}: ${error.message}`);
    console.error('---- resulting pubspec.yaml ----');
    console.error(after);
  }
}

// Replace path must not leave an orphaned block body behind.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/new/splash.png',
    backgroundColorHex: '#FFFFFF',
    fullscreen: false
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    assert.ok(!after.includes('#493058'), 'old color value must be fully replaced');
    assert.ok(after.includes('assets/new/splash.png'), 'new image path must be written');
    console.log('  ✓ previous block body is replaced, not orphaned');
  } catch (error) {
    failed = true;
    console.error(`  ✗ orphaned block detection: ${error.message}`);
    console.error(after);
  }
}

// Rasterized adaptive background (PNG image or gradient) must be referenced as an
// asset path, never as a solid color string.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    adaptiveBackgroundPath: 'assets/air_flutter_icon/android_background.png',
    adaptiveBackgroundIsRaster: true,
    backgroundColorHex: '#4C6EF5'
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    assert.strictEqual(result.ok, true, `launcher icons config should succeed: ${result.message}`);
    const parsed = yaml.load(after);
    assert.strictEqual(
      parsed.flutter_launcher_icons.adaptive_icon_background,
      'assets/air_flutter_icon/android_background.png',
      'raster background references the asset path, not the fallback hex'
    );
    assert.ok(
      !/adaptive_icon_background:\s*"/.test(after) || !after.includes('adaptive_icon_background: "#4C6EF5"'),
      'fallback hex must not leak into adaptive_icon_background'
    );
    console.log('  ✓ gradient/image background resolves to the asset path');
  } catch (error) {
    failed = true;
    console.error(`  ✗ raster adaptive background: ${error.message}`);
    console.error(after);
  }
}

// The flat fallback color still applies when the background is a real solid color.
{  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    backgroundColorHex: '#4C6EF5'
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    const parsed = yaml.load(after);
    assert.strictEqual(
      parsed.flutter_launcher_icons.adaptive_icon_background,
      '#4C6EF5',
      'solid mode keeps writing the hex color'
    );
    console.log('  ✓ solid background still writes the hex color');
  } catch (error) {
    failed = true;
    console.error(`  ✗ solid adaptive background: ${error.message}`);
    console.error(after);
  }
}

// A splash background image adds `background_image:` while keeping the artwork `image:`.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/splash.png',
    backgroundColorHex: '#493058',
    fullscreen: true,
    backgroundImagePath: 'assets/air_flutter_icon/splash_background.png'
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    assert.strictEqual(result.ok, true, `background splash config should succeed: ${result.message}`);
    const parsed = yaml.load(after);
    assert.strictEqual(
      parsed.flutter_native_splash.background_image,
      'assets/air_flutter_icon/splash_background.png',
      'background_image should be written'
    );
    assert.strictEqual(
      parsed.flutter_native_splash.image,
      'assets/air_flutter_icon/splash.png',
      'foreground image should remain'
    );
    assert.ok(parsed.flutter_native_splash.android_12, 'android_12 block should remain');
    console.log('  ✓ splash background_image is written alongside image');
  } catch (error) {
    failed = true;
    console.error(`  ✗ splash background_image: ${error.message}`);
    console.error(after);
  }
}

// Without a background image, no stale background_image key lingers.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/splash.png',
    backgroundColorHex: '#493058',
    fullscreen: true,
    backgroundImagePath: 'assets/air_flutter_icon/splash_background.png'
  });
  service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/splash.png',
    backgroundColorHex: '#493058',
    fullscreen: true
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    const parsed = yaml.load(after);
    assert.strictEqual(parsed.flutter_native_splash.background_image, undefined, 'stale background_image must be removed');
    console.log('  ✓ removing the background image drops the key');
  } catch (error) {
    failed = true;
    console.error(`  ✗ stale background_image: ${error.message}`);
    console.error(after);
  }
}

// A pre-existing flutter_native_splash.yaml shadows the pubspec block, because
// flutter_native_splash:create reads that file first. Writing the pubspec block
// would be silently ignored, so an explicit pubspec-target apply must STOP and
// tell the user rather than leave two contradictory sources.
{
  const root = makeProject(lastBlockPubspec);
  const staleStandalone = 'flutter_native_splash:\n  color: "#000000"\n  image: assets/old.png\n';
  fs.writeFileSync(path.join(root, 'flutter_native_splash.yaml'), staleStandalone, 'utf8');
  const service = new IconSplashStudioService();
  const png = makeSplashPngBase64();
  const result = service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: png,
    backgroundColorHex: '#4C3610',
    fullscreen: true,
    configTarget: 'pubspec'
  });
  const standalone = fs.readFileSync(path.join(root, 'flutter_native_splash.yaml'), 'utf8');
  try {
    assert.strictEqual(result.ok, false, 'pubspec-target apply must stop when a standalone file would shadow it');
    assert.ok(/flutter_native_splash\.yaml/.test(result.message), 'the conflict message names the shadowing file');
    assert.strictEqual(standalone, staleStandalone, 'the existing standalone file must be left untouched');
    console.log('  ✓ pubspec target stops on a shadowing standalone file');
  } catch (error) {
    failed = true;
    console.error(`  ✗ standalone conflict (pubspec target): ${error.message}`);
    console.error(standalone);
  }
}

// Choosing the standalone file as the target writes (and creates) it, and the
// studio choices land there rather than in the pubspec.
{
  const root = makeProject(cleanPubspec);
  fs.writeFileSync(
    path.join(root, 'flutter_native_splash.yaml'),
    'flutter_native_splash:\n  color: "#000000"\n  image: assets/old.png\n',
    'utf8'
  );
  const service = new IconSplashStudioService();
  const png = makeSplashPngBase64();
  const result = service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: png,
    backgroundColorHex: '#4C3610',
    fullscreen: true,
    configTarget: 'file'
  });
  const standalone = fs.readFileSync(path.join(root, 'flutter_native_splash.yaml'), 'utf8');
  const pubspecAfter = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    assert.strictEqual(result.ok, true, `standalone target should succeed: ${result.message}`);
    const parsed = yaml.load(standalone).flutter_native_splash;
    assert.strictEqual(parsed.color, '#4C3610', 'chosen color must replace the stale standalone color');
    assert.ok(!standalone.includes('#000000'), 'stale standalone color must be gone');
    assert.strictEqual(parsed.image, 'assets/air_flutter_icon/splash.png', 'studio artwork path must win');
    assert.ok(result.writtenFiles.includes('flutter_native_splash.yaml'), 'standalone file must be reported as written');
    assert.strictEqual((pubspecAfter.match(/^flutter_native_splash:/gm) || []).length, 0, 'pubspec gains no splash block');
    console.log('  ✓ standalone target rewrites flutter_native_splash.yaml');
  } catch (error) {
    failed = true;
    console.error(`  ✗ standalone target write: ${error.message}`);
    console.error(standalone);
  }
}

// A missing standalone file is created from scratch when it is the target.
{
  const root = makeProject(cleanPubspec);
  const service = new IconSplashStudioService();
  const png = makeSplashPngBase64();
  const result = service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: png,
    backgroundColorHex: '#4C3610',
    fullscreen: true,
    configTarget: 'file'
  });
  const standalonePath = path.join(root, 'flutter_native_splash.yaml');
  try {
    assert.strictEqual(result.ok, true, `creating a standalone file should succeed: ${result.message}`);
    assert.ok(fs.existsSync(standalonePath), 'flutter_native_splash.yaml must be created');
    const parsed = yaml.load(fs.readFileSync(standalonePath, 'utf8')).flutter_native_splash;
    assert.strictEqual(parsed.color, '#4C3610', 'created file carries the studio color');
    console.log('  ✓ standalone target creates the file when absent');
  } catch (error) {
    failed = true;
    console.error(`  ✗ standalone creation: ${error.message}`);
  }
}

// Dark mode must not fall back to the package default (black): the studio color
// is mirrored into color_dark / android_12 dark keys.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  const png = makeSplashPngBase64();
  const result = service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: png,
    backgroundColorHex: '#4C3610',
    fullscreen: true,
    config: {}
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    assert.strictEqual(result.ok, true, `dark mode config should succeed: ${result.message}`);
    const parsed = yaml.load(after).flutter_native_splash;
    assert.strictEqual(parsed.color_dark, '#4C3610', 'color_dark mirrors the light color');
    assert.strictEqual(parsed.android_12.color, '#4C3610', 'android_12 window color matches the studio color');
    assert.strictEqual(parsed.android_12.color_dark, '#4C3610', 'android_12 dark window color mirrors it');
    assert.strictEqual(parsed.android_12.icon_background_color_dark, '#4C3610', 'dark icon background mirrors it');
    console.log('  ✓ dark-mode keys mirror the chosen color');
  } catch (error) {
    failed = true;
    console.error(`  ✗ dark mode keys: ${error.message}`);
    console.error(after);
  }
}

// An explicit user dark color must survive the mirroring.
{
  const root = makeProject(lastBlockPubspec);
  const service = new IconSplashStudioService();
  const png = makeSplashPngBase64();
  service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: png,
    backgroundColorHex: '#4C3610',
    fullscreen: true,
    config: { color_dark: '#070707' }
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  try {
    const parsed = yaml.load(after).flutter_native_splash;
    assert.strictEqual(parsed.color_dark, '#070707', 'user color_dark is never overwritten');
    console.log('  ✓ explicit color_dark is preserved');
  } catch (error) {
    failed = true;
    console.error(`  ✗ explicit color_dark: ${error.message}`);
    console.error(after);
  }
}

if (failed) {
  console.error('\n❌ flutter_native_splash replacement test FAILED');
  process.exit(1);
}
console.log('\n✅ flutter_native_splash replacement test passed');
