const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing per-platform splash transforms and baked asset export...');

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
    if (prop !== 'constructor') targetClass.prototype[prop] = prop === '' ? undefined : proto[prop];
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
moduleInstance.initIconSplash();

const byId = id => window.document.getElementById(id);

// 1. The transform map ships every platform, all linked by default.
{
  const transforms = moduleInstance.iconStudioState.splashPlatformTransforms;
  assert.deepStrictEqual(Object.keys(transforms).sort(), ['all', 'android12', 'legacyIos'], 'three splash slots ship');
  for (const key of Object.keys(transforms)) {
    assert.strictEqual(transforms[key].linked, true, `${key} starts linked`);
  }
  assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, 45, 'linked Android 12+ follows all');
}

// 2. Editing `all` propagates to linked platforms.
{
  moduleInstance.setSplashTransform({ scale: 60 }, 'all');
  assert.strictEqual(moduleInstance.iconStudioState.splashScale, 60, 'the flat scale mirrors all');
  assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, 60, 'linked Android 12+ follows');
  assert.strictEqual(moduleInstance.resolveSplashTransform('legacyIos').scale, 60, 'linked Legacy / iOS follows');
}

// 3. Editing a specific platform unlinks it and touches nothing else.
{
  moduleInstance.setSplashTransform({ scale: 68 }, 'android12');
  assert.strictEqual(moduleInstance.iconStudioState.splashPlatformTransforms.android12.scale, 68, 'Android 12+ takes 68');
  assert.strictEqual(moduleInstance.iconStudioState.splashPlatformTransforms.android12.linked, false, 'Android 12+ unlinks');
  assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, 68, 'Android 12+ resolves to 68');
  assert.strictEqual(moduleInstance.resolveSplashTransform('legacyIos').scale, 60, 'Legacy / iOS is untouched');

  // The Phase 4 scenario: Legacy / iOS drops to 42 while Android 12+ stays 68.
  moduleInstance.setSplashTransform({ scale: 42 }, 'legacyIos');
  assert.strictEqual(moduleInstance.resolveSplashTransform('legacyIos').scale, 42, 'Legacy / iOS is now 42');
  assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, 68, 'Android 12+ is still 68');
  assert.strictEqual(moduleInstance.isSplashTransformOverridden('legacyIos'), true, 'Legacy / iOS reads custom');
  assert.strictEqual(moduleInstance.isSplashTransformOverridden('all'), false, 'all is never an override');
}

// 4. The slider and scope badge follow the active platform tab.
{
  moduleInstance.iconStudioState.splashPreviewPlatform = 'android12';
  moduleInstance.syncSplashTransformControls();
  assert.strictEqual(byId('splashScaleInput').value, '68', 'the slider shows the Android 12+ scale');
  assert.strictEqual(byId('splashScaleOutput').textContent, '68%', 'the output shows the Android 12+ scale');
  assert.strictEqual(byId('splashTransformScopeBadge').hidden, false, 'a platform shows the scope badge');
  assert.strictEqual(byId('splashTransformScopeBadge').textContent, 'Custom', 'Android 12+ is flagged custom');

  moduleInstance.iconStudioState.splashPreviewPlatform = 'legacy';
  moduleInstance.syncSplashTransformControls();
  assert.strictEqual(byId('splashScaleInput').value, '42', 'the slider shows the Legacy / iOS scale');

  moduleInstance.iconStudioState.splashPreviewPlatform = 'all';
  moduleInstance.syncSplashTransformControls();
  assert.strictEqual(byId('splashScaleInput').value, '60', 'the slider returns to the shared scale');
  assert.strictEqual(byId('splashTransformScopeBadge').hidden, true, 'all hides the scope badge');
}

// 5. Sync with All re-links and copies the shared transform.
{
  moduleInstance.iconStudioState.splashPreviewPlatform = 'android12';
  moduleInstance.syncSplashTransformControls();
  byId('syncSplashTransformBtn').click();
  assert.strictEqual(moduleInstance.iconStudioState.splashPlatformTransforms.android12.linked, true, 'Android 12+ relinks');
  assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, 60, 'Android 12+ adopts the shared scale');
  byId('syncSplashTransformBtn').disabled = true;
}

// 6. Baked exports carry each platform scale, at the right native size.
{
  const draws = [];
  window.__fakeCanvas = {
    width: 0, height: 0,
    getContext: () => ({
      save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {}, rect() {},
      moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, fill() {}, stroke() {},
      clearRect() {}, fillRect() {}, setTransform() {}, setLineDash() {}, translate() {},
      drawImage: (...args) => draws.push(args.slice(1)),
      createLinearGradient: () => ({ addColorStop() {} })
    }),
    toDataURL: () => 'data:image/png;base64,AAAA'
  };
  window.eval("window.__origCreateElement = document.createElement.bind(document); document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");

  moduleInstance.iconStudioState.splashUseAppIcon = false;
  moduleInstance.iconStudioState.splash = { image: { width: 1024, height: 1024, naturalWidth: 1024, naturalHeight: 1024 } };
  // Re-assert the scenario: Android 12+ 68%, Legacy / iOS 42%.
  moduleInstance.iconStudioState.splashPlatformTransforms.android12 = { scale: 68, linked: false, cornerMode: 'original', cornerRadius: 16, cornerRadii: {} };
  moduleInstance.iconStudioState.splashPlatformTransforms.legacyIos = { scale: 42, linked: false, cornerMode: 'original', cornerRadius: 16, cornerRadii: {} };

  const baked = moduleInstance.collectSplashBakedAssets();
  window.eval('document.createElement = window.__origCreateElement;');

  assert.deepStrictEqual(Object.keys(baked).sort(), ['android12', 'legacyIos'], 'two platforms bake');
  assert.strictEqual(baked.android12.filename, 'splash_android12.png', 'Android 12+ master filename');
  assert.strictEqual(baked.legacyIos.filename, 'splash_legacy_ios.png', 'Legacy / iOS master filename');
  assert.strictEqual(baked.android12.size, 1152, 'Android 12+ bakes at 1152 px without an icon background');
  assert.strictEqual(baked.legacyIos.size, 1024, 'Legacy / iOS bakes at 1024 px');
  assert.strictEqual(baked.android12.transform.scale, 68, 'the Android 12+ PNG carries 68%');
  assert.strictEqual(baked.legacyIos.transform.scale, 42, 'the Legacy / iOS PNG carries 42%');
}

// 7. The YAML config references one distinct master per platform.
{
  const config = moduleInstance.mergePlatformSplashPaths({});
  assert.strictEqual(config.image, 'assets/air_flutter_icon/splash_legacy_ios.png', 'top-level image is the Legacy / iOS master');
  assert.strictEqual(config.android_12.image, 'assets/air_flutter_icon/splash_android12.png', 'android_12.image is the Android 12+ master');
  assert.notStrictEqual(config.image, config.android_12.image, 'the two paths are distinct');
}

// 8. A user-pinned path is never overwritten by the platform merge.
{
  moduleInstance.splashTouched = new Set(['android_12.image']);
  const config = moduleInstance.mergePlatformSplashPaths({ android_12: { image: 'assets/my/android12.png' } });
  assert.strictEqual(config.android_12.image, 'assets/my/android12.png', 'a pinned Android 12+ path wins');
  assert.strictEqual(config.image, 'assets/air_flutter_icon/splash_legacy_ios.png', 'unpinned platforms still merge');
  moduleInstance.splashTouched = new Set();
}

// 9. The Android 12+ bake uses 960 px when an icon background colour is active.
{
  window.eval("document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");
  const colorText = window.document.querySelector('[data-splash-for="android_12.icon_background_color"]');
  if (colorText) colorText.value = '#112233';
  const baked = moduleInstance.collectSplashBakedAssets();
  window.eval('document.createElement = window.__origCreateElement;');
  assert.strictEqual(baked.android12.size, 960, 'an icon background shrinks the Android 12+ master to 960 px');
  if (colorText) colorText.value = '';
}

console.log('✅ Per-platform splash transform and bake tests passed!');
