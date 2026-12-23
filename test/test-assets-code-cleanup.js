/**
 * CodeCleanupAssistant checks that used to live at the end of test-assets.js.
 *
 * They were split out because one of them needs the Dart SDK: the analyzer
 * reports `unused_element` for a private unused function, and nothing else in
 * this file needs Dart. Keeping them together meant the asset assertions could
 * not run on a machine without Flutter installed (they were the reason
 * test-assets.js died at line 86 on CI), even though every asset assertion
 * above them is pure Node.
 *
 * The analyzer-backed assertion is reported as skipped, loudly, when there is
 * no `dart` on PATH; everything else runs everywhere.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { CodeCleanupAssistant } = require('../out/domain/code-cleanup-assistant');

function hasDartSdk() {
  try {
    execFileSync('dart', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

(async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-cleanup-'));
  fs.mkdirSync(path.join(project, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), [
    'name: cleanup_fixture',
    'environment:',
    "  sdk: '>=3.0.0 <4.0.0'",
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(project, 'lib', 'main.dart'), [
    'void main() {',
    '  print("hi");',
    '}',
    'void _unusedFeature() {}',
    'void unusedPublicFeature() {}',
    '// final disabledFeature = true;',
    '/* void oldFeature() {} */',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(project, 'lib', 'orphan.dart'), 'void orphanFeature() {}\n');

  const cleanup = await CodeCleanupAssistant.scan(project);
  assert.ok(cleanup.unusedFiles.some(file => file.file === 'lib/orphan.dart'), 'orphan.dart must be reported unused');
  assert.ok(
    cleanup.findings.some(finding => finding.kind === 'commented-code' && finding.file === 'lib/main.dart'),
    'commented-out code must be found'
  );
  assert.ok(cleanup.findings.filter(finding => finding.kind === 'commented-code').length >= 2);
  assert.ok(
    cleanup.findings.some(finding => finding.code === 'possibly_unused_public_function' && finding.file === 'lib/main.dart'),
    'the built-in detector must flag an unused public function'
  );

  // The analyzer-backed half. `unused_element` comes from `dart analyze`, not
  // from the extension's own detector, so it can only be asserted with a Dart
  // SDK present. Say so rather than pass silently.
  if (hasDartSdk()) {
    assert.ok(
      cleanup.findings.some(finding => finding.code === 'unused_element' && finding.file === 'lib/main.dart'),
      'the analyzer must report the unused private function'
    );
    console.log('  ✅ analyzer-backed unused_element check ran (Dart SDK present)');
  } else {
    console.log('  ⚠️  skipped: unused_element needs `dart analyze` and no Dart SDK is on PATH');
  }

  const syncedPubspec = fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8');
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), `${syncedPubspec}\ndependencies:\n  collection: any\n`);
  const packageCleanup = await CodeCleanupAssistant.scan(project);
  assert.ok(packageCleanup.unusedPackages.some(pkg => pkg.name === 'collection'), 'an undeclared-use dependency must be reported');
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), syncedPubspec);

  fs.rmSync(project, { recursive: true, force: true });
  console.log('Code Cleanup Assistant tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
