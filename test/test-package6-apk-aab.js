/**
 * Package 6 — an App Bundle is understood, and the analysis does not block.
 *
 * An .aab keeps every module under its own directory, so the old categoriser
 * sent almost everything to "Other" (88% on a real bundle) and the whole walk
 * ran synchronously on the extension host. This suite builds a bundle whose
 * layout is known, and checks that the sizes add up and that the pass yields.
 */
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const AdmZip = require('adm-zip');
const { ApkSizeAnalyzerService } = require('../out/domain/apk-size-analyzer');

const MB = 1024 * 1024;

(async () => {
  console.log('🧪 Package 6: AAB layout and responsiveness...');

  // 1. Bundle paths are classified by what they are inside their module.
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/dex/classes.dex'), { category: 'dex_code' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/dex/classes2.dex'), { category: 'dex_code' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/lib/arm64-v8a/libapp.so'), {
    category: 'native_lib',
    abi: 'arm64-v8a'
  });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/assets/flutter_assets/fonts/Roboto.ttf'), { category: 'assets' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/res/drawable/icon.png'), { category: 'resources' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/resources.pb'), { category: 'resources' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('base/manifest/AndroidManifest.xml'), { category: 'resources' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('feature-login/dex/classes.dex'), { category: 'dex_code' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('feature-login/assets/welcome.png'), { category: 'assets' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('BundleConfig.pb'), { category: 'other' });

  // Flat APK paths keep working.
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('lib/x86_64/libflutter.so'), { category: 'native_lib', abi: 'x86_64' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('classes.dex'), { category: 'dex_code' });
  assert.deepStrictEqual(ApkSizeAnalyzerService.categorizeEntry('assets/flutter_assets/kernel_blob.bin'), { category: 'assets' });

  // 2. A bundle whose real sizes are known.
  const zip = new AdmZip();
  zip.addFile('base/dex/classes.dex', Buffer.alloc(5 * MB, 'd'));
  zip.addFile('base/dex/classes2.dex', Buffer.alloc(1 * MB, 'd'));
  zip.addFile('base/lib/arm64-v8a/libapp.so', Buffer.alloc(20 * MB, 'n'));
  zip.addFile('base/lib/armeabi-v7a/libapp.so', Buffer.alloc(10 * MB, 'n'));
  zip.addFile('base/assets/flutter_assets/fonts/Roboto.ttf', Buffer.alloc(3 * MB, 'a'));
  zip.addFile('base/res/drawable/icon.png', Buffer.alloc(1 * MB, 'r'));
  zip.addFile('base/resources.pb', Buffer.alloc(200 * 1024, 'p'));
  zip.addFile('base/manifest/AndroidManifest.xml', Buffer.alloc(10 * 1024, 'm'));
  zip.addFile('BundleConfig.pb', Buffer.alloc(1024, 'c'));
  zip.addFile('BUNDLE-METADATA/com.android.tools/signing.pb', Buffer.alloc(2048, 's'));

  const bundlePath = path.join(os.tmpdir(), `test-package6-${Date.now()}.aab`);
  zip.writeZip(bundlePath);

  try {
    const service = new ApkSizeAnalyzerService();
    const report = service.analyzeApkFile(bundlePath);

    assert.strictEqual(report.layout, 'aab', 'the layout is recognised as an app bundle');

    const categoryTotal = report.categories.reduce((sum, category) => sum + category.size, 0);
    assert.strictEqual(categoryTotal, report.totalUncompressedBytes, 'the category sizes add up to the uncompressed total');

    const other = report.categories.find(category => category.category === 'other');
    assert.ok(other.percentage < 5, `"Other" holds ${other.percentage}% of the bundle, not the bulk of it`);
    assert.strictEqual(other.size, 1024 + 2048, 'only the bundle metadata is left in "Other"');

    const native = report.categories.find(category => category.category === 'native_lib');
    assert.strictEqual(native.size, 30 * MB, 'both ABI slices are counted as native code');
    assert.strictEqual(report.abis.length, 2, 'both ABIs are summarised');
    assert.strictEqual(report.abis[0].abi, 'arm64-v8a');

    const dex = report.categories.find(category => category.category === 'dex_code');
    assert.strictEqual(dex.size, 6 * MB, 'every dex inside the module is counted');
    assert.strictEqual(report.categories.find(category => category.category === 'assets').size, 3 * MB);
    assert.strictEqual(report.categories.find(category => category.category === 'resources').size, MB + 200 * 1024 + 10 * 1024);

    // 3. The async pass reports progress and returns the same totals.
    const progress = [];
    const asyncReport = await service.analyzeApkFileAsync(bundlePath, {
      chunkSize: 2,
      onProgress: (done, total) => progress.push([done, total])
    });
    assert.deepStrictEqual(asyncReport.categories, report.categories, 'the async pass agrees with the sync pass');
    assert.strictEqual(asyncReport.totalUncompressedBytes, report.totalUncompressedBytes);
    assert.ok(progress.length >= 5, 'progress is reported as the walk advances');
    assert.deepStrictEqual(progress[progress.length - 1], [10, 10], 'the last progress report covers every entry');

    // 4. The host gets a turn between the loading state and the result.
    const order = [];
    const timer = setInterval(() => order.push('tick'), 0);
    try {
      const pending = service.analyzeApkFileAsync(bundlePath, { chunkSize: 2 }).then(() => order.push('done'));
      order.push('started');
      await pending;
      await new Promise(resolve => setTimeout(resolve, 30));
    } finally {
      clearInterval(timer);
    }
    assert.ok(order.indexOf('tick') > -1, 'the event loop ran while the analysis was in flight');
    assert.ok(order.indexOf('tick') < order.indexOf('done'), 'a timer turn lands before the analysis finishes');

    // 5. A flat APK is still reported as an APK.
    const apkZip = new AdmZip();
    apkZip.addFile('classes.dex', Buffer.alloc(1024, 'x'));
    apkZip.addFile('lib/arm64-v8a/libapp.so', Buffer.alloc(2048, 'y'));
    const apkPath = path.join(os.tmpdir(), `test-package6-${Date.now()}.apk`);
    apkZip.writeZip(apkPath);
    try {
      assert.strictEqual(service.analyzeApkFile(apkPath).layout, 'apk');
    } finally {
      fs.unlinkSync(apkPath);
    }
  } finally {
    fs.unlinkSync(bundlePath);
  }

  console.log('✅ Package 6 AAB analysis passed!');
})().catch(err => {
  console.error('❌', err);
  process.exit(1);
});
