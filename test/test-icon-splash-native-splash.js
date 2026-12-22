const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { encodePng } = require('../out/domain/icon-splash-studio/native-splash-raster');

console.log('🧪 Testing the native (no-package) splash writer, Android half...');

const service = new IconSplashStudioService();
let failed = false;
const check = async (fn, message) => {
  try { await fn(); console.log(`  ✓ ${message}`); }
  catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); }
};

/** A real PNG, because the writer decodes and resizes the master. */
function png(width, height, rgb = [30, 120, 200]) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = rgb[0];
    rgba[i * 4 + 1] = rgb[1];
    rgba[i * 4 + 2] = rgb[2];
    rgba[i * 4 + 3] = 255;
  }
  return `data:image/png;base64,${encodePng({ width, height, rgba }).toString('base64')}`;
}

const makeProject = (extra = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-native-splash-'));
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values'), { recursive: true });
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: demo\nversion: 1.0.0\n', 'utf8');
  for (const [relative, content] of Object.entries(extra)) {
    const target = path.join(root, ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }
  return root;
};
const resPath = (root, relative) => path.join(root, 'android/app/src/main/res', ...relative.split('/'));
const readRes = (root, relative) => fs.readFileSync(resPath(root, relative), 'utf8');
const existsRes = (root, relative) => fs.existsSync(resPath(root, relative));
const sizeOf = (root, relative) => {
  const buffer = fs.readFileSync(resPath(root, relative));
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
};

(async () => {
await check(async () => {
  const root = makeProject();
  const before = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#0EA5E9', fullscreen: true,
    config: { android: true, ios: false }
  });
  assert.ok(result.ok, JSON.stringify(result));
  const expected = { mdpi: 256, hdpi: 384, xhdpi: 512, xxhdpi: 768, xxxhdpi: 1024 };
  for (const [density, size] of Object.entries(expected)) {
    assert.deepStrictEqual(sizeOf(root, `drawable-${density}/splash.png`), [size, size], `${density} density`);
  }
  assert.deepStrictEqual(sizeOf(root, 'drawable/background.png'), [1, 1], 'background is a 1x1 colour');
  const launch = readRes(root, 'drawable/launch_background.xml');
  assert.ok(launch.includes('@drawable/background') && launch.includes('@drawable/splash'), 'layer list references both');
  assert.ok(launch.includes('android:gravity="center"'), 'default gravity');
  const styles = readRes(root, 'values/styles.xml');
  assert.ok(styles.includes('android:forceDarkAllowed">false<'), 'forceDarkAllowed');
  assert.ok(styles.includes('android:windowFullscreen">true<'), 'windowFullscreen');
  assert.ok(styles.includes('android:windowLayoutInDisplayCutoutMode">shortEdges<'), 'cutout mode');
  assert.ok(readRes(root, 'values-v31/styles.xml').includes('android:windowSplashScreenBackground">#0EA5E9<'), 'v31 colour');
  assert.strictEqual(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8'), before, 'pubspec untouched');
}, 'a 1024 master becomes the five density buckets, with styles and v31');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(2048, 512), backgroundColorHex: '#123456',
    config: { android: true, ios: false, android_min_sdk: 21, android_gravity: 'fill' }
  });
  assert.ok(result.ok, JSON.stringify(result));
  assert.deepStrictEqual(sizeOf(root, 'drawable-mdpi/splash.png'), [512, 128], 'per-axis trunc, never squared');
  assert.deepStrictEqual(sizeOf(root, 'drawable-xxxhdpi/splash.png'), [2048, 512]);
  assert.ok(readRes(root, 'drawable/launch_background.xml').includes('android:gravity="fill"'), 'android_gravity honoured');
  assert.ok(!existsRes(root, 'drawable-v21/launch_background.xml'), 'min_sdk 21 drops drawable-v21');
  assert.ok(existsRes(root, 'values-v31/styles.xml'), 'min_sdk 21 keeps values-v31');
}, 'non-square masters scale per axis and min_sdk 21 drops drawable-v21');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#123456',
    config: { android: true, ios: false, android_min_sdk: 31 }
  });
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(!existsRes(root, 'values-v31/styles.xml'), 'min_sdk 31 must not ship values-v31');
  assert.ok(readRes(root, 'values/styles.xml').includes('windowSplashScreenBackground'), 'v31 items collapse into values/styles.xml');
}, 'min_sdk 31 collapses the v31 styles into values/styles.xml');

await check(async () => {
  const existing = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="LaunchTheme" parent="@android:style/Theme.Light.NoTitleBar">\n        <item name="android:windowBackground">@drawable/launch_background</item>\n        <item name="android:forceDarkAllowed">true</item>\n    </style>\n    <style name="NormalTheme" parent="@android:style/Theme.Light.NoTitleBar">\n        <item name="android:windowBackground">?android:colorBackground</item>\n    </style>\n    <style name="MyCustomStyle" parent="@android:style/Theme.Light.NoTitleBar" />\n</resources>\n';
  const root = makeProject({ 'android/app/src/main/res/values/styles.xml': existing });
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#0EA5E9', fullscreen: false,
    config: { android: true, ios: false }
  });
  assert.ok(result.ok, JSON.stringify(result));
  const styles = readRes(root, 'values/styles.xml');
  assert.ok(styles.includes('MyCustomStyle'), 'unrelated styles survive');
  assert.ok(styles.includes('NormalTheme'), 'NormalTheme survives');
  assert.ok(styles.includes('android:windowFullscreen">false<'), 'fullscreen false is written, not omitted');
  assert.strictEqual((styles.match(/android:forceDarkAllowed/g) || []).length, 1, 'owned attributes are replaced, not duplicated');
}, 'merges into an existing styles.xml without duplicating attributes');

await check(async () => {
  const brandingPath = 'assets/branding.png';
  const root = makeProject();
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'assets/branding.png'), Buffer.from(png(800, 320).split(',')[1], 'base64'));
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#0EA5E9',
    config: { android: true, ios: false, branding: brandingPath, branding_mode: 'bottomLeft', branding_bottom_padding: 24 }
  });
  assert.ok(result.ok, JSON.stringify(result));
  assert.deepStrictEqual(sizeOf(root, 'drawable-mdpi/branding.png'), [200, 80], 'branding density math');
  const launch = readRes(root, 'drawable/launch_background.xml');
  assert.ok(launch.includes('@drawable/branding'), 'branding layer');
  assert.ok(launch.includes('android:gravity="bottom|left"'), 'branding mode');
  assert.ok(launch.includes('android:bottom="24dp"'), 'branding padding');
}, 'branding lands under every density with its mode and padding');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#0EA5E9',
    config: { android: false, ios: false }
  });
  assert.ok(result.ok, JSON.stringify(result));
  assert.strictEqual(result.writtenFiles.length, 0, 'nothing written');
  assert.ok(!existsRes(root, 'drawable/launch_background.xml'), 'no res files at all');
}, 'both platforms disabled succeeds and writes nothing');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash({
    projectRoot: root, imageBase64: png(1024, 1024), backgroundColorHex: '#0EA5E9',
    config: { android: true, ios: true }
  });
  assert.ok(result.ok, JSON.stringify(result));
  const said = `${result.message} ${(result.warnings || []).join(' ')}`;
  assert.ok(/no ios\/ folder/.test(said), said);
  assert.ok(existsRes(root, 'drawable-mdpi/splash.png'), 'Android still generated');
}, 'an iOS target on a project with no ios/ folder is skipped with a warning');

await check(async () => {
  const root = makeProject();
  for (const dir of ['ios', 'windows', 'web']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const platforms = service.getProjectPlatforms(root);
  assert.deepStrictEqual(platforms, { android: true, ios: true, windows: true, macos: false, web: true, linux: false });
  const info = service.getProjectInfo(root);
  assert.deepStrictEqual(info.platformReport.folders, platforms, 'getProjectPlatforms mirrors platformReport.folders');
}, 'detects which platform folders the project actually has');

if (failed) { console.error('FAILED'); process.exit(1); }
console.log('✅ native splash writer (Android) passed');
})();
