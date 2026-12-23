'use strict';
/**
 * Regression: nothing under the Asset Assistant may touch a path outside
 * <project>/assets.
 *
 * Defect (todo Package 2a): deleteAssetFiles resolved caller strings with
 * path.resolve(root, normalized) and the only guard was a startsWith('assets/')
 * on the raw string, so 'assets/../victim.txt' or an absolute path unlinked a
 * file outside assets. openAssetInEditor and importAssets had no containment
 * check at all.
 *
 * Run: node test/test-regression-asset-containment.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const base = harnessLib.tmpDir('air-flutter-containment');
const root = path.join(base, 'project');

function makeProject() {
  harnessLib.write(root, 'pubspec.yaml', [
    'name: containment_demo',
    'flutter:',
    '  uses-material-design: true',
    '  assets:',
    '    - assets/images/',
    ''
  ].join('\n'));
  harnessLib.write(root, 'assets/images/logo.png', 'LOGO-BYTES');
  harnessLib.write(root, 'assets/extra/unused.png', 'UNUSED-BYTES');
  harnessLib.write(root, 'victim.txt', 'PRECIOUS-PROJECT-FILE');
  harnessLib.write(root, 'lib/main.dart', "import 'package:flutter/material.dart';\n\nvoid main() => runApp(const SizedBox());\n");
  return root;
}

const harness = harnessLib.createHarness({ workspaceRoot: root });
harness.install();
makeProject();

const { AssetAssistant } = require('../out/domain/asset-assistant');
const { PanelAssetHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelAssetHandler');

const panel = harnessLib.createPanelContext(root);
const handler = new PanelAssetHandler(panel.ctx);

(async () => {
  console.log('🧪 Asset Assistant path containment');

  await harnessLib.check("deleteAssetFiles refuses 'assets/../victim.txt' and keeps the file", async () => {
    const victim = path.join(root, 'victim.txt');
    assert.ok(fs.existsSync(victim), 'fixture: victim.txt must exist before the call');
    const result = await AssetAssistant.deleteAssetFiles(root, ['assets/../victim.txt']);
    assert.ok(
      fs.existsSync(victim),
      'a path that escapes assets/ must not unlink the file it points at (victim.txt was deleted)'
    );
    assert.ok(
      !result.deleted.some((entry) => entry.includes('victim.txt')),
      'the escaping path must not be reported as deleted'
    );
  });

  await harnessLib.check('deleteAssetFiles refuses an absolute path outside the project', async () => {
    const outside = path.join(base, 'outside-absolute.txt');
    fs.writeFileSync(outside, 'OUTSIDE-BYTES');
    const result = await AssetAssistant.deleteAssetFiles(root, [outside]);
    assert.ok(
      fs.existsSync(outside),
      'an absolute path outside the project must not be unlinked'
    );
    assert.ok(
      !result.deleted.includes(outside),
      'the absolute path must not be reported as deleted'
    );
  });

  await harnessLib.check('deleteAssetFiles still deletes a real asset inside assets/', async () => {
    const target = path.join(root, 'assets', 'extra', 'unused.png');
    assert.ok(fs.existsSync(target), 'fixture: assets/extra/unused.png must exist');
    const result = await AssetAssistant.deleteAssetFiles(root, ['assets/extra/unused.png']);
    assert.ok(!fs.existsSync(target), 'a legitimate asset inside assets/ must still be deleted');
    assert.ok(result.deleted.includes('assets/extra/unused.png'), 'the delete must be reported');
  });

  await harnessLib.check('openAssetInEditor refuses a path that escapes assets/', async () => {
    const victim = path.join(root, 'victim.txt');
    fs.writeFileSync(victim, 'PRECIOUS-PROJECT-FILE');
    harness.state.executedCommands.length = 0;
    await handler.openAssetInEditor('assets/../victim.txt');
    const openedPaths = harness.state.executedCommands
      .filter((call) => call[0] === 'vscode.open')
      .map((call) => (call[1] && (call[1].fsPath || call[1].path)) || '');
    assert.ok(
      !openedPaths.some((opened) => opened === victim || opened.endsWith('victim.txt')),
      `open-in-editor must not open a file outside assets/ (opened: ${openedPaths.join(', ') || 'nothing'})`
    );
  });

  await harnessLib.check("importAssets refuses targetDir 'assets/../../outside'", async () => {
    const escapeDir = path.join(base, 'outside');
    const escapedFile = path.join(escapeDir, 'escape.png');
    harness.state.warnings = [undefined];
    await handler.importAssets([
      { name: 'escape.png', targetDir: 'assets/../../outside', base64: Buffer.from('ESCAPED-BYTES').toString('base64') }
    ]);
    assert.ok(
      !fs.existsSync(escapedFile),
      'import must not write a file outside the project (assets/../../outside/escape.png was created)'
    );
    const pubspec = fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');
    assert.ok(
      !pubspec.includes('..'),
      'import must not add a path containing .. to pubspec.yaml'
    );
  });

  harnessLib.finish('asset containment');
})();
