const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing per-platform icon transforms and baked asset export...');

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

const byId = id => window.document.getElementById(id);

// 1. The transform model ships every platform, all linked by default.
{
  const state = moduleInstance.iconStudioState;
  assert.deepStrictEqual(
    Object.keys(state.platformTransforms).sort(),
    ['all', 'android', 'ios', 'macos', 'web', 'windows'],
    'six transform slots ship'
  );
  for (const key of Object.keys(state.platformTransforms)) {
    assert.strictEqual(state.platformTransforms[key].linkedToAll, true, `${key} starts linked`);
  }
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 100, 'linked iOS follows all');
}

// 2. Editing `all` propagates to linked platforms.
{
  moduleInstance.applyIconPreviewPlatform('all');
  moduleInstance.setIconTransform({ scale: 120, offsetX: 5 });
  assert.strictEqual(moduleInstance.iconStudioState.scale, 120, 'the global slider moves');
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 120, 'linked iOS follows all');
  assert.strictEqual(moduleInstance.resolveIconTransform('macos').offsetX, 5, 'linked macOS follows all');
}

// 3. Editing a specific platform unlinks it and touches nothing else.
{
  moduleInstance.applyIconPreviewPlatform('macos');
  moduleInstance.setIconTransform({ scale: 85 });
  assert.strictEqual(moduleInstance.iconStudioState.platformTransforms.macos.scale, 85, 'macOS takes its own scale');
  assert.strictEqual(moduleInstance.iconStudioState.platformTransforms.macos.linkedToAll, false, 'macOS unlinks');
  assert.strictEqual(moduleInstance.resolveIconTransform('macos').scale, 85, 'macOS resolves to 85');
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 120, 'iOS is untouched by the macOS edit');
  assert.strictEqual(moduleInstance.iconStudioState.scale, 120, 'the global transform is untouched');

  // The Phase 4 scenario: iOS drops to 65 while macOS stays at 85.
  moduleInstance.applyIconPreviewPlatform('ios');
  moduleInstance.setIconTransform({ scale: 65 });
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 65, 'iOS is now 65');
  assert.strictEqual(moduleInstance.resolveIconTransform('macos').scale, 85, 'macOS is still 85');
  assert.strictEqual(moduleInstance.isIconTransformOverridden('ios'), true, 'iOS reads as custom');
  assert.strictEqual(moduleInstance.isIconTransformOverridden('all'), false, 'all is never an override');
}

// 4. The sliders and scope badge follow the active platform tab.
{
  moduleInstance.applyIconPreviewPlatform('macos');
  assert.strictEqual(byId('iconScaleInput').value, '85', 'the slider shows the macOS scale');
  assert.strictEqual(byId('iconScaleOutput').textContent, '85%', 'the output shows the macOS scale');
  assert.strictEqual(byId('iconTransformScopeBadge').hidden, false, 'a platform shows the scope badge');
  assert.strictEqual(byId('iconTransformScopeBadge').textContent, 'Custom', 'macOS is flagged custom');
  assert.strictEqual(byId('syncIconTransformBtn').hidden, false, 'Sync with All is offered on a platform');
  assert.strictEqual(byId('syncIconTransformBtn').disabled, false, 'Sync is enabled while overridden');

  moduleInstance.applyIconPreviewPlatform('all');
  assert.strictEqual(byId('iconScaleInput').value, '120', 'the slider returns to the shared scale');
  assert.strictEqual(byId('iconTransformScopeBadge').hidden, true, 'all hides the scope badge');
}

// 5. Sync with All re-links and copies the shared transform.
{
  moduleInstance.applyIconPreviewPlatform('ios');
  byId('syncIconTransformBtn').click();
  assert.strictEqual(moduleInstance.iconStudioState.platformTransforms.ios.linkedToAll, true, 'iOS relinks');
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 120, 'iOS adopts the shared scale');
  assert.strictEqual(byId('syncIconTransformBtn').disabled, true, 'Sync disables once linked');
}

// 6. Baked exports carry each platform transform and write distinct PNGs.
{
  // A minimal foreground image stand-in: bake only needs a drawable + a canvas.
  const draws = [];
  window.__fakeCanvas = {
    width: 0, height: 0,
    getContext: () => ({
      save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {}, rect() {},
      moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arcTo() {}, arc() {}, fill() {},
      stroke() {}, clearRect() {}, fillRect() {}, setTransform() {}, setLineDash() {}, translate() {},
      drawImage: (...args) => draws.push(args.slice(1)),
      fillText() {}, strokeText() {}, createLinearGradient: () => ({ addColorStop() {} })
    }),
    toDataURL: () => 'data:image/png;base64,AAAA'
  };
  window.eval("window.__origCreateElement = document.createElement.bind(document); document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");

  moduleInstance.iconStudioState.foreground = { image: { id: 'fg', width: 1024, height: 1024 }, analysis: {} };
  // Re-assert the scenario transforms: macOS 85, iOS 65.
  moduleInstance.iconStudioState.platformTransforms.macos = { scale: 85, offsetX: 0, offsetY: 0, linkedToAll: false };
  moduleInstance.iconStudioState.platformTransforms.ios = { scale: 65, offsetX: 0, offsetY: 0, linkedToAll: false };

  const baked = moduleInstance.collectPlatformBakedIcons();

  assert.deepStrictEqual(
    Object.keys(baked).sort(),
    ['android', 'ios', 'macos', 'web', 'windows'],
    'every platform yields a baked master'
  );
  assert.strictEqual(baked.macos.filename, 'icon_macos.png', 'macOS bakes to its own filename');
  assert.strictEqual(baked.ios.filename, 'icon_ios.png', 'iOS bakes to its own filename');
  assert.notStrictEqual(baked.macos.filename, baked.ios.filename, 'the two PNGs are distinct files');
  assert.strictEqual(baked.macos.transform.scale, 85, 'the macOS PNG carries 85%');
  assert.strictEqual(baked.ios.transform.scale, 65, 'the iOS PNG carries 65%');

  // The YAML config references one path per platform.
  const config = moduleInstance.mergePlatformIconPaths({});
  assert.strictEqual(config.image_path_ios, 'assets/air_flutter_icon/icon_ios.png', 'iOS path is wired');
  assert.strictEqual(config.image_path_android, 'assets/air_flutter_icon/icon_android_fg.png', 'Android path is wired');
  assert.strictEqual(config.adaptive_icon_foreground, 'assets/air_flutter_icon/icon_android_fg.png', 'adaptive foreground is wired');
  assert.strictEqual(config.macos.image_path, 'assets/air_flutter_icon/icon_macos.png', 'macOS path is wired');
  assert.strictEqual(config.windows.image_path, 'assets/air_flutter_icon/icon_windows.png', 'Windows path is wired');
  assert.strictEqual(config.web.image_path, 'assets/air_flutter_icon/icon_web.png', 'Web path is wired');
  assert.notStrictEqual(config.image_path_ios, config.macos.image_path, 'iOS and macOS point at different PNGs');
  window.eval('document.createElement = window.__origCreateElement;');
}

// 7. A user-pinned path is never overwritten by the platform merge.
{
  // The merge re-bakes the platform icons, so the fake canvas must be back.
  window.eval("document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");
  moduleInstance.liconTouched = new Set(['image_path_ios']);
  const config = moduleInstance.mergePlatformIconPaths({ image_path_ios: 'assets/my/own.png' });
  window.eval('document.createElement = window.__origCreateElement;');
  assert.strictEqual(config.image_path_ios, 'assets/my/own.png', 'a pinned iOS path wins');
  assert.strictEqual(config.macos.image_path, 'assets/air_flutter_icon/icon_macos.png', 'unpinned platforms still merge');
  moduleInstance.liconTouched = new Set();
}

console.log('✅ Per-platform icon transform and bake tests passed!');
