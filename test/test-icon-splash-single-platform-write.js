const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 A single-platform icon run must not touch any other platform...');

const service = new IconSplashStudioService();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-single-platform-'));

const write = (root, relativePath, content) => {
  const absolute = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
};

/** A 1024x1024 PNG, so the package can build every size from it. */
const MASTER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

/**
 * A project with one distinctive file in every platform's icon location, plus a
 * pre-existing flutter_launcher_icons block that enables Android, iOS and web.
 * That block is the trap: a user who once ran the package (or copied its README)
 * has `android: true` sitting in the pubspec, and a Windows-only run used to
 * inherit it and overwrite the Android launcher icons.
 */
function makeProject(root) {
  write(root, 'pubspec.yaml', [
    'name: single_platform_demo',
    '',
    'environment:',
    "  sdk: '>=3.0.0 <4.0.0'",
    '',
    'dependencies:',
    '  flutter:',
    '    sdk: flutter',
    '',
    'dev_dependencies:',
    '  flutter_launcher_icons: ^0.14.4',
    '',
    'flutter:',
    '  uses-material-design: true',
    '',
    'flutter_launcher_icons:',
    '  android: true',
    '  ios: true',
    '  image_path: "assets/master.png"',
    '  web:',
    '    generate: true',
    '    image_path: "assets/master.png"',
    ''
  ].join('\n'));
  write(root, 'assets/master.png', MASTER_PNG);
  write(root, 'lib/main.dart', 'void main() {}\n');
  const marker = crypto.randomBytes(64);
  write(root, 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png', marker);
  write(root, 'android/app/src/main/res/mipmap-hdpi/ic_launcher.png', marker);
  write(root, 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-60x60@2x.png', marker);
  write(root, 'web/icons/Icon-192.png', marker);
  write(root, 'web/favicon.png', marker);
  write(root, 'windows/runner/resources/app_icon.ico', marker);
  write(root, 'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png', marker);
}

/** Every file under the platform folders, with its hash. */
function snapshot(root) {
  const platforms = ['android', 'ios', 'web', 'windows', 'macos'];
  const files = new Map();
  const walk = relative => {
    const absolute = path.join(root, ...relative.split('/'));
    if (!fs.existsSync(absolute)) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) {
        files.set(child, crypto.createHash('md5').update(fs.readFileSync(path.join(root, ...child.split('/')))).digest('hex'));
      }
    }
  };
  for (const platform of platforms) walk(platform);
  return files;
}

const platformOf = relativePath => relativePath.split('/')[0];

makeProject(work);

// The panel hands the domain the config it hydrated from the project, which still
// says android/ios/web are on. Only Windows is selected for this run.
const hydrated = {
  android: true,
  ios: true,
  image_path: 'assets/master.png',
  web: { generate: true, image_path: 'assets/master.png' }
};

const result = service.configureFlutterLauncherIcons({
  projectRoot: work,
  imagePath: 'assets/master.png',
  android: false,
  ios: false,
  androidImagePath: 'assets/master.png',
  iosImagePath: 'assets/master.png',
  adaptiveForegroundPath: 'assets/master.png',
  adaptiveIconBackground: '#FFFFFF',
  adaptiveBackgroundPath: 'assets/master.png',
  adaptiveBackgroundIsRaster: false,
  adaptiveMonochromePath: 'assets/master.png',
  backgroundColorHex: '#FFFFFF',
  config: { ...hydrated, windows: { generate: true, image_path: 'assets/master.png', icon_size: 256 } },
  configTarget: 'pubspec',
  desktopPlatforms: { windows: true, macos: false, web: false },
  reusePaths: {},
  overwriteStudioPaths: true
});

assert.ok(result.ok, `config write should succeed: ${result.message}`);

const pubspec = fs.readFileSync(path.join(work, 'pubspec.yaml'), 'utf8');
const block = pubspec.slice(pubspec.indexOf('flutter_launcher_icons:'));

// The exact regression: an unselected platform must be switched off, not left on.
assert.match(block, /^\s{2}android: false$/m, 'Android must be explicitly disabled when it is not selected');
assert.match(block, /^\s{2}ios: false$/m, 'iOS must be explicitly disabled when it is not selected');
assert.match(block, /^\s{4}generate: false$/m, 'web must be explicitly disabled when it is not selected');
assert.ok(!/image_path_android/.test(block), 'an unselected Android must not keep an image_path_android');
assert.ok(!/image_path_ios/.test(block), 'an unselected iOS must not keep an image_path_ios');
assert.match(block, /generate: true/, 'the selected Windows target must still be enabled');

console.log('✅ the generated config disables every unselected platform explicitly');

// Second layer: run the real package and diff every platform's files. This needs a
// Flutter/Dart toolchain and the package in the pub cache, so it is skipped with a
// warning when the machine has neither, exactly like the desktop C++ compile check.
const flutter = spawnSync('flutter', ['--version'], { encoding: 'utf8' });
const hasFlutter = flutter.status === 0;
if (!hasFlutter) {
  console.log('  ⚠ Flutter is not installed here, so the real package run was not executed.');
  console.log('🎉 single-platform config assertions passed');
  process.exit(0);
}

const pubGet = spawnSync('flutter', ['pub', 'get', '--offline'], { cwd: work, encoding: 'utf8' });
if (pubGet.status !== 0) {
  console.log('  ⚠ `flutter pub get --offline` failed, so the real package run was not executed.');
  console.log('🎉 single-platform config assertions passed');
  process.exit(0);
}
// Snapshot after pub get, so its generated registrant/ephemeral files are not
// mistaken for icon changes.
const before = snapshot(work);
const run = spawnSync('dart', ['run', 'flutter_launcher_icons'], { cwd: work, encoding: 'utf8' });
assert.strictEqual(run.status, 0, `flutter_launcher_icons failed:\n${run.stdout}\n${run.stderr}`);

const after = snapshot(work);
const changed = [...after.keys()].filter(file => before.get(file) !== after.get(file));
const leaked = changed.filter(file => platformOf(file) !== 'windows');
const windowsChanged = changed.filter(file => platformOf(file) === 'windows');

assert.deepStrictEqual(
  leaked,
  [],
  `a Windows-only run changed files on unselected platforms:\n  ${leaked.join('\n  ')}`
);
assert.ok(windowsChanged.length > 0, 'the selected Windows icon should have been regenerated');
console.log(`✅ real package run: ${windowsChanged.length} Windows file(s) changed, 0 files on android/ios/web/macos`);
console.log('🎉 single-platform write regression passed');
