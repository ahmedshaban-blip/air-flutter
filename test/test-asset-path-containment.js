/**
 * Containment tests: a path that arrives from the webview must never leave
 * <project>/assets (or <project>/lib for Dart), whatever it claims to be.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  UnsafeProjectPathError,
  normalizeProjectRelativePath,
  resolveProjectPath,
  resolveProjectPathReal
} = require('../out/infra/project-paths');
const { AssetAssistant } = require('../out/domain/asset-assistant');

function makeProject() {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-containment-'));
  fs.mkdirSync(path.join(project, 'assets', 'images'), { recursive: true });
  fs.mkdirSync(path.join(project, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), [
    'name: containment_demo',
    'environment:',
    "  sdk: '>=3.0.0 <4.0.0'",
    'flutter:',
    '  uses-material-design: true',
    '  assets:',
    '    - assets/images/',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(project, 'assets', 'images', 'logo.png'), 'logo-bytes');
  fs.writeFileSync(path.join(project, 'victim.txt'), 'must survive');
  return project;
}

function expectUnsafe(fn, label) {
  assert.throws(fn, UnsafeProjectPathError, `${label} should be refused`);
}

(async () => {
  const project = makeProject();

  // Normalisation keeps legitimate project-relative paths.
  assert.strictEqual(normalizeProjectRelativePath('assets/images/logo.png'), 'assets/images/logo.png');
  assert.strictEqual(normalizeProjectRelativePath('./assets/images/logo.png'), 'assets/images/logo.png');
  assert.strictEqual(normalizeProjectRelativePath('assets\\images\\logo.png'), 'assets/images/logo.png');

  // Traversal, absolute and empty paths are refused.
  expectUnsafe(() => normalizeProjectRelativePath('assets/../victim.txt'), 'parent segment');
  expectUnsafe(() => normalizeProjectRelativePath('assets/..\\victim.txt'), 'windows parent segment');
  expectUnsafe(() => normalizeProjectRelativePath('../victim.txt'), 'leading parent segment');
  expectUnsafe(() => normalizeProjectRelativePath('/etc/passwd'), 'posix absolute');
  expectUnsafe(() => normalizeProjectRelativePath('C:\\Windows\\win.ini'), 'windows drive');
  expectUnsafe(() => normalizeProjectRelativePath('\\\\server\\share\\file.png'), 'unc path');
  expectUnsafe(() => normalizeProjectRelativePath('~/secret.png'), 'home path');
  expectUnsafe(() => normalizeProjectRelativePath(''), 'empty path');
  expectUnsafe(() => normalizeProjectRelativePath('.'), 'current directory');

  // Only the allowed sub-tree is accepted.
  const inside = resolveProjectPath(project, 'assets/images/logo.png', ['assets']);
  assert.strictEqual(inside.absolute, path.join(project, 'assets', 'images', 'logo.png'));
  assert.strictEqual(inside.relative, 'assets/images/logo.png');
  expectUnsafe(() => resolveProjectPath(project, 'lib/main.dart', ['assets']), 'lib path when only assets allowed');
  assert.strictEqual(
    resolveProjectPath(project, 'lib/main.dart', ['assets', 'lib']).relative,
    'lib/main.dart'
  );

  // A symlink inside assets must not become a door out of the project.
  const linkPath = path.join(project, 'assets', 'images', 'escape.png');
  const outsideFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-outside-')), 'secret.png');
  fs.writeFileSync(outsideFile, 'outside-bytes');
  let symlinked = true;
  try {
    fs.symlinkSync(outsideFile, linkPath);
  } catch {
    symlinked = false;
  }
  if (symlinked) {
    await assert.rejects(
      () => resolveProjectPathReal(project, 'assets/images/escape.png', ['assets']),
      UnsafeProjectPathError,
      'symlink pointing outside the project should be refused'
    );
    fs.unlinkSync(linkPath);
  }

  // The domain delete uses the same guard: traversal is skipped, not deleted.
  const deletion = await AssetAssistant.deleteAssetFiles(project, [
    'assets/../victim.txt',
    '/etc/passwd',
    'assets/images/logo.png'
  ]);
  assert.deepStrictEqual(deletion.deleted, ['assets/images/logo.png']);
  assert.strictEqual(deletion.skipped.length, 2, 'both unsafe paths must be reported as skipped');
  assert.ok(fs.existsSync(path.join(project, 'victim.txt')), 'the file outside assets must survive');
  assert.ok(!fs.existsSync(path.join(project, 'assets', 'images', 'logo.png')), 'the real asset is deleted');

  // Deleting a file that is gone is reported, not counted as a success.
  const secondPass = await AssetAssistant.deleteAssetFiles(project, ['assets/images/logo.png']);
  assert.deepStrictEqual(secondPass.deleted, []);
  assert.strictEqual(secondPass.skipped.length, 1);
  assert.match(secondPass.skipped[0].reason, /no longer exists/);

  console.log('✅ Asset path containment tests passed (traversal, absolute, symlink, delete guard).');
})();
