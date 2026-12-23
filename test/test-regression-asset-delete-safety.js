'use strict';
/**
 * Regression: Delete Selected must honour the scan's safeToDelete result.
 *
 * Defect (todo Package 2a): deleteAssetsBatch computed safeMap from the fresh
 * report and never used it; the only guard was startsWith('assets/'), so a
 * declared, in-use asset was deleted from the bulk delete path.
 *
 * Run: node test/test-regression-asset-delete-safety.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const base = harnessLib.tmpDir('air-flutter-delete-safety');
const root = path.join(base, 'project');

harnessLib.write(root, 'pubspec.yaml', [
  'name: delete_safety_demo',
  'flutter:',
  '  uses-material-design: true',
  '  assets:',
  '    - assets/images/',
  ''
].join('\n'));
harnessLib.write(root, 'assets/images/logo.png', 'DECLARED-AND-USED');
harnessLib.write(root, 'assets/images/unused.png', 'DECLARED-AND-UNUSED');
harnessLib.write(root, 'lib/main.dart', [
  "import 'package:flutter/material.dart';",
  '',
  'void main() => runApp(MyApp());',
  '',
  'class MyApp extends StatelessWidget {',
  '  const MyApp({super.key});',
  '',
  '  @override',
  '  Widget build(BuildContext context) {',
  "    return Image.asset('assets/images/logo.png');",
  '  }',
  '}',
  ''
].join('\n'));

const harness = harnessLib.createHarness({ workspaceRoot: root });
harness.install();

const { AssetAssistant } = require('../out/domain/asset-assistant');
const { PanelAssetHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelAssetHandler');
const panel = harnessLib.createPanelContext(root);
const handler = new PanelAssetHandler(panel.ctx);

(async () => {
  console.log('Asset Assistant delete safety');

  await harnessLib.check('the scan marks the in-use asset unsafe and the unused asset safe', async () => {
    const report = await AssetAssistant.scan(root);
    const logo = report.files.find((file) => file.path === 'assets/images/logo.png');
    const unused = report.files.find((file) => file.path === 'assets/images/unused.png');
    assert.ok(logo, 'fixture: logo.png must be scanned');
    assert.ok(unused, 'fixture: unused.png must be scanned');
    assert.strictEqual(logo.safeToDelete, false, 'an asset referenced from lib/ must not be marked safeToDelete');
    assert.strictEqual(unused.safeToDelete, true, 'an unused asset should be marked safeToDelete');
  });

  await harnessLib.check('Delete Selected must not delete a declared, in-use asset', async () => {
    const logo = path.join(root, 'assets', 'images', 'logo.png');
    assert.ok(fs.existsSync(logo), 'fixture: logo.png must exist before the call');
    harness.state.warnings = ['Delete'];
    await handler.deleteAssetsBatch(['assets/images/logo.png']);
    assert.ok(
      fs.existsSync(logo),
      'a declared, in-use asset was deleted by the bulk delete path (safeToDelete was ignored)'
    );
  });

  await harnessLib.check('Delete Selected still deletes a genuinely unused asset', async () => {
    const unused = path.join(root, 'assets', 'images', 'unused.png');
    assert.ok(fs.existsSync(unused), 'fixture: unused.png must exist before the call');
    harness.state.warnings = ['Delete'];
    await handler.deleteAssetsBatch(['assets/images/unused.png']);
    assert.ok(!fs.existsSync(unused), 'an unused asset must still be deletable through the bulk path');
  });

  harnessLib.finish('asset delete safety');
})();
