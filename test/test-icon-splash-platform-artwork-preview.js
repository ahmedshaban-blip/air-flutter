const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing that the launcher cards draw each platform\'s own artwork...');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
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

const sharedImage = { id: 'shared-artwork', width: 1024, height: 1024 };
const windowsImage = { id: 'windows-artwork', width: 1024, height: 1024 };
const webImage = { id: 'web-artwork', width: 1024, height: 1024 };

moduleInstance.iconStudioState.foreground = { image: sharedImage, analysis: { hasTransparency: true } };
moduleInstance.iconStudioState.platformArtwork.windows = { image: windowsImage, name: 'windows-mark.png' };
moduleInstance.iconStudioState.platformArtwork.web = { image: webImage, name: 'web-mark.png' };

// Record what each card actually draws, exactly as the panel would.
const drawn = [];
const fakeContext = () => ({
  canvas: null,
  save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {}, rect() {},
  moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arcTo() {}, arc() {}, fill() {},
  stroke() {}, clearRect() {}, fillRect() {}, setTransform() {}, setLineDash() {}, translate() {},
  drawImage: (...args) => drawn.push(args[0]),
  fillText() {}, strokeText() {}, createLinearGradient: () => ({ addColorStop() {} })
});

window.HTMLCanvasElement.prototype.getContext = function getContext() {
  const context = fakeContext();
  context.canvas = this;
  return context;
};
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';

// 1. The resolver itself: a platform with its own image never falls back to All.
assert.strictEqual(moduleInstance.iconSourceFor('windows'), windowsImage, 'Windows resolves its own artwork');
assert.strictEqual(moduleInstance.iconSourceFor('web'), webImage, 'Web resolves its own artwork');
assert.strictEqual(moduleInstance.iconSourceFor('ios'), sharedImage, 'a platform without its own artwork uses All');

// 2. The card painter uses that resolver, not the shared image.
for (const [mask, expected, label] of [
  ['windows', windowsImage, 'the Windows card'],
  ['web', webImage, 'the Web card'],
  ['ios', sharedImage, 'the iOS card']
]) {
  drawn.length = 0;
  // Mirror the real card markup: the canvas lives inside a .is-launcher-card that
  // carries data-launcher-platform, which is what the painter resolves.
  const card = window.document.createElement('article');
  card.className = 'is-launcher-card';
  card.dataset.launcherPlatform = mask;
  const canvas = window.document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 240;
  canvas.dataset.iconPreview = mask;
  card.appendChild(canvas);
  window.document.body.appendChild(card);
  moduleInstance.drawIconPreview(canvas, mask, moduleInstance.iconStudioState.foreground);
  assert.ok(drawn.length > 0, `${label} drew something`);
  assert.ok(
    drawn.includes(expected),
    `${label} must draw ${expected.id}; it drew ${drawn.map(image => image && image.id).join(', ') || 'nothing'}`
  );
}

// 3. The transform still applies to whichever image the platform draws: a
// per-platform scale must reach the drawing call for that platform.
moduleInstance.iconStudioState.platformTransforms.windows = { scale: 140, offsetX: 0, offsetY: 0, linkedToAll: false };
assert.strictEqual(moduleInstance.resolveIconTransform('windows').scale, 140, 'the unlinked Windows scale is its own');
assert.strictEqual(moduleInstance.resolveIconTransform('web').scale, 110, 'a linked Web keeps its baseline');
assert.strictEqual(moduleInstance.iconSourceFor('windows'), windowsImage, 'changing the scale never changes the image');

// 4. The scope hint above the splash sliders names the target being edited.
for (const [value, expected] of [
  ['windows', 'Windows'],
  ['macos', 'macOS'],
  ['linux', 'Linux'],
  ['legacy', 'Legacy / iOS'],
  ['android12', 'Android 12+']
]) {
  moduleInstance.iconStudioState.splashPreviewPlatform = value;
  moduleInstance.syncSplashTransformControls();
  const hint = window.document.getElementById('splashTransformScopeHint')?.textContent || '';
  assert.ok(
    hint.includes(`Editing ${expected} only`),
    `the scope hint must name ${expected}; it said "${hint}"`
  );
}

console.log('✅ every launcher card draws the artwork its platform resolves, at its own transform');
