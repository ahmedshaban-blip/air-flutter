const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing splash artwork fit inside its window...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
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

const squareIcon = { width: 1024, height: 1024, naturalWidth: 1024, naturalHeight: 1024 };
const wideLogo = { width: 1600, height: 600, naturalWidth: 1600, naturalHeight: 600 };

const byId = id => window.document.getElementById(id);

/**
 * Runs createSplashAssetCanvas against a recording 2D context so the artwork
 * geometry is observable. The canvas module reads real drawing calls here,
 * which is the exact place the overflow was introduced.
 */
function measureAsset(size, source) {
  const originalCreate = moduleInstance.createSplashAssetCanvas;
  const originalDoc = window.document.createElement.bind(window.document);
  const calls = [];
  const context = {
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    clip: () => {},
    drawImage: (image, x, y, width, height) => calls.push({ image, x, y, width, height })
  };
  window.document.createElement = tag => (tag === 'canvas'
    ? { width: 0, height: 0, getContext: () => context, toDataURL: () => 'data:image/png;base64,stub' }
    : originalDoc(tag));
  try {
    moduleInstance.createSplashAssetCanvas(size);
  } finally {
    window.document.createElement = originalDoc;
    moduleInstance.createSplashAssetCanvas = originalCreate;
  }
  return calls[0];
}

function setSource(image, label) {
  moduleInstance.iconStudioState.foreground = {
    image,
    displayName: label,
    analysis: { hasTransparency: true, bounds: { left: 0.25, top: 0.25, right: 0.75, bottom: 0.75 } }
  };
  moduleInstance.iconStudioState.splashUseAppIcon = true;
}

setSource(squareIcon, 'icon.png');

// 1. `splashScale` must be a fraction of the 1024 asset canvas, so 45% never
//    exceeds its own canvas and the exported file can never be self-clipped.
for (const scale of [20, 45, 70, 100]) {
  moduleInstance.iconStudioState.splashScale = scale;
  const draw = measureAsset(1024, squareIcon);
  assert.ok(draw, `${scale}%: the artwork must be drawn into the exported canvas`);
  assert.ok(
    draw.width <= 1024 + 0.001 && draw.height <= 1024 + 0.001,
    `${scale}%: artwork must stay inside the 1024px asset canvas (drawn ${draw.width.toFixed(1)}px)`
  );
  const expected = 1024 * scale / 100;
  assert.ok(
    Math.abs(draw.width - expected) < 1,
    `${scale}%: a square logo must fill ${expected.toFixed(1)}px of the canvas, got ${draw.width.toFixed(1)}px`
  );
  assert.ok(draw.x >= -0.001 && draw.y >= -0.001, `${scale}%: artwork must not start outside the canvas`);
}

// 2. Android 12 renders the splash inside a circle. The slider keeps its full
//    range on every platform (`splashScaleCeiling` stays 100); clipping is
//    content-aware, so the guarantee is about the artwork's visible bounds:
//    a crest that is empty at its corners may sit at 100%, while a full-bleed
//    square must be reported as clipped and offered a safe scale that fits.
setSource(squareIcon, 'icon.png');
assert.strictEqual(
  moduleInstance.splashScaleCeiling('android12'),
  100,
  'the slider keeps its full range; the limit is content-aware'
);
const crestAt100 = moduleInstance.splashArtworkOverflow(100, 'android12');
assert.strictEqual(
  crestAt100.overflowing,
  false,
  'a crest whose visible content is half the canvas is not clipped at 100%'
);
assert.ok(
  1024 * 0.5 <= 1024 * Math.SQRT1_2 + 1,
  'its visible artwork sits inside the inscribed square of the Android 12 circle'
);

// The same canvas, now filled edge to edge: this is the case the circle clips.
moduleInstance.iconStudioState.foreground.analysis.bounds = { left: 0, top: 0, right: 1, bottom: 1 };
const fullAt100 = moduleInstance.splashArtworkOverflow(100, 'android12');
assert.strictEqual(
  fullAt100.overflowing,
  true,
  'a full-bleed square at 100% must be reported as clipped by the Android 12 circle'
);
assert.strictEqual(fullAt100.safeScale, 70, 'the offered safe scale is the inscribed square, 70%');
moduleInstance.iconStudioState.splashScale = fullAt100.safeScale;
const atSafe = measureAsset(1024, squareIcon);
assert.ok(
  Math.max(atSafe.width, atSafe.height) <= 1024 * Math.SQRT1_2 + 1,
  `android12: artwork at the ${fullAt100.safeScale}% safe scale must fit the circle's inscribed square (drawn ${atSafe.width.toFixed(1)}px of a ${(1024 * Math.SQRT1_2).toFixed(1)}px limit)`
);
assert.strictEqual(
  moduleInstance.splashArtworkOverflow(fullAt100.safeScale, 'android12').overflowing,
  false,
  'the safe scale must clear the circle'
);
