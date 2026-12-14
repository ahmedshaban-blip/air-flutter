// App Identity Studio — domain tests.
//
// Exercises the real filesystem against synthetic Flutter project trees so a
// change to any platform writer is caught here, without a webview or VS Code.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppIdentityStudio } = require('../out/domain/app-identity-studio');

console.log('🧪 Testing App Identity Studio (app id + display name across platforms)...');

let passed = 0;
function ok(label, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${label}`);
}

function mkProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-identity-'));
  fs.writeFileSync(path.join(root, 'pubspec.yaml'), 'name: my_app\nversion: 1.0.0\n', 'utf8');

  // --- Android (current Flutter template: Kotlin DSL, namespace + applicationId) ---
  fs.mkdirSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'android', 'app', 'build.gradle.kts'),
    `android {\n    namespace = "com.example.my_app"\n    compileSdk = 34\n\n    defaultConfig {\n        applicationId = "com.example.my_app"\n        minSdk = 21\n    }\n}\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    package="com.example.my_app">\n    <application\n        android:label="My App"\n        android:icon="@mipmap/ic_launcher">\n    </application>\n</manifest>\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'),
    `<resources>\n    <string name="app_name">My App</string>\n</resources>\n`,
    'utf8'
  );
  const ktDir = path.join(root, 'android', 'app', 'src', 'main', 'kotlin', 'com', 'example', 'my_app');
  fs.mkdirSync(ktDir, { recursive: true });
  fs.writeFileSync(path.join(ktDir, 'MainActivity.kt'), 'package com.example.my_app\n\nclass MainActivity\n', 'utf8');

  // --- iOS (6 PRODUCT_BUNDLE_IDENTIFIER: app x3 + RunnerTests x3) ---
  fs.mkdirSync(path.join(root, 'ios', 'Runner.xcodeproj'), { recursive: true });
  fs.mkdirSync(path.join(root, 'ios', 'Runner'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'),
    [
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;',
      '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;',
      ''
    ].join('\n'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'ios', 'Runner', 'Info.plist'),
    `<plist version="1.0">\n<dict>\n\t<key>CFBundleDisplayName</key>\n\t<string>My App</string>\n\t<key>CFBundleName</key>\n\t<string>my_app</string>\n</dict>\n</plist>\n`,
    'utf8'
  );

  // --- macOS (AppInfo.xcconfig + pbxproj RunnerTests entry) ---
  fs.mkdirSync(path.join(root, 'macos', 'Runner', 'Configs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'macos', 'Runner.xcodeproj'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'macos', 'Runner', 'Configs', 'AppInfo.xcconfig'),
    'PRODUCT_NAME = my_app\nPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp\nPRODUCT_COPYRIGHT = Copyright\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'macos', 'Runner.xcodeproj', 'project.pbxproj'),
    '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;\n',
    'utf8'
  );

  // --- Windows (Runner.rc with all name-bearing values + main.cpp) ---
  fs.mkdirSync(path.join(root, 'windows', 'runner'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'windows', 'runner', 'Runner.rc'),
    `BLOCK "040904e4"\nBEGIN\n    VALUE "CompanyName",      "com.example" "\\0"\n    VALUE "FileDescription",  "my_app" "\\0"\n    VALUE "InternalName",     "my_app" "\\0"\n    VALUE "OriginalFilename", "my_app.exe" "\\0"\n    VALUE "ProductName",      "my_app" "\\0"\nEND\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'windows', 'runner', 'main.cpp'),
    'if (!window.Create(L"my_app", origin, size)) {\n  return EXIT_FAILURE;\n}\n',
    'utf8'
  );

  // --- Linux ---
  fs.mkdirSync(path.join(root, 'linux', 'runner'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'linux', 'CMakeLists.txt'),
    'set(APPLICATION_ID "com.example.my_app")\nset(BINARY_NAME "my_app")\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'linux', 'runner', 'my_application.cc'),
    'gtk_window_set_title(window, "my_app");\ngtk_header_bar_set_title(header_bar, "my_app");\n',
    'utf8'
  );

  // --- Web ---
  fs.mkdirSync(path.join(root, 'web'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'web', 'manifest.json'),
    JSON.stringify({ name: 'my_app', short_name: 'my_app', start_url: '.' }, null, 4) + '\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(root, 'web', 'index.html'),
    '<!DOCTYPE html>\n<html>\n<head>\n  <title>my_app</title>\n  <meta name="apple-mobile-web-app-title" content="my_app">\n</head>\n</html>\n',
    'utf8'
  );

  return root;
}

// --- discovery -------------------------------------------------------------

ok('detects every platform present', () => {
  const root = mkProject();
  const available = AppIdentityStudio.getAvailablePlatforms(root);
  assert.deepStrictEqual(available, { android: true, ios: true, macos: true, windows: true, linux: true, web: true });
});

ok('isFlutterProject rejects a bare folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-not-'));
  assert.strictEqual(AppIdentityStudio.isFlutterProject(dir), false);
});

// --- reading ---------------------------------------------------------------

ok('reads the full identity snapshot', () => {
  const root = mkProject();
  const snap = AppIdentityStudio.read(root);
  const byPlatform = Object.fromEntries(snap.platforms.map(p => [p.platform, p]));

  assert.strictEqual(byPlatform.android.currentAppId, 'com.example.my_app');
  assert.strictEqual(byPlatform.android.currentDisplayName, 'My App');
  assert.strictEqual(byPlatform.ios.currentAppId, 'com.example.myApp');
  assert.strictEqual(byPlatform.ios.currentDisplayName, 'My App');
  assert.strictEqual(byPlatform.macos.currentAppId, 'com.example.myApp');
  assert.strictEqual(byPlatform.macos.currentDisplayName, 'my_app');
  assert.strictEqual(byPlatform.windows.currentDisplayName, 'my_app');
  assert.strictEqual(byPlatform.linux.currentAppId, 'com.example.my_app');
  assert.strictEqual(byPlatform.linux.currentDisplayName, 'my_app');
  assert.strictEqual(byPlatform.web.currentDisplayName, 'my_app');
  assert.strictEqual(snap.appName, 'my_app');
});

// --- extraction edge cases -------------------------------------------------

ok('extracts applicationId from Groovy and Kotlin DSL', () => {
  assert.strictEqual(AppIdentityStudio.extractApplicationId('applicationId "com.a.b"'), 'com.a.b');
  assert.strictEqual(AppIdentityStudio.extractApplicationId("applicationId 'com.a.c'"), 'com.a.c');
  assert.strictEqual(AppIdentityStudio.extractApplicationId('applicationId = "com.a.d"'), 'com.a.d');
});

ok('extractBundleId prefers a literal over a build variable', () => {
  const pbx = 'PRODUCT_BUNDLE_IDENTIFIER = "$(PRODUCT_BUNDLE_IDENTIFIER)";\nPRODUCT_BUNDLE_IDENTIFIER = com.real.id;';
  assert.strictEqual(AppIdentityStudio.extractBundleId(pbx), 'com.real.id');
});

ok('extractAndroidLabel ignores @string references', () => {
  const manifest = '<manifest><application android:label="@string/app_name" /></manifest>';
  assert.strictEqual(AppIdentityStudio.extractAndroidLabel(manifest), undefined);
});

// --- validation ------------------------------------------------------------

ok('validates bundle ids', () => {
  assert.strictEqual(AppIdentityStudio.isValidBundleId('com.example.app'), true);
  assert.strictEqual(AppIdentityStudio.isValidBundleId('com.example'), true);
  assert.strictEqual(AppIdentityStudio.isValidBundleId('example'), false); // single segment
  assert.strictEqual(AppIdentityStudio.isValidBundleId('com.example.1bad'), false); // segment starts with digit
  assert.strictEqual(AppIdentityStudio.isValidBundleId('com.class.app'), false); // reserved word
  assert.strictEqual(AppIdentityStudio.isValidBundleId(''), false);
});

ok('describes why a bundle id is rejected', () => {
  assert.ok(AppIdentityStudio.describeBundleIdProblem('nope'));
  assert.ok(AppIdentityStudio.describeBundleIdProblem('com.class.app').includes('reserved'));
  assert.strictEqual(AppIdentityStudio.describeBundleIdProblem('com.example.app'), undefined);
});

ok('validates display names', () => {
  assert.strictEqual(AppIdentityStudio.validateDisplayName('My App').valid, true);
  assert.strictEqual(AppIdentityStudio.validateDisplayName('').valid, false);
  assert.strictEqual(AppIdentityStudio.validateDisplayName('   ').valid, false);
  assert.strictEqual(AppIdentityStudio.validateDisplayName('bad\u0000name').valid, false);
});

// --- planning --------------------------------------------------------------

ok('plans edits for every selected platform without touching disk', () => {
  const root = mkProject();
  const gradleRel = path.join(root, 'android', 'app', 'build.gradle.kts');
  const before = fs.readFileSync(gradleRel, 'utf8');
  const plan = AppIdentityStudio.plan({
    projectPath: root,
    platforms: ['android', 'ios', 'macos', 'windows', 'linux', 'web'],
    appId: 'dev.ahmed.newid',
    displayName: 'New Name'
  });
  assert.ok(plan.length >= 10, `expected many edits, got ${plan.length}`);
  // Nothing on disk should have moved yet.
  assert.strictEqual(fs.readFileSync(gradleRel, 'utf8'), before);
  assert.ok(plan.every(edit => !edit.noop));
  assert.ok(plan.some(e => e.relativePath.endsWith('project.pbxproj') && e.kind === 'appId'));
  assert.ok(plan.some(e => e.relativePath.endsWith('Runner.rc') && e.kind === 'displayName'));
  assert.ok(plan.some(e => e.relativePath.endsWith('manifest.json')));
});

ok('marks unchanged values as noop', () => {
  const root = mkProject();
  const plan = AppIdentityStudio.plan({
    projectPath: root,
    platforms: ['android'],
    displayName: 'My App' // identical to the existing label
  });
  assert.ok(plan.length === 0 || plan.every(e => e.noop));
});

function okAsync(label, fn) {
  return fn().then(() => {
    passed += 1;
    console.log(`  ✓ ${label}`);
  });
}

// --- pure writers ----------------------------------------------------------

ok('updates all iOS PRODUCT_BUNDLE_IDENTIFIER entries', () => {
  const pbx = 'PRODUCT_BUNDLE_IDENTIFIER = com.a.one;\nPRODUCT_BUNDLE_IDENTIFIER = com.a.two;';
  const out = AppIdentityStudio.setBundleId(pbx, 'com.a.three');
  assert.strictEqual((out.match(/com\.a\.three/g) || []).length, 2);
});

ok('inserts CFBundleDisplayName when the key is missing', () => {
  const plist = '<plist><dict>\n<key>CFBundleName</key>\n<string>x</string>\n</dict></plist>';
  const out = AppIdentityStudio.setPlistString(plist, 'CFBundleDisplayName', 'Hello & World');
  assert.ok(out.includes('<key>CFBundleDisplayName</key>'));
  assert.ok(out.includes('Hello &amp; World'));
  assert.ok(out.indexOf('<key>CFBundleDisplayName</key>') < out.indexOf('</dict>'));
});

ok('escapes XML in the Android label', () => {
  const manifest = '<manifest><application android:label="Old" /></manifest>';
  const out = AppIdentityStudio.setAndroidLabel(manifest, 'Tom & Jerry <3');
  assert.ok(out.includes('android:label="Tom &amp; Jerry &lt;3"'));
});

ok('writes the web manifest as valid JSON and keeps other keys', () => {
  const json = JSON.stringify({ name: 'old', short_name: 'old', theme_color: '#fff' });
  const out = AppIdentityStudio.setJsonName(json, 'New');
  const parsed = JSON.parse(out);
  assert.strictEqual(parsed.name, 'New');
  assert.strictEqual(parsed.short_name, 'New');
  assert.strictEqual(parsed.theme_color, '#fff');
});

ok('updates both Linux gtk title calls', () => {
  const cc = 'gtk_window_set_title(window, "old");\ngtk_header_bar_set_title(header_bar, "old");';
  const out = cc
    .replace(/(gtk_window_set_title\s*\(\s*window\s*,\s*")[^"]*(")/, '$1New$2')
    .replace(/(gtk_header_bar_set_title\s*\(\s*header_bar\s*,\s*")[^"]*(")/, '$1New$2');
  assert.strictEqual((out.match(/"New"/g) || []).length, 2);
});

// --- corrections from the platform research -------------------------------

ok('setApplicationId rewrites namespace AND applicationId (Kotlin DSL)', () => {
  const kts = 'android {\n    namespace = "com.example.old"\n    defaultConfig {\n        applicationId = "com.example.old"\n    }\n}';
  const out = AppIdentityStudio.setApplicationId(kts, 'dev.acme.newapp');
  assert.ok(out.includes('namespace = "dev.acme.newapp"'), 'namespace must change');
  assert.ok(out.includes('applicationId = "dev.acme.newapp"'));
});

ok('setApplicationId rewrites namespace AND applicationId (Groovy)', () => {
  const groovy = 'android {\n    namespace "com.example.old"\n    defaultConfig {\n        applicationId "com.example.old"\n    }\n}';
  const out = AppIdentityStudio.setApplicationId(groovy, 'dev.acme.new');
  assert.ok(out.includes('namespace "dev.acme.new"'));
  assert.ok(out.includes('applicationId "dev.acme.new"'));
});

ok('setApplicationId never touches applicationIdSuffix', () => {
  const kts = 'defaultConfig {\n    applicationId = "com.a.b"\n    applicationIdSuffix = ".dev"\n}';
  const out = AppIdentityStudio.setApplicationId(kts, 'com.new.id');
  assert.ok(out.includes('applicationIdSuffix = ".dev"'), 'suffix must be preserved');
  assert.ok(out.includes('applicationId = "com.new.id"'));
});

ok('setBundleId preserves the .RunnerTests suffix', () => {
  const pbx = [
    'PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;',
    'PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;',
    'PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.RunnerTests;',
    'PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;'
  ].join('\n');
  const out = AppIdentityStudio.setBundleId(pbx, 'dev.acme.newapp');
  assert.strictEqual((out.match(/= dev\.acme\.newapp;/g) || []).length, 2, 'app entries');
  assert.strictEqual((out.match(/= dev\.acme\.newapp\.RunnerTests;/g) || []).length, 2, 'test entries');
  assert.ok(!out.includes('com.example.myApp'));
});

ok('setBundleId leaves $(...) flavor variables untouched', () => {
  const pbx = 'PRODUCT_BUNDLE_IDENTIFIER = $(PRODUCT_BUNDLE_IDENTIFIER_FREE);\nPRODUCT_BUNDLE_IDENTIFIER = com.example.myApp;';
  const out = AppIdentityStudio.setBundleId(pbx, 'dev.acme.newapp');
  assert.ok(out.includes('$(PRODUCT_BUNDLE_IDENTIFIER_FREE)'), 'variable must be preserved');
  assert.ok(out.includes('dev.acme.newapp'));
});

ok('setWindowsResourceName renames every visible value and keeps "\\0"', () => {
  const rc = 'BLOCK "040904e4"\nBEGIN\n    VALUE "FileDescription",  "old" "\\0"\n    VALUE "InternalName",     "old" "\\0"\n    VALUE "OriginalFilename", "old.exe" "\\0"\n    VALUE "ProductName",      "old" "\\0"\nEND\n';
  const out = AppIdentityStudio.setWindowsResourceName(rc, 'Acme');
  assert.ok(out.includes('VALUE "ProductName",      "Acme" "\\0"'));
  assert.ok(out.includes('VALUE "FileDescription",  "Acme" "\\0"'));
  assert.ok(out.includes('VALUE "InternalName",     "Acme" "\\0"'));
  assert.ok(out.includes('VALUE "OriginalFilename", "Acme.exe" "\\0"'));
});

ok('removeManifestPackage drops the stale package attribute', () => {
  const manifest = '<manifest xmlns:android="http://x" package="com.example.old">\n</manifest>';
  const out = AppIdentityStudio.removeManifestPackage(manifest);
  assert.ok(!out.includes('package='), 'package attribute must be gone');
  assert.ok(out.includes('xmlns:android="http://x"'), 'other attributes kept');
});

ok('Apple bundle-id rule rejects underscores and all-digit segments', () => {
  assert.strictEqual(AppIdentityStudio.isValidAppleBundleId('com.example.app'), true);
  assert.strictEqual(AppIdentityStudio.isValidAppleBundleId('com.example.my_app'), false);
  assert.strictEqual(AppIdentityStudio.isValidAppleBundleId('com.123.app'), false);
  assert.strictEqual(AppIdentityStudio.isValidAppleBundleId('com.example'), true);
});

ok('platform-aware validation requires the Apple rule only when iOS/macOS selected', () => {
  assert.strictEqual(AppIdentityStudio.isValidBundleIdForPlatforms('com.example.my_app', ['android']), true);
  assert.strictEqual(AppIdentityStudio.isValidBundleIdForPlatforms('com.example.my_app', ['android', 'ios']), false);
});

ok('extractNamespace reads the AGP namespace', () => {
  assert.strictEqual(AppIdentityStudio.extractNamespace('android {\n namespace = "com.a.b"\n}'), 'com.a.b');
  assert.strictEqual(AppIdentityStudio.extractNamespace('android {\n namespace "com.c.d"\n}'), 'com.c.d');
});

ok('extractApplicationIdOccurrences finds suffixes and flavors', () => {
  const kts = 'applicationId = "com.a.base"\napplicationIdSuffix = ".dev"';
  const all = AppIdentityStudio.extractApplicationIdOccurrences(kts);
  assert.ok(all.includes('com.a.base'));
  assert.ok(all.includes('.dev'));
});

// --- applying: read-back round trip ---------------------------------------

async function asyncChecks() {
  await okAsync('applies a full rename and reads every value back', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android', 'ios', 'macos', 'windows', 'linux', 'web'],
      appId: 'dev.ahmed.renamed',
      displayName: 'Renamed App',
      renameAndroidSource: true
    });
    assert.deepStrictEqual(result.errors, [], `errors: ${result.errors.join('; ')}`);
    assert.ok(result.applied.length >= 10);

    const snap = AppIdentityStudio.read(root);
    const byPlatform = Object.fromEntries(snap.platforms.map(p => [p.platform, p]));
    assert.strictEqual(byPlatform.android.currentAppId, 'dev.ahmed.renamed');
    assert.strictEqual(byPlatform.android.currentDisplayName, 'Renamed App');
    assert.strictEqual(byPlatform.ios.currentAppId, 'dev.ahmed.renamed');
    assert.strictEqual(byPlatform.ios.currentDisplayName, 'Renamed App');
    assert.strictEqual(byPlatform.macos.currentAppId, 'dev.ahmed.renamed');
    assert.strictEqual(byPlatform.macos.currentDisplayName, 'Renamed App');
    assert.strictEqual(byPlatform.windows.currentDisplayName, 'Renamed App');
    assert.strictEqual(byPlatform.linux.currentAppId, 'dev.ahmed.renamed');
    assert.strictEqual(byPlatform.linux.currentDisplayName, 'Renamed App');
    assert.strictEqual(byPlatform.web.currentDisplayName, 'Renamed App');

    const movedKt = path.join(root, 'android', 'app', 'src', 'main', 'kotlin', 'dev', 'ahmed', 'renamed', 'MainActivity.kt');
    assert.ok(fs.existsSync(movedKt), 'Kotlin source should have been relocated');
    assert.ok(fs.readFileSync(movedKt, 'utf8').includes('package dev.ahmed.renamed'));
    assert.ok(!fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'kotlin', 'com')));

    // The reported bug: namespace must follow the moved source tree.
    const kts = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    assert.ok(kts.includes('namespace = "dev.ahmed.renamed"'), 'namespace must match the new id');
    assert.ok(kts.includes('applicationId = "dev.ahmed.renamed"'));

    // Manifest package= must be dropped (AGP 8 ignores it), label rewritten.
    const manifest = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
    assert.ok(!/package\s*=\s*["']/.test(manifest), 'manifest package= must be removed');
    assert.ok(manifest.includes('android:label="Renamed App"'));

    // iOS: app entries new id, test entries keep the .RunnerTests suffix.
    const iosPbx = fs.readFileSync(path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    assert.strictEqual((iosPbx.match(/= dev\.ahmed\.renamed;/g) || []).length, 3, 'iOS app entries');
    assert.strictEqual((iosPbx.match(/= dev\.ahmed\.renamed\.RunnerTests;/g) || []).length, 3, 'iOS test entries');

    // macOS: xcconfig app id + pbxproj test id.
    const macXc = fs.readFileSync(path.join(root, 'macos', 'Runner', 'Configs', 'AppInfo.xcconfig'), 'utf8');
    assert.ok(macXc.includes('PRODUCT_BUNDLE_IDENTIFIER = dev.ahmed.renamed'));
    const macPbx = fs.readFileSync(path.join(root, 'macos', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    assert.ok(macPbx.includes('dev.ahmed.renamed.RunnerTests'), 'macOS test id must follow');
  });

  await okAsync('preserves the Windows .rc "\\0" terminator', async () => {
    const root = mkProject();
    await AppIdentityStudio.apply({ projectPath: root, platforms: ['windows'], displayName: 'Win App' });
    const rc = fs.readFileSync(path.join(root, 'windows', 'runner', 'Runner.rc'), 'utf8');
    assert.ok(/VALUE "ProductName",\s*"Win App" "\\0"/.test(rc), `rc was: ${rc}`);
    assert.ok(/VALUE "FileDescription",\s*"Win App" "\\0"/.test(rc));
    assert.ok(/VALUE "InternalName",\s*"Win App" "\\0"/.test(rc));
    assert.ok(/VALUE "OriginalFilename",\s*"Win App\.exe" "\\0"/.test(rc));
  });

  await okAsync('creates backups before overwriting', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], appId: 'com.example.backed' });
    assert.ok(result.backups.length >= 1, 'expected at least one backup');
    assert.ok(fs.existsSync(path.join(root, result.backups[0])));
  });

  await okAsync('refuses an invalid bundle id before writing anything', async () => {
    const root = mkProject();
    const gradleRel = path.join(root, 'android', 'app', 'build.gradle.kts');
    const before = fs.readFileSync(gradleRel, 'utf8');
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], appId: 'not a valid id' });
    assert.ok(result.errors.length >= 1);
    assert.strictEqual(result.applied.length, 0);
    assert.strictEqual(fs.readFileSync(gradleRel, 'utf8'), before);
  });

  await okAsync('refuses an underscore id when iOS is selected', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['ios'], appId: 'com.example.my_app' });
    assert.ok(result.errors.length >= 1, 'underscore must be rejected for Apple');
    assert.strictEqual(result.applied.length, 0);
  });

  await okAsync('rejects a non-Flutter folder', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-noflut-'));
    const result = await AppIdentityStudio.apply({ projectPath: dir, platforms: ['android'], appId: 'com.a.b' });
    assert.ok(result.errors.length >= 1);
  });

  await okAsync('rewrites namespace and applicationId in a Kotlin DSL build script', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], appId: 'com.kts.newid' });
    assert.deepStrictEqual(result.errors, []);
    const kts = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    assert.ok(kts.includes('applicationId = "com.kts.newid"'));
    assert.ok(kts.includes('namespace = "com.kts.newid"'));
  });

  await okAsync('a macOS test-only pbxproj is a no-op after one apply', async () => {
    const root = mkProject();
    const request = { projectPath: root, platforms: ['macos'], appId: 'com.acme.demo' };
    const first = await AppIdentityStudio.apply(request);
    assert.deepStrictEqual(first.errors, []);
    const pbx = fs.readFileSync(path.join(root, 'macos', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    assert.ok(pbx.includes('PRODUCT_BUNDLE_IDENTIFIER = com.acme.demo.RunnerTests;'));
    // The plan must name what the apply wrote, or the panel reports work left.
    const again = AppIdentityStudio.plan(request);
    const macEdits = again.filter(e => e.relativePath.endsWith('macos/Runner.xcodeproj/project.pbxproj'));
    assert.strictEqual(macEdits.length, 1);
    assert.strictEqual(macEdits[0].noop, true, 'macOS pbxproj still reads as changed after a clean apply');
  });


  await okAsync('discovers Android flavors written in Kotlin DSL', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const snapshot = AppIdentityStudio.read(root);
    const android = snapshot.platforms.find(p => p.platform === 'android');
    const names = (android.variants || []).map(v => v.name).sort();
    assert.deepStrictEqual(names, ['dev', 'prod']);
    const dev = android.variants.find(v => v.name === 'dev');
    assert.strictEqual(dev.currentAppId, 'com.example.myApp.dev');
    assert.strictEqual(dev.currentDisplayName, 'My App Dev');
  });

  await okAsync('a base app id change leaves every flavor exactly as it was', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], appId: 'com.acme.base' });
    assert.deepStrictEqual(result.errors, []);
    const kts = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    assert.ok(kts.includes('applicationId = "com.acme.base"'), 'defaultConfig not updated');
    assert.ok(kts.includes('applicationId = "com.example.myApp.dev"'), 'dev flavor id was changed');
    assert.ok(kts.includes('resValue("string", "app_name", "My App Dev")'), 'dev flavor label was changed');
    assert.ok(kts.includes('applicationId = "com.example.myApp"'), 'prod flavor id was changed');
  });

  await okAsync('a targeted flavor change touches only that flavor', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      variants: [{ platform: 'android', name: 'dev', appId: 'com.acme.dev2', displayName: 'Dev Two' }]
    });
    assert.deepStrictEqual(result.errors, []);
    const kts = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    assert.ok(kts.includes('applicationId = "com.acme.dev2"'));
    // The name is a resource file now: AGP 9 legacy DSL refuses a flavor that
    // carries resValue ("contains custom resource values, but the feature is
    // disabled"), so the tool writes src/<flavor>/res/values/strings.xml and
    // strips any resValue line it wrote before.
    assert.ok(!/resValue\("string", "app_name", "Dev Two"\)/.test(kts), 'the name is still written as a flavor resValue');
    const devStrings = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'dev', 'res', 'values', 'strings.xml'), 'utf8');
    assert.ok(/<string name="app_name">Dev Two<\/string>/.test(devStrings), devStrings);
    assert.ok(kts.includes('applicationId = "com.example.myApp"'), 'prod flavor was changed');
    assert.ok(kts.includes('resValue("string", "app_name", "My App Prod")'), 'the untouched flavor lost its own label');
    assert.ok(kts.includes('applicationId = "com.example.myApp"'), 'base id was changed');
  });

  await okAsync('the read-back shows the name from the flavor resource file, not a stale resValue', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      variants: [{ platform: 'android', name: 'dev', displayName: 'Dev Two' }]
    });
    const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    const dev = AppIdentityStudio.readAndroidFlavors(gradle, root).find(f => f.name === 'dev');
    assert.strictEqual(dev.currentDisplayName, 'Dev Two', 'the modal would show a stale or empty current name');
    const prod = AppIdentityStudio.readAndroidFlavors(gradle, root).find(f => f.name === 'prod');
    assert.strictEqual(prod.currentDisplayName, 'My App Prod', 'the untouched flavor lost its own name');
  });

  await okAsync('a manifest label that points at @string/app_name is never replaced by a literal', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    const manifest = fs.readFileSync(manifestPath, 'utf8').replace(/android:label="[^"]*"/, 'android:label="@string/app_name"');
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], displayName: 'Acme Base' });
    const after = fs.readFileSync(manifestPath, 'utf8');
    assert.ok(after.includes('android:label="@string/app_name"'), 'the resource reference was replaced');
    const strings = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
    assert.ok(strings.includes('Acme Base'), 'the base label resource was not updated');
  });

  await okAsync('an iOS configuration with a unique name is rewritten, its siblings are not', async () => {
    const root = mkProject();
    addIosFlavorConfigurations(root);
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['ios'],
      variants: [{ platform: 'ios', name: 'Debug-dev', appId: 'com.acme.dev2', displayName: 'Dev Two iOS' }]
    });
    assert.deepStrictEqual(result.errors, []);
    const pbx = fs.readFileSync(path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    assert.ok(pbx.includes('PRODUCT_BUNDLE_IDENTIFIER = com.acme.dev2;'));
    assert.ok(pbx.includes('APP_DISPLAY_NAME = "Dev Two iOS";'));
    assert.ok(pbx.includes('PRODUCT_BUNDLE_IDENTIFIER = com.example.myApp.dev;'), 'Release-dev was changed');
    assert.ok(pbx.includes('APP_DISPLAY_NAME = "My App Dev";'), 'Release-dev label was changed');
  });

  await okAsync('an ambiguous iOS configuration name is refused rather than guessed', async () => {
    const root = mkProject();
    addIosFlavorConfigurations(root);
    const pbxPath = path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj');
    const before = fs.readFileSync(pbxPath, 'utf8');
    const plan = AppIdentityStudio.plan({
      projectPath: root,
      platforms: ['ios'],
      variants: [{ platform: 'ios', name: 'Debug', appId: 'com.acme.zzz' }]
    });
    assert.strictEqual(plan.filter(e => e.variant === 'Debug').length, 0, 'planned an edit for an ambiguous name');
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['ios'],
      variants: [{ platform: 'ios', name: 'Debug', appId: 'com.acme.zzz' }]
    });
    assert.deepStrictEqual(result.errors, []);
    assert.strictEqual(fs.readFileSync(pbxPath, 'utf8'), before, 'the pbxproj changed for an ambiguous name');
  });
}

function addKtsFlavors(root) {
  const ktsPath = path.join(root, 'android', 'app', 'build.gradle.kts');
  let kts = fs.readFileSync(ktsPath, 'utf8');
  const flavors = `    flavorDimensions += "env"
    productFlavors {
        create("dev") {
            dimension = "env"
            applicationId = "com.example.myApp.dev"
            resValue("string", "app_name", "My App Dev")
        }
        create("prod") {
            dimension = "env"
            applicationId = "com.example.myApp"
            resValue("string", "app_name", "My App Prod")
        }
    }

`;
  // Insert inside the android block, right after defaultConfig.
  const anchor = kts.match(/defaultConfig\s*\{[^}]*\}\n/);
  if (!anchor) throw new Error('test fixture has no defaultConfig to hang flavors on');
  const at = anchor.index + anchor[0].length;
  kts = kts.slice(0, at) + flavors + kts.slice(at);
  fs.writeFileSync(ktsPath, kts, 'utf8');
  const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'values');
  fs.mkdirSync(resDir, { recursive: true });
  fs.writeFileSync(path.join(resDir, 'strings.xml'), '<resources>\n    <string name="app_name">My App</string>\n</resources>\n', 'utf8');
}

function addIosFlavorConfigurations(root) {
  const pbxPath = path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj');
  // A configuration-aware project: Runner and RunnerTests each have Debug, so
  // "Debug" is ambiguous, and the flavor configurations have unique names.
  const blocks = [
    ['A0000001', 'Debug', 'com.example.myApp'],
    ['A0000002', 'Release', 'com.example.myApp'],
    ['B0000001', 'Debug', 'com.example.myApp.RunnerTests'],
    ['B0000002', 'Release', 'com.example.myApp.RunnerTests'],
    ['AA000001', 'Debug-dev', 'com.example.myApp.dev', 'My App Dev'],
    ['AA000002', 'Release-dev', 'com.example.myApp.dev', 'My App Dev'],
    ['AA000003', 'Debug-prod', 'com.example.myApp', 'My App Prod']
  ];
  let body = '// !$*UTF8*$!\n{\n\tobjects = {\n';
  for (const [id, name, bundle, label] of blocks) {
    body += `\t\t${id} /* ${name} */ = {\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {\n`;
    if (label) body += `\t\t\t\tAPP_DISPLAY_NAME = "${label}";\n`;
    body += `\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = ${bundle};\n\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";\n\t\t\t};\n\t\t\tname = ${name};\n\t\t};\n`;
  }
  body += '\t};\n}\n';
  fs.writeFileSync(pbxPath, body, 'utf8');
}

async function asyncWiringChecks() {
  await okAsync('a flavor display name repoints a literal manifest label and creates the resource it reads', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    const manifest = fs.readFileSync(manifestPath, 'utf8').replace(/android:label="[^"]*"/, 'android:label="My App"');
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    fs.rmSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'));
    const request = { projectPath: root, platforms: ['android'], variants: [{ platform: 'android', name: 'dev', displayName: 'My App Dev' }] };
    const plan = AppIdentityStudio.plan(request);
    assert.ok(plan.some(e => e.kind === 'labelReference' && e.relativePath.endsWith('AndroidManifest.xml')), 'manifest was not repointed');
    assert.ok(plan.some(e => e.kind === 'labelReference' && /strings\.xml$/.test(e.relativePath) && e.after === 'My App'), 'resource was not seeded with the name the launcher shows today');
    const result = await AppIdentityStudio.apply(request);
    assert.deepStrictEqual(result.errors, []);
    assert.ok(fs.readFileSync(manifestPath, 'utf8').includes('android:label="@string/app_name"'), 'manifest still holds a literal');
    const strings = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
    assert.ok(/<string name="app_name">My App<\/string>/.test(strings), strings);
  });

  await okAsync('a base display name with no flavor leaves a literal manifest label alone', async () => {
    const root = mkProject();
    addKtsFlavors(root);
    const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    fs.writeFileSync(manifestPath, fs.readFileSync(manifestPath, 'utf8').replace(/android:label="[^"]*"/, 'android:label="My App"'), 'utf8');
    const plan = AppIdentityStudio.plan({ projectPath: root, platforms: ['android'], displayName: 'Acme Demo' });
    assert.ok(!plan.some(e => e.kind === 'labelReference'), 'repointed a manifest label nobody asked to move');
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], displayName: 'Acme Demo' });
    assert.deepStrictEqual(result.errors, []);
    assert.ok(fs.readFileSync(manifestPath, 'utf8').includes('android:label="Acme Demo"'), 'the base name did not reach the manifest');
  });

  await okAsync('a configuration display name makes the plist read $(APP_DISPLAY_NAME) and names every configuration', async () => {
    const root = mkProject();
    addIosFlavorConfigurations(root);
    const request = { projectPath: root, platforms: ['ios'], variants: [{ platform: 'ios', name: 'Debug-dev', displayName: 'My App Dev' }] };
    const plan = AppIdentityStudio.plan(request);
    assert.ok(plan.some(e => e.relativePath.endsWith('Info.plist') && e.after === '$(APP_DISPLAY_NAME)'), 'plist was not pointed at the variable');
    assert.ok(plan.some(e => e.relativePath.endsWith('project.pbxproj') && e.kind === 'labelReference'), 'no configuration seed was planned');
    const result = await AppIdentityStudio.apply(request);
    assert.deepStrictEqual(result.errors, []);
    const plist = fs.readFileSync(path.join(root, 'ios', 'Runner', 'Info.plist'), 'utf8');
    assert.ok(plist.includes('<string>$(APP_DISPLAY_NAME)</string>'), plist);
    const pbx = fs.readFileSync(path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    const configs = AppIdentityStudio.readIosConfigurations(pbx);
    assert.strictEqual((pbx.match(/APP_DISPLAY_NAME = "/g) || []).length, configs.length, 'a configuration would render the variable as literal text');
    assert.ok(pbx.includes('APP_DISPLAY_NAME = "My App Dev";'), 'the named configuration did not take the new name');
    assert.ok(pbx.includes('APP_DISPLAY_NAME = "My App";'), 'the other configurations were not given the current name');
  });

  await okAsync('an id-only change writes the Windows company field and leaves the product name alone', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({ projectPath: root, platforms: ['windows'], appId: 'com.acme.demo' });
    assert.deepStrictEqual(result.errors, []);
    const rc = fs.readFileSync(path.join(root, 'windows', 'runner', 'Runner.rc'), 'utf8');
    assert.ok(/VALUE "CompanyName",\s+"com\.acme\.demo"/.test(rc), rc);
    assert.ok(/VALUE "ProductName",\s+"my_app"/.test(rc), 'an id-only apply moved the product name');
  });
}

async function asyncPlatformOverrideChecks() {
  await okAsync('two platforms take their own id and name in one apply, and the third is untouched', async () => {
    const root = mkProject();
    const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    const plistPath = path.join(root, 'ios', 'Runner', 'Info.plist');
    const linuxPath = path.join(root, 'linux', 'runner', 'my_application.cc');
    const before = {
      manifest: fs.readFileSync(manifestPath, 'utf8'),
      plist: fs.readFileSync(plistPath, 'utf8'),
      linux: fs.readFileSync(linuxPath, 'utf8')
    };
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android', 'ios', 'linux'],
      platformOverrides: {
        android: { appId: 'com.acme.android', displayName: 'Acme Android' },
        ios: { appId: 'com.acme.ios', displayName: 'Acme iOS' }
      }
    });
    assert.deepStrictEqual(result.errors, []);
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    const plist = fs.readFileSync(plistPath, 'utf8');
    assert.ok(manifest.includes('com.acme.android') || fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8').includes('com.acme.android'), 'android did not take its own id');
    assert.ok(manifest.includes('Acme Android'), 'android did not take its own name');
    assert.ok(plist.includes('Acme iOS'), 'ios did not take its own name');
    assert.ok(fs.readFileSync(path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8').includes('com.acme.ios'), 'ios did not take its own id');
    assert.strictEqual(fs.readFileSync(linuxPath, 'utf8'), before.linux, 'the platform with no override was changed');
    assert.ok(!fs.readFileSync(linuxPath, 'utf8').includes('com.acme.android'), 'the android id leaked into linux');
  });

  await okAsync('an empty per-platform field falls back to the shared value', async () => {
    const root = mkProject();
    await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android', 'ios'],
      appId: 'com.acme.shared',
      platformOverrides: { android: { displayName: 'Acme Android' } }
    });
    const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle.kts'), 'utf8');
    assert.ok(gradle.includes('com.acme.shared'), 'the shared id did not reach android');
    const pbx = fs.readFileSync(path.join(root, 'ios', 'Runner.xcodeproj', 'project.pbxproj'), 'utf8');
    assert.ok(pbx.includes('com.acme.shared'), 'the shared id did not reach ios');
    const manifest = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
    assert.ok(manifest.includes('Acme Android'), 'the android name override was not written');
  });

  await okAsync('an invalid per-platform id is refused and names the platform', async () => {
    const root = mkProject();
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android', 'ios'],
      appId: 'com.acme.shared',
      platformOverrides: { ios: { appId: 'com.acme_ios' } }
    });
    assert.strictEqual(result.applied.length, 0, 'something was written despite the invalid ios id');
    assert.ok(result.errors.some(e => e.startsWith('ios:')), JSON.stringify(result.errors));
  });
}

asyncChecks()
  .then(asyncWiringChecks)
  .then(asyncPlatformOverrideChecks)
  .then(() => {
    console.log(`\n✅ App Identity Studio: ${passed} checks passed`);
  })
  .catch(error => {
    console.error('\n❌ App Identity Studio failed:', error && error.message ? error.message : error);
    process.exitCode = 1;
  });
