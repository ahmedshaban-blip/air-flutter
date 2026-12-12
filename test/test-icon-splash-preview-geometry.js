const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');

console.log('🧪 Testing the splash preview geometry against the native specs...');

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

const byId = id => window.document.getElementById(id);
const near = (actual, expected, label, tolerance = 0.01) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, got ${actual}`
  );
};

// 1. Reference viewport: 360 × 780 dp at fullscreen false reserves 24 dp / 48 dp.
{
  const layout = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'android12',
    fullscreen: false
  });
  near(layout.scale, 1, 'scale is canvasWidth / 360');
  near(layout.bars.top, 24, 'status bar is 24 dp');
  near(layout.bars.bottom, 48, 'navigation bar is 48 dp');
  near(layout.content.height, 708, 'splash content sits between the bars');
  near(layout.center.y, 378, 'artwork centres in the content region');
  near(layout.center.x, 180, 'artwork centres horizontally');

  // Case A — no icon background: 288 dp asset, 192 dp visible circle.
  near(layout.artwork.width, 288, 'android 12 asset is 288 dp');
  near(layout.artwork.height, 288, 'android 12 asset is square');
  near(layout.artwork.x, 36, 'asset box is centred (360 - 288) / 2');
  near(layout.artwork.y, 234, 'asset box is centred vertically');
  assert.strictEqual(layout.iconBackgroundCircle, null, 'no icon-background circle without a colour');
  near(layout.clipCircle.radius, 96, 'visible clip diameter is 192 dp');
  near(layout.safeZoneCircle.radius, 96, 'safe-zone guide follows the visible clip');
  near(layout.artwork.width / 360, 0.8, 'asset box spans 80% of the width');
  near(layout.clipCircle.radius * 2 / 360, 0.5333, 'clip spans 53.33% of the width', 0.001);
}

// 2. Case B — with icon_background_color: 240 dp asset, 160 dp circle.
{
  const layout = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'android12',
    fullscreen: true,
    iconBackgroundColor: '#112233'
  });
  near(layout.artwork.width, 240, 'icon-background asset is 240 dp (66.67%)');
  near(layout.clipCircle.radius, 80, 'icon-background clip is 160 dp');
  near(layout.iconBackgroundCircle.radius, 80, 'icon background fills the visible circle');
  near(layout.bars.top, 0, 'fullscreen removes the status bar');
  near(layout.bars.bottom, 0, 'fullscreen removes the navigation bar');
  near(layout.center.y, 390, 'fullscreen centres on the whole viewport');
}

// 3. Legacy / iOS: 4× (xxxhdpi) density, no clipping.
{
  const square = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'androidLegacy',
    fullscreen: true,
    artwork: { naturalWidth: 1024, naturalHeight: 1024 }
  });
  near(square.artwork.width, 256, 'a 1024 px asset renders at 256 dp');
  near(square.artwork.height, 256, 'a 1024 px asset renders at 256 dp');
  near(square.artwork.width / 360, 0.7111, '256 dp is 71.11% of the reference width', 0.001);
  assert.strictEqual(square.clipCircle, null, 'legacy Android never clips');
  assert.strictEqual(square.iconBackgroundCircle, null, 'legacy Android has no icon circle');

  const wide = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'iosSplash',
    fullscreen: true,
    artwork: { naturalWidth: 1600, naturalHeight: 600 }
  });
  near(wide.artwork.width, 360, 'artwork wider than the viewport is fitted to its width');
  near(wide.artwork.height, 135, 'wide asset keeps its aspect ratio when fitted');
  near(wide.artwork.width / wide.artwork.height, 1600 / 600, 'aspect ratio is preserved', 0.0001);

  const inBounds = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'iosSplash',
    fullscreen: true,
    artwork: { naturalWidth: 1200, naturalHeight: 480 }
  });
  near(inBounds.artwork.width, 300, 'an in-bounds asset keeps its 4× density width');
  near(inBounds.artwork.height, 120, 'an in-bounds asset keeps its aspect ratio');
}

// 4. Everything scales from canvasWidth; it is never tied to a container size.
{
  const half = moduleInstance.computeSplashLayout({
    canvasWidth: 180,
    canvasHeight: 390,
    kind: 'android12',
    fullscreen: false,
    iconBackgroundColor: '#FFFFFF'
  });
  near(half.scale, 0.5, 'scale follows the rendered width');
  near(half.artwork.width, 120, '240 dp renders at half size');
  near(half.clipCircle.radius, 40, '160 dp clip renders at half size');
  near(half.bars.top, 12, 'status bar scales with the canvas');
  near(half.bars.bottom, 24, 'navigation bar scales with the canvas');
}

// 5. Branding: 800 × 320 (2.5:1) bottom anchor.
{
  const android12 = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'android12',
    fullscreen: true,
    branding: { width: 800, height: 320 },
    brandingPadding: 24
  });
  near(android12.branding.width, 200, 'android 12 branding is bounded at 200 dp');
  near(android12.branding.height, 80, 'android 12 branding is bounded at 80 dp');
  near(android12.branding.x, 80, 'branding is centred horizontally');
  near(android12.branding.y, 676, 'branding sits 24 dp above the bottom edge');
  assert.ok(android12.branding.y + android12.branding.height <= 780, 'branding never leaves the viewport');

  const legacy = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'androidLegacy',
    fullscreen: false,
    branding: { width: 800, height: 320 },
    brandingPadding: 24
  });
  near(legacy.branding.width, 200, 'legacy branding keeps its 4× density width');
  near(legacy.branding.height, 80, 'legacy branding keeps its 4× density height');
  near(legacy.branding.y, 628, 'legacy branding clears the 48 dp navigation bar');

  const flush = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'android12',
    fullscreen: true,
    branding: { width: 800, height: 320 },
    brandingPadding: 0
  });
  near(flush.branding.y, 700, '0 padding is respected, not treated as missing');

  const right = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'android12',
    fullscreen: true,
    branding: { width: 800, height: 320 },
    brandingPadding: 24,
    brandingMode: 'bottomRight'
  });
  assert.ok(right.branding.x > 80, 'bottomRight pins branding to the right edge');
  near(right.branding.x + right.branding.width, 360, 'bottomRight keeps the full width visible');
}

// 6. Without a branding path there is nothing to draw.
{
  const layout = moduleInstance.computeSplashLayout({ canvasWidth: 360, canvasHeight: 780, kind: 'android12', fullscreen: true });
  assert.strictEqual(layout.branding, null, 'branding is omitted when it is not configured');
}

// 7. `Artwork scale` is a percentage of the visible window. The slider keeps the
// full range on every platform; the real Android 12 limit is content-aware and
// surfaced through the warning, not a fixed scalar ceiling.
assert.strictEqual(moduleInstance.splashScaleCeiling('android12'), 100, 'the slider keeps the full range');
assert.strictEqual(moduleInstance.splashScaleCeiling('androidLegacy'), 100);
assert.strictEqual(
  moduleInstance.splashVisibleFrame('android12'),
  192 / 288,
  'the visible window is 192 of the 288 dp asset'
);
assert.strictEqual(moduleInstance.splashVisibleFrame('legacyIos'), 1, 'legacy never crops');
// A 100% Android 12 logo fills the 192 dp window, i.e. 2/3 of the 288 dp asset.
near(moduleInstance.splashDrawSize(288, 100, 'android12'), 192, '100% fills the visible 192 dp window');
near(moduleInstance.splashDrawSize(1024, 100, 'legacyIos'), 1024, '100% fills the full legacy asset');

// 7b. The overflow check is content-aware: a crest that is empty at its corners
// can exceed the full-square bound (70%) and still never be clipped.
{
  const crest = { analysis: { hasTransparency: true, bounds: { left: 0.12, top: 0.1, right: 0.88, bottom: 0.9 } } };
  const square = { analysis: { bounds: { left: 0, top: 0, right: 1, bottom: 1 } } };
  moduleInstance.iconStudioState.splash = crest;
  moduleInstance.iconStudioState.splashUseAppIcon = false;
  moduleInstance.iconStudioState.platformTransforms = moduleInstance.iconStudioState.platformTransforms || {};
  moduleInstance.iconStudioState.splashPlatformTransforms = moduleInstance.iconStudioState.splashPlatformTransforms || {};
  assert.strictEqual(moduleInstance.isSplashScaleOverflowing(80), false, 'a crest at 80% stays inside the circle');
  moduleInstance.iconStudioState.splash = square;
  assert.strictEqual(moduleInstance.isSplashScaleOverflowing(80), true, 'a full square at 80% does clip its corners');
  assert.strictEqual(moduleInstance.isSplashScaleOverflowing(60), false, 'a full square at 60% fits');
  moduleInstance.iconStudioState.splash = null;
  moduleInstance.iconStudioState.splashUseAppIcon = true;
}

// 8. The toolbar controls ship and drive the state, theme and guide toggles.
const platformRadio = window.document.querySelector('input[name="splashPreviewPlatform"][value="android12"]');
const themeRadio = window.document.querySelector('input[name="splashPreviewTheme"][value="dark"]');
const guide = byId('showSplashSafeZoneCheckbox');
assert.ok(platformRadio && themeRadio && guide, 'platform, theme and safe-zone controls must exist');
assert.strictEqual(platformRadio.checked, false);
assert.strictEqual(themeRadio.checked, false);
assert.strictEqual(guide.checked, true);
assert.ok(byId('splashPreviewCaption').textContent.includes('360 × 780 dp'), 'caption states the reference viewport');

const android12Card = window.document.querySelector('[data-splash-preview="android12"]').closest('.is-splash-preview-card');
const legacyCard = window.document.querySelector('[data-splash-preview="androidLegacy"]').closest('.is-splash-preview-card');
const iosCard = window.document.querySelector('[data-splash-preview="iosSplash"]').closest('.is-splash-preview-card');

platformRadio.checked = true;
platformRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(moduleInstance.iconStudioState.splashPreviewPlatform, 'android12');
assert.strictEqual(android12Card.hidden, false, 'the selected platform stays visible');
assert.strictEqual(legacyCard.hidden, true, 'legacy cards hide in Android 12 mode');
assert.strictEqual(iosCard.hidden, true, 'iOS card hides in Android 12 mode');

const legacyRadio = window.document.querySelector('input[name="splashPreviewPlatform"][value="legacy"]');
legacyRadio.checked = true;
legacyRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(android12Card.hidden, true, 'Android 12 card hides in legacy mode');
assert.strictEqual(legacyCard.hidden, false, 'legacy card shows in legacy mode');
assert.strictEqual(iosCard.hidden, false, 'iOS card shows in legacy mode');

themeRadio.checked = true;
themeRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(moduleInstance.iconStudioState.splashPreviewTheme, 'dark');
assert.strictEqual(
  window.document.querySelector('.is-splash-preview-card .is-phone-preview').classList.contains('is-splash-preview-dark'),
  true,
  'the device frame follows the preview theme'
);

guide.checked = false;
guide.dispatchEvent(new window.Event('change', { bubbles: true }));
assert.strictEqual(moduleInstance.iconStudioState.splashPreviewSafeZone, false, 'the guide toggle reaches the state');
guide.checked = true;
guide.dispatchEvent(new window.Event('change', { bubbles: true }));

// 9. Dark mode resolves colour / icon background / branding with light fallbacks.
{
  const setColor = (key, value) => {
    const text = window.document.querySelector(`[data-splash-for="${key}"]`);
    text.value = value;
  };
  const setPath = (key, value) => {
    const field = window.document.querySelector(`[data-splash-key="${key}"]`);
    field.value = value;
  };
  moduleInstance.iconStudioState.splashPreviewTheme = 'dark';
  moduleInstance.iconStudioState.splashBackgroundColor = '#F5F5F5';
  setColor('android_12.color', '#101010');
  setColor('android_12.color_dark', '#000000');
  setColor('android_12.icon_background_color', '#FFCC00');
  setColor('color_dark', '#1B1B1B');

  const dark = moduleInstance.getSplashPreviewConfig('android12');
  assert.strictEqual(dark.backgroundColor, '#000000', 'android_12.color_dark wins on Android 12');
  assert.strictEqual(dark.iconBackgroundColor, '#FFCC00', 'icon background falls back to light when no dark value is set');

  const darkLegacy = moduleInstance.getSplashPreviewConfig('androidLegacy');
  assert.strictEqual(darkLegacy.backgroundColor, '#1B1B1B', 'legacy dark mode uses color_dark');
  assert.strictEqual(darkLegacy.iconBackgroundColor, '#FFCC00', 'legacy still reports the icon background for sizing');

  setColor('android_12.icon_background_color_dark', '#222222');
  assert.strictEqual(
    moduleInstance.getSplashPreviewConfig('android12').iconBackgroundColor,
    '#222222',
    'a dark icon background replaces the light one'
  );

  moduleInstance.iconStudioState.splashPreviewTheme = 'light';
  assert.strictEqual(moduleInstance.getSplashPreviewConfig('android12').backgroundColor, '#101010');
  assert.strictEqual(moduleInstance.getSplashPreviewConfig('androidLegacy').backgroundColor, '#F5F5F5');

  // Branding is path-driven; dark falls back to the light path when unset.
  setPath('branding', 'assets/brand.png');
  moduleInstance.iconStudioState.splashPreviewTheme = 'dark';
  const branding = moduleInstance.getSplashPreviewConfig('androidLegacy');
  assert.strictEqual(branding.brandingPath, 'assets/brand.png', 'missing branding_dark falls back to branding');
  assert.strictEqual(branding.brandingSize.width, 800, 'branding assumes the 800 × 320 asset width');
  assert.strictEqual(branding.brandingSize.height, 320, 'branding assumes the 800 × 320 asset height');
  near(branding.brandingPadding, 24, 'unset branding padding uses the documented 24 dp default');

  setPath('branding_bottom_padding', '0');
  near(moduleInstance.getSplashPreviewConfig('androidLegacy').brandingPadding, 0, 'an explicit 0 padding is honoured');

  setPath('branding_bottom_padding_ios', '12');
  near(moduleInstance.getSplashPreviewConfig('iosSplash').brandingPadding, 12, 'iOS reads its own padding override');
  setPath('branding_dark', 'assets/brand-dark.png');
  assert.strictEqual(
    moduleInstance.getSplashPreviewConfig('androidLegacy').brandingPath,
    'assets/brand-dark.png',
    'dark branding replaces the light path'
  );
}

// 10. The asset is a square 1024 export, so legacy density divides by 4.
{
  const asset = { width: 1024, height: 1024 };
  const legacy = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'androidLegacy',
    fullscreen: true,
    artwork: asset
  });
  near(legacy.artwork.width, (asset.width / 4), '1024 px → 256 dp');
  const tall = moduleInstance.computeSplashLayout({
    canvasWidth: 360,
    canvasHeight: 780,
    kind: 'iosSplash',
    fullscreen: true,
    artwork: { width: 512, height: 1024 }
  });
  near(tall.artwork.height, 256, 'a 512 × 1024 asset is 128 × 256 dp');
  near(tall.artwork.width, 128, 'a 512 × 1024 asset is 128 × 256 dp');
}

console.log('✅ Splash preview geometry tests passed!');
