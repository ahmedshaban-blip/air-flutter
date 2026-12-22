const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { LINUX_ICON_SIZES, normalizeLinuxIconDir } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing Linux icon output (PNGs only, native only)...');

const roots = [];
function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-linux-icons-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  fs.mkdirSync(path.join(root, 'linux'), { recursive: true });
  return root;
}

const linuxIcons = (color = [230, 90, 20]) =>
  LINUX_ICON_SIZES.map(size => ({ size, base64Png: solidPngDataUrl(size, color) }));

try {
  const service = new IconSplashStudioService();

  // --- The default folder gets a freedesktop hicolor tree ---
  const project = makeProject();
  const result = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons()
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);
  assert.deepStrictEqual(
    result.writtenFiles,
    LINUX_ICON_SIZES.map(size => `linux/icons/hicolor/${size}x${size}/apps/sample_app.png`),
    'one PNG per size under hicolor/<size>x<size>/apps/'
  );
  for (const size of LINUX_ICON_SIZES) {
    const file = path.join(project, 'linux', 'icons', 'hicolor', `${size}x${size}`, 'apps', 'sample_app.png');
    assert.ok(fs.existsSync(file), `${size} px icon exists`);
    const decoded = decodePng(fs.readFileSync(file));
    assert.deepStrictEqual({ width: decoded.width, height: decoded.height }, { width: size, height: size }, `${size} px icon is square`);
    assert.deepStrictEqual(pixelAt(decoded, 0, 0), [230, 90, 20, 255], `${size} px icon carries the baked pixel`);
  }
  console.log('  ✓ native apply writes the hicolor tree under the default folder');

  // --- No pubspec config block: flutter_launcher_icons has no Linux target ---
  const pubspec = fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8');
  assert.ok(!/flutter_launcher_icons/.test(pubspec), 'no package config is invented for Linux');
  assert.ok(!/linux:/.test(pubspec), 'no fake linux block is written');
  console.log('  ✓ nothing is invented in pubspec for Linux');

  // --- A chosen folder is honoured ---
  const custom = makeProject();
  const customResult = service.applyIconStudio({
    projectRoot: custom,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons([0, 0, 0]),
    linuxIconDir: 'assets/linux_icons'
  });
  assert.strictEqual(customResult.ok, true, `custom folder apply should succeed: ${customResult.message}`);
  assert.ok(
    fs.existsSync(path.join(custom, 'assets', 'linux_icons', 'hicolor', '512x512', 'apps', 'sample_app.png')),
    'the icons land in the folder the user chose'
  );
  console.log('  ✓ a chosen folder is honoured');

  // --- Changing the source changes the output ---
  const before = fs.readFileSync(path.join(project, 'linux', 'icons', 'hicolor', '128x128', 'apps', 'sample_app.png'));
  service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons([0, 200, 200])
  });
  const after = fs.readFileSync(path.join(project, 'linux', 'icons', 'hicolor', '128x128', 'apps', 'sample_app.png'));
  assert.notStrictEqual(after.compare(before), 0, 'a different source rewrites the PNG');
  assert.deepStrictEqual(pixelAt(decodePng(after), 0, 0), [0, 200, 200, 255], 'the new colour is in the file');
  console.log('  ✓ a re-run replaces the PNGs and the pixels follow the source');

  // --- The app name comes from pubspec and is made file-safe ---
  const oddName = makeProject();
  fs.writeFileSync(path.join(oddName, 'pubspec.yaml'), 'name: MyFancy-App\n', 'utf8');
  const oddResult = service.applyIconStudio({
    projectRoot: oddName,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons()
  });
  assert.strictEqual(oddResult.ok, true, `an odd pubspec name still works: ${oddResult.message}`);
  assert.ok(
    fs.existsSync(path.join(oddName, 'linux', 'icons', 'hicolor', '48x48', 'apps', 'myfancy-app.png')),
    'the file name is derived safely from the pubspec name'
  );
  console.log('  ✓ the icon file name follows the pubspec name, sanitized');

  // --- A subset of sizes is legitimate (a project may ship only a few) ---
  const subset = makeProject();
  const subsetResult = service.applyIconStudio({
    projectRoot: subset,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons().filter(icon => [48, 128, 256].includes(icon.size))
  });
  assert.strictEqual(subsetResult.ok, true, 'a subset of sizes is accepted');
  assert.strictEqual(subsetResult.writtenFiles.length, 3, 'only the requested sizes are written');

  // --- Rollback removes the tree it created ---
  const rollback = makeProject();
  const brokenIcons = linuxIcons();
  brokenIcons[0] = { size: 16, base64Png: solidPngDataUrl(64, [0, 0, 0]) };
  const rollbackResult = service.applyIconStudio({
    projectRoot: rollback,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: brokenIcons
  });
  assert.strictEqual(rollbackResult.ok, false, 'a mismatched PNG is refused');
  assert.strictEqual(
    fs.existsSync(path.join(rollback, 'linux', 'icons')),
    false,
    'the created hicolor tree is removed again'
  );
  console.log('  ✓ a failed apply removes the tree it created');

  // --- The folder field cannot escape the project ---
  assert.strictEqual(normalizeLinuxIconDir(''), 'linux/icons', 'blank falls back to the default');
  assert.strictEqual(normalizeLinuxIconDir('  linux//icons/ '), 'linux/icons', 'slashes are normalized');
  assert.strictEqual(normalizeLinuxIconDir('linux\\icons'), 'linux/icons', 'backslashes are normalized');
  assert.throws(() => normalizeLinuxIconDir('/etc/icons'), /relative to the project/, 'an absolute path is refused');
  assert.throws(() => normalizeLinuxIconDir('../outside'), /stay inside the project/, 'a climbing path is refused');
  assert.throws(() => normalizeLinuxIconDir('C:/icons'), /relative to the project/, 'a Windows absolute path is refused');
  const escape = makeProject();
  const escapeResult = service.applyIconStudio({
    projectRoot: escape,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons(),
    linuxIconDir: '../outside'
  });
  assert.strictEqual(escapeResult.ok, false, 'a climbing folder is refused by the apply');
  assert.match(escapeResult.message, /stay inside the project/, 'the refusal explains the path rule');
  console.log('  ✓ the folder field cannot write outside the project');

  // --- Linux is native only ---
  const pkg = makeProject();
  const pkgResult = service.applyIconStudio({
    projectRoot: pkg,
    mode: 'packages',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true,
    linuxIcons: linuxIcons()
  });
  assert.strictEqual(pkgResult.ok, false, 'package mode refuses Linux');
  assert.match(pkgResult.message, /native-mode only/, 'the refusal says it is native-only');
  assert.strictEqual(fs.existsSync(path.join(pkg, 'linux', 'icons')), false, 'nothing was written');
  console.log('  ✓ package mode refuses Linux with an explanation');

  console.log('✅ Linux icon test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
