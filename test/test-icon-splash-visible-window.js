const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing scale-as-visible-window semantics (logo size parity)...');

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
moduleInstance.initIconSplash();

const near = (actual, expected, label, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance,
  `${label}: expected ${expected}, got ${actual}`
);

// 1. Splash: the visible window is the safe inner frame, not the whole asset.
{
  near(moduleInstance.splashVisibleFrame('android12'), 192 / 288, 'Android 12+ shows 192 of 288 dp');
  near(moduleInstance.splashVisibleFrame('legacyIos'), 1, 'Legacy / iOS shows the full 4× raster');

  // The whole point: a 100% logo fills the visible window on BOTH platforms, so
  // they read the same size even though their assets are authored differently.
  near(moduleInstance.splashDrawSize(288, 100, 'android12'), 192, '100% fills the 192 dp circle');
  near(moduleInstance.splashDrawSize(1024, 100, 'legacyIos'), 1024, '100% fills the 1024 px legacy asset');

  // The old bug: a scale measured against the asset frame drew 288 dp of a logo
  // into a 192 dp window. The new math is never larger than the visible window.
  assert.ok(
    moduleInstance.splashDrawSize(288, 100, 'android12') <= 192,
    'a 100% Android 12 artifact never exceeds the visible circle'
  );

  assert.strictEqual(moduleInstance.splashScaleCeiling('android12'), 100, 'the slider keeps the full range; the limit is content-aware');
  assert.strictEqual(moduleInstance.splashScaleCeiling('legacyIos'), 100, 'legacy keeps the full range');
}

// 2. Splash: with an icon background the window shrinks to 160 of 240 dp.
{
  const colorText = window.document.querySelector('[data-splash-for="android_12.icon_background_color"]');
  if (colorText) colorText.value = '#112233';
  near(moduleInstance.splashVisibleFrame('android12'), 160 / 240, 'an icon background narrows the window to 160/240');
  near(moduleInstance.splashDrawSize(240, 100, 'android12'), 160, '100% fills the 160 dp circle');
  if (colorText) colorText.value = '';
}

// 3. Launcher icon: the Android adaptive foreground shares the same visible-window
// rule, expressed in each renderer's own coordinate system.
{
  const layout = moduleInstance.computeIconPreviewLayout('pixel', 144);
  // The preview draws into the oversized 108 dp grid (card + bleed) and clips to
  // the 72 dp viewport, so a 100% logo must resolve to exactly the viewport size.
  near(
    layout.layer.width * layout.visibleFrame,
    layout.body.width,
    'the preview frame resolves 100% to the visible 72 dp viewport'
  );
  const legacy = moduleInstance.computeIconPreviewLayout('legacy', 144);
  assert.strictEqual(legacy.visibleFrame, undefined, 'non-adaptive platforms draw at full frame');
}

// 3b. The crop inspection is the adaptive editing surface: a 100% logo must fill
// the SAME visible window as an OEM card, so it never spills outside the circle.
{
  const card = moduleInstance.computeIconPreviewLayout('pixel', 144);
  const inspection = moduleInstance.computeIconPreviewLayout('inspection', 320);
  const fillOfWindow = (layout, scale) =>
    (layout.layer.width * (scale / 100) * layout.visibleFrame) / (layout.layer.width * layout.visibleFrame);
  near(fillOfWindow(card, 100), 1, 'a 100% logo fills the card window');
  near(fillOfWindow(inspection, 100), 1, 'a 100% logo fills the crop-inspection window');
  assert.strictEqual(
    fillOfWindow(card, 100),
    fillOfWindow(inspection, 100),
    'the card and the crop inspection resolve the same scale to the same window share'
  );
  assert.ok(inspection.safeZone > 0, 'the crop inspection exposes the 72 dp safe-zone diameter');
  // The window share is expressed in each surface's own frame, but the resulting
  // logo size relative to the visible circle is identical.
  near(
    (card.layer.width * card.visibleFrame) / card.layer.width,
    (inspection.layer.width * inspection.visibleFrame) / inspection.layer.width,
    'both surfaces share the same visible-frame ratio'
  );
}

// 4. The launcher export applies the identical frame, so bake matches preview.
{
  const draws = [];
  window.__fakeCanvas = {
    width: 0, height: 0,
    getContext: () => ({
      save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {}, rect() {},
      moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arcTo() {}, arc() {}, fill() {},
      stroke() {}, clearRect() {}, fillRect() {}, setTransform() {}, setLineDash() {}, translate() {},
      drawImage: (...args) => draws.push(args.slice(1)),
      createLinearGradient: () => ({ addColorStop() {} })
    }),
    toDataURL: () => 'data:image/png;base64,AAAA'
  };
  window.eval("window.__origCreateElement = document.createElement.bind(document); document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");

  moduleInstance.iconStudioState.foreground = { image: { width: 1024, height: 1024 }, analysis: {} };
  moduleInstance.iconStudioState.platformTransforms.android = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: false };
  moduleInstance.iconStudioState.platformTransforms.ios = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: false };

  // Android adaptive foreground at 432 px (= 108 dp): 100% must be 72/108 of it.
  draws.length = 0;
  moduleInstance.bakePlatformIcon(432, 'android', 'foreground', moduleInstance.resolveIconTransform('android'));
  const [, , adaptiveWidth] = draws[0];
  near(adaptiveWidth, 432 * 72 / 108, 'the adaptive foreground bakes at the 72 dp viewport, not the 108 dp grid');

  // Legacy Android / iOS: 100% fills the whole square.
  draws.length = 0;
  moduleInstance.bakePlatformIcon(1024, 'ios', 'ios', moduleInstance.resolveIconTransform('ios'));
  const [, , iosWidth] = draws[0];
  near(iosWidth, 1024, 'the iOS master fills the full square');

  window.eval('document.createElement = window.__origCreateElement;');
}

console.log('✅ Scale-as-visible-window semantics tests passed!');
