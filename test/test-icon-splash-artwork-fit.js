const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing splash artwork fit inside its window...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));

function mixinModule(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixinModule(FakeWebview, window.AirFlutterIconSplashModule);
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

// 2. Android 12 renders the splash inside a circle, so the artwork must also
//    fit the inscribed square of that circle at the safe ceiling.
setSource(squareIcon, 'icon.png');
const ceiling = moduleInstance.splashScaleCeiling('android12');
moduleInstance.iconStudioState.splashScale = ceiling;
const atCeiling = measureAsset(1024, squareIcon);
assert.ok(
  Math.max(atCeiling.width, atCeiling.height) <= 1024 * Math.SQRT1_2 + 1,
  `android12: artwork at the ${ceiling}% ceiling must fit the circle's inscribed square (drawn ${atCeiling.width.toFixed(1)}px of a ${(1024 * Math.SQRT1_2).toFixed(1)}px limit)`
);

// 3. A wide logo must keep its aspect ratio instead of being squashed.
setSource(wideLogo, 'wide.png');
moduleInstance.iconStudioState.splashScale = 45;
const wideDraw = measureAsset(1024, wideLogo);
assert.ok(
  Math.abs(wideDraw.width - wideDraw.height) > 1,
  'a non-square logo must keep its aspect ratio instead of being squashed into a square'
);
assert.ok(wideDraw.width > wideDraw.height, 'a wide logo must stay wider than it is tall');
const wideRatio = wideDraw.width / wideDraw.height;
assert.ok(
  Math.abs(wideRatio - 1600 / 600) < 0.02,
  `a wide logo must keep its 1600:600 ratio, got ${wideRatio.toFixed(3)}`
);
assert.ok(
  wideDraw.width <= 1024 * 0.45 + 1,
  'a wide logo must fit its scale box without overflowing'
);

// 4. A safe ceiling per platform must exist and be enforced.
assert.strictEqual(typeof moduleInstance.splashScaleCeiling, 'function', 'a per-platform scale ceiling must exist');
assert.ok(ceiling > 0 && ceiling <= 100, `android12 ceiling must be a usable percentage, got ${ceiling}`);
assert.ok(
  moduleInstance.clampSplashScale(100, 'android12') <= ceiling,
  'clampSplashScale must never exceed the android12 ceiling'
);
assert.strictEqual(moduleInstance.clampSplashScale(-5, 'androidLegacy'), 20, 'scale floors at the slider minimum');
assert.strictEqual(moduleInstance.clampSplashScale(100, 'androidLegacy'), 100, 'non-circular platforms keep the full range');

// 5. Overflow of the circular window must be reported so the UI can warn.
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(ceiling + 5), true, 'overflow must be detectable');
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(ceiling), false, 'the ceiling itself is safe');

// 6. The UI must surface the warning and offer the one-click correction.
setSource(squareIcon, 'icon.png');
const warning = byId('splashScaleWarning');
const fitButton = byId('fitSplashScaleBtn');
assert.ok(warning && fitButton, 'the warning and correction control must ship');

moduleInstance.iconStudioState.splashScale = 45;
moduleInstance.updateSplashScaleWarning();
assert.strictEqual(warning.hidden, true, 'a safe scale shows no warning');
assert.strictEqual(fitButton.hidden, true, 'a safe scale hides the correction button');

moduleInstance.iconStudioState.splashScale = 100;
byId('splashScaleInput').value = '100';
moduleInstance.updateSplashScaleWarning();
assert.strictEqual(warning.hidden, false, 'an overflowing scale must warn');
assert.ok(warning.textContent.includes('Android 12'), 'the warning names the affected platform');
assert.ok(warning.textContent.includes('circle'), 'the warning explains the circular clipping');
assert.strictEqual(fitButton.hidden, false, 'the correction button appears with the warning');

fitButton.click();
assert.strictEqual(moduleInstance.iconStudioState.splashScale, ceiling, 'the correction sets the safe scale');
assert.strictEqual(byId('splashScaleInput').value, String(ceiling), 'the slider follows the correction');
assert.strictEqual(warning.hidden, true, 'the warning clears once the scale is safe');

console.log('✅ Splash artwork fit test passed!');
