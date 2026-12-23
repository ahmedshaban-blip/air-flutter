const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WINDOWS_ICO_SIZES } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng } = require('./helpers/png-fixture');

console.log('🧪 Windows .ico: ten sizes in both modes, and a single-size package file is replaced...');

const EXPECTED = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

const makeProject = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-ico-sizes-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: demo\nversion: 1.0.0+1\n');
  fs.mkdirSync(path.join(root, 'windows', 'runner', 'resources'), { recursive: true });
  return root;
};

/** Parses the ICONDIR and every ICONDIRENTRY, so the count and sizes come from the bytes. */
const parseIco = file => {
  const buffer = fs.readFileSync(file);
  const count = buffer.readUInt16LE(4);
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 16;
    const storedWidth = buffer[at];
    const storedHeight = buffer[at + 1];
    const bytes = buffer.readUInt32LE(at + 8);
    const offset = buffer.readUInt32LE(at + 12);
    const data = buffer.subarray(offset, offset + bytes);
    const isPng = data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    entries.push({
      storedWidth,
      storedHeight,
      size: storedWidth === 0 ? 256 : storedWidth,
      planes: buffer.readUInt16LE(at + 4),
      bitCount: buffer.readUInt16LE(at + 6),
      isPng,
      pngWidth: isPng ? decodePng(data).width : null
    });
  }
  return { reserved: buffer.readUInt16LE(0), type: buffer.readUInt16LE(2), count, entries };
};

const windowsIcons = () => WINDOWS_ICO_SIZES.map(size => ({ size, base64Png: solidPngDataUrl(size, [30, 60, 220]) }));

// --- The size list itself ---------------------------------------------------
assert.deepStrictEqual([...WINDOWS_ICO_SIZES], EXPECTED, 'the Windows size list is the ten sizes, ascending');

// --- Native mode -----------------------------------------------------------
const nativeProject = makeProject();
const nativeRun = new IconSplashStudioService().applyIconStudio({
  projectRoot: nativeProject,
  mode: 'native',
  applyAndroid: false,
  applyIos: false,
  applyWindows: true,
  applyMacos: false,
  applyWeb: false,
  applyLinux: false,
  backgroundColorHex: '#101820',
  windowsIcons: windowsIcons()
});
assert.strictEqual(nativeRun.ok, true, `native apply should succeed: ${nativeRun.message}`);
const nativeIco = path.join(nativeProject, 'windows', 'runner', 'resources', 'app_icon.ico');
const nativeParsed = parseIco(nativeIco);
assert.strictEqual(nativeParsed.reserved, 0, 'native: reserved field is 0');
assert.strictEqual(nativeParsed.type, 1, 'native: the container is an icon');
assert.deepStrictEqual(nativeParsed.entries.map(entry => entry.size), EXPECTED, 'native: ten entries, ascending');
assert.strictEqual(nativeParsed.entries.at(-1).storedWidth, 0, 'native: 256 is stored as 0 in the width byte');
for (const entry of nativeParsed.entries) {
  assert.strictEqual(entry.planes, 1, `native: ${entry.size} px has one colour plane`);
  assert.strictEqual(entry.bitCount, 32, `native: ${entry.size} px is 32 bpp`);
  assert.strictEqual(entry.isPng, true, `native: ${entry.size} px is a PNG entry`);
  assert.strictEqual(entry.pngWidth, entry.size, `native: the ${entry.size} px entry really holds a ${entry.size} px PNG`);
}
console.log(`  ✓ native: ${nativeParsed.count} entries — ${nativeParsed.entries.map(entry => entry.size).join(', ')}`);

// --- Package mode: the package's single-size file is replaced --------------
const packageProject = makeProject();
const icoPath = path.join(packageProject, 'windows', 'runner', 'resources', 'app_icon.ico');
// What flutter_launcher_icons leaves behind: one 256 image.
const singlePng = Buffer.from(solidPngDataUrl(256, [200, 40, 40]).split(',')[1], 'base64');
const singleEntry = Buffer.alloc(16);
singleEntry.writeUInt8(0, 0); // 256 px, stored as 0
singleEntry.writeUInt8(0, 1);
singleEntry.writeUInt16LE(1, 4);
singleEntry.writeUInt16LE(32, 6);
singleEntry.writeUInt32LE(singlePng.length, 8);
singleEntry.writeUInt32LE(22, 12);
const single = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), singleEntry, singlePng]);
fs.writeFileSync(icoPath, single);
assert.strictEqual(parseIco(icoPath).count, 1, 'the package file starts as a single image');

const service = new IconSplashStudioService();
const replaced = service.writePackageWindowsIcon({
  projectRoot: packageProject,
  applyWindows: true,
  windowsIcons: windowsIcons()
});
assert.strictEqual(replaced.ok, true, `package mode should replace the file: ${replaced.message}`);
assert.strictEqual(replaced.path, 'windows/runner/resources/app_icon.ico');
const packageParsed = parseIco(icoPath);
assert.deepStrictEqual(packageParsed.entries.map(entry => entry.size), EXPECTED, 'package mode: the same ten entries as native');
console.log(`  ✓ package: ${packageParsed.count} entries — ${packageParsed.entries.map(entry => entry.size).join(', ')}`);

// --- A partial set is written, never thrown away ---------------------------
// The size list can grow without every caller producing the new entry: an .ico
// with the sizes that arrived beats no icon at all.
const partialProject = makeProject();
const partialRun = new IconSplashStudioService().applyIconStudio({
  projectRoot: partialProject,
  mode: 'native',
  applyAndroid: false,
  applyIos: false,
  applyWindows: true,
  applyMacos: false,
  applyWeb: false,
  applyLinux: false,
  backgroundColorHex: '#101820',
  windowsIcons: windowsIcons().filter(icon => icon.size === 256)
});
assert.strictEqual(partialRun.ok, true, 'a payload with only the 256 px image still produces a file');
const partialIco = parseIco(path.join(partialProject, 'windows', 'runner', 'resources', 'app_icon.ico'));
assert.deepStrictEqual(partialIco.entries.map(entry => entry.size), [256], 'the partial file carries the one size it was given');

// --- Honest failures -------------------------------------------------------
const noIcons = service.writePackageWindowsIcon({ projectRoot: packageProject, applyWindows: true, windowsIcons: [] });
assert.strictEqual(noIcons.ok, false, 'package mode without Windows icons reports a failure');
assert.match(noIcons.message, /single-size file may be in place/, 'and says the package file may still be there');

const noFolder = service.writePackageWindowsIcon({
  projectRoot: fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-ico-nofolder-')),
  applyWindows: true,
  windowsIcons: windowsIcons()
});
assert.strictEqual(noFolder.ok, false, 'a project without windows/runner/resources reports a failure');
assert.match(noFolder.message, /could not be written/, 'and says the write failed');

const windowsUnselected = service.writePackageWindowsIcon({ projectRoot: packageProject, applyWindows: false, windowsIcons: [] });
assert.strictEqual(windowsUnselected.ok, true, 'an unselected Windows platform is not a failure');

console.log('🎉 the Windows .ico carries all ten sizes in both modes, and a missing one is reported, not hidden');
