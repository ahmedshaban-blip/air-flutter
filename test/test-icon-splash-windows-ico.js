const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WINDOWS_ICO_SIZES, buildIco } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng, readPngSize, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing the Windows multi-size .ico...');

const roots = [];
function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-windows-ico-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  fs.mkdirSync(path.join(root, 'windows', 'runner', 'resources'), { recursive: true });
  return root;
}

const ICO_PATH = 'windows/runner/resources/app_icon.ico';

function windowsIcons(color = [20, 120, 220]) {
  return WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: solidPngDataUrl(size, color) }));
}

/** Parses an .ico into its directory entries plus the payload slices. */
function parseIco(buffer) {
  assert.strictEqual(buffer.readUInt16LE(0), 0, 'ICONDIR reserved field is 0');
  assert.strictEqual(buffer.readUInt16LE(2), 1, 'ICONDIR type is 1 (icon)');
  const count = buffer.readUInt16LE(4);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const at = 6 + i * 16;
    entries.push({
      width: buffer.readUInt8(at),
      height: buffer.readUInt8(at + 1),
      colours: buffer.readUInt8(at + 2),
      reserved: buffer.readUInt8(at + 3),
      planes: buffer.readUInt16LE(at + 4),
      bitCount: buffer.readUInt16LE(at + 6),
      bytes: buffer.readUInt32LE(at + 8),
      offset: buffer.readUInt32LE(at + 12)
    });
  }
  return { count, entries, header: 6 + count * 16 };
}

try {
  const service = new IconSplashStudioService();

  // --- A native apply writes a real multi-size ICO ---
  const project = makeProject();
  const result = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: windowsIcons()
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);
  assert.deepStrictEqual(result.writtenFiles, [ICO_PATH], 'the .ico is the only file written');

  const icoPath = path.join(project, ...ICO_PATH.split('/'));
  assert.ok(fs.existsSync(icoPath), 'windows/runner/resources/app_icon.ico exists');
  const ico = fs.readFileSync(icoPath);
  const parsed = parseIco(ico);
  assert.strictEqual(parsed.count, 10, 'the .ico carries ten images');
  assert.deepStrictEqual(
    parsed.entries.map(entry => (entry.width === 0 ? 256 : entry.width)),
    [16, 20, 24, 32, 40, 48, 64, 96, 128, 256],
    'the directory lists 16, 20, 24, 32, 40, 48, 64, 96, 128 and 256 px in ascending order'
  );
  for (const entry of parsed.entries) {
    const size = entry.width === 0 ? 256 : entry.width;
    assert.strictEqual(entry.height, entry.width, `${size} px entry is square`);
    assert.strictEqual(entry.colours, 0, `${size} px entry has no palette`);
    assert.strictEqual(entry.reserved, 0, `${size} px entry reserved byte is 0`);
    assert.strictEqual(entry.planes, 1, `${size} px entry has one colour plane`);
    assert.strictEqual(entry.bitCount, 32, `${size} px entry declares 32 bits per pixel`);
    const payload = ico.subarray(entry.offset, entry.offset + entry.bytes);
    assert.strictEqual(payload.toString('hex', 0, 8), '89504e470d0a1a0a', `${size} px entry is PNG-compressed`);
    const dimensions = readPngSize(payload);
    assert.deepStrictEqual(dimensions, { width: size, height: size }, `${size} px entry decodes to ${size}×${size}`);
    assert.deepStrictEqual(
      pixelAt(decodePng(payload), 0, 0),
      [20, 120, 220, 255],
      `${size} px entry carries the baked pixel`
    );
  }
  const last = parsed.entries[parsed.entries.length - 1];
  assert.strictEqual(
    last.offset + last.bytes,
    ico.length,
    'the directory accounts for the whole file with no trailing bytes'
  );
  console.log('  ✓ native apply writes a valid seven-entry .ico');

  // --- Changing the source changes the output ---
  const firstBytes = Buffer.from(ico);
  const rerun = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: windowsIcons([250, 40, 40])
  });
  assert.strictEqual(rerun.ok, true, 're-running over an existing .ico succeeds');
  const secondBytes = fs.readFileSync(icoPath);
  assert.notStrictEqual(secondBytes.compare(firstBytes), 0, 'a different source produces a different .ico');
  const reparsed = parseIco(secondBytes);
  assert.strictEqual(reparsed.count, 10, 'the rewrite keeps ten entries');
  const smallest = secondBytes.subarray(reparsed.entries[0].offset, reparsed.entries[0].offset + reparsed.entries[0].bytes);
  assert.deepStrictEqual(pixelAt(decodePng(smallest), 0, 0), [250, 40, 40, 255], 'the new colour is in the file');
  console.log('  ✓ a re-run replaces the .ico and the pixels follow the source');

  // --- Non-square and wrong-size payloads are refused, not written ---
  const square = makeProject();
  fs.mkdirSync(path.join(square, 'windows', 'runner', 'resources'), { recursive: true });
  const previous = Buffer.from([1, 2, 3, 4]);
  fs.writeFileSync(path.join(square, ...ICO_PATH.split('/')), previous);
  const badIcons = windowsIcons();
  badIcons[2] = { size: 32, base64Png: require('./helpers/png-fixture').encodePng(32, 16, Buffer.alloc(32 * 16 * 4, 255)).toString('base64') };
  const badResult = service.applyIconStudio({
    projectRoot: square,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: badIcons
  });
  assert.strictEqual(badResult.ok, false, 'a non-square 32 px image is refused');
  assert.match(badResult.message, /32×32/, 'the error states the required size');
  assert.deepStrictEqual(
    fs.readFileSync(path.join(square, ...ICO_PATH.split('/'))),
    previous,
    'the existing .ico is untouched after the refusal'
  );

  const tiny = windowsIcons();
  tiny[0] = { size: 16, base64Png: solidPngDataUrl(8, [0, 0, 0]) };
  const tinyResult = service.applyIconStudio({
    projectRoot: square,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: tiny
  });
  assert.strictEqual(tinyResult.ok, false, 'a tiny source that does not match the slot is refused');
  assert.match(tinyResult.message, /16×16/, 'the error names the 16 px slot');

  const missing = windowsIcons().filter(icon => icon.size !== 256);
  const missingResult = service.applyIconStudio({
    projectRoot: square,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: missing
  });
  // An incomplete set is written, not refused: the .ico always exists when at
  // least one image arrived, and the writer records which sizes were missing.
  assert.strictEqual(missingResult.ok, true, 'a set missing sizes is still written');
  assert.ok(missingResult.writtenFiles.includes('windows/runner/resources/app_icon.ico'), 'the .ico is written from what arrived');
  console.log('  ✓ non-square and tiny payloads are refused; an incomplete set still writes the .ico');

  // --- The builder itself rejects duplicates and out-of-range sizes ---
  assert.throws(
    () => buildIco([{ size: 16, png: Buffer.from(solidPngDataUrl(16, [0, 0, 0]).split(',')[1], 'base64') }, { size: 16, png: Buffer.from(solidPngDataUrl(16, [0, 0, 0]).split(',')[1], 'base64') }]),
    /already has a 16 px image/,
    'duplicate sizes are rejected'
  );
  assert.throws(
    () => buildIco([{ size: 512, png: Buffer.from(solidPngDataUrl(16, [0, 0, 0]).split(',')[1], 'base64') }]),
    /outside 1–256/,
    'sizes above 256 are rejected'
  );
  console.log('  ✓ the ICO builder rejects duplicates and oversized entries');

  // --- Package mode emits the windows block ---
  const pkg = makeProject();
  const pkgResult = service.applyIconStudio({
    projectRoot: pkg,
    mode: 'packages',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true,
    windowsIcons: windowsIcons(),
    platformBakedIcons: { windows: { filename: 'icon_windows.png', base64Png: solidPngDataUrl(1024, [20, 120, 220]) } },
    platformBakePaths: { windows: 'assets/air_flutter_icon/icon_windows.png' }
  });
  assert.strictEqual(pkgResult.ok, true, `package apply should succeed: ${pkgResult.message}`);
  const pubspec = fs.readFileSync(path.join(pkg, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, /flutter_launcher_icons:/, 'the config block is written');
  assert.match(pubspec, / {2}windows:\n {4}generate: true/, 'windows.generate is true');
  assert.match(pubspec, / {4}image_path: "assets\/air_flutter_icon\/icon_windows\.png"/, 'the baked master is referenced');
  assert.match(pubspec, / {4}icon_size: 256/, 'icon_size defaults to 256 so the package ships a usable .ico');
  assert.ok(
    fs.existsSync(path.join(pkg, 'assets', 'air_flutter_icon', 'icon_windows.png')),
    'the baked master is written for the package to read'
  );
  assert.strictEqual(
    fs.existsSync(path.join(pkg, ...ICO_PATH.split('/'))),
    false,
    'package mode leaves the .ico to flutter_launcher_icons'
  );
  console.log('  ✓ package mode emits the windows block instead of writing the .ico');

  console.log('✅ Windows .ico test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
