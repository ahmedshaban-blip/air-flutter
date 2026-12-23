'use strict';
/**
 * Regression: code cleanup must respect every entry point, and bulk removals
 * must not act on stale line numbers.
 *
 * Defects (todo Package 2j):
 *  - reachability only started from lib/main*.dart, so a file reached only from
 *    lib/flavors/prod.dart (a real Flutter entry point) was reported unused;
 *  - removeAllCommentedCode took line ranges from the scan and applied them to
 *    the live document in one WorkspaceEdit, so a file edited after the scan
 *    lost live code;
 *  - deleteAllUnusedDartFiles unlinked files with no trash and no per-file
 *    result.
 *
 * Run: node test/test-regression-code-cleanup.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const base = harnessLib.tmpDir('air-flutter-cleanup');
const root = path.join(base, 'project');

harnessLib.write(root, 'pubspec.yaml', [
  'name: cleanup_demo',
  'environment:',
  "  sdk: '>=3.0.0 <4.0.0'",
  'dependencies:',
  '  flutter:',
  '    sdk: flutter',
  ''
].join('\n'));
harnessLib.write(root, 'lib/main.dart', [
  "import 'package:flutter/material.dart';",
  '',
  'void main() => runApp(const SizedBox());',
  ''
].join('\n'));
harnessLib.write(root, 'lib/flavors/prod.dart', [
  "import 'package:flutter/material.dart';",
  "import '../features/checkout/checkout_page.dart';",
  '',
  'void main() => runApp(const CheckoutPage());',
  ''
].join('\n'));
harnessLib.write(root, 'lib/features/checkout/checkout_page.dart', [
  "import 'package:flutter/material.dart';",
  '',
  'class CheckoutPage extends StatelessWidget {',
  '  const CheckoutPage({super.key});',
  '',
  '  @override',
  '  Widget build(BuildContext context) => const SizedBox();',
  '}',
  ''
].join('\n'));
harnessLib.write(root, 'lib/orphan/orphan_page.dart', [
  "import 'package:flutter/material.dart';",
  '',
  'class OrphanPage extends StatelessWidget {',
  '  const OrphanPage({super.key});',
  '',
  '  @override',
  '  Widget build(BuildContext context) => const SizedBox();',
  '}',
  ''
].join('\n'));

const harness = harnessLib.createHarness({ workspaceRoot: root });
harness.install();

const { CodeCleanupAssistant } = require('../out/domain/code-cleanup-assistant');
const { PanelCodeCleanupHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelCodeCleanupHandler');
const panel = harnessLib.createPanelContext(root);
const handler = new PanelCodeCleanupHandler(panel.ctx);

const LIVE_BEFORE = [
  "import 'package:flutter/material.dart';",
  '',
  '// void oldHelper() {}',
  '// final oldFlag = true;',
  '',
  'void main() {',
  '  final liveValue = compute();',
  '  runApp(MyApp(value: liveValue));',
  '}',
  ''
].join('\n');

// What the buffer looks like after the user edited it past the scan: the two
// former comment lines now hold live code.
const LIVE_AFTER = [
  "import 'package:flutter/material.dart';",
  '',
  'final liveValue = compute();',
  'void liveHelper() {}',
  '',
  'void main() {',
  '  runApp(MyApp(value: liveValue));',
  '}',
  ''
].join('\n');

(async () => {
  console.log('Code cleanup safety');

  await harnessLib.check('a file reached only from lib/flavors/prod.dart is not reported unused', async () => {
    const report = await CodeCleanupAssistant.scan(root);
    const reported = report.unusedFiles.map((file) => file.file);
    assert.ok(
      !reported.includes('lib/features/checkout/checkout_page.dart'),
      `a file imported from lib/flavors/prod.dart must not be reported unused (reported: ${reported.join(', ') || 'none'})`
    );
    assert.ok(
      !reported.includes('lib/flavors/prod.dart'),
      'lib/flavors/prod.dart is itself a Flutter entry point and must not be reported unused'
    );
    assert.ok(
      reported.includes('lib/orphan/orphan_page.dart'),
      'a genuinely unreachable file must still be reported unused'
    );
  });

  await harnessLib.check('bulk comment removal must not delete live code after the file changed', async () => {
    const mainPath = path.join(root, 'lib', 'main.dart');
    fs.writeFileSync(mainPath, LIVE_BEFORE);
    // The scan reads the file from disk; the editor holds the newer buffer.
    harness.state.documentOverrides.set(mainPath, LIVE_AFTER);
    harness.state.docs.delete(mainPath);
    harness.state.warnings = ['Remove All Blocks'];
    panel.statuses.length = 0;
    await handler.removeAllCommentedCode();
    const liveDoc = harness.state.documentFor(mainPath).getText();
    assert.ok(
      liveDoc.includes('final liveValue = compute();'),
      'live code was deleted because the bulk edit reused stale line numbers'
    );
    assert.ok(
      liveDoc.includes('void liveHelper() {}'),
      'live code was deleted because the bulk edit reused stale line numbers'
    );
  });

  await harnessLib.check('bulk file delete goes through the trash and reports each file', async () => {
    harnessLib.write(root, 'lib/orphan/orphan_page.dart', [
      "import 'package:flutter/material.dart';",
      '',
      'class OrphanPage extends StatelessWidget {',
      '  const OrphanPage({super.key});',
      '',
      '  @override',
      '  Widget build(BuildContext context) => const SizedBox();',
      '}',
      ''
    ].join('\n'));
    harnessLib.write(root, 'lib/orphan/another_orphan.dart', 'class AnotherOrphan {}\n');
    harness.state.warnings = ['Delete all files'];
    harness.state.fsDeletes.length = 0;
    panel.statuses.length = 0;
    panel.messages.length = 0;
    await handler.deleteAllUnusedDartFiles();

    const deletedPaths = harness.state.fsDeletes.map((entry) => entry.fsPath);
    assert.ok(
      deletedPaths.length > 0,
      'nothing went through vscode.workspace.fs.delete (plain fs.unlink was used instead of the trash)'
    );
    const withoutTrash = harness.state.fsDeletes.filter((entry) => !entry.options || entry.options.useTrash !== true);
    assert.deepStrictEqual(
      withoutTrash.map((entry) => entry.fsPath),
      [],
      'every bulk delete must pass useTrash: true'
    );
    const reported = [...panel.statuses.map((entry) => entry.message), ...panel.messages.map((message) => JSON.stringify(message))].join('\n');
    for (const file of ['lib/orphan/orphan_page.dart', 'lib/orphan/another_orphan.dart']) {
      assert.ok(
        reported.includes(file),
        `the bulk delete must report a per-file result (${file} was never mentioned)`
      );
    }
  });

  harnessLib.finish('code cleanup');
})();
