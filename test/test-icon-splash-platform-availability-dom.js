const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing platform availability gating...');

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

function mixin(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixin(FakeWebview, window.AirFlutterIconSplashBindModule);
mixin(FakeWebview, window.AirFlutterIconSplashModule);
mixin(FakeWebview, window.AirFlutterIconSplashPreviewModule);
mixin(FakeWebview, window.AirFlutterIconSplashOptionsModule);
mixin(FakeWebview, window.AirFlutterIconSplashDarkModeModule);
mixin(FakeWebview, window.AirFlutterIconSplashSourceStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashApplyModule);
mixin(FakeWebview, window.AirFlutterIconSplashPaintModule);
mixin(FakeWebview, window.AirFlutterIconSplashStudioModule);
mixin(FakeWebview, window.AirFlutterIconSplashRecordModule);
mixin(FakeWebview, window.AirFlutterIconSplashExportModule);
mixin(FakeWebview, window.AirFlutterIconSplashGradientModule);
mixin(FakeWebview, window.AirFlutterIconSplashPreviewStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashTransformStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashSourceModule);
mixin(FakeWebview, window.AirFlutterIconSplashInspectionModule);
mixin(FakeWebview, window.AirFlutterIconSplashTransformModule);

const moduleInstance = new FakeWebview();
moduleInstance.sendMessage = () => {};
moduleInstance.showToast = () => {};
moduleInstance.initIconSplash();
const byId = id => window.document.getElementById(id);

let failed = false;

// 1. Android-only project: iOS is unchecked, disabled, and a note explains why.
try {
  moduleInstance.handleIconStudioProjectInfo({ appName: 'android_app', hasAndroidTarget: true, hasIosTarget: false });
  const androidBox = byId('deployAndroidCheckbox');
  const iosBox = byId('deployIosCheckbox');
  assert.strictEqual(androidBox.disabled, false, 'Android stays enabled when the target exists');
  assert.strictEqual(androidBox.checked, true, 'Android is selected');
  assert.strictEqual(iosBox.disabled, true, 'iOS is disabled when the target is missing');
  assert.strictEqual(iosBox.checked, false, 'iOS is unchecked when the target is missing');
  const note = byId('deployPlatformNote');
  assert.strictEqual(note.hidden, false, 'an explanatory note is shown');
  assert.match(note.textContent, /ios\/Runner/, 'the note names the missing iOS target');
  console.log('  ✓ Android-only project gates iOS off');
} catch (error) {
  failed = true;
  console.error(`  ✗ Android-only gating: ${error.message}`);
}

// 2. iOS-only project: Android is gated off.
try {
  moduleInstance.handleIconStudioProjectInfo({ appName: 'ios_app', hasAndroidTarget: false, hasIosTarget: true });
  assert.strictEqual(byId('deployAndroidCheckbox').disabled, true, 'Android is disabled when missing');
  assert.strictEqual(byId('deployAndroidCheckbox').checked, false, 'Android is unchecked when missing');
  assert.strictEqual(byId('deployIosCheckbox').disabled, false, 'iOS stays enabled');
  assert.strictEqual(byId('deployIosCheckbox').checked, true, 'iOS is selected');
  assert.match(byId('deployPlatformNote').textContent, /android\/app\/src\/main/, 'the note names the missing Android path');
  console.log('  ✓ iOS-only project gates Android off');
} catch (error) {
  failed = true;
  console.error(`  ✗ iOS-only gating: ${error.message}`);
}

// 3. Both targets: no note, both enabled and selected.
try {
  moduleInstance.handleIconStudioProjectInfo({ appName: 'full_app', hasAndroidTarget: true, hasIosTarget: true });
  assert.strictEqual(byId('deployAndroidCheckbox').disabled, false, 'Android enabled');
  assert.strictEqual(byId('deployIosCheckbox').disabled, false, 'iOS enabled');
  assert.strictEqual(byId('deployAndroidCheckbox').checked, true, 'Android selected');
  assert.strictEqual(byId('deployIosCheckbox').checked, true, 'iOS selected');
  assert.strictEqual(byId('deployPlatformNote').hidden, true, 'no note when both targets exist');
  console.log('  ✓ full project keeps both platforms available');
} catch (error) {
  failed = true;
  console.error(`  ✗ full project: ${error.message}`);
}

// 4. An error payload (no workspace) does not leave a stale note or a live target.
try {
  moduleInstance.handleIconStudioProjectInfo({ error: 'No Flutter project workspace is open.' });
  assert.strictEqual(byId('deployAndroidCheckbox').disabled, true, 'Android disabled without a workspace');
  assert.strictEqual(byId('deployIosCheckbox').disabled, true, 'iOS disabled without a workspace');
  assert.strictEqual(byId('deployPlatformNote').hidden, false, 'the note is shown without a workspace');
  console.log('  ✓ error payload disables both platforms');
} catch (error) {
  failed = true;
  console.error(`  ✗ error payload: ${error.message}`);
}

if (failed) {
  process.exit(1);
}
console.log('✅ Platform availability gating test passed!');
