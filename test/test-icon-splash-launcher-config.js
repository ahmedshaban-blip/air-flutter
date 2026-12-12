const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing full flutter_launcher_icons config writer...');

function makeProject(pubspec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'licon-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), pubspec, 'utf8');
  return root;
}
const basePubspec = ['name: demo', 'version: 1.0.0', '', 'dependencies:', '  flutter:', '    sdk: flutter', ''].join('\n');

let failed = false;

// 1. Every key, including web/windows/macos, round-trips into pubspec.yaml.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    adaptiveMonochromePath: 'assets/air_flutter_icon/android_monochrome.png',
    backgroundColorHex: '#121212',
    config: {
      min_sdk_android: 24,
      adaptive_icon_foreground_inset: 16,
      remove_alpha_ios: true,
      background_color_ios: '#121212',
      desaturate_tinted_to_grayscale_ios: true,
      image_path_ios_dark_transparent: 'assets/air_flutter_icon/ios_dark.png',
      image_path_ios_tinted_grayscale: 'assets/air_flutter_icon/ios_tinted.png',
      web: { generate: true, background_color: '#121212', theme_color: '#1E88E5' },
      windows: { generate: true, icon_size: 256 },
      macos: { generate: true }
    }
  });
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(result.ok, true, `should succeed: ${result.message}`);
  assert.strictEqual(parsed.min_sdk_android, 24);
  assert.strictEqual(parsed.adaptive_icon_foreground_inset, 16);
  assert.strictEqual(parsed.remove_alpha_ios, true);
  assert.strictEqual(parsed.background_color_ios, '#121212');
  assert.strictEqual(parsed.desaturate_tinted_to_grayscale_ios, true);
  assert.strictEqual(parsed.image_path_ios_dark_transparent, 'assets/air_flutter_icon/ios_dark.png');
  assert.strictEqual(parsed.web.generate, true);
  assert.strictEqual(parsed.web.theme_color, '#1E88E5');
  assert.strictEqual(parsed.windows.generate, true);
  assert.strictEqual(parsed.windows.icon_size, 256);
  assert.strictEqual(parsed.macos.generate, true);
  console.log('  ✓ every global + web/windows/macos key round-trips');
} catch (error) {
  failed = true;
  console.error(`  ✗ full config write: ${error.message}`);
}

// 2. Blank image paths fall back to the studio-generated masters.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    backgroundColorHex: '#121212',
    config: { web: { generate: true } }
  });
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  assert.strictEqual(parsed.image_path_ios, 'assets/air_flutter_icon/ios_icon.png');
  assert.strictEqual(parsed.adaptive_icon_foreground, 'assets/air_flutter_icon/android_foreground.png');
  assert.strictEqual(parsed.adaptive_icon_background, '#121212', 'solid background stays a hex color');
  console.log('  ✓ blank image paths fall back to generated masters');
} catch (error) {
  failed = true;
  console.error(`  ✗ path fallback: ${error.message}`);
}

// 3. A user-supplied image path wins over the studio default.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    backgroundColorHex: '#121212',
    config: { image_path_android: 'assets/icon/mine.png' }
  });
  const parsed = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.image_path_android, 'assets/icon/mine.png', 'user path is not overwritten');
  console.log('  ✓ user-supplied paths are honored');
} catch (error) {
  failed = true;
  console.error(`  ✗ user path wins: ${error.message}`);
}

// 4. Undefined keys are omitted; a rewrite drops stale keys.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    config: { web: { generate: true, theme_color: '#111111' } }
  });
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    config: { macos: { generate: true } }
  });
  const after = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  const parsed = yaml.load(after).flutter_launcher_icons;
  assert.strictEqual((after.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'single block only');
  assert.ok(!parsed.web, 'stale web block is removed');
  assert.strictEqual(parsed.macos.generate, true);
  console.log('  ✓ undefined keys omitted and stale keys dropped on rewrite');
} catch (error) {
  failed = true;
  console.error(`  ✗ rewrite: ${error.message}`);
}

// 5. configTarget 'file' writes (and creates) a standalone flutter_launcher_icons.yaml.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    adaptiveForegroundPath: 'assets/air_flutter_icon/android_foreground.png',
    backgroundColorHex: '#121212',
    config: { min_sdk_android: 24 },
    configTarget: 'file'
  });
  const standalonePath = path.join(root, 'flutter_launcher_icons.yaml');
  const pubspecAfter = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.strictEqual(result.ok, true, `should succeed: ${result.message}`);
  assert.ok(fs.existsSync(standalonePath), 'flutter_launcher_icons.yaml must be created');
  const parsed = yaml.load(fs.readFileSync(standalonePath, 'utf8')).flutter_launcher_icons;
  assert.strictEqual(parsed.min_sdk_android, 24);
  assert.strictEqual(parsed.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  assert.strictEqual((pubspecAfter.match(/^flutter_launcher_icons:/gm) || []).length, 0, 'pubspec gains no block');
  console.log('  ✓ standalone flutter_launcher_icons.yaml is created on request');
} catch (error) {
  failed = true;
  console.error(`  ✗ standalone file target: ${error.message}`);
}

// 6. configTarget 'pubspec' stops when a standalone file would shadow it.
try {
  const root = makeProject(basePubspec);
  fs.writeFileSync(path.join(root, 'flutter_launcher_icons.yaml'), 'flutter_launcher_icons:\n  image_path: assets/old.png\n', 'utf8');
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, false, 'pubspec target must stop on a shadowing file');
  assert.ok(/flutter_launcher_icons\.yaml/.test(result.message), 'message names the shadowing file');
  console.log('  ✓ pubspec target stops on a shadowing standalone file');
} catch (error) {
  failed = true;
  console.error(`  ✗ standalone conflict: ${error.message}`);
}

// 7. configTarget 'file' stops when a pubspec block would be shadowed.
try {
  const root = makeProject(basePubspec + '\nflutter_launcher_icons:\n  image_path: assets/existing.png\n');
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    configTarget: 'file'
  });
  assert.strictEqual(result.ok, false, 'file target must stop on an existing pubspec block');
  assert.ok(/pubspec\.yaml/.test(result.message), 'message names the pubspec block');
  assert.ok(!fs.existsSync(path.join(root, 'flutter_launcher_icons.yaml')), 'no file is created on conflict');
  console.log('  ✓ file target stops on an existing pubspec block');
} catch (error) {
  failed = true;
  console.error(`  ✗ pubspec conflict: ${error.message}`);
}

// 8. The platform flags are always written for the platforms being applied.
// Regression: the panel leaves android/ios blank unless the user typed a value,
// and an absent flag makes `dart run flutter_launcher_icons` silently skip the
// platform, producing no Android/iOS icons at all.
try {
  const root = makeProject(basePubspec);
  const service = new IconSplashStudioService();

  // Both platforms applied, full-control config omits the flags entirely.
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    backgroundColorHex: '#121212',
    config: { min_sdk_android: 24 }
  });
  const both = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(both.android, true, 'android: true is written when Android is applied');
  assert.strictEqual(both.ios, true, 'ios: true is written when iOS is applied');

  // A user-supplied flag is never overwritten.
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    backgroundColorHex: '#000000',
    config: { android: 'custom_launcher', ios: false }
  });
  const custom = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(custom.android, 'custom_launcher', 'a custom Android name is preserved');
  assert.strictEqual(custom.ios, false, 'an explicit ios: false is preserved');

  // Android-only apply must not advertise iOS.
  service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/a.png',
    android: true,
    ios: false,
    backgroundColorHex: '#000000',
    config: { min_sdk_android: 21 }
  });
  const androidOnly = yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_launcher_icons;
  assert.strictEqual(androidOnly.android, true, 'Android stays enabled for an Android-only apply');
  assert.strictEqual(androidOnly.ios, false, 'iOS is disabled for an Android-only apply');
  console.log('  ✓ platform flags are always written for the applied platforms');
} catch (error) {
  failed = true;
  console.error(`  ✗ platform flags: ${error.message}`);
}

// 9. A duplicated flutter_launcher_icons block is collapsed to one.
// Regression: a hand-edited or merged pubspec can carry the block twice, and the
// generator then fails with "Duplicate mapping key" before generating anything.
try {
  const duplicated = basePubspec
    + '\nflutter_launcher_icons:\n  image_path: "assets/air_flutter_icon/android_legacy.png"\n'
    + '\nflutter_launcher_icons:\n  image_path: "assets/air_flutter_icon/android_legacy.png"\n';
  const root = makeProject(duplicated);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterLauncherIcons({
    projectRoot: root,
    imagePath: 'assets/air_flutter_icon/android_legacy.png',
    androidImagePath: 'assets/air_flutter_icon/android_legacy.png',
    iosImagePath: 'assets/air_flutter_icon/ios_icon.png',
    backgroundColorHex: '#FFFFFF'
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);
  const written = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  const occurrences = (written.match(/^flutter_launcher_icons:/gm) || []).length;
  assert.strictEqual(occurrences, 1, 'exactly one flutter_launcher_icons block remains');
  // The result must parse as valid YAML (the duplicate-key failure is a parse error).
  const parsed = yaml.load(written);
  assert.ok(parsed.flutter_launcher_icons, 'the block still parses');
  assert.strictEqual(parsed.name, 'demo', 'unrelated keys are preserved');
  console.log('  ✓ a duplicated config block is collapsed to one');
} catch (error) {
  failed = true;
  console.error(`  ✗ duplicate block cleanup: ${error.message}`);
}

// 10. The same collapse happens for a duplicated splash block.
try {
  const duplicated = basePubspec
    + '\nflutter_native_splash:\n  color: "#FFFFFF"\n'
    + '\nflutter_native_splash:\n  color: "#FFFFFF"\n';
  const root = makeProject(duplicated);
  const service = new IconSplashStudioService();
  const result = service.configureFlutterNativeSplash({
    projectRoot: root,
    imagePath: 'assets/splash.png',
    backgroundColorHex: '#FFFFFF'
  });
  assert.strictEqual(result.ok, true, `splash apply should succeed: ${result.message}`);
  const written = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  const occurrences = (written.match(/^flutter_native_splash:/gm) || []).length;
  assert.strictEqual(occurrences, 1, 'exactly one flutter_native_splash block remains');
  console.log('  ✓ a duplicated splash block is collapsed to one');
} catch (error) {
  failed = true;
  console.error(`  ✗ duplicate splash block cleanup: ${error.message}`);
}

if (failed) {
  console.error('\n❌ flutter_launcher_icons config test FAILED');
  process.exit(1);
}
console.log('\n✅ flutter_launcher_icons config test passed');
