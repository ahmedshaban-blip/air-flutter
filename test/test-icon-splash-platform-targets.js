const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { IconSplashStudioService } = require('../out/domain/icon-splash-studio');

console.log('🧪 Testing platform target detection and apply guards...');

const roots = [];
const makeProject = (targets) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-platform-targets-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: sample_app\n');
  if (targets.includes('android')) {
    fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main'), { recursive: true });
  }
  if (targets.includes('ios')) {
    fs.mkdirSync(path.join(root, 'ios', 'Runner'), { recursive: true });
  }
  return root;
};

try {
  const service = new IconSplashStudioService();

  // --- Detection mirrors the exact paths the native writer targets ---
  const both = makeProject(['android', 'ios']);
  assert.deepStrictEqual(
    service.getPlatformTargets(both),
    { android: true, ios: true },
    'a project with both targets reports both'
  );
  const info = service.getProjectInfo(both);
  assert.strictEqual(info.hasAndroidTarget, true);
  assert.strictEqual(info.hasIosTarget, true);

  const androidOnly = makeProject(['android']);
  assert.deepStrictEqual(
    service.getPlatformTargets(androidOnly),
    { android: true, ios: false },
    'an Android-only project reports no iOS target'
  );
  assert.strictEqual(service.getProjectInfo(androidOnly).hasIosTarget, false);

  const iosOnly = makeProject(['ios']);
  assert.deepStrictEqual(
    service.getPlatformTargets(iosOnly),
    { android: false, ios: true },
    'an iOS-only project reports no Android target'
  );

  // A stray ios/ folder without a Runner must not count as an iOS target.
  const noRunner = makeProject([]);
  fs.mkdirSync(path.join(noRunner, 'ios'), { recursive: true });
  assert.strictEqual(
    service.getPlatformTargets(noRunner).ios,
    false,
    'ios/ without ios/Runner is not an iOS target'
  );

  // --- Apply guards reuse the same source of truth ---
  const iosResult = service.applyIconStudio({
    projectRoot: androidOnly,
    mode: 'native',
    applyAndroid: false,
    applyIos: true
  });
  assert.strictEqual(iosResult.ok, false, 'applying iOS on an Android-only project fails');
  assert.match(iosResult.message, /ios\/Runner/, 'the failure names the missing ios/Runner path');

  const androidResult = service.applyIconStudio({
    projectRoot: iosOnly,
    mode: 'native',
    applyAndroid: true,
    applyIos: false
  });
  assert.strictEqual(androidResult.ok, false, 'applying Android on an iOS-only project fails');
  assert.match(androidResult.message, /android\/app\/src\/main/, 'the failure names the missing Android path');

  // --- Discovery agrees with the guards for a project that has iOS without Runner ---
  const strayIos = makeProject(['android']);
  fs.mkdirSync(path.join(strayIos, 'ios'), { recursive: true });
  fs.mkdirSync(path.join(strayIos, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi'), { recursive: true });
  fs.writeFileSync(
    path.join(strayIos, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'),
    Buffer.from('icon-bytes')
  );
  const discovered = service.discoverProjectAssets(strayIos);
  assert.ok(discovered.icon, 'the Android launcher icon is discovered');
  assert.strictEqual(discovered.icon.applyIos, false, 'discovery does not offer iOS without a Runner');

  console.log('✅ Platform target detection and apply guard test passed!');
} finally {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}
