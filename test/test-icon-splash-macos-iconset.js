const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { MACOS_ICON_SLOTS, MACOS_ICON_FILES } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing the macOS AppIcon asset catalog...');

const roots = [];
function makeProject(contents) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-macos-icons-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  const dir = path.join(root, 'macos', 'Runner', 'Assets.xcassets', 'AppIcon.appiconset');
  fs.mkdirSync(dir, { recursive: true });
  if (contents !== undefined) fs.writeFileSync(path.join(dir, 'Contents.json'), contents, 'utf8');
  return root;
}

const APPSET = 'macos/Runner/Assets.xcassets/AppIcon.appiconset';

function macosIcons(color = [90, 40, 160]) {
  // Slots sharing a file must carry identical pixels, exactly like the studio's
  // single bake per pixel size.
  const byPixels = new Map();
  return MACOS_ICON_SLOTS.map(slot => {
    if (!byPixels.has(slot.pixels)) byPixels.set(slot.pixels, solidPngDataUrl(slot.pixels, color));
    return { filename: slot.filename, size: slot.size, scale: slot.scale, base64Png: byPixels.get(slot.pixels) };
  });
}

try {
  const service = new IconSplashStudioService();

  // --- A native apply writes the whole catalog ---
  const project = makeProject('{\n  "images" : [],\n  "info" : { "author" : "xcode", "version" : 1 }\n}\n');
  const result = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: macosIcons()
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);

  const dir = path.join(project, ...APPSET.split('/'));
  for (const filename of MACOS_ICON_FILES) {
    assert.ok(fs.existsSync(path.join(dir, filename)), `${filename} exists`);
  }
  assert.deepStrictEqual(
    fs.readdirSync(dir).sort(),
    [...MACOS_ICON_FILES, 'Contents.json'].sort(),
    'the catalog holds exactly the seven PNGs plus Contents.json'
  );
  for (const slot of MACOS_ICON_SLOTS) {
    const decoded = decodePng(fs.readFileSync(path.join(dir, slot.filename)));
    assert.deepStrictEqual(
      { width: decoded.width, height: decoded.height },
      { width: slot.pixels, height: slot.pixels },
      `${slot.filename} is ${slot.pixels}×${slot.pixels}`
    );
  }
  assert.deepStrictEqual(pixelAt(decodePng(fs.readFileSync(path.join(dir, 'app_icon_1024.png'))), 5, 5), [90, 40, 160, 255]);
  console.log('  ✓ native apply writes all seven PNGs at their exact pixel sizes');

  const contents = JSON.parse(fs.readFileSync(path.join(dir, 'Contents.json'), 'utf8'));
  assert.strictEqual(contents.images.length, 10, 'Contents.json lists all ten slots');
  assert.deepStrictEqual(
    contents.images.map(image => `${image.size}@${image.scale}`),
    ['16x16@1x', '16x16@2x', '32x32@1x', '32x32@2x', '128x128@1x', '128x128@2x', '256x256@1x', '256x256@2x', '512x512@1x', '512x512@2x'],
    'the slots are listed in Apple order'
  );
  for (const image of contents.images) {
    assert.strictEqual(image.idiom, 'mac', 'every slot is the mac idiom');
    assert.ok(MACOS_ICON_FILES.includes(image.filename), `${image.filename} is a file that exists`);
    assert.deepStrictEqual(Object.keys(image).sort(), ['filename', 'idiom', 'scale', 'size'], 'no stray keys per slot');
  }
  assert.deepStrictEqual(contents.info, { author: 'xcode', version: 1 }, 'the catalog keeps its info block');
  console.log('  ✓ Contents.json lists ten mac slots and keeps the existing info block');

  // --- Unknown top-level keys survive, images are replaced ---
  const annotated = makeProject('{"images":[{"filename":"stale.png"}],"properties":{"pre-rendered":true},"info":{"author":"xcode","version":1}}\n');
  const annotatedResult = service.applyIconStudio({
    projectRoot: annotated,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: macosIcons([0, 0, 0])
  });
  assert.strictEqual(annotatedResult.ok, true, `apply should succeed: ${annotatedResult.message}`);
  const annotatedContents = JSON.parse(
    fs.readFileSync(path.join(annotated, ...APPSET.split('/'), 'Contents.json'), 'utf8')
  );
  assert.deepStrictEqual(annotatedContents.properties, { 'pre-rendered': true }, 'a project-specific key is preserved');
  assert.strictEqual(annotatedContents.images.length, 10, 'the stale images array is replaced');
  assert.ok(
    !annotatedContents.images.some(image => image.filename === 'stale.png'),
    'the stale entry is gone'
  );
  console.log('  ✓ an annotated catalog keeps its extra keys and drops the stale images');

  // --- Changing the source changes every file ---
  const before = fs.readFileSync(path.join(project, ...APPSET.split('/'), 'app_icon_256.png'));
  service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: macosIcons([10, 200, 30])
  });
  const after = fs.readFileSync(path.join(project, ...APPSET.split('/'), 'app_icon_256.png'));
  assert.notStrictEqual(after.compare(before), 0, 'a different source rewrites the PNG');
  assert.deepStrictEqual(pixelAt(decodePng(after), 0, 0), [10, 200, 30, 255], 'the new colour is in the file');
  console.log('  ✓ a re-run replaces the PNGs and the pixels follow the source');

  // --- A broken Contents.json fails and rolls the whole set back ---
  const broken = makeProject('{ this is not json ');
  const brokenDir = path.join(broken, ...APPSET.split('/'));
  const sentinel = Buffer.from('previous-catalog-entry');
  fs.writeFileSync(path.join(brokenDir, 'app_icon_1024.png'), sentinel);
  const brokenResult = service.applyIconStudio({
    projectRoot: broken,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: macosIcons()
  });
  assert.strictEqual(brokenResult.ok, false, 'an unparseable Contents.json stops the apply');
  assert.match(brokenResult.message, /not valid JSON/, 'the error explains the manifest problem');
  assert.deepStrictEqual(
    fs.readFileSync(path.join(brokenDir, 'app_icon_1024.png')),
    sentinel,
    'the rollback restores the PNG the apply had already overwritten'
  );
  assert.strictEqual(
    fs.readFileSync(path.join(brokenDir, 'Contents.json'), 'utf8'),
    '{ this is not json ',
    'the broken Contents.json is left exactly as it was'
  );
  console.log('  ✓ a broken Contents.json fails the apply and rolls every file back');

  // --- Missing slots and conflicting shared files are refused ---
  const incomplete = macosIcons().filter(icon => !(icon.size === 512 && icon.scale === 2));
  const incompleteResult = service.applyIconStudio({
    projectRoot: makeProject('{"images":[]}'),
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: incomplete
  });
  assert.strictEqual(incompleteResult.ok, false, 'an incomplete slot set is refused');
  assert.match(incompleteResult.message, /512x512@2x/, 'the error names the missing slot');

  const conflicting = macosIcons();
  const sharedIndex = conflicting.findIndex(icon => icon.filename === 'app_icon_32.png');
  assert.strictEqual(
    conflicting.filter(icon => icon.filename === 'app_icon_32.png').length,
    2,
    'two slots share app_icon_32.png'
  );
  conflicting[sharedIndex] = { ...conflicting[sharedIndex], base64Png: solidPngDataUrl(32, [1, 2, 3]) };
  const conflictResult = service.applyIconStudio({
    projectRoot: makeProject('{"images":[]}'),
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: conflicting
  });
  assert.strictEqual(conflictResult.ok, false, 'two different images for one file are refused');
  assert.match(conflictResult.message, /app_icon_32\.png/, 'the error names the shared file');
  console.log('  ✓ missing slots and conflicting shared files are refused');

  // --- Package mode emits the macos block and ships the baked master ---
  const pkg = makeProject('{"images":[],"info":{"author":"xcode","version":1}}\n');
  const pkgResult = service.applyIconStudio({
    projectRoot: pkg,
    mode: 'packages',
    applyAndroid: false,
    applyIos: false,
    applyMacos: true,
    macosIcons: macosIcons(),
    platformBakedIcons: { macos: { filename: 'icon_macos.png', base64Png: solidPngDataUrl(1024, [90, 40, 160]) } },
    platformBakePaths: { macos: 'assets/air_flutter_icon/icon_macos.png' }
  });
  assert.strictEqual(pkgResult.ok, true, `package apply should succeed: ${pkgResult.message}`);
  const pubspec = fs.readFileSync(path.join(pkg, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, / {2}macos:\n {4}generate: true/, 'macos.generate is true');
  assert.match(pubspec, /image_path: "assets\/air_flutter_icon\/icon_macos\.png"/, 'the baked master is referenced');
  assert.ok(fs.existsSync(path.join(pkg, 'assets', 'air_flutter_icon', 'icon_macos.png')), 'the master is written');
  assert.strictEqual(
    fs.existsSync(path.join(pkg, ...APPSET.split('/'), 'app_icon_16.png')),
    false,
    'package mode leaves the catalog to flutter_launcher_icons'
  );
  console.log('  ✓ package mode emits the macos block instead of writing the catalog');

  console.log('✅ macOS AppIcon test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
