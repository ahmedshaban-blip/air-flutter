const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WINDOWS_ICO_SIZES, MACOS_ICON_SLOTS, LINUX_ICON_SIZES } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing a full six-platform icon apply in both modes...');

const roots = [];
function makeProject(platforms) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-all-platforms-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  if (platforms.includes('android')) fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  if (platforms.includes('ios')) fs.mkdirSync(path.join(root, 'ios', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset'), { recursive: true });
  if (platforms.includes('windows')) fs.mkdirSync(path.join(root, 'windows', 'runner', 'resources'), { recursive: true });
  if (platforms.includes('macos')) fs.mkdirSync(path.join(root, 'macos', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset'), { recursive: true });
  if (platforms.includes('web')) {
    fs.mkdirSync(path.join(root, 'web'), { recursive: true });
    fs.writeFileSync(path.join(root, 'web', 'manifest.json'), '{"name":"sample_app","icons":[]}\n', 'utf8');
  }
  if (platforms.includes('linux')) fs.mkdirSync(path.join(root, 'linux'), { recursive: true });
  return root;
}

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

/** The payload the webview sends for a full native apply, at one colour. */
function fullPayload(color = [40, 90, 210]) {
  const png = size => solidPngDataUrl(size, color);
  const byPixels = new Map();
  const macos = MACOS_ICON_SLOTS.map(slot => {
    if (!byPixels.has(slot.pixels)) byPixels.set(slot.pixels, png(slot.pixels));
    return { filename: slot.filename, size: slot.size, scale: slot.scale, base64Png: byPixels.get(slot.pixels) };
  });
  return {
    backgroundColorHex: '#101820',
    legacyIcons: DENSITIES.map(([density, legacy]) => ({ density, base64Png: png(legacy) })),
    adaptiveForegroundIcons: DENSITIES.map(([density, , adaptive]) => ({ density, base64Png: png(adaptive) })),
    iosIcons: IOS_SLOTS.map(([filename, idiom, size, scale, pixels]) => ({ filename, idiom, size, scale, base64Png: png(pixels) })),
    windowsIcons: WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: png(size) })),
    macosIcons: macos,
    webIcons: {
      icon192: png(192),
      icon512: png(512),
      maskable192: png(192),
      maskable512: png(512),
      favicon: png(16)
    },
    linuxIcons: LINUX_ICON_SIZES.map(size => ({ size, base64Png: png(size) }))
  };
}

const ALL_SIX = ['android', 'ios', 'windows', 'macos', 'web', 'linux'];

try {
  const service = new IconSplashStudioService();

  // --- All six platforms in native mode ---
  const project = makeProject(ALL_SIX);
  const payload = fullPayload();
  const result = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    applyWindows: true,
    applyMacos: true,
    applyWeb: true,
    applyLinux: true,
    ...payload
  });
  assert.strictEqual(result.ok, true, `a six-platform apply should succeed: ${result.message}`);
  const expected = [
    'android/app/src/main/res/mipmap-mdpi/ic_launcher.png',
    'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    'ios/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json',
    'windows/runner/resources/app_icon.ico',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_1024.png',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset/Contents.json',
    'web/icons/Icon-192.png',
    'web/icons/Icon-maskable-512.png',
    'web/favicon.png',
    'web/manifest.json',
    'linux/icons/hicolor/512x512/apps/sample_app.png'
  ];
  for (const relativePath of expected) {
    assert.ok(fs.existsSync(path.join(project, ...relativePath.split('/'))), `${relativePath} was written`);
  }
  assert.strictEqual(result.writtenFiles.length, new Set(result.writtenFiles).size, 'no file is reported twice');
  console.log(`  ✓ native apply writes all six platforms (${result.writtenFiles.length} files)`);

  // --- The same colour reached every platform ---
  const colourAt = (relativePath) => pixelAt(decodePng(fs.readFileSync(path.join(project, ...relativePath.split('/')))), 0, 0);
  for (const relativePath of [
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_1024.png',
    'web/icons/Icon-512.png',
    'linux/icons/hicolor/512x512/apps/sample_app.png'
  ]) {
    assert.deepStrictEqual(colourAt(relativePath), [40, 90, 210, 255], `${relativePath} carries the baked pixel`);
  }
  const icoBytes = fs.readFileSync(path.join(project, 'windows', 'runner', 'resources', 'app_icon.ico'));
  const firstEntryOffset = icoBytes.readUInt32LE(6 + 12);
  const firstEntryBytes = icoBytes.readUInt32LE(6 + 8);
  assert.deepStrictEqual(
    pixelAt(decodePng(icoBytes.subarray(firstEntryOffset, firstEntryOffset + firstEntryBytes)), 0, 0),
    [40, 90, 210, 255],
    'the .ico carries the same pixel'
  );
  console.log('  ✓ every platform got the same baked artwork');

  // --- A different source changes every platform ---
  const secondPayload = fullPayload([250, 20, 20]);
  const rerun = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: true,
    applyIos: true,
    applyWindows: true,
    applyMacos: true,
    applyWeb: true,
    applyLinux: true,
    ...secondPayload
  });
  assert.strictEqual(rerun.ok, true, `the re-run should succeed: ${rerun.message}`);
  for (const relativePath of [
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png',
    'macos/Runner/Assets.xcassets/AppIcon.appiconset/app_icon_1024.png',
    'web/icons/Icon-512.png',
    'linux/icons/hicolor/512x512/apps/sample_app.png'
  ]) {
    assert.deepStrictEqual(colourAt(relativePath), [250, 20, 20, 255], `${relativePath} followed the new source`);
  }
  console.log('  ✓ changing the source changes every platform');

  // --- Package mode configures all six minus Linux ---
  const pkg = makeProject(ALL_SIX);
  const pkgResult = service.applyIconStudio({
    projectRoot: pkg,
    mode: 'packages',
    applyAndroid: true,
    applyIos: true,
    applyWindows: true,
    applyMacos: true,
    applyWeb: true,
    applyLinux: false,
    ...payload,
    // Package mode needs the 1024 px masters the studio bakes, not the densities.
    androidLegacyMasterBase64: solidPngDataUrl(1024, [40, 90, 210]),
    androidForegroundMasterBase64: solidPngDataUrl(1024, [40, 90, 210]),
    androidMonochromeMasterBase64: solidPngDataUrl(1024, [40, 90, 210]),
    iosMasterBase64: solidPngDataUrl(1024, [40, 90, 210]),
    platformBakedIcons: {
      android: { filename: 'icon_android_fg.png', base64Png: solidPngDataUrl(1024, [40, 90, 210]) },
      ios: { filename: 'icon_ios.png', base64Png: solidPngDataUrl(1024, [40, 90, 210]) },
      macos: { filename: 'icon_macos.png', base64Png: solidPngDataUrl(1024, [40, 90, 210]) },
      windows: { filename: 'icon_windows.png', base64Png: solidPngDataUrl(1024, [40, 90, 210]) },
      web: { filename: 'icon_web.png', base64Png: solidPngDataUrl(1024, [40, 90, 210]) }
    },
    platformBakePaths: {
      android: 'assets/air_flutter_icon/icon_android_fg.png',
      ios: 'assets/air_flutter_icon/icon_ios.png',
      macos: 'assets/air_flutter_icon/icon_macos.png',
      windows: 'assets/air_flutter_icon/icon_windows.png',
      web: 'assets/air_flutter_icon/icon_web.png'
    }
  });
  assert.strictEqual(pkgResult.ok, true, `the package apply should succeed: ${pkgResult.message}`);
  const pubspec = fs.readFileSync(path.join(pkg, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, / {2}windows:\n {4}generate: true/, 'windows block written');
  assert.match(pubspec, / {2}macos:\n {4}generate: true/, 'macos block written');
  assert.match(pubspec, / {2}web:\n {4}generate: true/, 'web block written');
  assert.ok(!/ {2}linux:/.test(pubspec), 'no linux block is invented');
  for (const filename of ['icon_ios.png', 'icon_macos.png', 'icon_windows.png', 'icon_web.png']) {
    assert.ok(fs.existsSync(path.join(pkg, 'assets', 'air_flutter_icon', filename)), `${filename} master written`);
  }
  console.log('  ✓ package mode configures Windows, macOS and Web and never Linux');

  // --- A project with a single platform only touches that platform ---
  const webOnly = makeProject(['web']);
  const webOnlyResult = service.applyIconStudio({
    projectRoot: webOnly,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    ...payload
  });
  assert.strictEqual(webOnlyResult.ok, true, `a web-only project works: ${webOnlyResult.message}`);
  assert.deepStrictEqual(
    webOnlyResult.writtenFiles.sort(),
    ['web/favicon.png', 'web/icons/Icon-192.png', 'web/icons/Icon-512.png', 'web/icons/Icon-maskable-192.png', 'web/icons/Icon-maskable-512.png', 'web/manifest.json'],
    'only web files are written'
  );
  const windowsOnly = makeProject(['windows']);
  const windowsOnlyResult = service.applyIconStudio({
    projectRoot: windowsOnly,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    ...payload
  });
  assert.strictEqual(windowsOnlyResult.ok, true, `a windows-only project works: ${windowsOnlyResult.message}`);
  assert.deepStrictEqual(windowsOnlyResult.writtenFiles, ['windows/runner/resources/app_icon.ico'], 'only the .ico is written');
  console.log('  ✓ a single-platform project writes only that platform');

  // --- A platform folder without its target path is refused, not half-written ---
  const stub = makeProject(['windows']);
  fs.rmSync(path.join(stub, 'windows', 'runner'), { recursive: true, force: true });
  const stubResult = service.applyIconStudio({
    projectRoot: stub,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    ...payload
  });
  assert.strictEqual(stubResult.ok, false, 'a windows/ folder without runner/resources is refused');
  assert.match(stubResult.message, /windows\/runner\/resources/, 'the refusal names the missing path');
  assert.deepStrictEqual(stubResult.writtenFiles, [], 'nothing was written');
  console.log('  ✓ a folder without its target path is refused before anything is written');

  // --- A transparent source keeps its alpha ---
  const transparent = makeProject(['web']);
  const transparentResult = service.applyIconStudio({
    projectRoot: transparent,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    ...payload,
    webIcons: {
      ...payload.webIcons,
      favicon: solidPngDataUrl(16, [0, 0, 0, 0])
    }
  });
  assert.strictEqual(transparentResult.ok, true, `a transparent source is accepted: ${transparentResult.message}`);
  const favicon = decodePng(fs.readFileSync(path.join(transparent, 'web', 'favicon.png')));
  assert.deepStrictEqual(pixelAt(favicon, 0, 0), [0, 0, 0, 0], 'the alpha channel survives the write');
  console.log('  ✓ a transparent source keeps its alpha channel');

  // --- A failure late in a multi-platform apply rolls everything back ---
  const rollback = makeProject(ALL_SIX);
  const goodRun = service.applyIconStudio({
    projectRoot: rollback,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    applyMacos: true,
    applyWeb: true,
    applyLinux: true,
    ...payload
  });
  assert.strictEqual(goodRun.ok, true, `the baseline apply should succeed: ${goodRun.message}`);
  const icoBefore = fs.readFileSync(path.join(rollback, 'windows', 'runner', 'resources', 'app_icon.ico'));
  const manifestBefore = fs.readFileSync(path.join(rollback, 'web', 'manifest.json'), 'utf8');
  const brokenPayload = fullPayload([9, 9, 9]);
  brokenPayload.macosIcons = brokenPayload.macosIcons.filter(icon => !(icon.size === 512 && icon.scale === 2));
  const failedRun = service.applyIconStudio({
    projectRoot: rollback,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    applyMacos: true,
    applyWeb: true,
    applyLinux: true,
    ...brokenPayload
  });
  assert.strictEqual(failedRun.ok, false, 'the broken macOS set fails the whole apply');
  assert.deepStrictEqual(
    fs.readFileSync(path.join(rollback, 'windows', 'runner', 'resources', 'app_icon.ico')),
    icoBefore,
    'the .ico written before the failure is restored'
  );
  assert.strictEqual(
    fs.readFileSync(path.join(rollback, 'web', 'manifest.json'), 'utf8'),
    manifestBefore,
    'the manifest written before the failure is restored'
  );
  assert.deepStrictEqual(
    pixelAt(decodePng(fs.readFileSync(path.join(rollback, 'linux', 'icons', 'hicolor', '16x16', 'apps', 'sample_app.png'))), 0, 0),
    [40, 90, 210, 255],
    'the Linux PNGs the failed run overwrote are restored to their previous pixels'
  );
  console.log('  ✓ a late failure restores every platform written before it');

  // --- Restoring the latest backup brings the previous icons back ---
  const restore = service.restoreLatestBackup(project);
  assert.strictEqual(restore.ok, true, `restore should succeed: ${restore.message}`);
  assert.deepStrictEqual(
    pixelAt(decodePng(fs.readFileSync(path.join(project, 'web', 'icons', 'Icon-512.png'))), 0, 0),
    [40, 90, 210, 255],
    'the restore returns the previous colour'
  );
  console.log('  ✓ the latest backup restores the previous icons');

  console.log('✅ Six-platform apply test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
