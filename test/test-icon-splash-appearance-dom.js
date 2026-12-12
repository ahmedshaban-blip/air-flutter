const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing iOS appearance variants (Default / Dark / Tinted)...');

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

function mixin(targetClass, moduleClass) {
  const proto = moduleClass.prototype || moduleClass;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') targetClass.prototype[prop] = proto[prop];
  }
}
class FakeWebview {}
mixin(FakeWebview, window.AirFlutterIconSplashBindModule);
mixin(FakeWebview, window.AirFlutterIconSplashModule);
mixin(FakeWebview, window.AirFlutterIconSplashPreviewModule);
mixin(FakeWebview, window.AirFlutterIconSplashOptionsModule);
mixin(FakeWebview, window.AirFlutterIconSplashDarkModeModule);
mixin(FakeWebview, window.AirFlutterIconSplashSourceStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashApplyModule);
mixin(FakeWebview, window.AirFlutterIconSplashPaintModule);
mixin(FakeWebview, window.AirFlutterIconSplashStudioModule);
mixin(FakeWebview, window.AirFlutterIconSplashRecordModule);
mixin(FakeWebview, window.AirFlutterIconSplashExportModule);
mixin(FakeWebview, window.AirFlutterIconSplashGradientModule);
mixin(FakeWebview, window.AirFlutterIconSplashPreviewStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashTransformStageModule);
mixin(FakeWebview, window.AirFlutterIconSplashSourceModule);
mixin(FakeWebview, window.AirFlutterIconSplashInspectionModule);
mixin(FakeWebview, window.AirFlutterIconSplashTransformModule);

const moduleInstance = new FakeWebview();
moduleInstance.sendMessage = () => {};
moduleInstance.showToast = () => {};
moduleInstance.initIconSplash();
const byId = id => window.document.getElementById(id);

// A decoded image stand-in: drawIconForeground only reads width/height here.
const fakeSource = name => ({ fileName: `${name}.png`, displayName: name, dataUrl: `data:image/png;base64,${name}`, image: { width: 1024, height: 1024 }, analysis: { hasTransparency: true, bytes: 1 } });

let failed = false;

// 1. The appearance bar only shows when iOS is a target.
try {
  moduleInstance.handleIconStudioProjectInfo({ appName: 'android_app', hasAndroidTarget: true, hasIosTarget: false });
  assert.strictEqual(byId('iconAppearanceBar').hidden, true, 'appearance bar hides without an iOS target');
  moduleInstance.handleIconStudioProjectInfo({ appName: 'full_app', hasAndroidTarget: true, hasIosTarget: true });
  assert.strictEqual(byId('iconAppearanceBar').hidden, false, 'appearance bar shows with an iOS target');
  console.log('  ✓ appearance bar follows the iOS target');
} catch (error) {
  failed = true;
  console.error(`  ✗ appearance bar gating: ${error.message}`);
}

// 2. Dark and Tinted each own independent artwork and transform.
try {
  moduleInstance.handleIconStudioProjectInfo({ appName: 'full_app', hasAndroidTarget: true, hasIosTarget: true });
  moduleInstance.iconStudioState.foreground = fakeSource('default');
  moduleInstance.setActiveAppearance('dark');
  assert.strictEqual(moduleInstance.iconStudioState.activeAppearance, 'dark', 'Dark becomes active');
  moduleInstance.commitIconStudioSource('foreground', fakeSource('dark-art'));
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.foreground.displayName, 'dark-art', 'the upload lands in the Dark slot');
  moduleInstance.setIconTransform({ scale: 120 });
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.scale, 120, 'the Dark transform is stored on the Dark slot');

  moduleInstance.setActiveAppearance('tinted');
  assert.strictEqual(moduleInstance.iconStudioState.foreground, null, 'Tinted starts empty, independent of Dark');
  moduleInstance.commitIconStudioSource('foreground', fakeSource('tinted-art'));
  moduleInstance.setIconTransform({ scale: 80 });

  moduleInstance.setActiveAppearance('dark');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.foreground.displayName, 'dark-art', 'Dark artwork survives a round-trip');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.scale, 120, 'Dark transform is restored on switching back');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.tinted.scale, 80, 'Tinted keeps its own transform');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.tinted.foreground.displayName, 'tinted-art', 'Tinted keeps its own artwork');
  console.log('  ✓ each appearance owns independent artwork and transform');
} catch (error) {
  failed = true;
  console.error(`  ✗ appearance isolation: ${error.message}`);
}

// 3. Switching to a variant never writes into the Default appearance.
try {
  moduleInstance.setActiveAppearance('default');
  assert.strictEqual(moduleInstance.iconStudioState.foreground?.displayName, 'default', 'Default keeps its own artwork');
  console.log('  ✓ Default artwork is untouched by variant edits');
} catch (error) {
  failed = true;
  console.error(`  ✗ Default isolation: ${error.message}`);
}

// 4. Copy Default seeds an appearance as a starting point, and it stays editable.
try {
  moduleInstance.setActiveAppearance('default');
  moduleInstance.iconStudioState.foreground = fakeSource('brand');
  moduleInstance.setActiveAppearance('dark');
  moduleInstance.copyDefaultAppearanceTo('dark');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.foreground.displayName, 'brand', 'Copy Default seeds the Dark artwork');
  moduleInstance.commitIconStudioSource('foreground', fakeSource('brand-dark'));
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.foreground.displayName, 'brand-dark', 'the copied artwork stays editable');
  moduleInstance.setActiveAppearance('default');
  assert.strictEqual(moduleInstance.iconStudioState.foreground.displayName, 'brand', 'editing Dark never changes the Default source');
  console.log('  ✓ Copy Default is a starting point, not a lock');
} catch (error) {
  failed = true;
  console.error(`  ✗ copy default: ${error.message}`);
}

// 5. A variant apply is iOS-only and emits the appearance-tagged catalog.
try {
  // JSDOM has no canvas; stub the 2d context and data-URL export so the apply
  // payload logic can be exercised without pixel rendering.
  const originalCreate = window.document.createElement.bind(window.document);
  window.document.createElement = tag => {
    const element = originalCreate(tag);
    if (tag === 'canvas') {
      element.getContext = () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 1, imageSmoothingQuality: 'high',
        fillRect() {}, clearRect() {}, strokeRect() {}, drawImage() {}, beginPath() {},
        arc() {}, rect() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
        save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, setTransform() {},
        clip() {}, createLinearGradient() { return { addColorStop() {} }; }
      });
      element.toDataURL = () => 'data:image/png;base64,stub';
    }
    return element;
  };
  const sent = [];
  moduleInstance.sendMessage = (command, payload) => sent.push({ command, payload });
  moduleInstance.setActiveAppearance('dark');
  moduleInstance.updateIconApplyAvailability();
  moduleInstance.applyIconStudio();
  const apply = sent.find(entry => entry.command === 'applyIconStudio');
  assert.ok(apply, 'an apply payload is sent');
  assert.strictEqual(apply.payload.applyAndroid, false, 'a Dark apply never touches Android');
  assert.ok(Array.isArray(apply.payload.iosDarkIcons) && apply.payload.iosDarkIcons.length === 18, 'a full Dark catalog is sent');
  assert.ok(apply.payload.iosDarkIcons.every(icon => icon.appearance === 'dark'), 'every Dark slot is appearance-tagged');
  assert.ok(Array.isArray(apply.payload.iosIcons) && apply.payload.iosIcons.length === 18, 'the base catalog is still written');
  assert.ok(apply.payload.iosIcons.every(icon => icon.appearance === undefined), 'base slots stay untagged');
  assert.strictEqual(apply.payload.record.appearanceSlots.dark.scale, moduleInstance.iconStudioState.appearanceSlots.dark.scale, 'the Dark transform is persisted');
  console.log('  ✓ a variant apply is iOS-only and appearance-tagged');
} catch (error) {
  failed = true;
  console.error(`  ✗ variant apply: ${error.message}`);
}

// 6. Reset clears an appearance back to an empty, usable slot.
try {
  moduleInstance.setActiveAppearance('tinted');
  moduleInstance.resetActiveAppearance();
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.tinted.foreground, null, 'reset clears the artwork');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.tinted.scale, 100, 'reset restores the default scale');
  assert.strictEqual(moduleInstance.iconStudioState.appearanceSlots.dark.foreground.displayName, 'brand-dark', 'resetting Tinted leaves Dark alone');
  console.log('  ✓ reset clears only the active appearance');
} catch (error) {
  failed = true;
  console.error(`  ✗ reset appearance: ${error.message}`);
}

// 7. Package mode: appearance artwork flows into the flutter_launcher_icons config.
try {
  const originalCreate = window.document.createElement.bind(window.document);
  window.document.createElement = tag => {
    const element = originalCreate(tag);
    if (tag === 'canvas') {
      element.getContext = () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 1, imageSmoothingQuality: 'high',
        fillRect() {}, clearRect() {}, strokeRect() {}, drawImage() {}, beginPath() {},
        arc() {}, rect() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
        save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, setTransform() {},
        clip() {}, createLinearGradient() { return { addColorStop() {} }; }
      });
      element.toDataURL = () => 'data:image/png;base64,stub';
    }
    return element;
  };
  // A fresh instance: the previous test's async apply leaves `applying` set.
  const pkg = new FakeWebview();
  pkg.showToast = () => {};
  const sent = [];
  pkg.sendMessage = (command, payload) => sent.push({ command, payload });
  pkg.initIconSplash();
  pkg.handleIconStudioProjectInfo({ appName: 'full_app', hasAndroidTarget: true, hasIosTarget: true });
  pkg.setActiveAppearance('default');
  pkg.commitIconStudioSource('foreground', fakeSource('default'));
  pkg.setActiveAppearance('dark');
  pkg.commitIconStudioSource('foreground', fakeSource('dark-art'));
  pkg.setActiveAppearance('tinted');
  pkg.commitIconStudioSource('foreground', fakeSource('tinted-art'));
  pkg.setActiveAppearance('default');
  window.document.querySelector('input[name="iconDeploymentMode"][value="packages"]').checked = true;
  pkg.applyIconStudio();
  const apply = sent.find(entry => entry.command === 'applyIconStudio');
  assert.ok(apply, 'a package apply payload is sent');
  const config = apply.payload.launcherIconsConfig;
  assert.strictEqual(config.image_path_ios_dark_transparent, 'assets/air_flutter_icon/icon_ios_dark.png', 'the dark config path is set');
  assert.strictEqual(config.image_path_ios_tinted_grayscale, 'assets/air_flutter_icon/icon_ios_tinted.png', 'the tinted config path is set');
  assert.ok(apply.payload.platformBakedIcons.ios_dark, 'a dark master is baked');
  assert.ok(apply.payload.platformBakedIcons.ios_tinted, 'a tinted master is baked');
  console.log('  ✓ appearance artwork reaches the package config');
} catch (error) {
  failed = true;
  console.error(`  ✗ appearance config paths: ${error.message}`);
}

// 8. Backward compatibility: a record with no appearance data opens clean.
try {
  const fresh = new FakeWebview();
  fresh.sendMessage = () => {};
  fresh.initIconSplash();
  fresh.handleIconStudioProjectInfo({ appName: 'legacy_app', hasAndroidTarget: true, hasIosTarget: true });
  assert.doesNotThrow(() => fresh.hydrateIconFromRecord({
    foregroundDataUrl: 'data:image/png;base64,legacy',
    backgroundMode: 'color',
    backgroundColorHex: '#FFFFFF'
  }), 'a legacy record hydrates without appearance fields');
  assert.strictEqual(fresh.iconStudioState.activeAppearance, 'default', 'a legacy record opens on Default');
  assert.strictEqual(fresh.iconStudioState.appearanceSlots.dark.foreground, null, 'no Dark slot is invented');
  console.log('  ✓ records without appearance data stay backward compatible');
} catch (error) {
  failed = true;
  console.error(`  ✗ backward compatibility: ${error.message}`);
}

if (failed) {
  console.error('❌ appearance variants test failed');
  process.exit(1);
}
console.log('✅ appearance variants test passed');
