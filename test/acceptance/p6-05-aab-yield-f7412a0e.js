#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 5: an AAB is not an APK, and analysis does not freeze the host.
 *
 * An App Bundle keeps its payload under `base/` (`base/lib/...`,
 * `base/dex/classes.dex`, `base/manifest/...`), so the APK rules
 * (`lib/`, `classes*.dex`, `res/`) match almost nothing and the whole bundle
 * lands in "Other" - which is exactly the bucket the report is supposed to
 * explain. The report also has to add up: the buckets sum to the total, and the
 * total is the artifact the user picked.
 *
 * The analyzer used to run synchronously inside the command handler, so a large
 * bundle froze every other webview message until it finished.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { check, acheck, finish, installVscodeStub, out, tempDir, makeZip } = require('./p6-helpers');

installVscodeStub();

const { ApkSizeAnalyzerService } = require(out('domain', 'apk-size-analyzer'));
const { PanelApkSizeHandler } = require(out('controllers', 'flutter-panel-controller', 'handlers', 'panelApkSizeHandler'));

const KB = 1024;
const MB = 1024 * 1024;

function aabFixture() {
  const dir = tempDir('af-p6-aab-');
  const file = path.join(dir, 'app-release.aab');
  return makeZip(file, {
    'BundleConfig.pb': Buffer.alloc(6 * KB, 1),
    'BUNDLE-METADATA/com.android.tools.build.libraries/dependencies.pb': Buffer.alloc(3 * KB, 2),
    'base/manifest/AndroidManifest.xml': Buffer.alloc(12 * KB, 3),
    'base/dex/classes.dex': Buffer.alloc(1.4 * MB, 4),
    'base/dex/classes2.dex': Buffer.alloc(0.2 * MB, 4),
    'base/lib/arm64-v8a/libapp.so': Buffer.alloc(2.2 * MB, 5),
    'base/lib/armeabi-v7a/libapp.so': Buffer.alloc(1.9 * MB, 6),
    'base/assets/flutter_assets/AssetManifest.bin': Buffer.alloc(40 * KB, 7),
    'base/assets/flutter_assets/fonts/Roboto-Regular.ttf': Buffer.alloc(1.6 * MB, 8),
    'base/assets/flutter_assets/fonts/MaterialIcons.ttf': Buffer.alloc(0.8 * MB, 8),
    'base/assets/flutter_assets/kernel_blob.bin': Buffer.alloc(0.4 * MB, 8),
    'base/res/drawable/launch_background.xml': Buffer.alloc(4 * KB, 9),
    'base/res/mipmap-xxxhdpi/ic_launcher.png': Buffer.alloc(60 * KB, 10),
    'base/res/raw/keep.xml': Buffer.alloc(0.5 * MB, 11)
  });
}

function apkFixture() {
  const dir = tempDir('af-p6-apk-');
  const file = path.join(dir, 'app-release.apk');
  return makeZip(file, {
    'AndroidManifest.xml': Buffer.alloc(8 * KB, 1),
    'classes.dex': Buffer.alloc(900 * KB, 2),
    'classes2.dex': Buffer.alloc(400 * KB, 3),
    'lib/arm64-v8a/libapp.so': Buffer.alloc(2 * MB, 4),
    'assets/flutter_assets/fonts/Roboto.ttf': Buffer.alloc(200 * KB, 5),
    'res/layout/main.xml': Buffer.alloc(4 * KB, 6),
    'resources.arsc': Buffer.alloc(80 * KB, 7)
  });
}

function entriesOf(file) {
  const AdmZip = require('adm-zip');
  const zip = new AdmZip(file);
  return zip.getEntries().filter(entry => !entry.isDirectory);
}

function sumOf(entries) {
  return entries.reduce((total, entry) => total + (entry.header.size || 0), 0);
}

function byCategory(report) {
  const map = new Map();
  for (const category of report.categories) map.set(category.category, category);
  return map;
}

(async () => {
  const analyzer = new ApkSizeAnalyzerService();

  await check('AAB: the reported buckets add up to the analyzed artifact', () => {
    const file = aabFixture();
    const report = analyzer.analyzeApkFile(file);
    const entries = entriesOf(file);

    assert.strictEqual(
      report.fileSizeBytes,
      fs.statSync(file).size,
      'the reported download size is not the file on disk'
    );
    assert.strictEqual(
      report.totalUncompressedBytes,
      sumOf(entries),
      `the reported total (${report.totalUncompressedBytes}) is not the sum of the ${entries.length} entries (${sumOf(entries)})`
    );
    const bucketSum = report.categories.reduce((total, category) => total + category.size, 0);
    assert.strictEqual(
      bucketSum,
      report.totalUncompressedBytes,
      `the buckets add up to ${bucketSum} while the total is ${report.totalUncompressedBytes}`
    );
  });

  await check('AAB: no single bucket swallows the bundle', () => {
    const report = analyzer.analyzeApkFile(aabFixture());
    const biggest = report.categories[0];
    const other = byCategory(report).get('other');

    // The defect is that "Other / Metadata" absorbs the bundle: every `base/...`
    // path misses the APK rules, so 82% of this fixture lands there. A correct
    // analyzer splits it 44.9% native / 31.1% assets / 17.5% dex / 6.3%
    // resources / 0.1% metadata, so the bucket that leads must be a real one and
    // the unclassified remainder has to stay small. The 60% ceiling is a
    // fixture-shaped sanity bound, not the assertion: it cannot be met by
    // putting everything in one bucket, and it is comfortably met by the split
    // above (largest real bucket 44.9%).
    assert.notStrictEqual(
      biggest.category,
      'other',
      `"${biggest.label}" is the largest bucket at ${biggest.percentage}% - the App Bundle layout was not classified`
    );
    assert.ok(
      biggest.percentage <= 60,
      `"${biggest.label}" holds ${biggest.percentage}% of the bundle, which is more than this fixture's largest real bucket (native, 44.9%)`
    );
    assert.ok(
      !other || other.percentage < 20,
      `"Other / Metadata" holds ${other && other.percentage}% of an App Bundle, so most of it was not classified`
    );
  });

  await check('AAB: base/lib is native code, base/dex is dex, base/res is resources', () => {
    const report = analyzer.analyzeApkFile(aabFixture());
    const categories = byCategory(report);

    const native = categories.get('native_lib');
    assert.ok(native, 'no native library bucket at all');
    assert.ok(
      native.size >= 4 * MB,
      `the native bucket holds ${(native.size / MB).toFixed(2)} MB, but the bundle carries 4.1 MB of libapp.so`
    );
    assert.ok(categories.get('dex_code') && categories.get('dex_code').size >= 1.3 * MB, 'base/dex/classes.dex was not counted as dex');
    assert.ok(categories.get('resources') && categories.get('resources').size > 0, 'base/res and the manifest were not counted as resources');

    const abis = report.abis.map(abi => abi.abi).sort();
    assert.deepStrictEqual(abis, ['arm64-v8a', 'armeabi-v7a'], `the per-ABI split is ${JSON.stringify(abis)}`);
  });

  await check('APK: the original layout still classifies correctly', () => {
    const report = analyzer.analyzeApkFile(apkFixture());
    const categories = byCategory(report);
    assert.ok(categories.get('dex_code').size >= 1.2 * MB, 'classes*.dex is not dex');
    assert.ok(categories.get('native_lib').size >= 2 * MB, 'lib/ is not native');
    assert.ok(categories.get('assets').size >= 190 * KB, 'assets/ is not assets');
    assert.ok(report.categories.reduce((total, category) => total + category.size, 0) === report.totalUncompressedBytes, 'the APK buckets do not add up');
  });

  await acheck('analysis yields to the extension host while it runs', async () => {
    const file = aabFixture();
    const order = [];
    const messages = [];
    const panel = { webview: { postMessage: message => { messages.push(message); if (message.command === 'apkSizeState') order.push(message.status); } } };
    const handler = new PanelApkSizeHandler({
      getPanel: () => panel,
      getInitialProjectPath: () => undefined,
      postStatus: () => undefined,
      showErrorMessage: () => undefined,
      showSuccessMessage: () => undefined,
      openFlutterPanel: async () => undefined,
      getActiveDeviceSerial: () => 'R58M0001',
      getADBExecutable: async () => 'adb'
    });

    // A heartbeat that advances once per event-loop turn. A synchronous
    // analysis posts "success" inside the same turn, so the heartbeat cannot
    // have advanced; a chunked, awaited or off-thread analysis always lets at
    // least one turn through first. This is measured on the loop itself rather
    // than with a timer, so the result does not depend on timer jitter.
    let beats = 0;
    let beating = true;
    const beat = () => {
      if (!beating) return;
      beats += 1;
      order.push('tick');
      setImmediate(beat);
    };
    setImmediate(beat);

    let result;
    try {
      result = handler.analyze(file);
      assert.ok(
        result && typeof result.then === 'function',
        'analyze() returns before the work is done and hands back nothing to await, so the caller cannot tell when it finished'
      );
      await result;
    } finally {
      beating = false;
    }

    const success = order.indexOf('success');
    assert.ok(success >= 0, 'the analysis never reported success');
    const firstTick = order.indexOf('tick');
    assert.ok(
      firstTick >= 0 && firstTick < success,
      `the extension host never got an event-loop turn between "loading" and "success" (${beats} turns) - the analysis blocks the host for its whole duration`
    );
  });

  await check('the yield check itself rejects a synchronous analysis (self-test)', async () => {
    // The same measurement against a body that does its work inline: it must
    // report "blocks the host", so the assertion above is known to have teeth.
    const order = [];
    const panel = { webview: { postMessage: message => { if (message.command === 'apkSizeState') order.push(message.status); } } };
    let beats = 0;
    let beating = true;
    const beat = () => {
      if (!beating) return;
      beats += 1;
      order.push('tick');
      setImmediate(beat);
    };
    setImmediate(beat);
    try {
      panel.webview.postMessage({ command: 'apkSizeState', status: 'loading' });
      // A synchronous body: no await, no chunking.
      new ApkSizeAnalyzerService().analyzeApkFile(aabFixture());
      panel.webview.postMessage({ command: 'apkSizeState', status: 'success' });
    } finally {
      beating = false;
    }
    const firstTick = order.indexOf('tick');
    const success = order.indexOf('success');
    assert.ok(
      firstTick === -1 || firstTick > success,
      'the yield measurement reported a turn for a synchronous body, so it cannot be trusted'
    );
  });

  finish();
})();
