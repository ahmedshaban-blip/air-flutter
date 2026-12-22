const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { writeNativeIosSplash } = require('../out/domain/icon-splash-studio/native-splash-ios');

console.log('🧪 Testing the native (package-free) iOS splash writer...');

// --- tiny PNG builder, so the test owns its fixtures ----------------------
let crcTable;
const crc32 = buffer => {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      crcTable[index] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
};
const encode = (width, height, pixelAt) => {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixelAt(x, y);
      const offset = y * (width * 4 + 1) + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
};
const solidPng = (width, height, color) => encode(width, height, () => color);

// A 2×2 image whose four quadrants differ, so a 1×1 result proves area averaging.
const quadrantPng = () =>
  encode(2, 2, (x, y) =>
    x === 0 && y === 0 ? [255, 0, 0, 255] : x === 1 && y === 0 ? [0, 255, 0, 255] : x === 0 ? [0, 0, 255, 255] : [255, 255, 255, 255]
  );

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDisplayName</key>
	<string>Sample</string>
	<key>UIStatusBarHidden</key>
	<string>true</string>
</dict>
</plist>
`;

const roots = [];
const makeProject = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-native-ios-splash-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\n');
  fs.mkdirSync(path.join(root, 'ios', 'Runner', 'Base.lproj'), { recursive: true });
  fs.writeFileSync(path.join(root, 'ios', 'Runner', 'Info.plist'), PLIST);
  return root;
};
const writePng = (root, relativePath, buffer) => {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return relativePath;
};
const read = (root, relativePath) => fs.readFileSync(path.join(root, ...relativePath.split('/')));
const exists = (root, relativePath) => fs.existsSync(path.join(root, ...relativePath.split('/')));
const pngSize = (root, relativePath) => {
  const bytes = read(root, relativePath);
  assert.deepStrictEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), `${relativePath} is a PNG`);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};
const contents = (root, relativePath) => JSON.parse(read(root, relativePath).toString('utf8'));
const launchImage = 'ios/Runner/Assets.xcassets/LaunchImage.imageset';
const launchBackground = 'ios/Runner/Assets.xcassets/LaunchBackground.imageset';
const branding = 'ios/Runner/Assets.xcassets/BrandingImage.imageset';
const storyboard = 'ios/Runner/Base.lproj/LaunchScreen.storyboard';

(async () => {
  try {
    // --- 1. light only ----------------------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [20, 40, 60, 255]));
      const result = await writeNativeIosSplash(root, { image, color: '#0A1B2C' });

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [256, 256], '1x is master / 4');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@2x.png`), [512, 512], '2x is master / 2');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [768, 768], '3x is master × 3/4');

      const imageContents = contents(root, `${launchImage}/Contents.json`);
      assert.strictEqual(imageContents.images.length, 3, 'light-only Contents.json lists one image per scale');
      assert.ok(imageContents.images.every(entry => !entry.appearances), 'no dark appearance without a dark image');
      assert.strictEqual(imageContents.info.author, 'xcode');
      assert.strictEqual(exists(root, `${launchImage}/LaunchImageDark.png`), false);

      assert.deepStrictEqual(pngSize(root, `${launchBackground}/background.png`), [1, 1], 'colour background is a 1×1 PNG');
      assert.strictEqual(exists(root, `${launchBackground}/darkbackground.png`), false, 'no dark background without a dark colour');

      const board = read(root, storyboard).toString('utf8');
      assert.ok(board.includes('image="LaunchImage"'), 'storyboard wires the LaunchImage asset');
      assert.ok(board.includes('image="LaunchBackground"'), 'storyboard wires the LaunchBackground asset');
      assert.ok(board.includes('contentMode="center"'), 'storyboard defaults to center content mode');
      assert.ok(board.includes('<image name="LaunchImage" width="1024" height="1024"/>'), 'resource carries the source size');
      assert.ok(!board.includes('BrandingImage'), 'no branding view without branding artwork');
      assert.ok(!fs.existsSync(path.join(root, branding)), 'no branding asset catalog without branding artwork');

      const plist = read(root, 'ios/Runner/Info.plist').toString('utf8');
      assert.ok(plist.includes('<key>UIStatusBarHidden</key>\n\t<false/>'), 'fullscreen off writes UIStatusBarHidden false');
      assert.ok(!plist.includes('UIViewControllerBasedStatusBarAppearance'), 'the view-controller key only appears for fullscreen');
      assert.ok(plist.includes('<key>CFBundleDisplayName</key>'), 'the rest of the plist is untouched');
      assert.ok(result.writtenFiles.includes(storyboard));
      assert.strictEqual(result.skipped, undefined);
      assert.deepStrictEqual(result.warnings, [], 'opaque artwork produces no warning');
    }

    // --- 2. dark only -----------------------------------------------------
    {
      const root = makeProject();
      const darkImage = writePng(root, 'assets/splash_dark.png', solidPng(512, 512, [10, 10, 10, 255]));
      const result = await writeNativeIosSplash(root, { image_dark: darkImage, color: '#FFFFFF' });

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImageDark.png`), [128, 128], 'dark 1x scales from the dark master');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImageDark@3x.png`), [384, 384], 'dark 3x scales from the dark master');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [1, 1], 'no light artwork falls back to the 1×1 placeholder');

      const imageContents = contents(root, `${launchImage}/Contents.json`);
      assert.strictEqual(imageContents.images.length, 6, 'dark mode adds one appearance entry per scale');
      const darkEntries = imageContents.images.filter(entry => entry.appearances);
      assert.strictEqual(darkEntries.length, 3);
      assert.ok(darkEntries.every(entry => entry.appearances[0].appearance === 'luminosity' && entry.appearances[0].value === 'dark'));
      assert.deepStrictEqual(
        darkEntries.map(entry => entry.filename),
        ['LaunchImageDark.png', 'LaunchImageDark@2x.png', 'LaunchImageDark@3x.png']
      );

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@2x.png`), [1, 1], 'the light placeholder is 1×1 at every scale');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [1, 1]);

      const board = read(root, storyboard).toString('utf8');
      assert.ok(board.includes('<image name="LaunchImage" width="1" height="1"/>'), 'placeholder source size reaches the storyboard');
      assert.ok(board.includes('image="LaunchImage"'), 'the storyboard still points at the launch image slot');
      assert.deepStrictEqual(result.warnings, [], 'a dark-only project is a normal state, not a warning');
    }

    // --- 3. light + dark --------------------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [1, 2, 3, 255]));
      const image_dark = writePng(root, 'assets/splash_dark.png', solidPng(1024, 1024, [4, 5, 6, 255]));
      const result = await writeNativeIosSplash(root, { image, image_dark, color: '#112233', color_dark: '#000000' });

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [768, 768]);
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImageDark@3x.png`), [768, 768]);
      assert.strictEqual(contents(root, `${launchImage}/Contents.json`).images.length, 6);

      const backgroundContents = contents(root, `${launchBackground}/Contents.json`);
      assert.deepStrictEqual(backgroundContents.images[1].appearances[0], { appearance: 'luminosity', value: 'dark' });
      assert.strictEqual(backgroundContents.images[1].filename, 'darkbackground.png');
      assert.deepStrictEqual(pngSize(root, `${launchBackground}/darkbackground.png`), [1, 1], 'dark colour becomes its own 1×1 PNG');
      assert.ok(result.writtenFiles.length >= 9);
    }

    // --- 4. background image present, then removed ------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [9, 9, 9, 255]));
      const backgroundSource = solidPng(640, 1280, [200, 100, 50, 255]);
      const background_image = writePng(root, 'assets/background.png', backgroundSource);
      await writeNativeIosSplash(root, { image, background_image, fullscreen: true });

      assert.deepStrictEqual(
        read(root, `${launchBackground}/background.png`).equals(backgroundSource),
        true,
        'a PNG background image is copied byte for byte, like the package'
      );
      const backgroundContents = contents(root, `${launchBackground}/Contents.json`);
      assert.strictEqual(backgroundContents.images[0].filename, 'background.png');
      assert.strictEqual(backgroundContents.images[0].scale, '1x');
      assert.strictEqual(backgroundContents.images.length, 3, 'light background catalog keeps its empty 2x/3x slots');
      assert.strictEqual(exists(root, `${launchBackground}/darkbackground.png`), false);

      const plist = read(root, 'ios/Runner/Info.plist').toString('utf8');
      assert.ok(plist.includes('<key>UIStatusBarHidden</key>\n\t<true/>'), 'fullscreen hides the status bar');
      assert.ok(
        plist.includes('<key>UIViewControllerBasedStatusBarAppearance</key>\n\t<false/>'),
        'fullscreen stops the view controller overriding it'
      );
      assert.strictEqual(plist.match(/UIStatusBarHidden/g).length, 1, 'the existing key is replaced, not duplicated');
    }

    // --- 4b. background image wins over the colour -----------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [5, 5, 5, 255]));
      const backgroundSource = solidPng(1080, 1920, [180, 60, 20, 255]);
      const darkBackgroundSource = solidPng(1080, 2400, [10, 20, 30, 255]);
      const background_image = writePng(root, 'assets/background.png', backgroundSource);
      const background_image_dark = writePng(root, 'assets/background_dark.png', darkBackgroundSource);
      // The native caller keeps `color` in the merged config even when a background
      // image takes over the layer. Testing the colour first shipped a 1x1 bug.
      await writeNativeIosSplash(root, {
        image,
        color: '#F4A261',
        color_dark: '#111111',
        background_image,
        background_image_dark
      });

      assert.deepStrictEqual(
        pngSize(root, `${launchBackground}/background.png`),
        [1080, 1920],
        'a configured background image is written at its own size, not as a 1x1 colour'
      );
      assert.ok(
        read(root, `${launchBackground}/background.png`).equals(backgroundSource),
        'the background image is copied, not replaced by the colour'
      );
      assert.deepStrictEqual(
        pngSize(root, `${launchBackground}/darkbackground.png`),
        [1080, 2400],
        'the dark background image is written at its own size too'
      );
      assert.ok(read(root, `${launchBackground}/darkbackground.png`).equals(darkBackgroundSource));
      const backgroundContents = contents(root, `${launchBackground}/Contents.json`);
      assert.strictEqual(backgroundContents.images[0].filename, 'background.png');
      assert.strictEqual(backgroundContents.images[1].filename, 'darkbackground.png');
    }

    // --- 5. non-square source --------------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/wide.png', solidPng(800, 400, [30, 60, 90, 255]));
      await writeNativeIosSplash(root, { image, color: '#FFFFFF', ios_content_mode: 'scaleAspectFit' });

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [200, 100], '1x keeps the aspect ratio');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@2x.png`), [400, 200]);
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [600, 300]);
      const board = read(root, storyboard).toString('utf8');
      assert.ok(board.includes('contentMode="scaleAspectFit"'), 'ios_content_mode reaches the storyboard');
      assert.ok(board.includes('<image name="LaunchImage" width="800" height="400"/>'), 'resource keeps the non-square source size');
    }

    // --- 6. source that needs scaling ------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/tiny.png', solidPng(8, 4, [255, 0, 0, 255]));
      await writeNativeIosSplash(root, { image, color: '#FFFFFF' });
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [2, 1], 'tiny source still produces a valid 1x');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [6, 3]);

      const averaged = makeProject();
      const quadrants = writePng(averaged, 'assets/quadrants.png', quadrantPng());
      await writeNativeIosSplash(averaged, { image: quadrants, color: '#FFFFFF' });
      assert.deepStrictEqual(pngSize(averaged, `${launchImage}/LaunchImage.png`), [1, 1]);
      const pixel = read(averaged, `${launchImage}/LaunchImage.png`);
      const inflated = zlib.inflateSync(pixel.subarray(41, pixel.length - 12));
      assert.deepStrictEqual(
        Array.from(inflated.subarray(1, 5)),
        [128, 128, 128, 255],
        'downscaling averages all four source pixels rather than sampling one'
      );
    }

    // --- 7. branding ------------------------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [50, 50, 50, 255]));
      const branding_image = writePng(root, 'assets/branding.png', solidPng(400, 100, [1, 1, 1, 255]));
      await writeNativeIosSplash(root, {
        image,
        color: '#FFFFFF',
        branding: branding_image,
        branding_mode: 'bottomLeft',
        branding_bottom_padding: 24
      });

      assert.deepStrictEqual(pngSize(root, `${branding}/BrandingImage.png`), [100, 25], 'branding follows the same /4 rule');
      assert.strictEqual(contents(root, `${branding}/Contents.json`).images.length, 3);
      const board = read(root, storyboard).toString('utf8');
      assert.ok(board.includes('image="BrandingImage"'), 'branding view is present');
      assert.ok(board.includes('firstAttribute="leading" secondItem="Uyq-Kz-ftE"'), 'bottomLeft anchors to the leading edge');
      assert.ok(board.includes('constant="24"'), 'bottom padding reaches the constraint');
      assert.ok(board.includes('<image name="BrandingImage" width="400" height="100"/>'));
    }

    // --- 8. stale artwork is cleaned up ----------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [3, 3, 3, 255]));
      writePng(root, `${launchImage}/LaunchImageDark.png`, solidPng(4, 4, [0, 0, 0, 255]));
      writePng(root, `${branding}/BrandingImage.png`, solidPng(4, 4, [0, 0, 0, 255]));
      const result = await writeNativeIosSplash(root, { image, color: '#FFFFFF' });
      assert.strictEqual(exists(root, `${launchImage}/LaunchImageDark.png`), false, 'a stale dark image is deleted');
      assert.strictEqual(exists(root, branding), false, 'a stale branding set is deleted');
      assert.ok(result.removedFiles.includes(`${launchImage}/LaunchImageDark.png`));
    }

    // --- 9. custom Info.plist list, and disabled iOS ---------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [3, 3, 3, 255]));
      fs.mkdirSync(path.join(root, 'ios', 'Runner', 'Debug'), { recursive: true });
      fs.writeFileSync(path.join(root, 'ios', 'Runner', 'Debug', 'Info.plist'), PLIST);
      await writeNativeIosSplash(root, {
        image,
        color: '#FFFFFF',
        fullscreen: true,
        info_plist_files: ['ios/Runner/Debug/Info.plist']
      });
      assert.ok(
        read(root, 'ios/Runner/Debug/Info.plist').toString('utf8').includes('<key>UIStatusBarHidden</key>\n\t<true/>'),
        'info_plist_files overrides the default plist'
      );
      assert.ok(
        read(root, 'ios/Runner/Info.plist').toString('utf8').includes('<key>UIStatusBarHidden</key>\n\t<string>true</string>'),
        'the default plist is left alone when a custom list is given'
      );

      const disabled = await writeNativeIosSplash(root, { image, color: '#FFFFFF', ios: false });
      assert.strictEqual(disabled.skipped, true);
      assert.deepStrictEqual(disabled.writtenFiles, []);

      const noIos = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-native-ios-splash-'));
      roots.push(noIos);
      const missing = await writeNativeIosSplash(noIos, { color: '#FFFFFF' });
      assert.strictEqual(missing.skipped, true, 'a project without ios/ is skipped, not an error');
    }

    // --- 10. failure modes ------------------------------------------------
    {
      const root = makeProject();
      await assert.rejects(
        () => writeNativeIosSplash(root, { image: 'assets/missing.png', color: '#FFFFFF' }),
        /iOS splash image not found: assets\/missing\.png/,
        'a missing source names the file'
      );
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [3, 3, 3, 255]));
      await assert.rejects(
        () => writeNativeIosSplash(root, { image }),
        /No iOS background/,
        'no colour and no background image is an error, like the package'
      );
      assert.strictEqual(exists(root, launchImage), false, 'a rejected config writes nothing at all');
      await assert.rejects(
        () => writeNativeIosSplash(root, { image, color: '#FFFFFF', info_plist_files: ['ios/Runner/Nope.plist'] }),
        /Info\.plist not found: ios\/Runner\/Nope\.plist/,
        'a missing Info.plist is reported before any asset is written'
      );
      assert.strictEqual(exists(root, launchImage), false, 'still nothing written');
      await assert.rejects(
        () => writeNativeIosSplash(root, { image, color: 'orange' }),
        /Invalid iOS splash color/,
        'a malformed colour is rejected rather than silently dropped'
      );
    }

    // --- 12. an existing 1x-only catalogue is completed -------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [12, 24, 36, 255]));
      writePng(root, `${launchImage}/LaunchImage.png`, solidPng(40, 40, [9, 9, 9, 255]));
      fs.writeFileSync(
        path.join(root, ...`${launchImage}/Contents.json`.split('/')),
        JSON.stringify({
          images: [{ filename: 'LaunchImage.png', idiom: 'universal', scale: '1x' }],
          info: { author: 'xcode', version: 1 }
        })
      );
      await writeNativeIosSplash(root, { image, color: '#FFFFFF' });

      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [256, 256], 'the stale 1x image is replaced');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@2x.png`), [512, 512], 'the missing 2x is added');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [768, 768], 'the missing 3x is added');
      const upgraded = contents(root, `${launchImage}/Contents.json`);
      assert.deepStrictEqual(
        upgraded.images.map(entry => entry.filename),
        ['LaunchImage.png', 'LaunchImage@2x.png', 'LaunchImage@3x.png'],
        'Contents.json is rewritten for all three scales, not left 1x-only'
      );
    }

    // --- 13. fully transparent master ------------------------------------
    {
      const root = makeProject();
      const image = writePng(root, 'assets/clear.png', solidPng(1024, 1024, [0, 0, 0, 0]));
      const result = await writeNativeIosSplash(root, { image, color: '#123456' });

      assert.strictEqual(result.warnings.length, 1, 'an invisible master is reported once');
      assert.ok(/image artwork is fully transparent/.test(result.warnings[0]), 'the warning names the artwork slot');
      assert.ok(/shows only the background/.test(result.warnings[0]), 'the warning says what the user will see');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [768, 768], 'the artwork is still written as-is');
      const pixel = read(root, `${launchImage}/LaunchImage.png`);
      const inflated = zlib.inflateSync(pixel.subarray(41, pixel.length - 12));
      assert.strictEqual(inflated[4], 0, 'the written 1x pixel keeps its transparency');

      // A logo on a transparent background is the normal case and must stay quiet.
      const logoRoot = makeProject();
      const logo = writePng(
        logoRoot,
        'assets/logo.png',
        encode(64, 64, (x, y) => (x >= 24 && x < 40 && y >= 24 && y < 40 ? [255, 255, 255, 255] : [0, 0, 0, 0]))
      );
      const logoResult = await writeNativeIosSplash(logoRoot, { image: logo, color: '#123456' });
      assert.deepStrictEqual(logoResult.warnings, [], 'a logo on transparency is not warned about');
    }

    // --- 14. extreme aspect ratios ---------------------------------------
    {
      const root = makeProject();
      const wide = writePng(root, 'assets/wide.png', solidPng(2048, 512, [200, 0, 0, 255]));
      await writeNativeIosSplash(root, { image: wide, color: '#FFFFFF' });
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage.png`), [512, 128], '2048×512 → 512×128 at 1x');
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@2x.png`), [1024, 256]);
      assert.deepStrictEqual(pngSize(root, `${launchImage}/LaunchImage@3x.png`), [1536, 384]);
      const wideBoard = read(root, storyboard).toString('utf8');
      assert.ok(wideBoard.includes('<image name="LaunchImage" width="2048" height="512"/>'), 'the resource keeps the wide source size');

      const tallRoot = makeProject();
      const tall = writePng(tallRoot, 'assets/tall.png', solidPng(512, 2048, [0, 0, 200, 255]));
      await writeNativeIosSplash(tallRoot, { image: tall, color: '#FFFFFF' });
      assert.deepStrictEqual(pngSize(tallRoot, `${launchImage}/LaunchImage.png`), [128, 512], '512×2048 → 128×512 at 1x');
      assert.deepStrictEqual(pngSize(tallRoot, `${launchImage}/LaunchImage@2x.png`), [256, 1024]);
      assert.deepStrictEqual(pngSize(tallRoot, `${launchImage}/LaunchImage@3x.png`), [384, 1536], 'each axis scales on its own, never squared');
    }

    // --- 11. storyboard is well-formed XML -------------------------------
    {
      const root = makeRootWithArtwork();
      await writeNativeIosSplash(root, { image: root.image, color: '#123456', branding: root.branding });
      const { JSDOM } = require('jsdom');
      const dom = new JSDOM(read(root, storyboard).toString('utf8'), { contentType: 'text/xml' });
      assert.strictEqual(dom.window.document.documentElement.tagName, 'document', 'storyboard parses as XML');
      assert.ok(dom.window.document.querySelector('image[name="LaunchImage"]'), 'LaunchImage is declared in resources');
    }

    console.log('✅ Native iOS splash writer: all checks passed.');
  } finally {
    for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});

function makeRootWithArtwork() {
  const root = makeProject();
  root.image = writePng(root, 'assets/splash.png', solidPng(1024, 1024, [7, 8, 9, 255]));
  root.branding = writePng(root, 'assets/branding.png', solidPng(200, 200, [1, 2, 3, 255]));
  return root;
}
