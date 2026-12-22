const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WINDOWS_ICO_SIZES } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { getIconSplashViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml');
const { solidPngDataUrl, decodePng, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing the acceptance case: Android and iOS on the shared artwork, Windows on its own, one run...');

const SHARED = [200, 30, 30];
const WINDOWS_ONLY = [30, 60, 220];

// --- 1. The panel resolves each platform's source and scale --------------------
{
  const dom = new JSDOM(`<body>${getIconSplashViewHtml()}</body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'iconSplashModule.js'), 'utf8'));

  class FakeWebview {}
  const proto = window.AirFlutterIconSplashModule.prototype;
  for (const prop of Object.getOwnPropertyNames(proto)) {
    if (prop !== 'constructor') FakeWebview.prototype[prop] = proto[prop];
  }
  const moduleInstance = new FakeWebview();
  moduleInstance.sendMessage = () => {};
  moduleInstance.initIconSplash();

  const sharedImage = { id: 'shared', width: 1024, height: 1024 };
  const windowsImage = { id: 'windows', width: 1024, height: 1024 };
  moduleInstance.iconStudioState.foreground = { image: sharedImage, analysis: { hasTransparency: true } };
  moduleInstance.iconStudioState.platformArtwork.windows = { image: windowsImage, name: 'windows-mark.png' };
  // Android and iOS stay linked to All; only Windows carries its own artwork and
  // its own scale.
  moduleInstance.iconStudioState.platformTransforms.all = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true };
  moduleInstance.iconStudioState.platformTransforms.android = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true };
  moduleInstance.iconStudioState.platformTransforms.ios = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true };
  moduleInstance.iconStudioState.platformTransforms.windows = { scale: 115, offsetX: 0, offsetY: 0, linkedToAll: false };

  const drawn = [];
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    return {
      canvas: this,
      save() {}, restore() {}, beginPath() {}, clip() {}, closePath() {}, rect() {},
      moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arcTo() {}, arc() {}, fill() {},
      stroke() {}, strokeRect() {}, clearRect() {}, fillRect() {}, setTransform() {},
      setLineDash() {}, translate() {}, scale() {}, fillText() {}, strokeText() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      drawImage: (...args) => drawn.push(args[0])
    };
  };
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';

  assert.strictEqual(moduleInstance.resolveIconTransform('android').scale, 100, 'Android stays on the shared scale');
  assert.strictEqual(moduleInstance.resolveIconTransform('ios').scale, 100, 'iOS stays on the shared scale');
  assert.strictEqual(moduleInstance.resolveIconTransform('windows').scale, 115, 'Windows keeps its own scale');
  assert.strictEqual(moduleInstance.iconSourceFor('android'), sharedImage, 'Android draws the shared artwork');
  assert.strictEqual(moduleInstance.iconSourceFor('ios'), sharedImage, 'iOS draws the shared artwork');
  assert.strictEqual(moduleInstance.iconSourceFor('windows'), windowsImage, 'Windows draws its own artwork');

  // One collection, exactly what a single Generate run sends to the host.
  const baked = moduleInstance.collectPlatformBakedIcons();
  assert.strictEqual(baked.android.transform.scale, 100, 'the Android master is baked at the shared scale');
  assert.strictEqual(baked.ios.transform.scale, 100, 'the iOS master is baked at the shared scale');
  assert.strictEqual(baked.windows.transform.scale, 115, 'the Windows master is baked at 115');

  drawn.length = 0;
  moduleInstance.bakePlatformIcon(1024, 'android', 'foreground', moduleInstance.resolveIconTransform('android'));
  assert.ok(drawn.includes(sharedImage), 'the Android bake draws the shared image');
  assert.ok(!drawn.includes(windowsImage), 'the Android bake never draws the Windows image');

  drawn.length = 0;
  moduleInstance.bakePlatformIcon(1024, 'ios', 'ios', moduleInstance.resolveIconTransform('ios'), { flattenAlpha: true });
  assert.ok(drawn.includes(sharedImage), 'the iOS bake draws the shared image');
  assert.ok(!drawn.includes(windowsImage), 'the iOS bake never draws the Windows image');

  drawn.length = 0;
  moduleInstance.bakePlatformIcon(1024, 'windows', 'foreground', moduleInstance.resolveIconTransform('windows'));
  assert.ok(drawn.includes(windowsImage), 'the Windows bake draws the Windows image');
  assert.ok(!drawn.includes(sharedImage), 'the Windows bake never draws the shared image');

  console.log('  ✓ one run: Android and iOS bake from the shared artwork at 100, Windows from its own at 115');
}

// --- 2. The host writes those masters, and nothing else -----------------------
const DENSITIES = [['mdpi', 48, 108], ['hdpi', 72, 162], ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]];
// The full catalogue the iOS writer requires, so the apply is a real one.
const IOS_SLOTS = [
  ['Icon-App-20x20@2x.png', 'iphone', '20x20', '2x', 40],
  ['Icon-App-20x20@3x.png', 'iphone', '20x20', '3x', 60],
  ['Icon-App-29x29@2x.png', 'iphone', '29x29', '2x', 58],
  ['Icon-App-29x29@3x.png', 'iphone', '29x29', '3x', 87],
  ['Icon-App-40x40@2x.png', 'iphone', '40x40', '2x', 80],
  ['Icon-App-40x40@3x.png', 'iphone', '40x40', '3x', 120],
  ['Icon-App-60x60@2x.png', 'iphone', '60x60', '2x', 120],
  ['Icon-App-60x60@3x.png', 'iphone', '60x60', '3x', 180],
  ['Icon-App-20x20@1x.png', 'ipad', '20x20', '1x', 20],
  ['Icon-App-20x20@2x-ipad.png', 'ipad', '20x20', '2x', 40],
  ['Icon-App-29x29@1x.png', 'ipad', '29x29', '1x', 29],
  ['Icon-App-29x29@2x-ipad.png', 'ipad', '29x29', '2x', 58],
  ['Icon-App-40x40@1x.png', 'ipad', '40x40', '1x', 40],
  ['Icon-App-40x40@2x-ipad.png', 'ipad', '40x40', '2x', 80],
  ['Icon-App-76x76@1x.png', 'ipad', '76x76', '1x', 76],
  ['Icon-App-76x76@2x.png', 'ipad', '76x76', '2x', 152],
  ['Icon-App-83.5x83.5@2x.png', 'ipad', '83.5x83.5', '2x', 167],
  ['Icon-App-1024x1024@1x.png', 'ios-marketing', '1024x1024', '1x', 1024]
];

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-acceptance-'));
const write = (relativePath, content) => {
  const absolute = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
};
write('pubspec.yaml', 'name: sample_app\nversion: 1.0.0+1\n');
for (const dir of ['android/app/src/main', 'ios/Runner/Assets.xcassets/AppIcon.appiconset', 'windows/runner/resources', 'web/icons', 'macos/Runner/Assets.xcassets/AppIcon.appiconset']) {
  fs.mkdirSync(path.join(root, ...dir.split('/')), { recursive: true });
}
// Untouched-platform markers: any write here shows up as a changed hash.
const marker = crypto.randomBytes(48);
write('web/icons/Icon-192.png', marker);
write('web/favicon.png', marker);
write('macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png', marker);

const hashOf = relativePath => crypto.createHash('md5').update(fs.readFileSync(path.join(root, ...relativePath.split('/')))).digest('hex');
const untouchedBefore = {
  'web/icons/Icon-192.png': hashOf('web/icons/Icon-192.png'),
  'web/favicon.png': hashOf('web/favicon.png'),
  'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png': hashOf('macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png')
};
const pubspecBefore = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');

const shared = size => solidPngDataUrl(size, SHARED);
const windows = size => solidPngDataUrl(size, WINDOWS_ONLY);
const service = new IconSplashStudioService();
const result = service.applyIconStudio({
  projectRoot: root,
  mode: 'native',
  applyAndroid: true,
  applyIos: true,
  applyWindows: true,
  applyMacos: false,
  applyWeb: false,
  applyLinux: false,
  backgroundColorHex: '#101820',
  legacyIcons: DENSITIES.map(([density, legacy]) => ({ density, base64Png: shared(legacy) })),
  adaptiveForegroundIcons: DENSITIES.map(([density, , adaptive]) => ({ density, base64Png: shared(adaptive) })),
  iosIcons: IOS_SLOTS.map(([filename, idiom, size, scale, pixels]) => ({ filename, idiom, size, scale, base64Png: shared(pixels) })),
  windowsIcons: WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: windows(size) }))
});
assert.strictEqual(result.ok, true, `the apply should succeed: ${result.message}`);

const pixelAtPath = relativePath => pixelAt(decodePng(fs.readFileSync(path.join(root, ...relativePath.split('/')))), 0, 0);
const sharedPixel = [...SHARED, 255];
const windowsPixel = [...WINDOWS_ONLY, 255];

for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  assert.deepStrictEqual(
    pixelAtPath(`android/app/src/main/res/mipmap-${density}/ic_launcher.png`),
    sharedPixel,
    `the ${density} launcher icon decodes from the shared artwork`
  );
}
for (const [filename] of IOS_SLOTS) {
  assert.deepStrictEqual(
    pixelAtPath(`ios/Runner/Assets.xcassets/AppIcon.appiconset/${filename}`),
    sharedPixel,
    `${filename} decodes from the shared artwork`
  );
}
const ico = fs.readFileSync(path.join(root, 'windows', 'runner', 'resources', 'app_icon.ico'));
const entryOffset = ico.readUInt32LE(6 + 12);
const entryBytes = ico.readUInt32LE(6 + 8);
assert.deepStrictEqual(
  pixelAt(decodePng(ico.subarray(entryOffset, entryOffset + entryBytes)), 0, 0),
  windowsPixel,
  'the Windows .ico decodes from the Windows artwork'
);

for (const [relativePath, before] of Object.entries(untouchedBefore)) {
  assert.strictEqual(hashOf(relativePath), before, `${relativePath} was not touched by a run that did not select its platform`);
}
assert.strictEqual(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8'), pubspecBefore, 'pubspec.yaml is untouched in native mode');
const written = result.writtenFiles;
assert.ok(written.every(file => !file.startsWith('web/') && !file.startsWith('macos/')), 'no file outside the three selected platforms is reported as written');

console.log('  ✓ the written files decode from the right source per platform, and web/macOS/pubspec are byte-identical');
console.log('🎉 acceptance case passed: one run, two sources, three platforms, each with its own scale');
