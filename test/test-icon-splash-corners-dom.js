const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing splash foreground corner controls...');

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
const sentMessages = [];
moduleInstance.sendMessage = (command, payload) => sentMessages.push({ command, payload });
moduleInstance.initIconSplash();

const byId = id => window.document.getElementById(id);
const mode = value => window.document.querySelector(`input[name="splashCornerMode"][value="${value}"]`);

function assertCornerPercentages(actual, expected, label) {
  assert.deepStrictEqual(
    ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map(key => [key, actual[key]]),
    ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map(key => [key, expected[key]]),
    label
  );
}

assert.strictEqual(window.document.querySelectorAll('input[name="splashCornerMode"]').length, 3, 'three corner modes should ship');
assert.strictEqual(mode('original').checked, true, 'original artwork is the safe default');
assert.strictEqual(byId('splashUniformCornerControls').hidden, true);
assert.strictEqual(byId('splashCustomCornerControls').hidden, true);

mode('uniform').checked = true;
mode('uniform').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(byId('splashUniformCornerControls').hidden, false, 'uniform radius control reveals');
assert.strictEqual(byId('splashCustomCornerControls').hidden, true);

byId('splashUniformRadiusInput').value = '24';
byId('splashUniformRadiusInput').dispatchEvent(new window.Event('input', { bubbles: true }));
assert.strictEqual(moduleInstance.iconStudioState.splashUniformRadius, 24);
assertCornerPercentages(
  moduleInstance.getSplashCornerPercentages(),
  { topLeft: 24, topRight: 24, bottomRight: 24, bottomLeft: 24 },
  'uniform mode applies one radius to every corner'
);

mode('custom').checked = true;
mode('custom').dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(byId('splashUniformCornerControls').hidden, true);
assert.strictEqual(byId('splashCustomCornerControls').hidden, false, 'per-corner controls reveal');

const custom = {
  splashCornerTopLeftInput: ['topLeft', '5'],
  splashCornerTopRightInput: ['topRight', '12'],
  splashCornerBottomRightInput: ['bottomRight', '30'],
  splashCornerBottomLeftInput: ['bottomLeft', '50']
};
for (const [id, [key, value]] of Object.entries(custom)) {
  byId(id).value = value;
  byId(id).dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.strictEqual(moduleInstance.iconStudioState.splashCornerRadii[key], Number(value));
}
assertCornerPercentages(
  moduleInstance.getSplashCornerPercentages(),
  { topLeft: 5, topRight: 12, bottomRight: 30, bottomLeft: 50 },
  'custom mode keeps every corner independent'
);
assert.strictEqual(moduleInstance.clampSplashCornerRadius(-4), 0);
assert.strictEqual(moduleInstance.clampSplashCornerRadius(99), 50);

const calls = [];
const context = new Proxy({}, {
  get: (_, name) => (...args) => calls.push([name, ...args])
});
moduleInstance.clipSplashArtwork(context, 10, 20, 200);
assert.ok(calls.some(call => call[0] === 'moveTo'), 'rounded path should start at a corner-aware position');
assert.strictEqual(calls.filter(call => call[0] === 'quadraticCurveTo').length, 4, 'all four corners should be traced independently');
assert.ok(calls.some(call => call[0] === 'clip'), 'rounded path should clip the exported artwork');

moduleInstance.iconStudioState.foreground = { image: {}, displayName: 'foreground.png' };
moduleInstance.createSplashAssetCanvas = () => ({ toDataURL: () => 'data:image/png;base64,rounded' });
moduleInstance.applySplashStudio();
const applyMessage = sentMessages.findLast(message => message.command === 'applySplashStudio');
assert.ok(applyMessage, 'splash apply message should be sent');
assertCornerPercentages(
  applyMessage.payload.record.splashCornerRadii,
  { topLeft: 5, topRight: 12, bottomRight: 30, bottomLeft: 50 },
  'the apply payload carries every independent corner'
);
assert.strictEqual(applyMessage.payload.record.splashCornerMode, 'custom');

// A dedicated splash foreground must be selectable and stay independent of the app icon.
const useAppIcon = byId('useAppIconForSplashCheckbox');
const uploadRow = byId('splashUploadRow');
const sourceHint = byId('splashSourceHint');
assert.ok(useAppIcon && uploadRow && sourceHint, 'splash source controls should ship');
assert.strictEqual(useAppIcon.checked, true, 'reusing the app icon stays the default');
assert.strictEqual(uploadRow.hidden, true, 'the dedicated artwork row starts hidden');
assert.ok(sourceHint.textContent.includes('independent'), 'the hint explains the opt-out');

const appIcon = {
  image: { id: 'app-icon' },
  displayName: 'app-icon.png',
  analysis: { hasTransparency: true, bounds: { left: 0.25, top: 0.25, right: 0.75, bottom: 0.75 } }
};
const dedicatedSplash = {
  image: { id: 'splash-art' },
  displayName: 'splash-art.png',
  dataUrl: 'data:image/png;base64,splash-art',
  analysis: { hasTransparency: true, bounds: { left: 0.25, top: 0.25, right: 0.75, bottom: 0.75 } }
};
moduleInstance.iconStudioState.foreground = appIcon;

useAppIcon.checked = false;
useAppIcon.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(moduleInstance.iconStudioState.splashUseAppIcon, false);
assert.strictEqual(uploadRow.hidden, false, 'opting out reveals the dedicated artwork row');
assert.ok(sourceHint.textContent.includes('independent'));

moduleInstance.iconStudioState.splash = dedicatedSplash;
assert.strictEqual(moduleInstance.getSplashSource(), dedicatedSplash, 'the splash uses its own artwork');
assert.strictEqual(moduleInstance.getSplashSource().image.id, 'splash-art', 'the app icon is not reused');
assert.strictEqual(moduleInstance.iconStudioState.foreground, appIcon, 'the app icon foreground is untouched');

// The host answers with iconSplashApplied, which clears the in-flight flag; emulate that here.
moduleInstance.iconStudioState.splashApplying = false;
moduleInstance.applySplashStudio();
const dedicatedMessage = sentMessages.findLast(message => message.command === 'applySplashStudio');
assert.strictEqual(dedicatedMessage.payload.record.useAppIcon, false);
assert.strictEqual(
  dedicatedMessage.payload.record.artworkBase64,
  dedicatedSplash.dataUrl,
  'the dedicated artwork ships with the apply payload so it can be re-edited'
);

useAppIcon.checked = true;
useAppIcon.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(moduleInstance.getSplashSource(), appIcon, 're-checking reuses the app icon again');
assert.strictEqual(uploadRow.hidden, true, 'the dedicated row hides again');

moduleInstance.hydrateSplashFromRecord({ useAppIcon: false, splashScale: 45 });
assert.strictEqual(useAppIcon.checked, false, 'a saved dedicated-artwork choice reopens the row');
assert.strictEqual(uploadRow.hidden, false, 'hydrating a dedicated record reveals the row');

// Non-square artwork must keep its aspect ratio instead of being stretched into a
// square (which cropped and distorted the exported splash image).
{
  // An earlier assertion replaced createSplashAssetCanvas to avoid canvas work;
  // restore the real renderer from the module prototype for this check.
  moduleInstance.createSplashAssetCanvas = window.AirFlutterIconSplashTransformStageModule.prototype.createSplashAssetCanvas;
  const box = moduleInstance.fitSplashArtworkBox({ naturalWidth: 1600, naturalHeight: 900 }, 512);
  assert.strictEqual(Math.round(box.width), 512, 'the long edge fills the box');
  assert.strictEqual(Math.round(box.height), 288, 'the short edge follows the source aspect (16:9)');
  assert.notStrictEqual(box.width, box.height, 'a 16:9 source must not become a square');

  const tall = moduleInstance.fitSplashArtworkBox({ naturalWidth: 600, naturalHeight: 1200 }, 400);
  assert.strictEqual(Math.round(tall.height), 400, 'a tall source fills the box on height');
  assert.strictEqual(Math.round(tall.width), 200, 'the width follows the aspect ratio');

  const square = moduleInstance.fitSplashArtworkBox({ naturalWidth: 1024, naturalHeight: 1024 }, 512);
  assert.strictEqual(square.width, 512, 'a square source is unchanged');
  assert.strictEqual(square.height, 512, 'a square source is unchanged');

  // The exported canvas must draw with the aspect-correct box, not a square.
  const drawCalls = [];
  window.__fakeCanvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {},
      moveTo() {}, lineTo() {}, quadraticCurveTo() {},
      drawImage: (...args) => drawCalls.push(args.slice(1))
    })
  };
  // The module lives in the window realm, so patch its own createElement.
  window.eval("window.__origCreateElement = document.createElement.bind(document); document.createElement = (tag) => tag === 'canvas' ? window.__fakeCanvas : window.__origCreateElement(tag);");
  moduleInstance.iconStudioState.splashUseAppIcon = false;
  moduleInstance.iconStudioState.splash = { image: { naturalWidth: 1600, naturalHeight: 900 } };
  moduleInstance.iconStudioState.splashScale = 100;
  moduleInstance.createSplashAssetCanvas(1024);
  window.eval('document.createElement = window.__origCreateElement;');
  assert.strictEqual(drawCalls.length, 1, 'exactly one artwork draw should occur');
  const [, , drawnWidth, drawnHeight] = drawCalls[0];
  assert.strictEqual(Math.round(drawnWidth), 1024, 'the exported width fills the canvas');
  assert.strictEqual(Math.round(drawnHeight), 576, 'the exported height keeps the 16:9 aspect');
  assert.notStrictEqual(drawnWidth, drawnHeight, 'the artwork must not be squashed into a square');
}

console.log('✅ Splash foreground corner controls test passed!');
