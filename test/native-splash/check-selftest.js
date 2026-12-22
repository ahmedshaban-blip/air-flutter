'use strict';
/**
 * Self-test for the native splash harness.
 *
 * It never calls the writer. It proves the harness itself is trustworthy:
 * the expectations accept a correct artifact tree, and every assertion fails
 * loudly (naming the path and the numbers) when the tree is wrong. Run this
 * before trusting a green run of run.js.
 *
 *   node test/native-splash/check-selftest.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const png = require('./png');
const { buildExpectations } = require('./expected');
const { checkTree, materializeExpectations } = require('./checks');
const { cases } = require('./cases');

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}`);
    console.log(`  ${error.message.split('\n').join('\n  ')}`);
  }
}

function freshCase(name) {
  const testCase = cases().find(entry => entry.name === name);
  assert(testCase, `unknown case ${name}`);
  const expectations = buildExpectations({ config: testCase.config, payload: testCase.payload, masters: testCase.masters });
  return { testCase, expectations };
}

function materialize(testCase, expectations) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `native-splash-selftest-${testCase.name}-`));
  const sources = {};
  if (testCase.masters.background) {
    sources.background_image = png.solidPng(testCase.masters.background.width, testCase.masters.background.height, testCase.masters.background.colour);
  }
  if (testCase.masters.darkBackground) {
    sources.background_image_dark = png.solidPng(testCase.masters.darkBackground.width, testCase.masters.darkBackground.height, testCase.masters.darkBackground.colour);
  }
  materializeExpectations(root, expectations.files, { sources });
  return { root, sources };
}

// ---------------------------------------------------------------- matrix math
test('density math matches flutter_native_splash (trunc(src * scale / 4))', () => {
  const { expectations } = freshCase('light-only');
  const size = file => expectations.files.find(entry => entry.path === file);
  assert.strictEqual(size('android/app/src/main/res/drawable-mdpi/splash.png').width, 256);
  assert.strictEqual(size('android/app/src/main/res/drawable-hdpi/splash.png').width, 384);
  assert.strictEqual(size('android/app/src/main/res/drawable-xhdpi/splash.png').width, 512);
  assert.strictEqual(size('android/app/src/main/res/drawable-xxhdpi/splash.png').width, 768);
  assert.strictEqual(size('android/app/src/main/res/drawable-xxxhdpi/splash.png').width, 1024);
  assert.strictEqual(size('android/app/src/main/res/drawable-mdpi-v31/android12splash.png').width, 288);
  assert.strictEqual(size('android/app/src/main/res/drawable-xxxhdpi-v31/android12splash.png').width, 1152);
  assert.strictEqual(size('ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage.png').width, 256);
  assert.strictEqual(size('ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png').width, 768);
});

test('truncation, not rounding, on an odd source size', () => {
  const expectations = buildExpectations({
    config: { android: true, ios: true, image: 'x', color: '#FFFFFF', android_12: { image: 'y' } },
    payload: { fullscreen: true },
    masters: { artwork: { width: 129, height: 129 }, android12: { width: 129, height: 129 } }
  });
  const hdpi = expectations.files.find(entry => entry.path.endsWith('drawable-hdpi/splash.png'));
  assert.strictEqual(hdpi.width, 48, 'trunc(129 * 1.5 / 4) is 48');
});

test('min-sdk branches the Android file set', () => {
  const sdk21 = freshCase('min-sdk-21').expectations.files.map(entry => entry.path);
  assert(!sdk21.some(file => file.includes('drawable-v21')), 'minSdk 21 must not write drawable-v21');
  assert(sdk21.includes('android/app/src/main/res/values-v31/styles.xml'), 'minSdk 21 still writes values-v31');
  const sdk31 = freshCase('min-sdk-31').expectations.files.map(entry => entry.path);
  assert(!sdk31.some(file => file.includes('values-v31')), 'minSdk 31 must not write values-v31');
});

test('platform toggles empty the expected tree', () => {
  const off = freshCase('platforms-off').expectations.files;
  assert.strictEqual(off.length, 0, `expected no artifacts, got ${off.length}`);
  const iosOnly = freshCase('ios-only').expectations.files.map(entry => entry.path);
  assert(!iosOnly.some(file => file.startsWith('android/')), 'android:false must expect no Android files');
});

// ------------------------------------------------------------ accept a good tree
test('a correct artifact tree passes every check', () => {
  for (const name of ['light-only', 'light-and-dark', 'branding-and-icon-background', 'edge-extreme-wide', 'edge-ios-1x-only-project']) {
    const { testCase, expectations } = freshCase(name);
    const { root, sources } = materialize(testCase, expectations);
    const result = checkTree(root, expectations.files, { sources });
    assert.strictEqual(result.failures.length, 0, `${name}: ${JSON.stringify(result.failures.slice(0, 3), null, 2)}`);
    assert.strictEqual(result.passes, expectations.files.length);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------- reject broken trees
test('a missing file fails by path', () => {
  const { testCase, expectations } = freshCase('light-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable-xhdpi/splash.png';
  fs.rmSync(path.join(root, victim));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert.strictEqual(result.failures[0].path, victim);
  assert(/missing file/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a wrong pixel size fails with both sizes', () => {
  const { testCase, expectations } = freshCase('light-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable-xhdpi/splash.png';
  fs.writeFileSync(path.join(root, victim), png.discPng(1024, 1024, '#F97316', 600));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/expected 512x512, got 1024x1024/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a squashed aspect ratio fails on the tall source', () => {
  const { testCase, expectations } = freshCase('edge-extreme-tall');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable-xxxhdpi/splash.png';
  fs.writeFileSync(path.join(root, victim), png.solidPng(512, 512, '#F97316'));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/expected 512x2048, got 512x512/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('artwork outside the Android 12 circle fails with the distance', () => {
  const { testCase, expectations } = freshCase('light-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable-xxxhdpi-v31/android12splash.png';
  fs.writeFileSync(path.join(root, victim), png.solidPng(1152, 1152, '#F97316'));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/leaves the Android 12 circle/.test(result.failures[0].message), result.failures[0].message);
  assert(/1152 px asset/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a catalogue missing the 3x entry fails by entry name', () => {
  const { testCase, expectations } = freshCase('light-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'ios/Runner/Assets.xcassets/LaunchImage.imageset/Contents.json';
  const parsed = JSON.parse(fs.readFileSync(path.join(root, victim), 'utf8'));
  parsed.images = parsed.images.filter(image => image.scale !== '3x');
  fs.writeFileSync(path.join(root, victim), JSON.stringify(parsed));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/missing LaunchImage@3x.png @3x/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a resized background image fails the byte-copy check', () => {
  const { testCase, expectations } = freshCase('background-image-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable/background.png';
  fs.writeFileSync(path.join(root, victim), png.solidPng(1080, 1920, '#0F172A').subarray(0, 200));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/byte copy of background_image/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a wrong colour fails the 1x1 fill check', () => {
  const { testCase, expectations } = freshCase('light-only');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable/background.png';
  fs.writeFileSync(path.join(root, victim), png.solidPng(1, 1, '#FF0000'));
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/expected the colour #0EA5E9/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

test('missing XML attributes fail by snippet', () => {
  const { testCase, expectations } = freshCase('alignment-options');
  const { root, sources } = materialize(testCase, expectations);
  const victim = 'android/app/src/main/res/drawable/launch_background.xml';
  fs.writeFileSync(path.join(root, victim), '<layer-list><item android:drawable="@drawable/background"/></layer-list>');
  const result = checkTree(root, expectations.files, { sources });
  assert.strictEqual(result.failures.length, 1);
  assert(/android:gravity/.test(result.failures[0].message), result.failures[0].message);
  fs.rmSync(root, { recursive: true, force: true });
});

console.log(`\n${failures ? `${failures} self-test(s) failed` : 'all harness self-tests passed'}`);
process.exit(failures ? 1 : 0);
