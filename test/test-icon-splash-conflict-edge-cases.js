const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing config-conflict edge cases (CRLF, flow mapping, rollback safety)...');

const service = new IconSplashStudioService();
let failed = false;
const check = (fn, message) => {
  try { fn(); console.log(`  ✓ ${message}`); }
  catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); }
};

const baseLf = ['name: demo', 'version: 1.0.0', '', 'dependencies:', '  flutter:', '    sdk: flutter', ''].join('\n');
const makeProject = (pubspec) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-edge-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), pubspec, 'utf8');
  return root;
};
const read = (root, name = 'pubspec.yaml') => fs.readFileSync(path.join(root, name), 'utf8');
const countBlocks = (content, key) => (content.match(new RegExp(`^${key}:`, 'gm')) || []).length;

check(() => {
  const crlf = `${baseLf}flutter_launcher_icons:\r\n  image_path: assets/old.png\r\n`.replace(/\n/g, '\r\n');
  const root = makeProject(crlf);
  const result = service.configureFlutterLauncherIcons({ projectRoot: root, imagePath: 'assets/icon.png', configTarget: 'file', replaceConflictingBlock: true });
  assert.ok(result.ok, `expected ok, got ${JSON.stringify(result)}`);
  const after = read(root);
  assert.strictEqual(countBlocks(after, 'flutter_launcher_icons'), 0, 'pubspec block must be gone');
  assert.ok(after.includes('\r\n'), 'CRLF must be preserved');
  assert.ok(!/[^\r]\n/.test(after), 'no bare LF may be introduced');
  assert.ok(fs.existsSync(path.join(root, 'flutter_launcher_icons.yaml')));
}, 'CRLF standalone write removes the block and keeps CRLF');

check(() => {
  const crlf = `${baseLf}flutter_launcher_icons:\r\n  image_path: assets/old.png\r\n`.replace(/\n/g, '\r\n');
  const root = makeProject(crlf);
  const result = service.configureFlutterLauncherIcons({ projectRoot: root, imagePath: 'assets/icon.png', configTarget: 'pubspec' });
  assert.ok(result.ok, JSON.stringify(result));
  const after = read(root);
  assert.strictEqual(countBlocks(after, 'flutter_launcher_icons'), 1, 'exactly one block');
  assert.ok(after.includes('assets/icon.png'), 'new config written');
  assert.ok(after.includes('\r\n'), 'CRLF preserved');
  assert.ok(!/[^\r]\n/.test(after), 'no bare LF introduced');
}, 'CRLF pubspec target writes exactly one block and keeps CRLF');

check(() => {
  const crlf = `${baseLf}flutter_native_splash:\r\n  color: "#fff"\r\n`.replace(/\n/g, '\r\n');
  const root = makeProject(crlf);
  const result = service.removeConflictingBlock(root, { kind: 'removable-block', packageName: 'flutter_native_splash', sourceFile: 'pubspec.yaml', targetFile: 'flutter_native_splash.yaml' });
  assert.ok(result.ok, JSON.stringify(result));
  assert.strictEqual(countBlocks(read(root), 'flutter_native_splash'), 0, 'block must actually be gone');
}, 'removeConflictingBlock really removes a CRLF block');

check(() => {
  const root = makeProject(`${baseLf}flutter_launcher_icons: {image_path: assets/old.png}\n`);
  const blocked = service.configureFlutterLauncherIcons({ projectRoot: root, imagePath: 'assets/icon.png', configTarget: 'file' });
  assert.strictEqual(blocked.ok, false, 'flow mapping must be reported as a conflict');
  assert.strictEqual(blocked.conflict.kind, 'removable-block');
  const replaced = service.configureFlutterLauncherIcons({ projectRoot: root, imagePath: 'assets/icon.png', configTarget: 'file', replaceConflictingBlock: true });
  assert.ok(replaced.ok, JSON.stringify(replaced));
  assert.strictEqual(countBlocks(read(root), 'flutter_launcher_icons'), 0, 'flow mapping must be removed');
}, 'inline flow mapping is detected and removable');

check(() => {
  const root = makeProject(`${baseLf}flutter_native_splash:\n  color: "#123456"\n`);
  const result = service.configureFlutterLauncherIcons({ projectRoot: root, imagePath: 'assets/icon.png', configTarget: 'pubspec' });
  assert.ok(result.ok, JSON.stringify(result));
  const after = read(root);
  assert.ok(after.includes('#123456'), 'the splash block must survive an icon write');
  assert.strictEqual(countBlocks(after, 'flutter_launcher_icons'), 1);
}, 'writing one block leaves the other tool block untouched');

check(() => {
  const root = makeProject(baseLf);
  fs.writeFileSync(path.join(root, 'flutter_native_splash.yaml'), '', 'utf8');
  const result = service.configureSplashConfig(root, { image: 'assets/splash.png' }, 'pubspec', false);
  assert.strictEqual(result.ok, false, 'an empty standalone file must still block');
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
}, 'an empty standalone yaml still blocks the pubspec target');

check(() => {
  const root = makeProject(`${baseLf}flutter_launcher_icons:\n  image_path: assets/old.png\n`);
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const result = service.applyIconStudio({
    projectRoot: root, mode: 'packages', applyAndroid: true, applyIos: false,
    backgroundColorHex: '#FFFFFF', configTarget: 'file', replaceConflictingBlock: true,
    androidLegacyMasterBase64: png, androidForegroundMasterBase64: png,
    platformBakedIcons: { androidLegacy: { filename: 'android_legacy.png', base64Png: png } },
    platformBakePaths: { androidLegacy: 'assets/air_flutter_icon/android_legacy.png' }
  });
  assert.ok(result.backupPath, `expected a backup, got ${JSON.stringify(result).slice(0, 200)}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(result.backupPath, 'manifest.json'), 'utf8'));
  assert.ok(manifest.entries.some((entry) => entry.relativePath === 'pubspec.yaml'), 'pubspec.yaml must be in the backup manifest');
}, 'packages+standalone flow backs up pubspec.yaml for rollback');

check(() => {
  const root = makeProject(baseLf);
  fs.mkdirSync(path.join(root, 'assets', 'keep'), { recursive: true });
  fs.writeFileSync(path.join(root, 'assets', 'keep', 'mine.txt'), 'keep me', 'utf8');
  const backupPath = path.join(root, '.air-flutter', 'backups', 'icons', '2026-01-01T00-00-00-000Z');
  fs.mkdirSync(backupPath, { recursive: true });
  fs.writeFileSync(path.join(backupPath, 'manifest.json'), JSON.stringify({
    createdAt: new Date().toISOString(),
    entries: [{ relativePath: 'assets/keep', existed: false }],
    directories: []
  }), 'utf8');
  const result = service.restoreLatestBackup(root);
  assert.ok(result.ok, JSON.stringify(result));
  assert.ok(fs.existsSync(path.join(root, 'assets', 'keep', 'mine.txt')), 'pre-existing directory content must survive a rollback');
}, 'rollback never deletes a pre-existing directory');

if (failed) { console.error('FAILED'); process.exit(1); }
console.log('✅ icon/splash conflict edge cases passed');
