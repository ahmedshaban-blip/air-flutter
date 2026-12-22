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
  if (targets.includes('windows')) {
    fs.mkdirSync(path.join(root, 'windows', 'runner', 'resources'), { recursive: true });
  }
  if (targets.includes('macos')) {
    fs.mkdirSync(path.join(root, 'macos', 'Runner', 'Assets.xcassets'), { recursive: true });
  }
  if (targets.includes('web')) {
    fs.mkdirSync(path.join(root, 'web'), { recursive: true });
    fs.writeFileSync(path.join(root, 'web', 'manifest.json'), '{"name":"sample_app","icons":[]}\n');
  }
  if (targets.includes('linux')) {
    fs.mkdirSync(path.join(root, 'linux'), { recursive: true });
  }
  return root;
};

const NO_PLATFORMS = { android: false, ios: false, windows: false, macos: false, web: false, linux: false };
const record = (platforms) => {
  const result = { ...NO_PLATFORMS };
  for (const platform of platforms) result[platform] = true;
  return result;
};

try {
  const service = new IconSplashStudioService();

  // --- Detection mirrors the exact paths the native writer targets ---
  const both = makeProject(['android', 'ios']);
  assert.deepStrictEqual(
    service.getPlatformTargets(both),
    record(['android', 'ios']),
    'a project with both mobile targets reports both and nothing else'
  );
  const info = service.getProjectInfo(both);
  assert.strictEqual(info.hasAndroidTarget, true);
  assert.strictEqual(info.hasIosTarget, true);
  assert.strictEqual(info.hasWindowsTarget, false);
  assert.strictEqual(info.hasWebTarget, false);

  const androidOnly = makeProject(['android']);
  assert.deepStrictEqual(
    service.getPlatformTargets(androidOnly),
    record(['android']),
    'an Android-only project reports no iOS target'
  );
  assert.strictEqual(service.getProjectInfo(androidOnly).hasIosTarget, false);

  const iosOnly = makeProject(['ios']);
  assert.deepStrictEqual(
    service.getPlatformTargets(iosOnly),
    record(['ios']),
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

  // --- The four desktop/web targets ---
  const full = makeProject(['android', 'ios', 'windows', 'macos', 'web', 'linux']);
  assert.deepStrictEqual(
    service.getPlatformTargets(full),
    record(['android', 'ios', 'windows', 'macos', 'web', 'linux']),
    'a project with all six folders reports all six targets'
  );
  const fullReport = service.getPlatformTargetReport(full);
  assert.deepStrictEqual(fullReport.generatable, ['android', 'ios', 'windows', 'macos', 'web', 'linux']);
  assert.deepStrictEqual(fullReport.reasons, {}, 'a complete project has no reasons to report');
  assert.match(fullReport.summary, /can generate icons for Android, iOS, Windows, macOS, Web, Linux/);

  const desktopOnly = makeProject(['windows', 'macos', 'web', 'linux']);
  assert.deepStrictEqual(
    service.getPlatformTargets(desktopOnly),
    record(['windows', 'macos', 'web', 'linux']),
    'a desktop/web-only project reports no mobile targets'
  );
  const desktopReport = service.getPlatformTargetReport(desktopOnly);
  assert.deepStrictEqual(desktopReport.generatable, ['windows', 'macos', 'web', 'linux']);
  assert.match(desktopReport.summary, /Not available: Android/, 'the summary names what is missing');
  assert.match(desktopReport.summary, /iOS/, 'the summary names iOS too');

  // A platform folder without the path the writer needs is reported as present
  // but unavailable, with the reason, so the panel can explain instead of hiding.
  const stubWindows = makeProject(['android']);
  fs.mkdirSync(path.join(stubWindows, 'windows'), { recursive: true });
  const stubReport = service.getPlatformTargetReport(stubWindows);
  assert.strictEqual(stubReport.targets.windows, false, 'windows/ without runner/resources is not a target');
  assert.strictEqual(stubReport.folders.windows, true, 'the folder itself is still reported as present');
  assert.match(
    stubReport.reasons.windows,
    /windows\/runner\/resources/,
    'the reason names the missing target path'
  );

  // web/ alone is enough: the writer creates a manifest when the project has none.
  const bareWeb = makeProject(['android']);
  fs.mkdirSync(path.join(bareWeb, 'web'), { recursive: true });
  assert.strictEqual(
    service.getPlatformTargets(bareWeb).web,
    true,
    'web/ without manifest.json is still a web target'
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

  const windowsResult = service.applyIconStudio({
    projectRoot: androidOnly,
    mode: 'native',
    applyAndroid: false,
    applyIos: false,
    applyWindows: true
  });
  assert.strictEqual(windowsResult.ok, false, 'applying Windows without a runner fails');
  assert.match(windowsResult.message, /windows\/runner\/resources/, 'the failure names the missing Windows path');

  const linuxResult = service.applyIconStudio({
    projectRoot: full,
    mode: 'packages',
    applyAndroid: false,
    applyIos: false,
    applyLinux: true
  });
  assert.strictEqual(linuxResult.ok, false, 'package mode refuses Linux instead of silently doing nothing');
  assert.match(linuxResult.message, /no Linux target/, 'the refusal explains that the package has no Linux target');
  assert.match(linuxResult.message, /\.desktop/, 'the refusal explains where Linux takes its icon from');

  const emptyResult = service.applyIconStudio({ projectRoot: full, mode: 'native', applyAndroid: false, applyIos: false });
  assert.strictEqual(emptyResult.ok, false, 'an empty selection is refused');
  assert.match(emptyResult.message, /at least one platform/);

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
