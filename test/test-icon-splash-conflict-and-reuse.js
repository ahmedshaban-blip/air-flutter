const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing config-conflict resolution and image reuse...');

function makeProject(pubspec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-conflict-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), pubspec, 'utf8');
  return root;
}

function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

// A real (non-placeholder) PNG header so size checks see a genuine image.
function pngHeader(width = 1024, height = 1024) {
  const buffer = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}
const pngBase64 = (width, height) => `data:image/png;base64,${pngHeader(width, height).toString('base64')}`;

const basePubspec = ['name: demo', 'version: 1.0.0', '', 'dependencies:', '  flutter:', '    sdk: flutter', ''].join('\n');
const service = new IconSplashStudioService();
let failed = false;
const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };

// 1. Writing the standalone file reports a removable conflict instead of failing blind.
check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: assets/old.png\n`);
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    backgroundColorHex: '#FFFFFF',
    config: { min_sdk_android: 24 },
    configTarget: 'file'
  });
  assert.strictEqual(result.ok, false);
  assert.ok(result.conflict, 'a conflict descriptor is returned');
  assert.strictEqual(result.conflict.kind, 'removable-block');
  assert.strictEqual(result.conflict.packageName, 'flutter_launcher_icons');
  assert.strictEqual(result.conflict.sourceFile, 'pubspec.yaml');
  assert.ok(!fs.existsSync(path.join(root, 'flutter_launcher_icons.yaml')), 'no file is created while unresolved');
  console.log('  ✓ detached target reports a removable pubspec conflict');
}, 'removable conflict reported');

// 2. removeConflictingBlock strips only the target block and keeps the rest intact.
check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: assets/old.png\n\nflutter:\n  uses-material-design: true\n`);
  const result = service.removeConflictingBlock(root, {
    kind: 'removable-block',
    packageName: 'flutter_launcher_icons',
    sourceFile: 'pubspec.yaml',
    targetFile: 'flutter_launcher_icons.yaml'
  });
  assert.strictEqual(result.ok, true, result.message);
  const content = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.ok(!/^flutter_launcher_icons:/m.test(content), 'the block is gone');
  assert.ok(/^flutter:/m.test(content), 'other top-level keys survive');
  assert.ok(/name: demo/.test(content), 'the head of the file survives');
  console.log('  ✓ the pubspec block is removed without touching other keys');
}, 'removeConflictingBlock strips the block');

// 3. With replaceConflictingBlock the standalone write proceeds and shadows nothing.
check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: assets/old.png\n`);
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    backgroundColorHex: '#FFFFFF',
    config: { min_sdk_android: 24 },
    configTarget: 'file',
    replaceConflictingBlock: true
  });
  assert.strictEqual(result.ok, true, result.message);
  const pubspec = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.ok(!/^flutter_launcher_icons:/m.test(pubspec), 'the pubspec block is gone after auto-resolve');
  const standalone = yaml.load(fs.readFileSync(path.join(root, 'flutter_launcher_icons.yaml'), 'utf8'));
  assert.strictEqual(standalone.flutter_launcher_icons.min_sdk_android, 24);
  console.log('  ✓ auto-resolve removes the pubspec block and writes the standalone file');
}, 'replaceConflictingBlock writes the standalone file');

// 4. A standalone file shadowing a requested pubspec block is not auto-removable.
check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_launcher_icons.yaml', 'flutter_launcher_icons:\n  image_path: assets/old.png\n');
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, false, 'shadowing files are left for the user');
  assert.ok(fs.existsSync(path.join(root, 'flutter_launcher_icons.yaml')), 'the file is untouched');
  console.log('  ✓ shadowing standalone files are reported but not auto-deleted');
}, 'shadowing file is not auto-removable');

// 5. Splash config target reports the same removable conflict + resolution path.
check(() => {
  const root = makeProject(`${basePubspec}\nflutter_native_splash:\n  color: "#FFFFFF"\n`);
  const result = service.configureSplashConfig(root, { color: '#000000', image: 'assets/splash.png' }, 'file');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.packageName, 'flutter_native_splash');
  const resolved = service.configureSplashConfig(root, { color: '#000000', image: 'assets/splash.png' }, 'file', true);
  assert.strictEqual(resolved.ok, true, resolved.message);
  const pubspec = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.ok(!/^flutter_native_splash:/m.test(pubspec), 'the splash pubspec block is removed');
  assert.ok(fs.existsSync(path.join(root, 'flutter_native_splash.yaml')), 'the standalone splash file is written');
  console.log('  ✓ splash config honours the same conflict resolution');
}, 'splash conflict resolution');

// 6. A live source that is a project file is referenced, not duplicated.
check(() => {
  const root = makeProject(basePubspec);
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  writeFile(root, 'assets/images/foreground.png', pngHeader(1024, 1024));
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    reusePaths: { androidForeground: 'assets/images/foreground.png', androidLegacy: 'assets/images/foreground.png' },
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, true, result.message);
  assert.ok(result.writtenFiles.includes('pubspec.yaml'), 'the config is written');
  assert.ok(
    !fs.existsSync(path.join(root, 'assets', 'air_flutter_icon', 'android_legacy.png')),
    'the legacy master is not duplicated'
  );
  assert.ok(
    !fs.existsSync(path.join(root, 'assets', 'air_flutter_icon', 'android_foreground.png')),
    'the foreground master is not duplicated'
  );
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.image_path_android, 'assets/images/foreground.png', 'config references the existing file');
  assert.strictEqual(parsed.adaptive_icon_foreground, 'assets/images/foreground.png', 'foreground stays consistent with image_path_android');
  console.log('  ✓ a live project source is reused instead of copied');
}, 'live project source is reused');

// 6b. With no reuse path and no stale value in the config, a fresh master is written.
check(() => {
  const root = makeProject(basePubspec);
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  writeFile(root, 'assets/images/old.png', pngHeader(1024, 1024));
  // The panel omits studio-owned paths it hydrated from the old config, so the old
  // image is never mentioned and the studio regenerates its own master.
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, true, result.message);
  assert.ok(
    fs.existsSync(path.join(root, 'assets', 'air_flutter_icon', 'android_legacy.png')),
    'the studio writes a fresh master for the new source'
  );
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.notStrictEqual(parsed.image_path_android, 'assets/images/old.png', 'the stale path is not reused');
  assert.strictEqual(parsed.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  console.log('  ✓ a fresh source is not shadowed by a stale config path');
}, 'fresh source is not shadowed');

// 6c. Regression: a persisted studio record's stale studio-owned config keys must
//     not win over the freshly rendered masters. This is the field bug where a
//     previous run left `adaptive_icon_foreground: assets/images/foreground.png`
//     in the record's config, and regenerating kept pointing at that old image.
check(() => {
  const root = makeProject(basePubspec);
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  writeFile(root, 'assets/images/foreground.png', pngHeader(1024, 1024));
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    // The panel re-sends the record's studio-owned keys verbatim (hydrate from a
    // studio record marks them touched), and sends no reuse paths.
    launcherIconsConfig: {
      image_path: 'assets/images/foreground.png',
      min_sdk_android: 24,
      adaptive_icon_foreground: 'assets/images/foreground.png',
      remove_alpha_ios: true
    },
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024),
    androidMonochromeMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, true, result.message);
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.min_sdk_android, 24, 'non-studio keys are still honored');
  assert.strictEqual(parsed.remove_alpha_ios, true, 'non-studio keys are still honored');
  assert.strictEqual(parsed.image_path, 'assets/air_flutter_icon/android_legacy.png', 'image_path is the fresh master');
  assert.strictEqual(parsed.image_path_android, 'assets/air_flutter_icon/android_legacy.png', 'image_path_android is the fresh master');
  assert.strictEqual(parsed.adaptive_icon_foreground, 'assets/air_flutter_icon/android_foreground.png',
    'a stale record adaptive_icon_foreground does not win over the rendered master');
  assert.notStrictEqual(parsed.adaptive_icon_foreground, 'assets/images/foreground.png');
  console.log('  ✓ a studio record\'s stale studio-owned keys are overwritten');
}, 'studio record stale keys are overwritten');

// 7. Roles with no existing project image still get a freshly generated master.
check(() => {
  const root = makeProject(basePubspec);
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, true, result.message);
  assert.ok(
    fs.existsSync(path.join(root, 'assets', 'air_flutter_icon', 'android_legacy.png')),
    'the studio master is written when nothing is reused'
  );
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  assert.strictEqual(parsed.adaptive_icon_foreground, 'assets/air_flutter_icon/android_foreground.png');
  console.log('  ✓ generated masters are written when no existing image applies');
}, 'masters written when nothing is reused');

// 8. A blank adaptive_icon_foreground tracks a user-supplied Android image.
check(() => {
  const root = makeProject(basePubspec);
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    backgroundColorHex: '#121212',
    config: { image_path_android: 'assets/images/mine.png' }
  });
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.image_path_android, 'assets/images/mine.png');
  assert.strictEqual(parsed.adaptive_icon_foreground, 'assets/images/mine.png', 'foreground follows the user Android image');
  console.log('  ✓ a blank foreground tracks the user-supplied Android image');
}, 'foreground mirrors user android image');

if (failed) {
  console.error('\n❌ conflict & reuse test FAILED');
  process.exit(1);
}
console.log('\n✅ conflict & reuse test passed');
