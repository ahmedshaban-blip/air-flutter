const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 icon/splash conversion modal returns focus to a visible control');

const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
const doc = window.document;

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
const byId = id => doc.getElementById(id);

// jsdom has no layout: give every control a fake nonzero offsetParent so the
// "visible" checks behave like a real panel instead of reading everything as
// hidden. Hidden inputs are reported by the view via the `hidden` attribute.
Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
  configurable: true,
  get() { return this.hasAttribute('hidden') ? null : doc.body; }
});

let failed = false;
const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };

// jsdom cannot move focus to a tabindex div, so assert the contract instead:
// closeIconConversion focuses the resolved visible return target.
const focusSpy = [];
const dropZone = byId('iconDropZone');
const originalFocus = dropZone.focus.bind(dropZone);
dropZone.focus = (...args) => { focusSpy.push('dropZone'); return originalFocus(...args); };

byId('iconFileInput').focus();
moduleInstance.openIconConversion('foreground', { fileName: 'logo.png', format: 'png', width: 512, height: 512 }, { width: 512, height: 512 });
check(() => assert.strictEqual(byId('iconConvertModal').hidden, false, 'modal opens'), 'modal opens');
check(
  () => assert.notStrictEqual(moduleInstance.iconStudioState.conversionReturnFocus, byId('iconFileInput'), 'hidden file input must not be the return target'),
  'return target is not the hidden input'
);
check(
  () => assert.strictEqual(moduleInstance.iconStudioState.conversionReturnFocus, dropZone, 'foreground returns focus to the drop zone'),
  'foreground return target'
);

moduleInstance.closeIconConversion();
check(() => assert.strictEqual(byId('iconConvertModal').hidden, true, 'modal closes'), 'modal closes');
check(() => assert.deepStrictEqual(focusSpy, ['dropZone'], 'focus is handed back to the visible drop zone'), 'focus restored to drop zone');
dropZone.focus = originalFocus;

// The splash role maps to its own visible uploader, falling back to the drop zone.
byId('splashFileInput').focus();
moduleInstance.openIconConversion('splash', { fileName: 'splash.png', format: 'png', width: 512, height: 512 }, { width: 512, height: 512 });
check(() => assert.strictEqual(moduleInstance.iconStudioState.conversionReturnFocus, byId('splashFileInput').closest('label') || dropZone, 'splash maps to its uploader'), 'splash return target');

if (failed) {
  console.error('\n❌ conversion modal focus-return test FAILED');
  process.exit(1);
}
console.log('✅ conversion modal focus-return test passed');
