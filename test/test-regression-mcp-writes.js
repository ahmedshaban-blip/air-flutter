'use strict';
/**
 * Regression: MCP writes must keep the user's code and the user's config, and
 * must never share a backup path between two writes.
 *
 * Defects (todo Package 2g / 2h): wireMainDart rebuilt main() from scratch, so
 * `await Firebase.initializeApp()` and the `async` signature were thrown away;
 * applyMainDartEdit re-read main.dart and discarded it, so a save in between
 * was lost, and its backup name only had second precision, so two writes in the
 * same second shared one backup path. stripJsonComments ran its trailing-comma
 * regex over the whole document, so a config value containing ', }' lost the
 * comma. adapterWriter wrote companion files with no backup.
 *
 * Run: node test/test-regression-mcp-writes.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const harness = harnessLib.createHarness({ workspaceRoot: harnessLib.tmpDir('air-flutter-mcp') });
harness.install();

const { wireMainDart, applyMainDartEdit } = require('../out/mcp/companionPackage');
const { mergeConfigFile } = require('../out/mcp/configWriter');
const { writeAdapterOutput } = require('../out/mcp/adapterWriter');

const PKG = {
  packageName: 'marionette_flutter',
  addCommand: 'flutter pub add marionette_flutter',
  docsUrl: 'https://pub.dev/packages/marionette_flutter',
  mainDartSnippet: 'MarionetteBinding.ensureInitialized();',
  requiredImport: "import 'package:marionette_flutter/marionette_flutter.dart';",
  bindingCall: 'MarionetteBinding.ensureInitialized()',
  setupSteps: []
};

const FIREBASE_MAIN = [
  "import 'package:flutter/material.dart';",
  "import 'package:firebase_core/firebase_core.dart';",
  '',
  'Future<void> main() async {',
  '  WidgetsFlutterBinding.ensureInitialized();',
  '  await Firebase.initializeApp();',
  '  runApp(const MyApp());',
  '}',
  '',
  'class MyApp extends StatelessWidget {',
  '  const MyApp({super.key});',
  '  @override',
  '  Widget build(BuildContext context) => const SizedBox();',
  '}',
  ''
].join('\n');

function backupsFor(filePath) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  return fs
    .readdirSync(dir)
    .filter((name) => name !== base && name.startsWith(base))
    .map((name) => path.join(dir, name));
}

(async () => {
  console.log('MCP write safety');

  await harnessLib.check('rewriting main.dart keeps await Firebase.initializeApp() and the async signature', async () => {
    const result = wireMainDart(FIREBASE_MAIN, PKG);
    assert.strictEqual(result.outcome, 'edited', `fixture: the transform should apply (got ${result.outcome})`);
    const content = result.newContent;
    assert.ok(
      content.includes('await Firebase.initializeApp();'),
      'the user\'s await Firebase.initializeApp() line was dropped from main()'
    );
    assert.ok(
      /Future<void>\s+main\s*\(\s*\)\s*async/.test(content),
      'main() lost its Future<void> ... async signature'
    );
    assert.ok(
      content.includes('runApp(const MyApp())'),
      'the user\'s runApp call was not preserved'
    );
  });

  await harnessLib.check("a config arg containing ', }' survives a merge unchanged", async () => {
    const dir = harnessLib.tmpDir('air-flutter-mcp-config');
    const configPath = path.join(dir, 'mcp.json');
    fs.writeFileSync(
      configPath,
      [
        '{',
        '  // hand written by the user',
        '  "mcpServers": {',
        '    "existing": {',
        '      "command": "node",',
        '      "args": ["--filter", "a, }"]',
        '    }',
        '  }',
        '}',
        ''
      ].join('\n')
    );
    await mergeConfigFile(
      { path: configPath, format: 'json', label: 'test config' },
      { mcpServers: { added: { command: 'npx', args: ['-y', 'some-server'] } } }
    );
    const merged = fs.readFileSync(configPath, 'utf8');
    assert.ok(
      merged.includes('"a, }"'),
      `a value containing ', }' was rewritten by the merge (the arg no longer reads "a, }")`
    );
    assert.ok(merged.includes('some-server'), 'fixture: the new server should have been merged in');
  });

  await harnessLib.check('two main.dart writes in the same second keep separate backups', async () => {
    const dir = harnessLib.tmpDir('air-flutter-mcp-main');
    const mainPath = path.join(dir, 'main.dart');
    fs.writeFileSync(mainPath, 'void main() {}\n');

    await applyMainDartEdit(mainPath, { outcome: 'edited', newContent: 'void main() { /* first */ }\n', message: '' }, PKG);
    const firstBackups = backupsFor(mainPath);
    await applyMainDartEdit(mainPath, { outcome: 'edited', newContent: 'void main() { /* second */ }\n', message: '' }, PKG);
    const allBackups = backupsFor(mainPath);

    assert.ok(
      allBackups.length >= 2,
      `two writes in the same second shared one backup path (${allBackups.length} backup file(s): ${allBackups.map((entry) => path.basename(entry)).join(', ') || 'none'})`
    );
    assert.ok(
      allBackups.some((entry) => fs.readFileSync(entry, 'utf8').includes('void main() {}')),
      'the original main.dart was not kept in any backup'
    );
    assert.ok(firstBackups.length >= 1, 'the first write produced no backup at all');
  });

  await harnessLib.check('two config writes in the same second keep separate backups', async () => {
    const dir = harnessLib.tmpDir('air-flutter-mcp-config-backups');
    const configPath = path.join(dir, 'mcp.json');
    fs.writeFileSync(configPath, '{\n  "mcpServers": {}\n}\n');
    await mergeConfigFile({ path: configPath, format: 'json', label: 'test config' }, { mcpServers: { first: { command: 'a' } } });
    await mergeConfigFile({ path: configPath, format: 'json', label: 'test config' }, { mcpServers: { second: { command: 'b' } } });
    const backups = backupsFor(configPath);
    assert.ok(
      backups.length >= 2,
      `two config writes in the same second shared one backup path (${backups.length} backup file(s))`
    );
    assert.ok(
      backups.some((entry) => fs.readFileSync(entry, 'utf8').includes('"mcpServers": {}')),
      'the original config was not kept in any backup'
    );
  });

  await harnessLib.check('a save between the analysis and the write is not lost', async () => {
    const dir = harnessLib.tmpDir('air-flutter-mcp-race');
    const mainPath = path.join(dir, 'main.dart');
    fs.writeFileSync(mainPath, 'void main() { runApp(const MyApp()); }\n');
    const analysis = wireMainDart('void main() { runApp(const MyApp()); }\n', PKG);
    assert.strictEqual(analysis.outcome, 'edited', 'fixture: the transform should apply');
    // The user saves a new line while the confirmation dialog is open.
    fs.writeFileSync(mainPath, 'void main() { runApp(const MyApp()); }\n// saved by the user\n');

    await applyMainDartEdit(mainPath, analysis, PKG);
    const after = fs.readFileSync(mainPath, 'utf8');
    assert.ok(
      after.includes('// saved by the user'),
      'the write clobbered a save that landed after the analysis (the fresh read was discarded)'
    );
  });

  await harnessLib.check('a companion plugin file is backed up before it is rewritten', async () => {
    const dir = harnessLib.tmpDir('air-flutter-mcp-companion');
    const primary = path.join(dir, 'mcp_config.json');
    const companion = path.join(dir, 'plugin.json');
    fs.writeFileSync(companion, '{\n  "hand": "written",\n  "keep": true\n}\n');
    const adapter = {
      id: 'test',
      name: 'Test agent',
      description: 'test adapter',
      capabilities: { supportedScopes: ['workspace', 'global'], configFormat: 'json', supportsCompanionFiles: true },
      resolveTarget: () => ({ path: primary, format: 'json', label: 'test' }),
      buildConfigPayload: () => ({ mcpServers: { added: { command: 'npx' } } }),
      companionFiles: () => [{ relativePath: 'plugin.json', format: 'json', contents: '{\n  "regenerated": true\n}\n' }]
    };
    await writeAdapterOutput(adapter, 'workspace', dir, [], {});
    const backups = backupsFor(companion);
    const preserved = backups.some((entry) => fs.readFileSync(entry, 'utf8').includes('hand'));
    assert.ok(
      preserved,
      'the companion plugin.json was rewritten with no backup of the user\'s version'
    );
  });

  harnessLib.finish('mcp writes');
})();
