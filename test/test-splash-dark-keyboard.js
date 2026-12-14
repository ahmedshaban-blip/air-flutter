/**
 * The splash keyboard acts on the transform the preview is actually showing.
 *
 * With the preview theme set to Dark the preview reads the dark transform, so a
 * write to the light platform model lands somewhere nothing renders: every key
 * looked dead (reported from the field). This pins the routing both ways and the
 * readout that has to move with it.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 splash keyboard: keys act on the preview theme that is showing');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;
const moduleDir = path.join(__dirname, '..', 'media', 'modules', 'iconSplash');
for (const file of fs.readdirSync(moduleDir)) {
  if (file.endsWith('.js')) window.eval(fs.readFileSync(path.join(moduleDir, file), 'utf8'));
}
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));

function mixin(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = moduleClass.prototype ? proto[prop] : proto[prop];
  }
}
class FakeWebview {}
for (const name of Object.keys(window)) {
  if (name.startsWith('AirFlutterIconSplash')) mixin(FakeWebview, window[name]);
}
const panel = new FakeWebview();
panel.sendMessage = () => {};
panel.showToast = () => {};
panel.initIconSplash();

const block = doc.getElementById('splashPreviewBlock');
const readout = () => doc.getElementById('splashPreviewTransformReadout').textContent;
const press = (key, shiftKey = false) => block.dispatchEvent(new window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
const state = panel.iconStudioState;

let failures = 0;
const check = (label, fn) => {
  try { fn(); console.log(`  ✅ ${label}`); }
  catch (error) { failures += 1; console.log(`  ❌ ${label}: ${error.message}`); }
};

// --- dark preview theme ---
state.splashPreviewTheme = 'dark';
state.splashOffsetX = 0;
state.splashOffsetY = 0;
state.splashScale = 45;
state.splashDarkScale = 45;
state.splashDarkOffsetX = 0;
state.splashDarkOffsetY = 0;
state.splashDarkTouched = new Set();

check('the block exists and is focusable', () => {
  assert.ok(block, 'splashPreviewBlock is missing');
  // The pointerdown handler calls focus() on this element, so it has to carry a
  // tabindex or the keys never reach the block at all.
  assert.strictEqual(block.getAttribute('tabindex'), '0', 'splashPreviewBlock is not focusable');
});

check('ArrowRight moves the dark transform, not the light one', () => {
  press('ArrowRight');
  assert.strictEqual(state.splashDarkOffsetX, 1, `dark offsetX is ${state.splashDarkOffsetX}`);
  assert.strictEqual(state.splashOffsetX, 0, `light offsetX moved to ${state.splashOffsetX}`);
});

check('the readout follows the key', () => {
  assert.ok(/x 1%/.test(readout()), `readout is "${readout()}"`);
});

check('Shift+ArrowUp steps by 10', () => {
  press('ArrowUp', true);
  assert.strictEqual(state.splashDarkOffsetY, -10, `dark offsetY is ${state.splashDarkOffsetY}`);
  assert.strictEqual(state.splashOffsetY, 0, `light offsetY moved to ${state.splashOffsetY}`);
});

check('+ grows the dark scale', () => {
  press('+');
  assert.strictEqual(state.splashDarkScale, 46, `dark scale is ${state.splashDarkScale}`);
  assert.strictEqual(state.splashScale, 45, `light scale moved to ${state.splashScale}`);
});

check('plus and minus are mirror images even though "+" arrives with Shift', () => {
  // xdotool and a real keyboard both deliver '+' as Shift+'=' on a US layout,
  // so '+' used to inherit the 10% Shift step while '-' stepped 1%. They have to
  // be symmetric at 1% each; Shift+Arrow is the only route to 10%.
  const before = state.splashDarkScale;
  press('+', true);
  assert.strictEqual(state.splashDarkScale, before + 1, `+ with Shift stepped to ${state.splashDarkScale}, expected ${before + 1}`);
  press('-', true);
  assert.strictEqual(state.splashDarkScale, before, `Shift+'-' stepped to ${state.splashDarkScale}, expected ${before}`);
  press('-');
  assert.strictEqual(state.splashDarkScale, before - 1, `- stepped to ${state.splashDarkScale}, expected ${before - 1}`);
});

check('0 resets scale and nudge', () => {
  press('0');
  assert.strictEqual(state.splashDarkScale, 45);
  assert.strictEqual(state.splashDarkOffsetX, 0);
  assert.strictEqual(state.splashDarkOffsetY, 0);
  assert.ok(/x 0% · y 0%/.test(readout()), `readout is "${readout()}"`);
});

check('the dark block slider writes the dark transform', () => {
  const slider = doc.getElementById('splashDarkScaleInput');
  assert.ok(slider, 'splashDarkScaleInput is missing');
  slider.value = '62';
  slider.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.strictEqual(state.splashDarkScale, 62, `dark scale is ${state.splashDarkScale}`);
});

// --- light preview theme keeps working ---
check('light preview: ArrowRight moves the light transform only', () => {
  state.splashPreviewTheme = 'light';
  const darkBefore = state.splashDarkOffsetX;
  press('ArrowRight');
  assert.strictEqual(state.splashOffsetX, 1, `light offsetX is ${state.splashOffsetX}`);
  assert.strictEqual(state.splashDarkOffsetX, darkBefore, 'the dark transform moved in light preview');
  assert.ok(/x 1%/.test(readout()), `readout is "${readout()}"`);
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\n✅ splash keyboard acts on the showing transform in both preview themes');
