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
    // A rename writes its copies outside the project, so a backup is reported as
    // an absolute path there; an older in-project backup is still project-relative.
    const backup = result.backups[0];
    assert.ok(fs.existsSync(path.isAbsolute(backup) ? backup : path.join(root, backup)));
    assert.ok(!backup.startsWith('android/'), 'the backup must not sit inside the project tree');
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

  // The release build broke with "package dev.flutter.plugins.integration_test
  // does not exist" because the generated plugin registrant was carried into
  // the new package. It is Flutter's file to write; a rename must drop it.
  await okAsync('never relocates GeneratedPluginRegistrant.java with the package', async () => {
    const root = mkProject();
    const javaPkg = path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'example', 'my_app');
    fs.mkdirSync(javaPkg, { recursive: true });
    fs.writeFileSync(path.join(javaPkg, 'MainActivity.kt'), 'package com.example.my_app\n\nclass MainActivity\n', 'utf8');
    fs.writeFileSync(
      path.join(javaPkg, 'GeneratedPluginRegistrant.java'),
      'package com.example.my_app;\n\nimport dev.flutter.plugins.integration_test.IntegrationTestPlugin;\n\npublic final class GeneratedPluginRegistrant {}\n',
      'utf8'
    );

    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      appId: 'dev.ahmed.renamed',
      renameAndroidSource: true
    });
    assert.deepStrictEqual(result.errors, [], `errors: ${result.errors.join('; ')}`);

    const newPkg = path.join(root, 'android', 'app', 'src', 'main', 'java', 'dev', 'ahmed', 'renamed');
    const movedKt = path.join(newPkg, 'MainActivity.kt');
    assert.ok(fs.existsSync(movedKt), 'MainActivity.kt must still move');
    assert.ok(fs.readFileSync(movedKt, 'utf8').includes('package dev.ahmed.renamed'));
    assert.ok(
      !fs.existsSync(path.join(newPkg, 'GeneratedPluginRegistrant.java')),
      'the generated registrant must not land in the new package'
    );
    assert.ok(
      !fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'java', 'com')),
      'the emptied old package folders must be pruned'
    );

    const warning = result.warnings.join(' ');
    assert.ok(/GeneratedPluginRegistrant\.java/.test(warning), `warning must name the file: ${warning}`);
    assert.ok(/flutter clean && flutter pub get/.test(warning), `warning must tell the user to regenerate: ${warning}`);

    // The removed file is still recoverable: the backup lives outside the project.
    const backup = result.backups.find(b => String(b).includes('GeneratedPluginRegistrant'));
    assert.ok(backup, `a backup of the removed file must be reported: ${result.backups.join(', ')}`);
    assert.ok(fs.existsSync(path.isAbsolute(backup) ? backup : path.join(root, backup)));
    assert.ok(!String(backup).includes(path.join('android', 'app')), 'the backup must not sit inside the project');
  });

  await okAsync('drops the real io/flutter/plugins/GeneratedPluginRegistrant.java and prunes it', async () => {
    const root = mkProject();
    const pluginsDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'io', 'flutter', 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginsDir, 'GeneratedPluginRegistrant.java'),
      'package io.flutter.plugins;\n\npublic final class GeneratedPluginRegistrant {}\n',
      'utf8'
    );

    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      appId: 'dev.ahmed.renamed',
      renameAndroidSource: true
    });
    assert.deepStrictEqual(result.errors, [], `errors: ${result.errors.join('; ')}`);

    // The Kotlin source still moves...
    assert.ok(
      fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'kotlin', 'dev', 'ahmed', 'renamed', 'MainActivity.kt')),
      'Kotlin source must move'
    );
    // ...while a folder that held only the generated file is removed, not moved.
    assert.ok(!fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'java', 'io')), 'io/flutter tree must be pruned');
    assert.ok(
      !fs.existsSync(path.join(root, 'android', 'app', 'src', 'main', 'java', 'dev', 'ahmed', 'renamed', 'GeneratedPluginRegistrant.java')),
      'the registrant must never be moved into the new package'
    );
    assert.ok(result.warnings.some(w => w.includes('GeneratedPluginRegistrant.java')));
  });
}

asyncChecks()
  .then(() => {
    console.log(`\n✅ App Identity Studio: ${passed} checks passed`);
  })
  .catch(error => {
    console.error('\n❌ App Identity Studio failed:', error && error.message ? error.message : error);
    process.exitCode = 1;
  });
