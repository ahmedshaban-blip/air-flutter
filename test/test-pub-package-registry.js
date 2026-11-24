const assert = require('assert');
const { PubPackageRegistry } = require('../out/domain/pub-package-registry');

(async () => {
  console.log('🧪 Testing PubPackageRegistry...');

  // --- isNewer: numeric comparison ---
  assert.strictEqual(PubPackageRegistry.isNewer('0.14.3', '0.13.1'), true, 'minor bump is newer');
  assert.strictEqual(PubPackageRegistry.isNewer('0.14.3', '0.14.2'), true, 'patch bump is newer');
  assert.strictEqual(PubPackageRegistry.isNewer('1.0.0', '0.99.99'), true, 'major bump is newer');
  assert.strictEqual(PubPackageRegistry.isNewer('0.13.1', '0.14.3'), false, 'older is not newer');
  assert.strictEqual(PubPackageRegistry.isNewer('0.14.3', '0.14.3'), false, 'equal is not newer');

  // --- prerelease: a release outranks a prerelease of the same base ---
  assert.strictEqual(PubPackageRegistry.isNewer('2.4.0', '2.4.0-beta.1'), true, 'release beats prerelease');
  assert.strictEqual(PubPackageRegistry.isNewer('2.4.0-beta.1', '2.4.0'), false, 'prerelease not newer than release');

  // --- unparseable input never reports an update ---
  assert.strictEqual(PubPackageRegistry.isNewer('latest', '0.13.1'), false, 'garbage candidate is ignored');
  assert.strictEqual(PubPackageRegistry.isNewer('0.14.3', 'weird'), false, 'garbage current is ignored');

  // --- isMajorUpdate ---
  assert.strictEqual(PubPackageRegistry.isMajorUpdate('1.0.0', '0.14.3'), true, 'major jump detected');
  assert.strictEqual(PubPackageRegistry.isMajorUpdate('0.15.0', '0.14.3'), false, 'minor jump is not major');
  assert.strictEqual(PubPackageRegistry.isMajorUpdate('bogus', '0.14.3'), false, 'garbage is not major');

  // --- fetchLatest: rejects invalid names without any network call ---
  assert.strictEqual(await PubPackageRegistry.fetchLatest('bad name!'), undefined, 'invalid name short-circuits');
  assert.strictEqual(await PubPackageRegistry.fetchLatest('../etc/passwd'), undefined, 'path-like name short-circuits');

  // --- fetchLatest: a nonexistent package resolves undefined (best-effort) ---
  const missing = await PubPackageRegistry.fetchLatest('air_flutter_pkg_that_does_not_exist_zzz123', 4000);
  assert.strictEqual(missing, undefined, 'unknown package resolves undefined, never throws');

  console.log('✅ PubPackageRegistry tests passed!');
})().catch(error => {
  console.error('❌ PubPackageRegistry tests failed:', error);
  process.exit(1);
});
