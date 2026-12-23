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

// 2. The slider keeps the full 20-100 range on purpose: a square artwork's
//    corners are what the circle clips, and a crest or round mark can be much
//    larger without touching it. The limit is content-aware now, so the same
//    scale is safe for one artwork and overflowing for another.
function setBounds(left, top, right, bottom) {
  moduleInstance.iconStudioState.foreground.analysis = {
    hasTransparency: true,
    bounds: { left, top, right, bottom }
  };
}

setSource(squareIcon, 'icon.png');
setBounds(0, 0, 1, 1); // a full-square artwork: its corners are the problem
assert.strictEqual(moduleInstance.splashScaleCeiling('android12'), 100, 'android12 keeps the full slider range');
const squareOverflow = moduleInstance.splashArtworkOverflow(100, 'android12');
assert.strictEqual(squareOverflow.overflowing, true, 'a full square at 100% overflows the circle');
assert.ok(squareOverflow.safeScale < 100, `the safe scale for a full square is below 100, got ${squareOverflow.safeScale}`);

// The same scale on a round mark (opaque bounds well inside the frame) is safe,
// which is exactly why the inscribed-square cap was removed.
setBounds(0.25, 0.25, 0.75, 0.75);
assert.strictEqual(
  moduleInstance.splashArtworkOverflow(100, 'android12').overflowing,
  false,
  'a crest inside half the frame is safe at 100%, so the cap must not clamp it'
);
setBounds(0.25, 0.25, 0.75, 0.75);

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

// 4. Clamping: the slider range is the only hard bound now.
assert.strictEqual(typeof moduleInstance.splashScaleCeiling, 'function', 'a per-platform scale ceiling must exist');
assert.strictEqual(moduleInstance.splashScaleCeiling('android12'), 100, 'android12 is not capped below the slider maximum');
assert.strictEqual(moduleInstance.clampSplashScale(100, 'android12'), 100, 'clampSplashScale keeps the full range on android12');
assert.strictEqual(moduleInstance.clampSplashScale(-5, 'androidLegacy'), 20, 'scale floors at the slider minimum');
assert.strictEqual(moduleInstance.clampSplashScale(100, 'androidLegacy'), 100, 'non-circular platforms keep the full range');
assert.strictEqual(moduleInstance.clampSplashScale(140, 'android12'), 100, 'the slider maximum still clamps');

// 5. Overflow of the circular window is reported, per platform, so the UI can warn.
setBounds(0, 0, 1, 1); // full-square artwork: the case that does overflow
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(100, 'android12'), true, 'overflow must be detectable');
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(45, 'android12'), false, 'a moderate scale on a square is safe');
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(100, 'legacyIos'), false, 'non-circular platforms never overflow');
setBounds(0.25, 0.25, 0.75, 0.75);
assert.strictEqual(moduleInstance.isSplashScaleOverflowing(100, 'android12'), false, 'a crest at 100% is safe');

// 6. The UI must surface the warning and offer the one-click correction.
const warning = byId('splashScaleWarning');
const fitButton = byId('fitSplashScaleBtn');
assert.ok(warning && fitButton, 'the warning and correction control must ship');

setBounds(0, 0, 1, 1); // full square, so a high scale does overflow
moduleInstance.iconStudioState.splashScale = 45;
moduleInstance.iconStudioState.splashPlatformTransforms.android12.scale = 45;
moduleInstance.updateSplashScaleWarning();
assert.strictEqual(warning.hidden, true, 'a safe scale shows no warning');
assert.strictEqual(fitButton.hidden, true, 'a safe scale hides the correction button');

moduleInstance.iconStudioState.splashScale = 100;
moduleInstance.iconStudioState.splashPlatformTransforms.android12.scale = 100;
byId('splashScaleInput').value = '100';
moduleInstance.updateSplashScaleWarning();
assert.strictEqual(warning.hidden, false, 'an overflowing scale must warn');
assert.ok(warning.textContent.includes('Android 12'), 'the warning names the affected platform');
assert.ok(warning.textContent.includes('circle'), 'the warning explains the circular clipping');

const safeScale = moduleInstance.splashArtworkOverflow(100, 'android12').safeScale;
assert.strictEqual(fitButton.hidden, false, 'the correction button appears with the warning');
assert.ok(
  fitButton.textContent.includes(String(safeScale)),
  `the correction button offers the content-aware scale (${safeScale}%), got "${fitButton.textContent}"`
);

// The correction edits the Android 12 transform specifically, so view it from
// the Android 12 tab: that is where the slider reads that transform.
moduleInstance.iconStudioState.splashPreviewPlatform = 'android12';
moduleInstance.syncSplashTransformControls();
fitButton.click();
assert.strictEqual(moduleInstance.resolveSplashTransform('android12').scale, safeScale, 'the correction sets the safe scale');
assert.strictEqual(byId('splashScaleInput').value, String(safeScale), 'the slider follows the correction on the Android 12 tab');
assert.strictEqual(warning.hidden, true, 'the warning clears once the scale is safe');

// On the All tab the slider keeps showing All, which is not the transform the
// correction touched; the warning still clears because it reads Android 12.
moduleInstance.iconStudioState.splashPreviewPlatform = 'all';
moduleInstance.syncSplashTransformControls();
moduleInstance.updateSplashScaleWarning();
assert.strictEqual(warning.hidden, true, 'the warning stays clear on the All tab');

console.log('✅ Splash artwork fit test passed!');
