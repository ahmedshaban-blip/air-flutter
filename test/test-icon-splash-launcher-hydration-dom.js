const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing launcher-icon hydration for existing project configs (DOM)...');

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
const panel = window.document.getElementById('launcherIconsOptionsPanel');
const field = key => panel.querySelector(`[data-licon-key="${key}"]`);
const setMode = mode => {
  const radio = window.document.querySelector(`input[name="iconDeploymentMode"][value="${mode}"]`);
  radio.checked = true;
  radio.dispatchEvent(new window.Event('change', { bubbles: true }));
};
setMode('packages');

let failed = false;
const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };

// 1. A config hydrated from an existing project file leaves studio-owned paths
//    out of the collected config so the studio regenerates them deterministically.
check(() => {
  moduleInstance.populateLauncherIconsOptions({
    image_path: 'assets/images/foreground.png',
    image_path_android: 'assets/images/foreground.png',
    adaptive_icon_foreground: 'assets/images/stale-old.png',
    min_sdk_android: 24
  }, true);
  const collected = moduleInstance.collectLauncherIconsConfig();
  assert.strictEqual(collected.image_path, undefined, 'a project-hydrated master path is omitted');
  assert.strictEqual(collected.image_path_android, undefined, 'a project-hydrated android path is omitted');
  assert.strictEqual(collected.adaptive_icon_foreground, undefined, 'a stale foreground is omitted so it cannot diverge');
  assert.strictEqual(collected.min_sdk_android, 24, 'non-path settings survive hydration');
  console.log('  ✓ project-hydrated studio paths are omitted from the collected config');
}, 'project hydration omits studio paths');

// 2. Values the user types this session are still collected (they are real edits).
check(() => {
  const android = field('image_path_android');
  android.value = 'assets/icon/mine.png';
  android.dispatchEvent(new window.Event('input', { bubbles: true }));
  const collected = moduleInstance.collectLauncherIconsConfig();
  assert.strictEqual(collected.image_path_android, 'assets/icon/mine.png', 'a user-typed path is collected');
  console.log('  ✓ a user-edited path is collected');
}, 'user edit is collected');

// 3. A studio record (not a project config) still round-trips every field.
check(() => {
  moduleInstance.populateLauncherIconsOptions({
    image_path: 'assets/air_flutter_icon/android_legacy.png',
    image_path_android: 'assets/air_flutter_icon/android_legacy.png',
    adaptive_icon_foreground: 'assets/air_flutter_icon/android_foreground.png'
  });
  const collected = moduleInstance.collectLauncherIconsConfig();
  assert.strictEqual(collected.image_path, 'assets/air_flutter_icon/android_legacy.png', 'studio master round-trips');
  assert.strictEqual(collected.adaptive_icon_foreground, 'assets/air_flutter_icon/android_foreground.png');
  console.log('  ✓ a studio record still round-trips its masters');
}, 'studio record round-trips');

// 4. Only a live source that came from the project is offered for reuse.
check(() => {
  moduleInstance.iconStudioState.foreground = { image: null, dataUrl: 'x', projectPath: 'assets/images/logo_croped.png' };
  moduleInstance.iconStudioState.ios = { image: null, dataUrl: 'x' };
  moduleInstance.iconStudioState.backgroundImage = null;
  moduleInstance.iconStudioState.monochrome = { image: null, dataUrl: 'x' };
  const paths = moduleInstance.collectIconReusePaths();
  assert.strictEqual(paths.androidForeground, 'assets/images/logo_croped.png', 'a project foreground is reusable');
  assert.strictEqual(paths.androidLegacy, 'assets/images/logo_croped.png');
  assert.strictEqual(paths.ios, undefined, 'an uploaded iOS source is not reusable');
  assert.strictEqual(paths.androidMonochrome, undefined, 'an uploaded monochrome layer is not reusable');
  console.log('  ✓ reuse paths follow only project-backed live sources');
}, 'reuse paths follow project sources');

// 5. A freshly chosen source clears any previous reuse path.
check(() => {
  moduleInstance.iconStudioState.foreground = { image: null, dataUrl: 'x' };
  const paths = moduleInstance.collectIconReusePaths();
  assert.strictEqual(paths.androidForeground, undefined, 'a fresh upload has no reuse path');
  assert.strictEqual(paths.androidLegacy, undefined);
  console.log('  ✓ a fresh source offers nothing for reuse');
}, 'fresh source clears reuse paths');

if (failed) {
  console.error('\n❌ launcher-icon project hydration test FAILED');
  process.exit(1);
}
console.log('\n✅ launcher-icon project hydration test passed');
