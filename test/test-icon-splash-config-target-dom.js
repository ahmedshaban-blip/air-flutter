const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 icon/splash config destination radios');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;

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
const sentMessages = [];
moduleInstance.sendMessage = (command, payload) => sentMessages.push({ command, payload });
moduleInstance.initIconSplash();
const byId = id => doc.getElementById(id);
const setRadio = (name, value) => {
  const radio = doc.querySelector(`input[name="${name}"][value="${value}"]`);
  radio.checked = true;
  radio.dispatchEvent(new window.Event('change', { bubbles: true }));
  return radio;
};

let failed = false;
const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };

// --- Radios exist with pubspec as the default. ---
check(() => {
  const iconRadios = doc.querySelectorAll('input[name="iconConfigTarget"]');
  const splashRadios = doc.querySelectorAll('input[name="splashConfigTarget"]');
  assert.strictEqual(iconRadios.length, 2, 'two icon config target radios');
  assert.strictEqual(splashRadios.length, 2, 'two splash config target radios');
  assert.strictEqual(doc.querySelector('input[name="iconConfigTarget"]:checked').value, 'pubspec', 'icon default is pubspec');
  assert.strictEqual(doc.querySelector('input[name="splashConfigTarget"]:checked').value, 'pubspec', 'splash default is pubspec');
}, 'radios present with pubspec default');

// --- Icon config choice is hidden unless package mode is selected. ---
check(() => {
  const native = setRadio('iconDeploymentMode', 'native');
  native.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.strictEqual(byId('iconConfigTargetChoice').hidden, true, 'hidden in native mode');
  const packages = setRadio('iconDeploymentMode', 'packages');
  packages.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.strictEqual(byId('iconConfigTargetChoice').hidden, false, 'shown in package mode');
}, 'icon config choice follows the generation mode');

// --- Getters reflect the selection. ---
check(() => {
  assert.strictEqual(moduleInstance.getIconConfigTarget(), 'pubspec');
  setRadio('iconConfigTarget', 'file');
  assert.strictEqual(moduleInstance.getIconConfigTarget(), 'file');
  setRadio('iconConfigTarget', 'pubspec');
  setRadio('splashConfigTarget', 'file');
  assert.strictEqual(moduleInstance.getSplashConfigTarget(), 'file');
  setRadio('splashConfigTarget', 'pubspec');
}, 'radio selection is read back');

// --- The icon apply payload carries configTarget. ---
check(() => {
  moduleInstance.iconStudioState.foreground = { image: null, dataUrl: 'data:image/png;base64,AA', analysis: { hasTransparency: true, bounds: { left: 0, top: 0, right: 1, bottom: 1 } } };
  setRadio('iconDeploymentMode', 'packages');
  setRadio('iconConfigTarget', 'file');
  sentMessages.length = 0;
  moduleInstance.iconStudioState.applying = false;
  // Stub canvas export so the payload assembles without a real 2D context.
  moduleInstance.renderIconExport = () => 'data:image/png;base64,AA';
  moduleInstance.generateAndroidIconSet = () => [];
  moduleInstance.generateAndroidLayerSet = () => [];
  moduleInstance.generateIosIconSet = () => [];
  moduleInstance.collectLauncherIconsConfig = () => ({});
  moduleInstance.updateIconApplyAvailability = () => {};
  moduleInstance.setIconStatus = () => {};
  moduleInstance.applyIconStudio();
  const sent = sentMessages.find(m => m.command === 'applyIconStudio');
  assert.ok(sent, 'applyIconStudio is sent');
  assert.strictEqual(sent.payload.configTarget, 'file', 'icon apply carries the file target');
}, 'icon apply payload carries configTarget');

// --- The splash apply payload carries configTarget. ---
check(() => {
  setRadio('splashConfigTarget', 'file');
  moduleInstance.getSplashSource = () => ({ image: {} });
  moduleInstance.createSplashAssetCanvas = () => ({ toDataURL: () => 'data:image/png;base64,AA' });
  moduleInstance.collectSplashConfig = () => ({});
  moduleInstance.updateSplashAvailability = () => {};
  moduleInstance.iconStudioState.splashApplying = false;
  sentMessages.length = 0;
  moduleInstance.applySplashStudio();
  const sent = sentMessages.find(m => m.command === 'applySplashStudio');
  assert.ok(sent, 'applySplashStudio is sent');
  assert.strictEqual(sent.payload.configTarget, 'file', 'splash apply carries the file target');
}, 'splash apply payload carries configTarget');

// --- Review checklist text follows the splash choice. ---
check(() => {
  setRadio('splashConfigTarget', 'file');
  moduleInstance.syncSplashConfigTargetNote();
  assert.ok(byId('splashReviewConfigNote').textContent.includes('flutter_native_splash.yaml'), 'review names the standalone file');
  setRadio('splashConfigTarget', 'pubspec');
  moduleInstance.syncSplashConfigTargetNote();
  assert.ok(byId('splashReviewConfigNote').textContent.includes('pubspec.yaml'), 'review names the pubspec');
}, 'splash review note follows the choice');

// --- Saved records restore the radio choice. ---
check(() => {
  setRadio('iconConfigTarget', 'pubspec');
  moduleInstance.hydrateIconConfigTarget('file');
  assert.strictEqual(moduleInstance.getIconConfigTarget(), 'file', 'icon radio hydrated from record');
  setRadio('splashConfigTarget', 'pubspec');
  moduleInstance.hydrateSplashConfigTarget('file');
  assert.strictEqual(moduleInstance.getSplashConfigTarget(), 'file', 'splash radio hydrated from record');
}, 'records restore the config choice');

if (failed) {
  console.error('\n❌ config destination radios test FAILED');
  process.exit(1);
}
console.log('✅ config destination radios test passed');
