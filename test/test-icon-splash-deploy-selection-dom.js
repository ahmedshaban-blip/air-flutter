const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { JSDOM } = require('jsdom');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WINDOWS_ICO_SIZES, MACOS_ICON_SLOTS } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');
const { solidPngDataUrl } = require('./helpers/png-fixture');

console.log('🧪 The Generation plan ticks several platforms, and the apply writes every ticked one...');

// --- The panel, driven through real clicks ----------------------------------
const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));
function mixinModule(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixinModule(FakeWebview, window.AirFlutterIconSplashModule);
const panel = new FakeWebview();
panel.sendMessage = () => {};
panel.initIconSplash();
const byId = id => doc.getElementById(id);
const tickedPlatforms = () => {
  const selection = panel.getIconDeploySelection();
  return Object.keys(selection).filter(platform => selection[platform]);
};

// --- The two platform control groups are different kinds of control ---------
const deployBoxes = ['deployAndroidCheckbox', 'deployIosCheckbox', 'deployWindowsCheckbox', 'deployMacosCheckbox', 'deployWebCheckbox', 'deployLinuxCheckbox']
  .map(id => byId(id));
for (const box of deployBoxes) {
  assert.strictEqual(box.getAttribute('type'), 'checkbox', `Generation plan ${box.id} is a checkbox`);
  assert.strictEqual(box.getAttribute('name'), null, `Generation plan ${box.id} is not part of a radio group`);
}
assert.ok(byId('iconDeployPlatformChoice').classList.contains('is-checkbox-group'), 'the Generation plan sits in a checkbox group');

const previewRadios = [...doc.querySelectorAll('input[name="iconPreviewPlatform"]')];
assert.strictEqual(previewRadios.length, 6, 'the Launcher preview lab offers six preview platforms');
for (const radio of previewRadios) {
  assert.strictEqual(radio.getAttribute('type'), 'radio', 'the preview platform control is a radio');
  assert.strictEqual(radio.getAttribute('name'), 'iconPreviewPlatform', 'the preview platforms share one radio group');
}

// --- Ticking three platforms keeps all three --------------------------------
assert.deepStrictEqual(tickedPlatforms(), ['android', 'ios'], 'Android and iOS start ticked');
byId('deployWindowsLabel').click();
assert.deepStrictEqual(tickedPlatforms(), ['android', 'ios', 'windows'], 'ticking Windows keeps Android and iOS ticked');

byId('deployMacosLabel').click();
byId('deployWebLabel').click();
assert.deepStrictEqual(
  tickedPlatforms(),
  ['android', 'ios', 'windows', 'macos', 'web'],
  'ticking macOS and Web keeps every earlier tick'
);

// A second click on a ticked platform clears only that one.
byId('deployMacosLabel').click();
assert.deepStrictEqual(tickedPlatforms(), ['android', 'ios', 'windows', 'web'], 'unticking macOS leaves the rest ticked');
byId('deployMacosLabel').click();

// --- The preview radios are single-select and never move the plan -----------
const planBeforePreview = JSON.stringify(panel.getIconDeploySelection());
for (const value of ['android', 'ios', 'windows']) {
  doc.querySelector(`input[name="iconPreviewPlatform"][value="${value}"]`).click();
  const checkedRadios = previewRadios.filter(radio => radio.checked).map(radio => radio.value);
  assert.deepStrictEqual(checkedRadios, [value], `preview radio ${value} is the only one checked`);
  assert.strictEqual(
    JSON.stringify(panel.getIconDeploySelection()),
    planBeforePreview,
    `clicking the preview radio ${value} must not change the Generation plan`
  );
}
assert.deepStrictEqual(tickedPlatforms(), ['android', 'ios', 'windows', 'macos', 'web'], 'the plan still has every ticked platform');

// --- The apply writes every ticked platform, and only those ------------------
function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-deploy-selection-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  fs.mkdirSync(path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset'), { recursive: true });
  fs.mkdirSync(path.join(root, 'windows', 'runner', 'resources'), { recursive: true });
  fs.mkdirSync(path.join(root, 'macos', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset'), { recursive: true });
  fs.mkdirSync(path.join(root, 'web'), { recursive: true });
  fs.writeFileSync(path.join(root, 'web', 'manifest.json'), '{"name":"sample_app","icons":[]}\n', 'utf8');
  fs.writeFileSync(path.join(root, 'macos', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset', 'keep.json'), '{"images":[]}\n', 'utf8');
  return root;
}
const hashOf = (root, relativePath) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, ...relativePath.split('/')))).digest('hex');

const DENSITIES = [['mdpi', 48, 108], ['hdpi', 72, 162], ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]];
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

// Tick Android, iOS and Windows only, then apply exactly that selection.
byId('deployMacosLabel').click();
byId('deployWebLabel').click();
assert.deepStrictEqual(tickedPlatforms(), ['android', 'ios', 'windows'], 'the plan is Android + iOS + Windows');

const selection = panel.getIconDeploySelection();
const root = makeProject();
const png = size => solidPngDataUrl(size, [40, 90, 210]);
const macosBefore = hashOf(root, 'macos/Runner/Assets.xcassets/AppIcon.appiconset/keep.json');
const webBefore = hashOf(root, 'web/manifest.json');
const result = new IconSplashStudioService().applyIconStudio({
  projectRoot: root,
  mode: 'native',
  applyAndroid: selection.android,
  applyIos: selection.ios,
  applyWindows: selection.windows,
  applyMacos: selection.macos,
  applyWeb: selection.web,
  applyLinux: selection.linux,
  backgroundColorHex: '#101820',
  legacyIcons: DENSITIES.map(([density, legacy]) => ({ density, base64Png: png(legacy) })),
  adaptiveForegroundIcons: DENSITIES.map(([density, , adaptive]) => ({ density, base64Png: png(adaptive) })),
  iosIcons: IOS_SLOTS.map(([filename, idiom, size, scale, pixels]) => ({ filename, idiom, size, scale, base64Png: png(pixels) })),
  windowsIcons: WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: png(size) })),
  macosIcons: MACOS_ICON_SLOTS.map(slot => ({ filename: slot.filename, size: slot.size, scale: slot.scale, base64Png: png(slot.pixels) }))
});
assert.strictEqual(result.ok, true, `the three-platform apply should succeed: ${result.message}`);

// Each ticked platform got its files.
assert.ok(
  fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher.png')),
  'the ticked Android platform is written'
);
assert.ok(
  fs.existsSync(path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset', 'Icon-App-1024x1024@1x.png')),
  'the ticked iOS platform is written'
);
assert.ok(
  fs.existsSync(path.join(root, 'windows', 'runner', 'resources', 'app_icon.ico')),
  'the ticked Windows platform is written'
);

// The unticked platforms were not touched.
assert.strictEqual(hashOf(root, 'macos/Runner/Assets.xcassets/AppIcon.appiconset/keep.json'), macosBefore, 'macOS is untouched');
assert.strictEqual(hashOf(root, 'web/manifest.json'), webBefore, 'Web is untouched');
for (const written of result.writtenFiles) {
  assert.ok(!written.startsWith('macos/'), `nothing under macos/ is reported written: ${written}`);
  assert.ok(!written.startsWith('web/'), `nothing under web/ is reported written: ${written}`);
}
const writtenPlatforms = new Set(result.writtenFiles.map(file => file.split('/')[0]));
assert.deepStrictEqual([...writtenPlatforms].sort(), ['android', 'ios', 'windows'], 'exactly the ticked platforms were written');

console.log('🎉 three ticked platforms stay ticked, and the apply writes exactly those three');
