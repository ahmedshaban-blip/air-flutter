const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing discovery of existing project icon and splash assets...');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-existing-assets-'));
const write = (relativePath, content) => {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
};

try {
  const iconBytes = Buffer.from('configured-icon');
  const splashBytes = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(splashBytes);
  splashBytes.writeUInt32BE(2, 16);
  splashBytes.writeUInt32BE(2, 20);
  write('assets/images/foreground.png', iconBytes);
  write('ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png', splashBytes);
  write('pubspec.yaml', [
    'name: truck_world_store',
    'flutter_launcher_icons:',
    '  android: true',
    '  ios: true',
    '  image_path: "assets/images/foreground.png"',
    '  adaptive_icon_background: "#ffffff"',
    '  adaptive_icon_foreground: "assets/images/foreground.png"',
    'flutter:',
    '  uses-material-design: true',
    ''
  ].join('\n'));

  const service = new IconSplashStudioService();
  const assets = service.discoverProjectAssets(root);

  assert.ok(assets.icon, 'configured launcher icon should be discovered');
  assert.strictEqual(assets.icon.source, 'project');
  assert.strictEqual(assets.icon.imagePath, 'assets/images/foreground.png');
  assert.strictEqual(assets.icon.backgroundColorHex, '#FFFFFF');
  assert.strictEqual(
    assets.icon.dataUrl,
    `data:image/png;base64,${iconBytes.toString('base64')}`,
    'configured icon should be returned as a webview-safe data URL'
  );

  assert.ok(assets.splash, 'native iOS splash fallback should be discovered');
  assert.strictEqual(assets.splash.source, 'project');
  assert.strictEqual(
    assets.splash.dataUrl,
    `data:image/png;base64,${splashBytes.toString('base64')}`
  );

  const placeholder = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b49444154789c63facf0000020701029a1c31710000000049454e44ae426082', 'hex');
  write('ios/Runner/Assets.xcassets/LaunchImage.imageset/LaunchImage@3x.png', placeholder);
  const placeholderAssets = service.discoverProjectAssets(root);
  assert.strictEqual(placeholderAssets.splash, undefined, 'Flutter 1×1 launch placeholder is not a real splash asset');

  console.log('✅ Existing project icon and splash discovery test passed!');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
