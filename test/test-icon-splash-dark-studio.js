const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing the dark-mode splash studio...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
// The conversion stage lives in its own module; load it first.
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconConversionModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'splashPreviewModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'splashOptionsModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'splashDarkModeModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'splashSourceModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconApplyModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconPaintModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'splashStudioModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconRecordModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconExportModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconGradientModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconPreviewModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconSplashTransformModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconSourceModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconInspectionModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconStudioTransformModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplash', 'iconSplashBindModule.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));

function mixinModule(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixinModule(FakeWebview, window.AirFlutterIconSplashBindModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashConversionModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashPreviewModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashOptionsModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashDarkModeModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashSourceStageModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashApplyModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashPaintModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashStudioModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashRecordModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashExportModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashGradientModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashPreviewStageModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashTransformStageModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashSourceModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashInspectionModule);
mixinModule(FakeWebview, window.AirFlutterIconSplashTransformModule);
const moduleInstance = new FakeWebview();
moduleInstance.sendMessage = () => {};
moduleInstance.showToast = () => {};
moduleInstance.initIconSplash();

const byId = id => window.document.getElementById(id);
// A 4×4 image is enough for the bake math; jsdom has no real canvas pixels.
const fakeImage = () => ({ width: 4, height: 4, naturalWidth: 4, naturalHeight: 4, src: 'x' });
const fakeSource = name => ({ fileName: name, displayName: name, dataUrl: `data:image/png;base64,${name}`, image: fakeImage() });

let failed = false;
const run = (label, fn) => {
  try {
    fn();
    console.log(`  ✓ ${label}`);
  } catch (error) {
    failed = true;
    console.error(`  ✗ ${label}: ${error.message}`);
  }
};

run('the dark block starts hidden and the light theme is active', () => {
  assert.strictEqual(moduleInstance.iconStudioState.splashPreviewTheme, 'light', 'starts on light');
  assert.strictEqual(byId('splashDarkControls').hidden, true, 'dark controls start hidden');
});

run('the Light/Dark switch reveals the dark editing block', () => {
  const darkRadio = window.document.querySelector('input[name="splashPreviewTheme"][value="dark"]');
  darkRadio.checked = true;
  darkRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.strictEqual(moduleInstance.iconStudioState.splashPreviewTheme, 'dark', 'theme switched to dark');
  assert.strictEqual(byId('splashDarkControls').hidden, false, 'dark controls revealed');
});

run('an untouched dark transform inherits the light transform', () => {
  moduleInstance.setSplashTransform({ scale: 70 }, 'all');
  assert.strictEqual(moduleInstance.resolveSplashDarkTransform().scale, 70, 'dark inherits the light scale');
  assert.strictEqual(moduleInstance.splashDarkHasOverrides(), false, 'no dark override yet');
});

run('editing the dark scale overrides without touching the light scale', () => {
  const input = byId('splashDarkScaleInput');
  input.value = '30';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.strictEqual(moduleInstance.resolveSplashDarkTransform().scale, 30, 'dark scale applied');
  assert.strictEqual(moduleInstance.iconStudioState.splashScale, 70, 'light scale untouched');
  assert.strictEqual(moduleInstance.splashDarkHasOverrides(), true, 'dark now carries an override');
});

run('the dark colour field writes color_dark into the config', () => {
  const text = byId('splashDarkControls').querySelector('[data-splash-for="color_dark"]');
  text.value = '#101010';
  text.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.strictEqual(moduleInstance.collectSplashConfig().color_dark, '#101010', 'color_dark collected');
});

run('with only a light logo, the dark bake reuses it with the dark transform', () => {
  moduleInstance.iconStudioState.foreground = fakeSource('light.png');
  moduleInstance.iconStudioState.splashUseAppIcon = true;
  const baked = moduleInstance.collectSplashBakedAssets();
  assert.ok(baked.darkLegacyIos, 'a dark legacy master is baked');
  assert.ok(baked.darkAndroid12, 'a dark Android 12+ master is baked');
  assert.strictEqual(baked.darkLegacyIos.transform.scale, 30, 'the dark master carries the dark scale');
});

run('a dedicated dark logo is used for the dark bake', () => {
  moduleInstance.iconStudioState.splashDark = fakeSource('dark.png');
  const baked = moduleInstance.collectSplashBakedAssets();
  assert.ok(baked.darkLegacyIos, 'dark master still baked with its own artwork');
});

run('dark artwork paths reach the config as image_dark', () => {
  moduleInstance.iconStudioState.splashDarkPath = 'assets/air_flutter_icon/splash_dark.png';
  moduleInstance.iconStudioState.splashDarkBackgroundPath = 'assets/air_flutter_icon/splash_background_dark.png';
  const config = moduleInstance.collectSplashConfig();
  assert.strictEqual(config.image_dark, 'assets/air_flutter_icon/splash_dark.png', 'image_dark set');
  assert.strictEqual(config.background_image_dark, 'assets/air_flutter_icon/splash_background_dark.png', 'background_image_dark set');
});

run('reset returns dark to inheriting from light', () => {
  byId('resetSplashDarkBtn').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.strictEqual(moduleInstance.splashDarkHasOverrides(), false, 'no dark override after reset');
  assert.strictEqual(moduleInstance.resolveSplashDarkTransform().scale, 70, 'dark follows the light scale again');
  assert.strictEqual(moduleInstance.collectSplashConfig().image_dark, undefined, 'image_dark omitted after reset');
});

if (failed) {
  console.error('\n❌ dark-mode splash studio test FAILED');
  process.exit(1);
}
console.log('\n✅ dark-mode splash studio test passed');
