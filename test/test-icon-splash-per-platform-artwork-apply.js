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

console.log('🧪 Testing per-platform artwork across combinations: one run writes each selected platform from its own source...');

// One colour per source, so a written file's pixels say which image it came from.
const COLOURS = {
  shared: [200, 30, 30],
  android: [10, 200, 10],
  ios: [200, 200, 10],
  windows: [30, 60, 220],
  web: [150, 20, 150]
};
const rgba = colour => [...colour, 255];

const DENSITIES = [['mdpi', 48, 108], ['hdpi', 72, 162], ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]];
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

// The baselines the panel resolves for a linked platform.
const BASELINE = { android: 100, ios: 100, macos: 100, windows: 115, web: 110 };

/**
 * Each case names the platforms the generation plan selects and, for the ones
 * that carry their own artwork, the source and the scale they carry. A platform
 * with no entry follows All.
 */
const CASES = [
  {
    name: 'every selected platform on All',
    selected: ['android', 'ios', 'windows'],
    own: {}
  },
  {
    name: 'exactly one platform overridden',
    selected: ['android', 'ios', 'windows'],
    own: { windows: { colour: 'windows', scale: 115 } }
  },
  {
    name: 'two overridden with different images',
    selected: ['android', 'ios', 'windows', 'web'],
    own: {
      windows: { colour: 'windows', scale: 115 },
      web: { colour: 'web', scale: 110 }
    }
  },
  {
    name: 'every selected platform overridden with a different image',
    selected: ['android', 'ios', 'windows'],
    own: {
      android: { colour: 'android', scale: 130 },
      ios: { colour: 'ios', scale: 90 },
      windows: { colour: 'windows', scale: 115 }
    }
  },
  {
    name: 'a selected platform overridden while an unselected platform carries its own artwork',
    selected: ['android', 'windows'],
    own: {
      windows: { colour: 'windows', scale: 115 },
      // Web is NOT selected. Its own artwork must never be written, and its colour
      // must not appear in any file this run produces.
      web: { colour: 'web', scale: 110 }
    }
  }
];

// --- Panel layer: source and scale per platform, for every case ---------------
function panelCase(testCase) {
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

  const images = {};
  for (const key of Object.keys(COLOURS)) images[key] = { id: key, width: 1024, height: 1024 };
  moduleInstance.iconStudioState.foreground = { image: images.shared, analysis: { hasTransparency: true } };
  moduleInstance.iconStudioState.platformTransforms.all = { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true };
  for (const platform of ['android', 'ios', 'macos', 'windows', 'web']) {
    const own = testCase.own[platform];
    moduleInstance.iconStudioState.platformArtwork[platform] = own
      ? { image: images[own.colour], name: `${own.colour}.png` }
      : null;
    moduleInstance.iconStudioState.platformTransforms[platform] = own
      ? { scale: own.scale, offsetX: 0, offsetY: 0, linkedToAll: false }
      : { scale: 100, offsetX: 0, offsetY: 0, linkedToAll: true };
  }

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

  const baked = moduleInstance.collectPlatformBakedIcons();
  for (const platform of ['android', 'ios', 'windows', 'web']) {
    const own = testCase.own[platform];
    const expectedImage = own ? images[own.colour] : images.shared;
    const expectedScale = own ? own.scale : BASELINE[platform];

    assert.strictEqual(
      moduleInstance.iconSourceFor(platform),
      expectedImage,
      `${testCase.name}: ${platform} draws ${own ? 'its own' : 'the shared'} artwork`
    );
    assert.strictEqual(
      moduleInstance.resolveIconTransform(platform).scale,
      expectedScale,
      `${testCase.name}: ${platform} renders at ${expectedScale}%`
    );
    if (baked[platform]) {
      assert.strictEqual(
        baked[platform].transform.scale,
        expectedScale,
        `${testCase.name}: the ${platform} master carries ${expectedScale}%`
      );
    }

    // The bake itself draws only that platform's image.
    drawn.length = 0;
    if (platform === 'ios') {
      moduleInstance.bakePlatformIcon(1024, 'ios', 'ios', moduleInstance.resolveIconTransform('ios'), { flattenAlpha: true });
    } else if (platform !== 'macos') {
      moduleInstance.bakePlatformIcon(1024, platform, 'foreground', moduleInstance.resolveIconTransform(platform));
    }
    if (drawn.length) {
      assert.ok(drawn.includes(expectedImage), `${testCase.name}: the ${platform} bake draws its own source`);
      for (const other of Object.values(images)) {
        if (other === expectedImage) continue;
        assert.ok(!drawn.includes(other), `${testCase.name}: the ${platform} bake never draws ${other.id}`);
      }
    }
  }
}

// --- Host layer: what the run writes, for every case --------------------------
function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-combination-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  for (const dir of [
    'android/app/src/main',
    'ios/Runner/Assets.xcassets/AppIcon.appiconset',
    'windows/runner/resources',
    'web/icons',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset'
  ]) {
    fs.mkdirSync(path.join(root, ...dir.split('/')), { recursive: true });
  }
  // Markers in every platform folder, so any unexpected write is visible.
  const marker = crypto.randomBytes(48);
  for (const file of [
    'android/app/src/main/marker.bin',
    'ios/Runner/marker.bin',
    'windows/runner/marker.bin',
    'web/icons/Icon-192.png',
    'web/favicon.png',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png'
  ]) {
    fs.writeFileSync(path.join(root, ...file.split('/')), marker);
  }
  return root;
}

function hashOf(root, relativePath) {
  return crypto.createHash('md5').update(fs.readFileSync(path.join(root, ...relativePath.split('/')))).digest('hex');
}

const PLATFORM_FOLDERS = { android: 'android/', ios: 'ios/', windows: 'windows/', web: 'web/', macos: 'macos/' };

function hostCase(testCase) {
  const root = makeProject();
  const selected = new Set(testCase.selected);
  const colourFor = platform => COLOURS[testCase.own[platform]?.colour || 'shared'];
  const png = platform => size => solidPngDataUrl(size, colourFor(platform));

  const unselectedBefore = {};
  for (const [platform, folder] of Object.entries(PLATFORM_FOLDERS)) {
    if (selected.has(platform)) continue;
    for (const file of ['web/icons/Icon-192.png', 'web/favicon.png', 'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_512.png']) {
      if (file.startsWith(folder)) unselectedBefore[file] = hashOf(root, file);
    }
  }
  const pubspecBefore = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');

  const androidPng = png('android');
  const iosPng = png('ios');
  const windowsPng = png('windows');
  const webPng = png('web');
  const service = new IconSplashStudioService();
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'native',
    applyAndroid: selected.has('android'),
    applyIos: selected.has('ios'),
    applyWindows: selected.has('windows'),
    applyWeb: selected.has('web'),
    applyMacos: selected.has('macos'),
    applyLinux: false,
    legacyIcons: DENSITIES.map(([density, legacy]) => ({ density, base64Png: androidPng(legacy) })),
    adaptiveForegroundIcons: DENSITIES.map(([density, , adaptive]) => ({ density, base64Png: androidPng(adaptive) })),
    iosIcons: IOS_SLOTS.map(([filename, idiom, size, scale, pixels]) => ({ filename, idiom, size, scale, base64Png: iosPng(pixels) })),
    windowsIcons: WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: windowsPng(size) })),
    webIcons: {
      icon192: webPng(192),
      icon512: webPng(512),
      maskable192: webPng(192),
      maskable512: webPng(512),
      favicon: webPng(16)
    }
  });
  assert.strictEqual(result.ok, true, `${testCase.name}: the apply should succeed: ${result.message}`);

  const pixelAtPath = relativePath => pixelAt(decodePng(fs.readFileSync(path.join(root, ...relativePath.split('/')))), 0, 0);

  if (selected.has('android')) {
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      assert.deepStrictEqual(
        pixelAtPath(`android/app/src/main/res/mipmap-${density}/ic_launcher.png`),
        rgba(colourFor('android')),
        `${testCase.name}: the ${density} launcher icon comes from Android's own source`
      );
    }
  }
  if (selected.has('ios')) {
    for (const [filename] of IOS_SLOTS) {
      assert.deepStrictEqual(
        pixelAtPath(`ios/Runner/Assets.xcassets/AppIcon.appiconset/${filename}`),
        rgba(colourFor('ios')),
        `${testCase.name}: ${filename} comes from iOS's own source`
      );
    }
  }
  if (selected.has('windows')) {
    const ico = fs.readFileSync(path.join(root, 'windows', 'runner', 'resources', 'app_icon.ico'));
    const entryOffset = ico.readUInt32LE(6 + 12);
    const entryBytes = ico.readUInt32LE(6 + 8);
    assert.deepStrictEqual(
      pixelAt(decodePng(ico.subarray(entryOffset, entryOffset + entryBytes)), 0, 0),
      rgba(colourFor('windows')),
      `${testCase.name}: the .ico comes from Windows' own source`
    );
  }
  if (selected.has('web')) {
    assert.deepStrictEqual(
      pixelAtPath('web/icons/Icon-512.png'),
      rgba(colourFor('web')),
      `${testCase.name}: the web icon comes from Web's own source`
    );
  }

  // An unselected platform is never written, even when it carries its own artwork.
  for (const [relativePath, before] of Object.entries(unselectedBefore)) {
    assert.strictEqual(hashOf(root, relativePath), before, `${testCase.name}: ${relativePath} is byte-identical`);
  }
  assert.strictEqual(fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8'), pubspecBefore, `${testCase.name}: pubspec.yaml is untouched`);

  const outsideSelection = result.writtenFiles.filter(file => {
    const platform = Object.keys(PLATFORM_FOLDERS).find(key => file.startsWith(PLATFORM_FOLDERS[key]));
    return platform ? !selected.has(platform) : file.startsWith('web/') || file.startsWith('macos/');
  });
  assert.deepStrictEqual(outsideSelection, [], `${testCase.name}: nothing outside the selected platforms is written`);

  // No leak: the colour of an unselected platform's own artwork appears nowhere.
  for (const [platform, own] of Object.entries(testCase.own)) {
    if (selected.has(platform)) continue;
    const leakedColour = rgba(COLOURS[own.colour]);
    for (const relativePath of result.writtenFiles.filter(file => file.endsWith('.png'))) {
      const absolute = path.join(root, ...relativePath.split('/'));
      if (!fs.existsSync(absolute)) continue;
      assert.notDeepStrictEqual(
        pixelAt(decodePng(fs.readFileSync(absolute)), 0, 0),
        leakedColour,
        `${testCase.name}: ${relativePath} must not carry the unselected ${platform} artwork`
      );
    }
  }
}

// --- Package mode: the same rule when a config drives the generator -----------
function packagesCase() {
  const root = makeProject();
  const png = (size, colour) => solidPngDataUrl(size, colour);
  const service = new IconSplashStudioService();
  const webBefore = hashOf(root, 'web/icons/Icon-192.png');
  const result = service.applyIconStudio({
    projectRoot: root,
    mode: 'packages',
    applyAndroid: true,
    applyIos: false,
    applyWindows: true,
    applyMacos: false,
    applyWeb: false,
    applyLinux: false,
    backgroundColorHex: '#101820',
    androidLegacyMasterBase64: png(1024, COLOURS.shared),
    androidForegroundMasterBase64: png(1024, COLOURS.shared),
    legacyIcons: DENSITIES.map(([density, legacy]) => ({ density, base64Png: png(legacy, COLOURS.shared) })),
    adaptiveForegroundIcons: DENSITIES.map(([density, , adaptive]) => ({ density, base64Png: png(adaptive, COLOURS.shared) })),
    iosIcons: [],
    windowsIcons: WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: png(size, COLOURS.windows) })),
    platformBakedIcons: {
      android: { filename: 'icon_android_fg.png', base64Png: png(1024, COLOURS.shared) },
      ios: { filename: 'icon_ios.png', base64Png: png(1024, COLOURS.shared) },
      windows: { filename: 'icon_windows.png', base64Png: png(1024, COLOURS.windows) },
      web: { filename: 'icon_web.png', base64Png: png(1024, COLOURS.web) },
      macos: { filename: 'icon_macos.png', base64Png: png(1024, COLOURS.shared) }
    },
    platformBakePaths: {
      android: 'assets/air_flutter_icon/icon_android_fg.png',
      ios: 'assets/air_flutter_icon/icon_ios.png',
      windows: 'assets/air_flutter_icon/icon_windows.png',
      web: 'assets/air_flutter_icon/icon_web.png',
      macos: 'assets/air_flutter_icon/icon_macos.png'
    },
    launcherIconsConfig: { android: true, ios: false, web: { generate: false }, windows: { generate: true, icon_size: 256 } },
    configTarget: 'pubspec'
  });
  assert.strictEqual(result.ok, true, `packages run should succeed: ${result.message}`);
  assert.strictEqual(hashOf(root, 'web/icons/Icon-192.png'), webBefore, 'packages run: the unselected web icon is byte-identical');
  for (const stale of ['assets/air_flutter_icon/icon_web.png', 'assets/air_flutter_icon/icon_macos.png', 'assets/air_flutter_icon/icon_ios.png']) {
    assert.ok(!fs.existsSync(path.join(root, ...stale.split('/'))), `packages run: ${stale} must not be written for an unselected platform`);
  }
  // The selected platforms' own masters are written, each from its own source.
  const winMaster = path.join(root, 'assets', 'air_flutter_icon', 'icon_windows.png');
  assert.ok(fs.existsSync(winMaster), 'packages run: the selected Windows master is written');
  assert.deepStrictEqual(
    pixelAt(decodePng(fs.readFileSync(winMaster)), 0, 0),
    rgba(COLOURS.windows),
    'packages run: the Windows master decodes from the Windows artwork'
  );
  const androidMaster = path.join(root, 'assets', 'air_flutter_icon', 'icon_android_fg.png');
  assert.ok(fs.existsSync(androidMaster), 'packages run: the selected Android master is written');
  assert.deepStrictEqual(
    pixelAt(decodePng(fs.readFileSync(androidMaster)), 0, 0),
    rgba(COLOURS.shared),
    'packages run: the Android master decodes from the shared artwork'
  );
  const config = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
  assert.ok(!config.includes('icon_web.png'), 'packages run: the config never points at an unselected platform master');
  assert.ok(!config.includes('icon_macos.png'), 'packages run: the config never points at an unselected macOS master');
}

for (const testCase of CASES) {
  panelCase(testCase);
  hostCase(testCase);
  console.log(`  ✓ ${testCase.name}`);
}

packagesCase();
console.log('  ✓ package mode writes only the selected platforms masters');

console.log('🎉 every combination writes each selected platform from the source it should use, and leaves the rest untouched');
