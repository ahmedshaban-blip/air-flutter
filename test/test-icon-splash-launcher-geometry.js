const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing launcher icon canvas geometry against the platform specs...');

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

// 1. Android adaptive: 108 dp grid, 72 dp viewport, 18 dp bleed, 1.5× zoom.
{
  const layout = moduleInstance.computeAdaptiveIconLayout(108, 'circle');
  near(layout.grid.width, 108, 'the layer grid is the full 108 dp asset');
  near(layout.viewport.width, 72, 'the visible viewport is 72 dp');
  near(layout.viewport.width / layout.grid.width, 2 / 3, 'the viewport is 66.67% of the grid');
  near(layout.viewport.x, 18, 'the 18 dp bleed centres the viewport');
  near(layout.bleed, 18, 'the bleed strips are 18 dp wide');
  near(layout.zoom, 1.5, 'the grid is drawn at 1.5× the visible viewport');
  near(layout.safeZone, 72, 'the safe-zone guide is the 72 dp viewport diameter');
  near(layout.layer.width, 108 + 36, 'the layer rect covers the grid plus the bleed on both sides');
}

// 2. Every value scales from the card size; nothing is hardcoded.
{
  const sizes = [64, 144, 224, 432, 1024];
  for (const size of sizes) {
    const layout = moduleInstance.computeAdaptiveIconLayout(size, 'squircle');
    near(layout.grid.width, size, `grid fills a ${size}px card`);
    near(layout.viewport.width, size * 72 / 108, `viewport is 72/108 of a ${size}px card`);
    near(layout.viewport.x, (size - size * 72 / 108) / 2, `viewport centres on a ${size}px card`);
    near(layout.zoom, 1.5, `zoom is always 1.5× at ${size}px`);
  }
}

// 3. The 1024 px foreground master: 72/108 × 1024 = 682.67 px safe circle.
{
  const layout = moduleInstance.computeAdaptiveIconLayout(1024, 'circle');
  near(layout.viewport.width, 1024 * 72 / 108, 'a 1024 px master keeps a 682.67 px viewport');
  near(Math.round(layout.viewport.width), 683, 'the safe circle rounds to 683 px');
}

// 4. Apple squircle radius ≈ 22.37% of the icon width, via a real continuous curve.
{
  const calls = [];
  const context = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  moduleInstance.traceSquirclePath(context, 0, 0, 1000, 1000);
  assert.ok(calls.some(call => call[0] === 'moveTo'), 'the squircle starts with a moveTo');
  assert.ok(calls.filter(call => call[0] === 'lineTo').length > 16, 'the squircle is a continuous curve, not a 4-corner box');
}

// 5. Teardrop is derived from the box, and the bottom-right corner is not rounded.
{
  const calls = [];
  const context = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  moduleInstance.traceTeardropPath(context, 10, 20, 200, 200, 0.5);
  const arcs = calls.filter(call => call[0] === 'arcTo');
  assert.ok(arcs.length >= 3, 'at least three rounded corners are traced');
  // The sharp bottom-right corner is a lineTo into it, never an arcTo whose
  // control point equals the corner.
  const sharpCorner = calls.some(call => call[0] === 'lineTo' && Math.abs(call[1] - 210) < 1e-9 && Math.abs(call[2] - 220) < 1e-9);
  assert.ok(sharpCorner, 'the bottom-right corner stays sharp');
}

// 6. macOS HIG: 824 / 1024 body inside a 100 px transparent frame.
{
  const layout = moduleInstance.computeIconPreviewLayout('macos', 1024);
  near(layout.body.width, 824, 'macOS body is 824 px');
  near(layout.body.x, 100, 'macOS body is inset 100 px');
  near(layout.body.width / 1024, 824 / 1024, 'macOS body ratio is 80.47%');
  assert.strictEqual(layout.shadow, true, 'macOS body casts a drop shadow');
}

// 7. Windows unclipped, Web maskable 80% guide, iOS full-box squircle.
{
  const win = moduleInstance.computeIconPreviewLayout('windows', 256);
  assert.strictEqual(win.mask, 'windows');
  near(win.body.width, 256, 'Windows artwork spans the full square');
  assert.strictEqual(win.safeZone, null, 'Windows never applies an OS mask/safe zone');

  const maskable = moduleInstance.computeIconPreviewLayout('web-maskable', 200);
  near(maskable.safeZone, 160, 'maskable safe zone is 80% of the card');

  const ios = moduleInstance.computeIconPreviewLayout('ios', 300);
  assert.strictEqual(ios.mask, 'ios');
  near(ios.body.width, 300, 'iOS fills the full 1024² frame');
  assert.strictEqual(ios.safeZone, null, 'iOS reports no safe-zone circle');
}

// 8. Mask labels survive the OEM → shape mapping used by the renderer.
{
  const cards = ['pixel', 'samsung', 'xiaomi', 'generic-square', 'teardrop'];
  for (const mask of cards) {
    const layout = moduleInstance.computeIconPreviewLayout(mask, 144);
    assert.ok(['circle', 'rounded-square', 'squircle', 'teardrop'].includes(layout.mask), `${mask} maps to an OEM shape`);
    near(layout.body.width, 144 * 72 / 108, `${mask} clips to the 72 dp viewport`);
  }
}

// 9. Platform filtering shows only the requested tiles and stays proportional.
{
  const grid = window.document.getElementById('iconPreviewGrid');
  const visible = () => [...window.document.querySelectorAll('.is-launcher-card')].filter(card => !card.hidden).length;
  assert.strictEqual(visible(), 12, 'all platforms shows every card by default');

  moduleInstance.applyIconPreviewPlatform('android');
  assert.strictEqual(grid.dataset.previewPlatform, 'android');
  assert.strictEqual(visible(), 6, 'the android tile shows the five OEM cards plus themed');

  moduleInstance.applyIconPreviewPlatform('macos');
  assert.strictEqual(visible(), 1, 'the macOS tile shows one card');
  assert.strictEqual(
    window.document.querySelector('.is-launcher-card[data-launcher="macos"]').hidden,
    false,
    'the macOS card is the one left visible'
  );

  moduleInstance.applyIconPreviewPlatform('all');
  assert.strictEqual(visible(), 12, 'switching back restores every card');
}

// 10. Regression: the preview size must never be read back from the mutated
// `width` attribute, or a zoom frame feeds the DPR backing store into the next
// layout and the crop-inspection artwork vanishes.
{
  // A fake canvas whose `width` attribute mirrors whatever we write, exactly
  // like the real DOM. `resolveIconPreviewSize` must stay stable across paints.
  const fake = {
    dataset: { iconPreviewDeclaredSize: '320' },
    _w: 320,
    get width() { return this._w; },
    set width(v) { this._w = v; },
    _h: 320,
    get height() { return this._h; },
    set height(v) { this._h = v; },
    getAttribute: name => (name === 'width' ? String(fake._w) : null),
    getBoundingClientRect: () => ({ width: 0 })
  };
  const sizes = [];
  for (let frame = 0; frame < 5; frame += 1) {
    sizes.push(moduleInstance.resolveIconPreviewSize(fake));
    // Emulate drawIconPreview writing the DPR backing store back to the canvas.
    fake.width = Math.round(moduleInstance.resolveIconPreviewSize(fake) * 2);
  }
  assert.deepStrictEqual(sizes, [320, 320, 320, 320, 320], 'preview size stays stable across paints');

  // The live layout box always wins over the declared fallback.
  const live = { dataset: { iconPreviewDeclaredSize: '320' }, getBoundingClientRect: () => ({ width: 144 }) };
  assert.strictEqual(moduleInstance.resolveIconPreviewSize(live), 144, 'the live CSS box is authoritative');

  // Without any declared size it still returns a usable default.
  const bare = { dataset: {}, getBoundingClientRect: () => ({ width: 0 }) };
  assert.strictEqual(moduleInstance.resolveIconPreviewSize(bare), 144, 'a bare canvas falls back to 144');
}

console.log('✅ Launcher icon canvas geometry tests passed!');
