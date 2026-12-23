'use strict';
/**
 * Regression: WebP optimize must validate the payload before it destroys the
 * original.
 *
 * Defect (todo Package 2a): panelAssetHandler.saveOptimizedAsset wrote the
 * decoded payload and then unlinked the original with no validation, so an
 * empty or non-WebP data URL left a 0-byte .webp file, deleted the real PNG,
 * and reported success.
 *
 * Run: node test/test-regression-asset-optimize.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const base = harnessLib.tmpDir('air-flutter-optimize');
const root = path.join(base, 'project');

harnessLib.write(root, 'pubspec.yaml', [
  'name: optimize_demo',
  'flutter:',
  '  uses-material-design: true',
  '  assets:',
  '    - assets/images/',
  ''
].join('\n'));
harnessLib.write(root, 'lib/main.dart', "import 'package:flutter/material.dart';\n\nvoid main() => runApp(const SizedBox());\n");

const harness = harnessLib.createHarness({ workspaceRoot: root });
harness.install();

const { PanelAssetHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelAssetHandler');
const panel = harnessLib.createPanelContext(root);
const handler = new PanelAssetHandler(panel.ctx);

const PNG_BYTES = Buffer.from('REAL-PNG-ORIGINAL-BYTES');
const pngPath = path.join(root, 'assets', 'images', 'hero.png');
const webpPath = path.join(root, 'assets', 'images', 'hero.webp');

function resetFixture() {
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.writeFileSync(pngPath, PNG_BYTES);
  fs.rmSync(webpPath, { force: true });
}

function assertOriginalSurvived(payloadLabel) {
  assert.ok(
    fs.existsSync(pngPath),
    `the original PNG must not be deleted when the payload is ${payloadLabel}`
  );
  assert.ok(
    fs.readFileSync(pngPath).equals(PNG_BYTES),
    `the original PNG must keep its bytes when the payload is ${payloadLabel}`
  );
  if (fs.existsSync(webpPath)) {
    assert.ok(
      fs.statSync(webpPath).size > 0,
      `a ${payloadLabel} payload must not be written as a 0-byte .webp file`
    );
  }
}

(async () => {
  console.log('Asset Assistant WebP optimize');

  await harnessLib.check('an empty payload leaves the original intact and writes nothing', async () => {
    resetFixture();
    await handler.saveOptimizedAsset('assets/images/hero.png', 'assets/images/hero.webp', '');
    assertOriginalSurvived('empty');
  });

  await harnessLib.check('a non-WebP payload leaves the original intact and writes nothing', async () => {
    resetFixture();
    const notAWebp = Buffer.from('this is definitely not a webp image').toString('base64');
    await handler.saveOptimizedAsset('assets/images/hero.png', 'assets/images/hero.webp', notAWebp);
    assertOriginalSurvived('not an image');
  });

  await harnessLib.check('a refused optimize is reported as a failure, not a success', async () => {
    resetFixture();
    panel.statuses.length = 0;
    await handler.saveOptimizedAsset('assets/images/hero.png', 'assets/images/hero.webp', '');
    const last = panel.statuses[panel.statuses.length - 1];
    assert.ok(last, 'the optimize must report something');
    assert.notStrictEqual(
      last.type,
      'success',
      `an empty payload must not be reported as success (reported: "${last.message}")`
    );
  });

  harnessLib.finish('asset optimize');
})();
