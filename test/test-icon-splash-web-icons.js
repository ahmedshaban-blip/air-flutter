const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');
const { WEB_ICON_SPECS } = require('../out/domain/icon-splash-studio/native-icons-desktop');
const { solidPngDataUrl, decodePng, pixelAt } = require('./helpers/png-fixture');

console.log('🧪 Testing the web icon set and manifest...');

const roots = [];
const TEMPLATE_MANIFEST = JSON.stringify({
  name: 'sample_app',
  short_name: 'sample_app',
  start_url: '.',
  display: 'standalone',
  background_color: '#0175C2',
  theme_color: '#0175C2',
  description: 'A new Flutter project.',
  orientation: 'portrait-primary',
  prefer_related_applications: false,
  icons: [{ src: 'icons/Icon-192.png', sizes: '192x192', type: 'image/png' }]
}, null, 4);

function makeProject(manifest = TEMPLATE_MANIFEST) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-web-icons-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\nversion: 1.0.0+1\n', 'utf8');
  fs.mkdirSync(path.join(root, 'web'), { recursive: true });
  if (manifest !== null) fs.writeFileSync(path.join(root, 'web', 'manifest.json'), manifest, 'utf8');
  return root;
}

function webIcons(color = [20, 140, 60]) {
  return {
    icon192: solidPngDataUrl(192, color),
    icon512: solidPngDataUrl(512, color),
    maskable192: solidPngDataUrl(192, color),
    maskable512: solidPngDataUrl(512, color),
    favicon: solidPngDataUrl(16, color)
  };
}

try {
  const service = new IconSplashStudioService();

  // --- A native apply writes the five files and rewrites the manifest ---
  const project = makeProject();
  const result = service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: webIcons(),
    backgroundColorHex: '#121212'
  });
  assert.strictEqual(result.ok, true, `apply should succeed: ${result.message}`);
  assert.deepStrictEqual(
    result.writtenFiles.sort(),
    ['web/favicon.png', 'web/icons/Icon-192.png', 'web/icons/Icon-512.png', 'web/icons/Icon-maskable-192.png', 'web/icons/Icon-maskable-512.png', 'web/manifest.json'],
    'the five images and the manifest are written'
  );

  for (const spec of WEB_ICON_SPECS) {
    const file = path.join(project, ...spec.relativePath.split('/'));
    assert.ok(fs.existsSync(file), `${spec.relativePath} exists`);
    const decoded = decodePng(fs.readFileSync(file));
    assert.deepStrictEqual(
      { width: decoded.width, height: decoded.height },
      { width: spec.size, height: spec.size },
      `${spec.relativePath} is ${spec.size}×${spec.size}`
    );
    assert.deepStrictEqual(pixelAt(decoded, 0, 0), [20, 140, 60, 255], `${spec.relativePath} carries the baked pixel`);
  }
  console.log('  ✓ native apply writes the four PWA icons and the 16 px favicon');

  const manifest = JSON.parse(fs.readFileSync(path.join(project, 'web', 'manifest.json'), 'utf8'));
  assert.deepStrictEqual(
    manifest.icons,
    [
      { src: 'icons/Icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/Icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icons/Icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: 'icons/Icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    'the manifest lists exactly the icons that exist, maskable ones marked'
  );
  assert.strictEqual(manifest.background_color, '#121212', 'the manifest background follows the studio colour');
  assert.strictEqual(manifest.name, 'sample_app', 'the app name is preserved');
  assert.strictEqual(manifest.description, 'A new Flutter project.', 'the description is preserved');
  assert.strictEqual(manifest.start_url, '.', 'start_url is preserved');
  assert.strictEqual(manifest.display, 'standalone', 'display is preserved');
  assert.strictEqual(manifest.theme_color, '#0175C2', 'theme_color is left alone');
  console.log('  ✓ manifest.json keeps the project fields and lists the new icons');

  // --- Changing the source changes every file ---
  const before = fs.readFileSync(path.join(project, 'web', 'icons', 'Icon-192.png'));
  service.applyIconStudio({
    projectRoot: project,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: webIcons([250, 0, 90]),
    backgroundColorHex: '#121212'
  });
  const after = fs.readFileSync(path.join(project, 'web', 'icons', 'Icon-192.png'));
  assert.notStrictEqual(after.compare(before), 0, 'a different source rewrites the icon');
  assert.deepStrictEqual(pixelAt(decodePng(after), 0, 0), [250, 0, 90, 255], 'the new colour is in the file');
  console.log('  ✓ a re-run replaces the icons and the pixels follow the source');

  // --- A project without manifest.json gets a valid one ---
  const bare = makeProject(null);
  const bareResult = service.applyIconStudio({
    projectRoot: bare,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: webIcons(),
    backgroundColorHex: '#FFFFFF'
  });
  assert.strictEqual(bareResult.ok, true, `a web/ folder without a manifest still works: ${bareResult.message}`);
  const fresh = JSON.parse(fs.readFileSync(path.join(bare, 'web', 'manifest.json'), 'utf8'));
  assert.strictEqual(fresh.name, 'sample_app', 'the created manifest uses the pubspec name');
  assert.strictEqual(fresh.icons.length, 4, 'the created manifest lists the four icons');
  assert.strictEqual(fresh.display, 'standalone', 'the created manifest is a usable PWA manifest');
  console.log('  ✓ a missing manifest.json is created instead of silently skipped');

  // --- A broken manifest fails the apply and rolls back ---
  const broken = makeProject('{ "name": "sample_app", ');
  const brokenResult = service.applyIconStudio({
    projectRoot: broken,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: webIcons()
  });
  assert.strictEqual(brokenResult.ok, false, 'an unparseable manifest stops the apply');
  assert.match(brokenResult.message, /not valid JSON/, 'the error explains the manifest problem');
  assert.strictEqual(
    fs.existsSync(path.join(broken, 'web', 'icons', 'Icon-192.png')),
    false,
    'the icons written before the failure were rolled back'
  );
  assert.strictEqual(
    fs.readFileSync(path.join(broken, 'web', 'manifest.json'), 'utf8'),
    '{ "name": "sample_app", ',
    'the broken manifest is untouched'
  );
  console.log('  ✓ a broken manifest fails the apply and rolls the icons back');

  // --- A wrong-size payload is refused ---
  const wrong = webIcons();
  wrong.icon512 = solidPngDataUrl(256, [0, 0, 0]);
  const wrongResult = service.applyIconStudio({
    projectRoot: makeProject(),
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: wrong
  });
  assert.strictEqual(wrongResult.ok, false, 'a 256 px icon in the 512 slot is refused');
  assert.match(wrongResult.message, /512×512/, 'the error states the required size');
  console.log('  ✓ a wrong-size web icon is refused');

  // --- Package mode emits the web block and leaves the files to the package ---
  const pkg = makeProject();
  const pkgResult = service.applyIconStudio({
    projectRoot: pkg,
    mode: 'packages',
    applyAndroid: false,
    applyIos: false,
    applyWeb: true,
    webIcons: webIcons(),
    backgroundColorHex: '#121212',
    platformBakedIcons: { web: { filename: 'icon_web.png', base64Png: solidPngDataUrl(1024, [20, 140, 60]) } },
    platformBakePaths: { web: 'assets/air_flutter_icon/icon_web.png' }
  });
  assert.strictEqual(pkgResult.ok, true, `package apply should succeed: ${pkgResult.message}`);
  const pubspec = fs.readFileSync(path.join(pkg, 'pubspec.yaml'), 'utf8');
  assert.match(pubspec, / {2}web:\n {4}generate: true/, 'web.generate is true');
  assert.match(pubspec, /image_path: "assets\/air_flutter_icon\/icon_web\.png"/, 'the baked master is referenced');
  assert.match(pubspec, /background_color: "#121212"/, 'the manifest background is passed through the config');
  assert.ok(fs.existsSync(path.join(pkg, 'assets', 'air_flutter_icon', 'icon_web.png')), 'the master is written');
  assert.strictEqual(
    fs.existsSync(path.join(pkg, 'web', 'icons', 'Icon-192.png')),
    false,
    'package mode leaves the web icons to flutter_launcher_icons'
  );
  assert.strictEqual(
    JSON.parse(fs.readFileSync(path.join(pkg, 'web', 'manifest.json'), 'utf8')).icons.length,
    1,
    'package mode does not touch the manifest'
  );
  console.log('  ✓ package mode emits the web block instead of writing the files');

  console.log('✅ Web icon test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
