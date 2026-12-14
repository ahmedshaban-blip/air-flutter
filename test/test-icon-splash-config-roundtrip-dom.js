/**
 * Every control on the Icon & Splash page whose value belongs in
 * flutter_native_splash.yaml, driven through the real panel code and the real
 * config writer, then read back out of the written pubspec.
 *
 * The field list comes from the rendered page itself, so a control added later
 * without a working path to the config fails this test instead of shipping.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const yaml = require('js-yaml');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 icon/splash: every panel control reaches the generated config');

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
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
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

const byId = id => doc.getElementById(id);
const fire = (element, type) => element.dispatchEvent(new window.Event(type, { bubbles: true }));
const optionsPanel = byId('splashOptionsPanel');
const darkBlock = byId('splashDarkControls');
const fields = [
  ...optionsPanel.querySelectorAll('[data-splash-key]'),
  ...darkBlock.querySelectorAll('[data-splash-key]')
];

function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-splash-roundtrip-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: demo\nversion: 1.0.0+1\n', 'utf8');
  return root;
}
function fakePng() {
  const png = Buffer.alloc(32);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(1024, 16);
  png.writeUInt32BE(1024, 20);
  return `data:image/png;base64,${png.toString('base64')}`;
}
const readSplashBlock = root => yaml.load(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8')).flutter_native_splash;
const at = (object, dotted) => dotted.split('.').reduce((value, part) => (value == null ? undefined : value[part]), object);

let failed = false;

// 1. A distinctive value in every field on the page lands at its own key.
try {
  const expected = {};
  fields.forEach((field, index) => {
    const key = field.dataset.splashKey;
    const kind = field.dataset.splashKind;
    if (kind === 'bool') {
      field.checked = true;
      fire(field, 'change');
      expected[key] = true;
      return;
    }
    if (kind === 'color') {
      const hex = `#${(0x100000 + index * 0x1111).toString(16).slice(-6).toUpperCase()}`;
      if (field.type === 'color') {
        field.value = hex;
        fire(field, 'input');
      }
      const text = field.closest('.is-color-row')?.querySelector(`[data-splash-for="${key}"]`);
      if (text) {
        text.value = hex;
        fire(text, 'input');
      }
      expected[key] = hex;
      return;
    }
    if (field.tagName === 'SELECT') {
      const values = [...field.options].map(option => option.value).filter(Boolean);
      const pick = values[values.length - 1];
      field.value = pick;
      fire(field, 'change');
      expected[key] = pick;
      return;
    }
    if (kind === 'number') {
      field.value = '27';
      fire(field, 'input');
      expected[key] = 27;
      return;
    }
    if (kind === 'list') {
      field.value = 'one.plist\ntwo.plist';
      fire(field, 'input');
      expected[key] = ['one.plist', 'two.plist'];
      return;
    }
    field.value = `distinct-${key.replace(/\./g, '-')}`;
    fire(field, 'input');
    expected[key] = field.value;
  });
  // The dark background colour is chosen through the dark block's picker; the
  // text field next to it is the value that reaches the config.
  const darkPicker = byId('splashBgColorDarkInput');
  darkPicker.value = '#654321';
  fire(darkPicker, 'input');
  expected.color_dark = '#654321';
  const lightPicker = byId('splashBgColorInput');
  lightPicker.value = '#112233';
  fire(lightPicker, 'input');

  const collected = panel.collectSplashConfig();
  const root = makeProject();
  const result = new IconSplashStudioService().prepareSplashStudio({
    projectRoot: root,
    imageBase64: fakePng(),
    backgroundColorHex: panel.iconStudioState.splashBackgroundColor,
    fullscreen: true,
    config: collected,
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, true, result.message);
  const splash = readSplashBlock(root);
  const dropped = [];
  const changed = [];
  for (const [key, want] of Object.entries(expected)) {
    const got = at(splash, key);
    if (got === undefined) dropped.push(key);
    else if (JSON.stringify(got) !== JSON.stringify(want)) changed.push(`${key}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  assert.deepStrictEqual(dropped, [], `fields silently dropped: ${dropped.join(', ')}`);
  assert.deepStrictEqual(changed, [], `fields written with another value: ${changed.join('; ')}`);
  assert.strictEqual(splash.color, '#112233', 'the studio light background colour is written');
  console.log(`  ✓ all ${Object.keys(expected).length} controls reach the config with their own value`);
} catch (error) {
  failed = true;
  console.error(`  ✗ every control reaches the config: ${error.message}`);
}

// 2. A chosen dark background colour reaches the dark keys, including Android 12+.
try {
  const root = makeProject();
  const result = new IconSplashStudioService().prepareSplashStudio({
    projectRoot: root,
    imageBase64: fakePng(),
    backgroundColorHex: '#FFFFFF',
    fullscreen: true,
    config: { android: true, ios: true, color_dark: '#0B0F1A' },
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, true, result.message);
  const splash = readSplashBlock(root);
  assert.strictEqual(splash.color_dark, '#0B0F1A', 'color_dark is written');
  assert.strictEqual(splash.android_12.color_dark, '#0B0F1A', 'android_12.color_dark follows the chosen dark colour');
  assert.strictEqual(splash.android_12.icon_background_color_dark, '#0B0F1A', 'android_12.icon_background_color_dark follows it too');
  console.log('  ✓ the dark background colour reaches color_dark and the Android 12+ dark keys');
} catch (error) {
  failed = true;
  console.error(`  ✗ dark colour keys: ${error.message}`);
}

// 3. A dark background image the user typed is kept, not cleared by the studio merge.
try {
  const root = makeProject();
  const result = new IconSplashStudioService().prepareSplashStudio({
    projectRoot: root,
    imageBase64: fakePng(),
    backgroundColorHex: '#FFFFFF',
    fullscreen: true,
    config: { android: true, ios: true, background_image_dark: 'assets/dark-bg.png' },
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, true, result.message);
  const splash = readSplashBlock(root);
  assert.strictEqual(splash.background_image_dark, 'assets/dark-bg.png', 'a typed dark background image survives');
  console.log('  ✓ a typed dark background image is written');
} catch (error) {
  failed = true;
  console.error(`  ✗ dark background image: ${error.message}`);
}

// 4. A saved config restores the dark block, so the next apply keeps those values.
try {
  const saved = {
    android: true,
    ios: true,
    color: '#112233',
    color_dark: '#123456',
    image_dark: 'assets/dark.png',
    background_image_dark: 'assets/dark-bg.png',
    branding: 'assets/brand.png'
  };
  const fresh = new FakeWebview();
  fresh.sendMessage = () => {};
  fresh.showToast = () => {};
  fresh.initIconSplash();
  fresh.populateSplashOptions(saved);
  const collected = fresh.collectSplashConfig();
  assert.strictEqual(collected.branding, 'assets/brand.png', 'panel fields still restore');
  assert.strictEqual(collected.color_dark, '#123456', 'the dark background colour is restored');
  assert.strictEqual(collected.image_dark, 'assets/dark.png', 'the dark artwork path is restored');
  assert.strictEqual(collected.background_image_dark, 'assets/dark-bg.png', 'the dark background image is restored');
  assert.strictEqual(byId('splashBgColorDarkInput').value.toLowerCase(), '#123456', 'the dark colour picker shows the restored colour');
  console.log('  ✓ a saved config round-trips through the dark block');
} catch (error) {
  failed = true;
  console.error(`  ✗ dark block round-trip: ${error.message}`);
}

// 5. The splash artwork nudge is baked into the asset, per platform.
try {
  const drawn = [];
  const fakeContext = {
    save() {}, restore() {}, clip() {}, beginPath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, closePath() {}, fill() {}, fillRect() {}, clearRect() {},
    drawImage(image, x, y, width, height) { drawn.push({ x, y, width, height }); }
  };
  const realCreate = doc.createElement.bind(doc);
  doc.createElement = tag => {
    if (String(tag).toLowerCase() !== 'canvas') return realCreate(tag);
    const canvas = realCreate('canvas');
    canvas.getContext = () => fakeContext;
    canvas.toDataURL = () => 'data:image/png;base64,';
    return canvas;
  };
  const image = { naturalWidth: 1024, naturalHeight: 1024, width: 1024, height: 1024 };
  panel.iconStudioState.splashUseAppIcon = false;
  panel.iconStudioState.splash = { image, dataUrl: 'x', projectPath: null };
  const bake = (offsetX, offsetY) => {
    panel.iconStudioState.splashScale = 45;
    panel.iconStudioState.splashOffsetX = offsetX;
    panel.iconStudioState.splashOffsetY = offsetY;
    drawn.length = 0;
    panel.bakeSplashAsset(1024, 'android12');
    return drawn[0];
  };
  const centred = bake(0, 0);
  const nudged = bake(10, -10);
  assert.ok(centred && nudged, 'the artwork must be drawn into the baked asset');
  assert.ok(Math.abs((nudged.x - centred.x) - 102.4) < 0.5, `a 10% nudge moves x by 10% of the square, got ${nudged.x - centred.x}`);
  assert.ok(Math.abs((nudged.y - centred.y) + 102.4) < 0.5, `a -10% nudge moves y up by 10% of the square, got ${nudged.y - centred.y}`);
  assert.strictEqual(panel.resolveSplashTransform('all').offsetX, 10, 'the nudge resolves back out of the transform model');
  assert.strictEqual(panel.splashArtworkOverflow(70, 'android12', 0, 0).overflowing, false, '70% alone still fits the circle');
  assert.strictEqual(panel.splashArtworkOverflow(70, 'android12', 8, 0).overflowing, true, 'the same scale plus an 8% nudge does not');
  doc.createElement = realCreate;
  console.log('  \u2713 the splash nudge is baked into the asset and drives the clip warning');
} catch (error) {
  failed = true;
  console.error(`  \u2717 splash nudge: ${error.message}`);
}

if (failed) {
  console.error('\n❌ icon/splash config round-trip test FAILED');
  process.exit(1);
}
console.log('\n✅ icon/splash config round-trip test passed');
