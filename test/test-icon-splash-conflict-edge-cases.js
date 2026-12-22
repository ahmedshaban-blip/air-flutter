const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing icon & splash config-conflict edge cases...');

function makeProject(pubspec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-conflict-edge-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), pubspec, 'utf8');
  return root;
}

function writeFile(root, relativePath, content) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function makeDir(root, relativePath) {
  fs.mkdirSync(path.join(root, ...relativePath.split('/')), { recursive: true });
}

function readFile(root, relativePath) {
  return fs.readFileSync(path.join(root, ...relativePath.split('/')), 'utf8');
}

function exists(root, relativePath) {
  return fs.existsSync(path.join(root, ...relativePath.split('/')));
}

function parseYaml(text) {
  return yaml.load(text);
}

// A real (non-placeholder) PNG header so size checks see a genuine image.
function pngHeader(width = 1024, height = 1024) {
  const buffer = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}
const pngBase64 = (width, height = width) => `data:image/png;base64,${pngHeader(width, height).toString('base64')}`;

const basePubspec = ['name: demo', 'version: 1.0.0', '', 'dependencies:', '  flutter:', '    sdk: flutter', ''].join('\n');
const ICONS_BLOCK = '\nflutter_launcher_icons:\n  image_path: assets/old.png\n';
const SPLASH_BLOCK = '\nflutter_native_splash:\n  color: "#FFFFFF"\n';
const CRLF_BASE = 'name: demo\r\nversion: 1.0.0\r\n\r\nflutter:\r\n  uses-material-design: true\r\n';
const CRLF_WITH_ICONS = 'name: demo\r\nversion: 1.0.0\r\n\r\nflutter_launcher_icons:\r\n  image_path: assets/old.png\r\n\r\nflutter:\r\n  uses-material-design: true\r\n';
const CRLF_WITH_SPLASH = 'name: demo\r\nversion: 1.0.0\r\n\r\nflutter_native_splash:\r\n  color: "#FFFFFF"\r\n\r\nflutter:\r\n  uses-material-design: true\r\n';

const service = new IconSplashStudioService();
let failed = 0;
let passed = 0;
const failures = [];
const check = (fn, message) => {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failed += 1;
    failures.push(`${message}: ${error.message}`);
    console.error(`  ✗ ${message}: ${error.message}`);
  }
};

const iconsTo = (root, extra = {}) => service.configureFlutterLauncherIcons({
  projectRoot: root,
  imagePath: 'assets/air_flutter_icon/android_legacy.png',
  backgroundColorHex: '#FFFFFF',
  ...extra
});
const splashTo = (root, configTarget, replaceConflictingBlock = false) => service.configureSplashConfig(
  root,
  { color: '#000000', image: 'assets/splash.png' },
  configTarget,
  replaceConflictingBlock
);
const removable = (packageName) => ({
  kind: 'removable-block',
  packageName,
  sourceFile: 'pubspec.yaml',
  targetFile: `${packageName}.yaml`
});

// ---------------------------------------------------------------------------
// 1. One block but not the other, in both directions.
// ---------------------------------------------------------------------------
console.log('\n1. One block, not the other');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}`);
  const before = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'removable-block');
  assert.strictEqual(result.conflict.packageName, 'flutter_launcher_icons');
  assert.strictEqual(result.conflict.sourceFile, 'pubspec.yaml');
  assert.strictEqual(result.conflict.targetFile, 'flutter_launcher_icons.yaml');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the refused write leaves pubspec byte-identical');
  assert.ok(!exists(root, 'flutter_launcher_icons.yaml'), 'no standalone file is created while unresolved');
}, 'icons block only → standalone target reports the conflict and writes nothing');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}\nflutter:\n  uses-material-design: true\n`);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'exactly one icons block');
  assert.strictEqual(parsed.flutter_launcher_icons.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  assert.strictEqual(parsed.flutter['uses-material-design'], true, 'the unrelated flutter key survives');
  assert.strictEqual(parsed.name, 'demo');
  assert.ok(!exists(root, 'flutter_launcher_icons.yaml'), 'no standalone file is written for the pubspec target');
}, 'icons block only → pubspec target replaces the block in place');

check(() => {
  const root = makeProject(`${basePubspec}${SPLASH_BLOCK}`);
  const before = readFile(root, 'pubspec.yaml');
  const result = splashTo(root, 'file');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'removable-block');
  assert.strictEqual(result.conflict.packageName, 'flutter_native_splash');
  assert.strictEqual(result.conflict.targetFile, 'flutter_native_splash.yaml');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'pubspec is untouched while unresolved');
  assert.ok(!exists(root, 'flutter_native_splash.yaml'), 'no standalone splash file is created');
}, 'splash block only → standalone target reports the conflict');

check(() => {
  const root = makeProject(`${basePubspec}${SPLASH_BLOCK}\nflutter:\n  uses-material-design: true\n`);
  const result = splashTo(root, 'pubspec');
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.strictEqual((text.match(/^flutter_native_splash:/gm) || []).length, 1, 'exactly one splash block');
  assert.strictEqual(parsed.flutter_native_splash.color, '#000000');
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
}, 'splash block only → pubspec target replaces the block in place');

check(() => {
  const root = makeProject(`${basePubspec}${SPLASH_BLOCK}`);
  const before = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, true, result.message);
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the splash block is not a conflict for the icon package');
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'), 'the icon standalone file is written');
  assert.strictEqual(parseYaml(readFile(root, 'pubspec.yaml')).flutter_native_splash.color, '#FFFFFF');
}, 'splash block only → icons to standalone ignores it and keeps it intact');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}`);
  const before = readFile(root, 'pubspec.yaml');
  const result = splashTo(root, 'file');
  assert.strictEqual(result.ok, true, result.message);
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the icons block is not a conflict for the splash package');
  assert.ok(exists(root, 'flutter_native_splash.yaml'), 'the splash standalone file is written');
  assert.strictEqual(parseYaml(readFile(root, 'pubspec.yaml')).flutter_launcher_icons.image_path, 'assets/old.png');
}, 'icons block only → splash to standalone ignores it and keeps it intact');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}${SPLASH_BLOCK}`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.packageName, 'flutter_launcher_icons');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.ok(!/^flutter_launcher_icons:/m.test(text), 'the icons block is gone');
  assert.ok(/^flutter_native_splash:/m.test(text), 'the splash block survives');
  assert.strictEqual(parseYaml(text).flutter_native_splash.color, '#FFFFFF');
}, 'both blocks → removing the icons block leaves the splash block intact');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}${SPLASH_BLOCK}`);
  const result = splashTo(root, 'file');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.packageName, 'flutter_native_splash');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.ok(!/^flutter_native_splash:/m.test(text), 'the splash block is gone');
  assert.ok(/^flutter_launcher_icons:/m.test(text), 'the icons block survives');
  assert.strictEqual(parseYaml(text).flutter_launcher_icons.image_path, 'assets/old.png');
}, 'both blocks → removing the splash block leaves the icons block intact');

check(() => {
  const root = makeProject(basePubspec);
  assert.strictEqual(iconsTo(root, { configTarget: 'file' }).ok, true);
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'));
  assert.strictEqual(parseYaml(readFile(root, 'pubspec.yaml')).name, 'demo', 'pubspec keeps its own content');
  const rootB = makeProject(basePubspec);
  assert.strictEqual(splashTo(rootB, 'file').ok, true);
  assert.ok(exists(rootB, 'flutter_native_splash.yaml'));
}, 'neither block → the standalone file is written for either package');

check(() => {
  const root = makeProject(basePubspec);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1);
  assert.strictEqual(parseYaml(text).flutter_launcher_icons.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
}, 'neither block → the pubspec target appends one block');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_launcher_icons.yaml', 'flutter_launcher_icons:\n  image_path: assets/legacy.png\n');
  const beforePubspec = readFile(root, 'pubspec.yaml');
  const beforeFile = readFile(root, 'flutter_launcher_icons.yaml');
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  assert.strictEqual(result.conflict.packageName, 'flutter_launcher_icons');
  assert.strictEqual(result.conflict.sourceFile, 'flutter_launcher_icons.yaml');
  assert.strictEqual(result.conflict.targetFile, 'pubspec.yaml');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), beforePubspec);
  assert.strictEqual(readFile(root, 'flutter_launcher_icons.yaml'), beforeFile, 'the shadowing file is not rewritten');
}, 'standalone icons file only → pubspec target reports the shadowing file');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_native_splash.yaml', 'flutter_native_splash:\n  color: "#111111"\n');
  const beforePubspec = readFile(root, 'pubspec.yaml');
  const beforeFile = readFile(root, 'flutter_native_splash.yaml');
  const result = splashTo(root, 'pubspec');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  assert.strictEqual(result.conflict.packageName, 'flutter_native_splash');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), beforePubspec);
  assert.strictEqual(readFile(root, 'flutter_native_splash.yaml'), beforeFile);
}, 'standalone splash file only → pubspec target reports the shadowing file');

check(() => {
  const root = makeProject(`${basePubspec}${SPLASH_BLOCK}`);
  makeDir(root, 'android/app/src/main');
  const before = readFile(root, 'pubspec.yaml');
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    configTarget: 'file',
    replaceConflictingBlock: true,
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, true, result.message);
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the studio does not touch the other package block');
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'));
  assert.ok(result.writtenFiles.includes('flutter_launcher_icons.yaml'));
}, 'studio apply to a standalone file leaves the splash block untouched');

// ---------------------------------------------------------------------------
// 2. Malformed or empty blocks.
// ---------------------------------------------------------------------------
console.log('\n2. Malformed and empty blocks');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false, 'an empty block is still a conflict');
  assert.strictEqual(result.conflict.kind, 'removable-block');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.ok(!/^flutter_launcher_icons:/m.test(text));
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.name, 'demo');
  assert.strictEqual(parsed.dependencies.flutter.sdk, 'flutter');
}, 'an empty icons block is detected, removable, and leaves valid YAML');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: assets/old.png`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false);
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const parsed = parseYaml(readFile(root, 'pubspec.yaml'));
  assert.ok(!('flutter_launcher_icons' in parsed), 'a block at EOF without a trailing newline is removed');
  assert.strictEqual(parsed.name, 'demo');
}, 'a block at EOF without a trailing newline is removable');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  # nothing configured yet\n\nflutter:\n  uses-material-design: true\n`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false);
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.ok(!/nothing configured yet/.test(text), 'the comment-only body goes with the block');
  assert.strictEqual(parseYaml(text).flutter['uses-material-design'], true);
}, 'a comment-only block body is removed with the block');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons: # generated by the studio\n  image_path: assets/old.png\n`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false, 'a trailing comment on the key line is still detected');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const parsed = parseYaml(readFile(root, 'pubspec.yaml'));
  assert.ok(!('flutter_launcher_icons' in parsed));
  assert.strictEqual(parsed.version, '1.0.0');
}, 'a key line with a trailing comment is detected and removed');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: "unclosed\n  bad: [1, 2\n\nflutter:\n  uses-material-design: true\n`);
  assert.throws(() => parseYaml(readFile(root, 'pubspec.yaml')), 'the fixture really is invalid YAML');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'removable-block');
  const resolved = iconsTo(root, { configTarget: 'file', replaceConflictingBlock: true });
  assert.strictEqual(resolved.ok, true, resolved.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.ok(!('flutter_launcher_icons' in parsed), 'the invalid block is gone');
  assert.strictEqual(parsed.flutter['uses-material-design'], true, 'the unrelated key survives');
  assert.strictEqual(parseYaml(readFile(root, 'flutter_launcher_icons.yaml')).flutter_launcher_icons.min_sdk_android, 21);
}, 'an invalid-YAML block is resolved into a parseable pubspec');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons:\n  image_path: "unclosed\n  bad: [1, 2\n\nflutter:\n  uses-material-design: true\n`);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'the invalid block is replaced, not duplicated');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21);
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
}, 'an invalid-YAML block is replaced in place for the pubspec target');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}${ICONS_BLOCK}`);
  assert.throws(() => parseYaml(readFile(root, 'pubspec.yaml')), 'the fixture really has a duplicate key');
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'duplicates collapse to one block');
  assert.strictEqual(parseYaml(text).flutter_launcher_icons.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
}, 'duplicate top-level blocks collapse into one');

check(() => {
  const nested = `${basePubspec}  flutter_launcher_icons:\n    image_path: assets/nested.png\n`;
  const root = makeProject(nested);
  const before = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, true, result.message);
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'a block nested under another key is not a top-level conflict');
  assert.strictEqual(parseYaml(readFile(root, 'pubspec.yaml')).dependencies.flutter_launcher_icons.image_path, 'assets/nested.png',
    'the nested mapping is left exactly as the user wrote it');
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'));
}, 'a block nested in the wrong place is left alone and does not block the standalone write');

check(() => {
  const nested = `${basePubspec}  flutter_launcher_icons:\n    image_path: assets/nested.png\n`;
  const root = makeProject(nested);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const parsed = parseYaml(readFile(root, 'pubspec.yaml'));
  assert.strictEqual(parsed.dependencies.flutter_launcher_icons.image_path, 'assets/nested.png', 'the nested mapping survives');
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21, 'a real top-level block is added');
}, 'a nested block does not stop the pubspec target from writing its own block');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons: {image_path: assets/old.png}\n`);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'the inline mapping is replaced, not duplicated');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21);
}, '[known defect] an inline flow-mapping block is replaced instead of duplicated');

check(() => {
  const root = makeProject(`${basePubspec}\nflutter_launcher_icons: {image_path: assets/old.png}\n`);
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false, 'an inline mapping block still shadows the standalone file');
  assert.strictEqual(result.conflict.kind, 'removable-block');
}, '[known defect] an inline flow-mapping block is reported as a removable conflict');

// ---------------------------------------------------------------------------
// 3. A standalone yaml that exists but is empty or malformed, pubspec chosen.
// ---------------------------------------------------------------------------
console.log('\n3. Empty or malformed standalone files');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_launcher_icons.yaml', '');
  const beforePubspec = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  assert.strictEqual(result.conflict.sourceFile, 'flutter_launcher_icons.yaml');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), beforePubspec, 'nothing is written to the pubspec');
  assert.strictEqual(readFile(root, 'flutter_launcher_icons.yaml'), '', 'the empty file is left for the user');
}, 'an empty standalone icons file blocks the pubspec target');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_launcher_icons.yaml', 'flutter_launcher_icons:\n  image_path: "unclosed\n  bad: [1,\n');
  const before = readFile(root, 'flutter_launcher_icons.yaml');
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  assert.strictEqual(readFile(root, 'flutter_launcher_icons.yaml'), before, 'the malformed file is not rewritten');
}, 'a malformed standalone icons file blocks the pubspec target');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_native_splash.yaml', '');
  const result = splashTo(root, 'pubspec');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
  assert.strictEqual(result.conflict.packageName, 'flutter_native_splash');
  assert.ok(!/^flutter_native_splash:/m.test(readFile(root, 'pubspec.yaml')));
}, 'an empty standalone splash file blocks the pubspec target');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_native_splash.yaml', 'flutter_native_splash: [oops\n  bad: :\n');
  const result = splashTo(root, 'pubspec');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'shadowing-file');
}, 'a malformed standalone splash file blocks the pubspec target');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_launcher_icons.yaml', '');
  const removal = service.removeConflictingBlock(root, {
    kind: 'shadowing-file',
    packageName: 'flutter_launcher_icons',
    sourceFile: 'flutter_launcher_icons.yaml',
    targetFile: 'pubspec.yaml'
  });
  assert.strictEqual(removal.ok, false, 'a shadowing file is never auto-deleted');
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'));
}, 'a shadowing icons file cannot be removed automatically');

check(() => {
  const root = makeProject(basePubspec);
  writeFile(root, 'flutter_native_splash.yaml', '');
  const removal = service.removeConflictingBlock(root, {
    kind: 'shadowing-file',
    packageName: 'flutter_native_splash',
    sourceFile: 'flutter_native_splash.yaml',
    targetFile: 'pubspec.yaml'
  });
  assert.strictEqual(removal.ok, false, 'a shadowing file is never auto-deleted');
  assert.ok(exists(root, 'flutter_native_splash.yaml'));
}, 'a shadowing splash file cannot be removed automatically');

// ---------------------------------------------------------------------------
// 4. Generation failing after the pubspec block was already removed.
//    Injection: the standalone path is a directory, so the final config write
//    throws EISDIR after the pubspec block has been stripped.
// ---------------------------------------------------------------------------
console.log('\n4. Failure after the block was removed');

function failingIconProject() {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}`);
  makeDir(root, 'android/app/src/main');
  makeDir(root, 'flutter_launcher_icons.yaml');
  return root;
}

function failingSplashProject() {
  const root = makeProject(`${basePubspec}${SPLASH_BLOCK}`);
  makeDir(root, 'android/app/src/main');
  makeDir(root, 'flutter_native_splash.yaml');
  return root;
}

check(() => {
  const root = failingIconProject();
  const before = readFile(root, 'pubspec.yaml');
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    configTarget: 'file',
    replaceConflictingBlock: true,
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.strictEqual(result.ok, false, 'the write failure is reported');
  assert.strictEqual(result.writtenFiles.length === 0 || result.writtenFiles.every(name => !name.endsWith('.yaml')), true,
    'no config file is reported as written');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the removed pubspec block is restored');
  assert.ok(/^flutter_launcher_icons:/m.test(readFile(root, 'pubspec.yaml')), 'the icons block is back in the pubspec');
}, '[known defect] a failed icon generation restores the pubspec block it removed');

check(() => {
  const root = failingSplashProject();
  const before = readFile(root, 'pubspec.yaml');
  const result = service.prepareSplashStudio({
    projectRoot: root,
    imageBase64: pngBase64(1024),
    backgroundColorHex: '#FFFFFF',
    configTarget: 'file',
    replaceConflictingBlock: true
  });
  assert.strictEqual(result.ok, false, 'the write failure is reported');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'the removed pubspec block is restored');
  assert.ok(/^flutter_native_splash:/m.test(readFile(root, 'pubspec.yaml')));
}, 'a failed splash generation restores the pubspec block it removed');

check(() => {
  const root = failingIconProject();
  service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    backgroundColorHex: '#FFFFFF',
    launcherIconsConfig: {},
    configTarget: 'file',
    replaceConflictingBlock: true,
    androidLegacyMasterBase64: pngBase64(1024),
    androidForegroundMasterBase64: pngBase64(1024)
  });
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'), 'a pre-existing path the studio could not use is not deleted');
}, '[known defect] a failed icon generation does not delete an existing standalone path');

// ---------------------------------------------------------------------------
// 5. replaceConflictingBlock true and false.
// ---------------------------------------------------------------------------
console.log('\n5. replaceConflictingBlock');

check(() => {
  const root = makeProject(`# top comment\nname: demo\nversion: 1.0.0\n\ndescription: A demo app.  # inline note\n\n# launcher icons live here\nflutter_launcher_icons:\n  image_path: assets/old.png\n  web:\n    generate: false\n\n# dependencies below\ndependencies:\n  flutter:\n    sdk: flutter\n  http: ^1.2.0\n`);
  const before = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'file', replaceConflictingBlock: false });
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.conflict.kind, 'removable-block');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'false leaves the pubspec byte-identical');
  assert.ok(!exists(root, 'flutter_launcher_icons.yaml'), 'false writes no standalone file');
}, 'replaceConflictingBlock false changes nothing');

check(() => {
  const root = makeProject(`# top comment\nname: demo\nversion: 1.0.0\n\ndescription: A demo app.  # inline note\n\n# launcher icons live here\nflutter_launcher_icons:\n  image_path: assets/old.png\n  web:\n    generate: false\n\n# dependencies below\ndependencies:\n  flutter:\n    sdk: flutter\n  http: ^1.2.0\n\nflutter:\n  uses-material-design: true\n`);
  const result = iconsTo(root, { configTarget: 'file', replaceConflictingBlock: true });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.ok(!('flutter_launcher_icons' in parsed), 'the icons block is gone from the pubspec');
  assert.strictEqual(parsed.name, 'demo');
  assert.strictEqual(parsed.version, '1.0.0');
  assert.strictEqual(parsed.dependencies.flutter.sdk, 'flutter', 'an unrelated dependency survives');
  assert.strictEqual(parsed.dependencies.http, '^1.2.0', 'a dependency added after the block survives');
  assert.strictEqual(parsed.flutter['uses-material-design'], true, 'a key after the block survives');
  assert.deepStrictEqual(Object.keys(parsed), ['name', 'version', 'description', 'dependencies', 'flutter'], 'key order is preserved');
  assert.ok(/# top comment/.test(text), 'a comment at the head of the file survives');
  assert.ok(/description: A demo app\.  # inline note/.test(text), 'an inline comment on another key survives');
  assert.ok(/# dependencies below/.test(text), 'an unrelated comment survives');
  assert.ok(/# launcher icons live here/.test(text), 'the comment above the block is not deleted with it');
}, 'replaceConflictingBlock true removes only the block and keeps comments and order');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}`);
  const result = iconsTo(root, { configTarget: 'file', replaceConflictingBlock: true });
  assert.strictEqual(result.ok, true, result.message);
  const block = parseYaml(readFile(root, 'flutter_launcher_icons.yaml')).flutter_launcher_icons;
  assert.deepStrictEqual(Object.keys(block), [
    'android',
    'ios',
    'image_path_android',
    'image_path_ios',
    'remove_alpha_ios',
    'min_sdk_android',
    'adaptive_icon_background',
    'adaptive_icon_foreground',
    'adaptive_icon_foreground_inset'
  ], 'the default standalone block has exactly the documented keys');
  assert.strictEqual(block.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
  assert.strictEqual(block.adaptive_icon_foreground, 'assets/air_flutter_icon/android_legacy.png');
}, 'replaceConflictingBlock true writes the documented standalone key set');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}`);
  const result = iconsTo(root, {
    configTarget: 'file',
    replaceConflictingBlock: true,
    config: { min_sdk_android: 24, remove_alpha_ios: true, adaptive_icon_foreground_inset: 16 }
  });
  assert.strictEqual(result.ok, true, result.message);
  const block = parseYaml(readFile(root, 'flutter_launcher_icons.yaml')).flutter_launcher_icons;
  assert.strictEqual(block.min_sdk_android, 24, 'a user key survives');
  assert.strictEqual(block.remove_alpha_ios, true, 'a user key survives');
  assert.strictEqual(block.adaptive_icon_foreground_inset, 16, 'an explicit inset survives');
  assert.strictEqual(block.image_path_android, 'assets/air_flutter_icon/android_legacy.png');
}, 'replaceConflictingBlock true keeps the user keys in the standalone file');

check(() => {
  const root = makeProject(`${basePubspec}${ICONS_BLOCK}\nflutter:\n  uses-material-design: true\n`);
  const result = iconsTo(root, { configTarget: 'pubspec', config: { min_sdk_android: 24, web: { generate: false } } });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 24);
  assert.strictEqual(parsed.flutter_launcher_icons.web.generate, false);
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
  assert.strictEqual(parsed.dependencies.flutter.sdk, 'flutter');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1);
}, 'the pubspec target merges user keys and keeps unrelated keys');

// ---------------------------------------------------------------------------
// 6. CRLF line endings and tabs.
// ---------------------------------------------------------------------------
console.log('\n6. CRLF and tabs');

check(() => {
  const root = makeProject(CRLF_WITH_ICONS);
  const before = readFile(root, 'pubspec.yaml');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false, 'a CRLF block is detected');
  assert.strictEqual(result.conflict.kind, 'removable-block');
  assert.strictEqual(readFile(root, 'pubspec.yaml'), before, 'nothing is written while unresolved');
}, 'a CRLF pubspec with a block reports the conflict');

check(() => {
  const root = makeProject(CRLF_BASE);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  const parsed = parseYaml(text);
  assert.strictEqual((text.match(/flutter_launcher_icons:/g) || []).length, 1, 'exactly one block');
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21);
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
  assert.strictEqual(parsed.name, 'demo');
}, 'a CRLF pubspec without a block accepts one block');

check(() => {
  const root = makeProject(CRLF_WITH_ICONS);
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/flutter_launcher_icons:/g) || []).length, 1, 'the existing CRLF block is replaced, not duplicated');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21);
  assert.strictEqual(parsed.flutter['uses-material-design'], true, 'the unrelated key survives');
}, '[known defect] a CRLF pubspec with an existing block is replaced in place');

check(() => {
  const root = makeProject(CRLF_WITH_ICONS);
  const removal = service.removeConflictingBlock(root, removable('flutter_launcher_icons'));
  assert.strictEqual(removal.ok, true, removal.message);
  const parsed = parseYaml(readFile(root, 'pubspec.yaml'));
  assert.ok(!('flutter_launcher_icons' in parsed), 'the CRLF block is really gone');
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
}, '[known defect] removeConflictingBlock removes a CRLF block');

check(() => {
  const root = makeProject(CRLF_WITH_ICONS);
  const result = iconsTo(root, { configTarget: 'file', replaceConflictingBlock: true });
  assert.strictEqual(result.ok, true, result.message);
  const parsed = parseYaml(readFile(root, 'pubspec.yaml'));
  assert.ok(!('flutter_launcher_icons' in parsed), 'the CRLF block is gone after auto-resolve');
  assert.ok(exists(root, 'flutter_launcher_icons.yaml'));
}, '[known defect] a CRLF pubspec drops the block when the standalone target resolves the conflict');

check(() => {
  const root = makeProject(CRLF_WITH_SPLASH);
  const result = splashTo(root, 'pubspec');
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/flutter_native_splash:/g) || []).length, 1, 'the existing CRLF splash block is replaced, not duplicated');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_native_splash.color, '#000000');
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
}, '[known defect] a CRLF pubspec replaces an existing splash block in place');

check(() => {
  const root = makeProject('name: demo\nversion: 1.0.0\n\nflutter_launcher_icons:\n\timage_path: assets/old.png\n\tmin_sdk_android: 24\n\nflutter:\n  uses-material-design: true\n');
  const result = iconsTo(root, { configTarget: 'pubspec' });
  assert.strictEqual(result.ok, true, result.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.strictEqual((text.match(/^flutter_launcher_icons:/gm) || []).length, 1, 'the tab-indented block is replaced');
  assert.ok(!/\timage_path/.test(text), 'no tab-indented body is left behind');
  const parsed = parseYaml(text);
  assert.strictEqual(parsed.flutter_launcher_icons.min_sdk_android, 21);
  assert.strictEqual(parsed.flutter['uses-material-design'], true);
}, 'a tab-indented block is replaced by a space-indented one');

check(() => {
  const root = makeProject('name: demo\nversion: 1.0.0\n\nflutter_launcher_icons:\t\n\timage_path: assets/old.png\n\nflutter:\n  uses-material-design: true\n');
  const result = iconsTo(root, { configTarget: 'file' });
  assert.strictEqual(result.ok, false, 'a trailing tab on the key line is still detected');
  const removal = service.removeConflictingBlock(root, result.conflict);
  assert.strictEqual(removal.ok, true, removal.message);
  const text = readFile(root, 'pubspec.yaml');
  assert.ok(!/flutter_launcher_icons/.test(text), 'the tab-indented block and its trailing tab are gone');
  assert.strictEqual(parseYaml(text).flutter['uses-material-design'], true);
}, 'a tab-indented block with a trailing tab on the key line is removable');

// ---------------------------------------------------------------------------
if (failed) {
  console.error(`\n❌ conflict edge-case test FAILED (${failed} failing, ${passed} passing)`);
  console.error('\nFailing checks:');
  failures.forEach(entry => console.error(`  - ${entry}`));
  process.exit(1);
}
console.log(`\n✅ conflict edge-case test passed (${passed} checks)`);
