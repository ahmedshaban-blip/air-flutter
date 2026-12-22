const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { NATIVE_SPLASH_SIZES, NATIVE_ANDROID12_SIZES } = require('../out/domain/icon-splash-studio/native-splash');

console.log('🧪 Testing native (no-package) splash writer, Android half...');

const service = new IconSplashStudioService();
let failed = false;
const check = async (fn, message) => {
  try { await fn(); console.log(`  ✓ ${message}`); }
  catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); }
};

function png(width, height) {
  const buffer = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return `data:image/png;base64,${buffer.toString('base64')}`;
}
const densitySet = (sizes) => Object.entries(sizes).map(([density, size]) => ({ density, base64Png: png(size, size) }));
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
const readRes = (root, relative) => fs.readFileSync(path.join(root, 'android/app/src/main/res', ...relative.split('/')), 'utf8');
const existsRes = (root, relative) => fs.existsSync(path.join(root, 'android/app/src/main/res', ...relative.split('/')));
const pubspec = (root) => fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');

const androidOptions = (root, overrides = {}) => ({
  projectRoot: root,
  applyAndroid: true,
  applyIos: false,
  backgroundColorHex: '#123456',
  backgroundColorDarkHex: '#000000',
  androidSplash: densitySet(NATIVE_SPLASH_SIZES),
  androidSplashDark: densitySet(NATIVE_SPLASH_SIZES),
  android12Splash: densitySet(NATIVE_ANDROID12_SIZES),
  android12SplashDark: densitySet(NATIVE_ANDROID12_SIZES),
  ...overrides
});

(async () => {
await check(async () => {
  const root = makeProject();
  const before = pubspec(root);
  const result = await service.applyNativeSplash(androidOptions(root));
  assert.ok(result.ok, JSON.stringify(result));
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    assert.ok(existsRes(root, `drawable-${density}/splash.png`), `light ${density}`);
    assert.ok(existsRes(root, `drawable-night-${density}/splash.png`), `dark ${density}`);
    assert.ok(existsRes(root, `drawable-${density}/android12splash.png`), `android12 ${density}`);
    assert.ok(existsRes(root, `drawable-night-${density}/android12splash.png`), `android12 dark ${density}`);
    const png = fs.readFileSync(path.join(root, 'android/app/src/main/res', `drawable-${density}`, 'splash.png'));
    assert.strictEqual(png.readUInt32BE(16), NATIVE_SPLASH_SIZES[density], `${density} pixel width`);
  }
  assert.ok(existsRes(root, 'drawable/launch_background.xml'));
  assert.ok(existsRes(root, 'drawable-night/launch_background.xml'));
  assert.ok(existsRes(root, 'values-v31/styles.xml'));
  assert.ok(existsRes(root, 'values-night-v31/styles.xml'));
  assert.ok(readRes(root, 'values-v31/styles.xml').includes('android:windowSplashScreenAnimatedIcon">@drawable/android12splash'));
  assert.ok(readRes(root, 'values-v31/styles.xml').includes('android:windowSplashScreenBackground">@color/splash_background'));
  assert.ok(readRes(root, 'values-night-v31/styles.xml').includes('Theme.Black.NoTitleBar'));
  assert.ok(readRes(root, 'values/colors.xml').includes('<color name="splash_background">#123456</color>'));
  assert.ok(readRes(root, 'values-night/colors.xml').includes('<color name="splash_background">#000000</color>'));
  assert.ok(readRes(root, 'values/styles.xml').includes('@drawable/launch_background'));
  assert.strictEqual(pubspec(root), before, 'native mode must not touch pubspec.yaml');
}, 'writes the full Android splash file set and leaves pubspec alone');

await check(async () => {
  const existing = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="LaunchTheme" parent="@android:style/Theme.Light.NoTitleBar">\n        <item name="android:windowBackground">@drawable/launch_background</item>\n    </style>\n    <style name="NormalTheme" parent="@android:style/Theme.Light.NoTitleBar">\n        <item name="android:windowBackground">?android:colorBackground</item>\n    </style>\n    <style name="MyCustomStyle" parent="@android:style/Theme.Light.NoTitleBar" />\n</resources>\n';
  const colors = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n';
  const root = makeProject({ 'android/app/src/main/res/values/styles.xml': existing, 'android/app/src/main/res/values/colors.xml': colors });
  const result = await service.applyNativeSplash(androidOptions(root));
  assert.ok(result.ok, JSON.stringify(result));
  const styles = readRes(root, 'values/styles.xml');
  assert.ok(styles.includes('MyCustomStyle'), 'unrelated styles survive');
  assert.ok(styles.includes('NormalTheme'), 'NormalTheme survives');
  assert.strictEqual((styles.match(/windowBackground/g) || []).length >= 2, true);
  const merged = readRes(root, 'values/colors.xml');
  assert.ok(merged.includes('ic_launcher_background'), 'existing colours survive');
  assert.ok(merged.includes('splash_background'), 'splash colour added');
}, 'merges into existing styles.xml and colors.xml instead of replacing them');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash(androidOptions(root, { androidSplash: undefined, masterSplashBase64: png(512, 512), androidSplashDark: undefined, android12Splash: undefined }));
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(existsRes(root, 'drawable-nodpi/splash.png'), 'master falls back to nodpi');
  assert.ok(!existsRes(root, 'drawable-mdpi/splash.png'), 'no fake per-density copies');
  assert.ok(!existsRes(root, 'values-v31/styles.xml') || readRes(root, 'values-v31/styles.xml').includes('@drawable/splash'));
}, 'a single master goes to drawable-nodpi and v31 falls back to the classic drawable');

await check(async () => {
  const root = makeProject();
  const wrong = densitySet(NATIVE_SPLASH_SIZES).map((image, index) => index === 0 ? { ...image, base64Png: png(999, 999) } : image);
  const result = await service.applyNativeSplash(androidOptions(root, { androidSplash: wrong }));
  assert.strictEqual(result.ok, false, 'a wrong-size density must be rejected');
  assert.ok(/expected/.test(result.message), result.message);
}, 'rejects a density baked at the wrong pixel size');

await check(async () => {
  const root = makeProject();
  const partial = densitySet(NATIVE_SPLASH_SIZES).slice(0, 3);
  const result = await service.applyNativeSplash(androidOptions(root, { androidSplash: partial }));
  assert.strictEqual(result.ok, false);
  assert.ok(/missing/.test(result.message), result.message);
}, 'rejects an incomplete density set');

await check(async () => {
  const original = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <style name="LaunchTheme" parent="@android:style/Theme.Light.NoTitleBar" />\n</resources>\n';
  const root = makeProject({ 'android/app/src/main/res/values/styles.xml': original });
  const result = await service.applyNativeSplash(androidOptions(root, { android12Splash: densitySet(NATIVE_ANDROID12_SIZES).map((image, index) => index === 1 ? { ...image, base64Png: png(3, 3) } : image) }));
  assert.strictEqual(result.ok, false, 'the run must fail');
  assert.strictEqual(readRes(root, 'values/styles.xml'), original, 'a failed run restores the files it snapshotted');
}, 'a failed run rolls back the snapshot');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash({ ...androidOptions(root), applyIos: true, masterSplashBase64: png(1024, 1024) });
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(/no ios\/ folder/.test(result.message), result.message);
  assert.ok(existsRes(root, 'drawable-mdpi/splash.png'), 'Android still generated');
}, 'an iOS target on a project with no ios/ folder is skipped with a warning, not failed');

await check(async () => {
  const root = makeProject();
  for (const dir of ['ios', 'windows', 'web']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const platforms = service.getProjectPlatforms(root);
  assert.deepStrictEqual(platforms, { android: true, ios: true, windows: true, macos: false, web: true, linux: false });
  const info = service.getProjectInfo(root);
  assert.deepStrictEqual(info.platforms, platforms, 'project info carries the same detection');
}, 'detects which platform folders the project actually has');

await check(async () => {
  const root = makeProject();
  const result = await service.applyNativeSplash(androidOptions(root, { backgroundColorHex: 'not-a-colour' }));
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(readRes(root, 'values/colors.xml').includes('#FFFFFF'), 'invalid colour falls back to white');
}, 'an invalid colour falls back to #FFFFFF');

})().then(() => {
  if (failed) { console.error('FAILED'); process.exit(1); }
  console.log('✅ native splash writer (Android) passed');
});
