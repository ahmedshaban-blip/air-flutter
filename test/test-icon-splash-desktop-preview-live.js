const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Desktop splash preview repaints on every input, for every desktop target...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;

// jsdom has no 2d context, so record every draw call instead of painting. A
// recorded call is the proof that the canvas was repainted at all.
const drawCalls = [];
const record = name => (...args) => {
  drawCalls.push({ name, args: args.map(arg => (typeof arg === 'number' ? Math.round(arg * 100) / 100 : String(arg))) });
};
const fakeContext = () => new Proxy({}, {
  get(target, prop) {
    if (prop in target) return target[prop];
    if (prop === 'canvas') return null;
    if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
    if (prop === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (prop === 'measureText') return text => ({ width: String(text).length * 6 });
    if (prop === 'createPattern') return () => null;
    if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
    return record(String(prop));
  },
  set(target, prop, value) {
    target[prop] = value;
    return true;
  }
});
window.HTMLCanvasElement.prototype.getContext = function getContext() {
  return fakeContext();
};
// The module skips canvas painting when it sees a jsdom user agent. This test
// wants the production paint path, so present a normal browser identity.
Object.defineProperty(window.navigator, 'userAgent', {
  value: 'Mozilla/5.0 (Desktop Splash Preview Test)',
  configurable: true
});

window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));
function mixinModule(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixinModule(FakeWebview, window.AirFlutterIconSplashModule);
const panel = new FakeWebview();
panel.sendMessage = () => {};
panel.initIconSplash();

const byId = id => doc.getElementById(id);
const meta = () => byId('desktopSplashPreviewMeta')?.textContent || '';
const signature = () => JSON.stringify(drawCalls);

// The geometry the host sends with the project info, and a splash artwork.
panel.iconStudioState.desktopSplashGeometry = {
  window: { width: 1280, height: 800 },
  referenceDpi: 96,
  logoBoxRatio: 0.22,
  macosLogoFrameRatio: 0.18
};
const logo = { width: 512, height: 512 };
panel.iconStudioState.splash = { image: logo, name: 'logo.png' };
panel.iconStudioState.splashPlatformArtwork = {};

/**
 * Acts on one control exactly as a user would (set the value, dispatch the one
 * event that control fires) and asserts the desktop canvas was repainted by that
 * alone. Nothing else is called or dispatched in between.
 */
function drive(label, act, options = {}) {
  drawCalls.length = 0;
  const metaBefore = meta();
  act();
  const painted = drawCalls.length > 0;
  const paintedSomething = drawCalls.some(call => ['fillRect', 'drawImage', 'fillText', 'strokeRect'].includes(call.name));
  assert.ok(painted && paintedSomething, `${label}: the desktop preview must repaint on the input itself`);
  const metaAfter = meta();
  if (options.expectMeta) {
    assert.notStrictEqual(metaAfter, metaBefore, `${label}: the printed geometry line must change too`);
  }
  return { metaBefore, metaAfter, calls: [...drawCalls] };
}

const setRange = (id, value) => {
  const input = byId(id);
  input.value = String(value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const setRadio = (name, value) => {
  const radio = doc.querySelector(`input[name="${name}"][value="${value}"]`);
  radio.checked = true;
  radio.dispatchEvent(new window.Event('change', { bubbles: true }));
};

// The user is on the Windows tab of the desktop section, so the sliders edit the
// Windows target. (Each desktop target keeps its own scale.)
setRadio('splashPreviewPlatform', 'windows');

// --- Scale ------------------------------------------------------------------
const scaled = drive('scale', () => setRange('splashScaleInput', 70), { expectMeta: true });
assert.ok(scaled.metaAfter.includes('70%'), `scale: the geometry line reports the new scale (${scaled.metaAfter})`);
assert.ok(scaled.metaAfter.includes('Windows'), 'scale: the geometry line names the Windows target');

const scaledDown = drive('scale back', () => setRange('splashScaleInput', 35), { expectMeta: true });
assert.ok(scaledDown.metaAfter.includes('35%'), 'scale: the line follows the slider down again');

// --- Corner radius ----------------------------------------------------------
// Corner radius shapes the baked asset; the desktop window preview shows the
// window and the logo, so the frame is intentionally the same. What matters is
// that the input repaints by itself instead of waiting for another event.
drive('uniform corner radius', () => setRange('splashUniformRadiusInput', 32));
const perCorner = drive('per-corner radius', () => {
  const input = byId('splashCornerTopLeftInput');
  input.value = '42';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
});
assert.ok(perCorner.calls.length > 0, 'per-corner radius repaints');

// --- Target switch: Windows -> macOS -> Linux -> Windows --------------------
for (const [value, label] of [['macos', 'macOS'], ['linux', 'Linux'], ['windows', 'Windows']]) {
  const switched = drive(`target ${label}`, () => setRadio('splashPreviewPlatform', value), { expectMeta: true });
  assert.ok(switched.metaAfter.startsWith(label), `target ${label}: the geometry line switches to ${label} (${switched.metaAfter})`);
}

// --- Artwork: upload / from project land on the same repaint path ----------
// A platform's own artwork draws that image; clearing it (Use All artwork) goes
// back to the shared one. Either way the canvas must repaint on the input.
panel.iconStudioState.splashPreviewPlatform = 'windows';
panel.iconStudioState.splashPlatformArtwork = {
  windows: { image: { width: 256, height: 256 }, name: 'windows-mark.png', dataUrl: 'data:image/png;base64,AA' }
};

// Use All artwork: the panel's clear button.
const cleared = drive('Use All artwork', () => byId('splashPlatformArtworkClear').click());
assert.ok(cleared.calls.length > 0, 'Use All artwork repaints without any other interaction');
assert.ok(!panel.hasSplashPlatformArtwork('windows'), 'Use All artwork drops the Windows override');

// From project: the picker decodes a project image and applies it.
panel.iconStudioState.projectImages = [{ path: 'assets/win.png', dataUrl: 'data:image/png;base64,AA' }];
panel.decodeIconImage = async () => ({ width: 128, height: 128 });
const select = byId('splashPlatformArtworkSelect');
select.innerHTML = '<option value="assets/win.png">assets/win.png</option>';
select.value = 'assets/win.png';
drawCalls.length = 0;
select.dispatchEvent(new window.Event('change', { bubbles: true }));
setImmediate(() => {
  assert.ok(drawCalls.length > 0, 'from project: picking a project image repaints the preview');
  assert.ok(panel.hasSplashPlatformArtwork('windows'), 'from project: the Windows target takes the picked image');

  // --- The hook itself: one call repaints every desktop target --------------
  // The active target is Windows at this point, so start with the others.
  for (const target of ['macos', 'linux', 'windows']) {
    panel.iconStudioState.splashPreviewPlatform = target;
    drawCalls.length = 0;
    const before = meta();
    panel.redrawSplashPreviews();
    assert.ok(drawCalls.length > 0, `redrawSplashPreviews repaints the desktop preview for ${target}`);
    assert.notStrictEqual(meta(), before, `redrawSplashPreviews updates the geometry line for ${target}`);
  }

  console.log('🎉 every desktop splash input repaints the preview and its geometry line by itself');
});
