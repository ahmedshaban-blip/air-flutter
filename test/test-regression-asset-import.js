'use strict';
/**
 * Regression: importing assets must not destroy or merge existing files.
 *
 * Defects (todo Package 2a):
 *  - importAssets overwrote a same-named asset with no prompt and no backup;
 *  - toSnakeCase collapsed every non-ASCII name to 'asset.<ext>', so two
 *    Arabic names both became asset.png and one overwrote the other;
 *  - the copy snippet in media/modules/assetAssistantModule.js used an empty
 *    identifier for those names (AppAssets.), which is not valid Dart.
 *
 * Run: node test/test-regression-asset-import.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const harnessLib = require('./helpers/regression-harness');

const base = harnessLib.tmpDir('air-flutter-import');
const root = path.join(base, 'project');

harnessLib.write(root, 'pubspec.yaml', [
  'name: import_demo',
  'flutter:',
  '  uses-material-design: true',
  '  assets:',
  '    - assets/images/',
  ''
].join('\n'));
harnessLib.write(root, 'lib/main.dart', "import 'package:flutter/material.dart';\n\nvoid main() => runApp(const SizedBox());\n");
harnessLib.write(root, 'assets/images/logo.png', 'ORIGINAL-LOGO-BYTES');

const harness = harnessLib.createHarness({ workspaceRoot: root });
harness.install();

const { PanelAssetHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelAssetHandler');
const panel = harnessLib.createPanelContext(root);
const handler = new PanelAssetHandler(panel.ctx);

const ARABIC_LOGO = '\u0634\u0639\u0627\u0631.png';
const ARABIC_PICTURE = '\u0635\u0648\u0631\u0629.png';

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(full));
    else out.push(full);
  }
  return out;
}

(async () => {
  console.log('Asset Assistant import safety');

  await harnessLib.check('importing a same-named asset must ask or refuse, never replace silently', async () => {
    const logo = path.join(root, 'assets', 'images', 'logo.png');
    fs.writeFileSync(logo, 'ORIGINAL-LOGO-BYTES');
    harness.state.warnings = [undefined]; // any dialog is dismissed
    panel.statuses.length = 0;
    await handler.importAssets([
      { name: 'logo.png', targetDir: 'assets/images', base64: Buffer.from('REPLACEMENT-BYTES').toString('base64') }
    ]);
    const after = fs.readFileSync(logo, 'utf8');
    assert.ok(
      after.includes('ORIGINAL-LOGO-BYTES'),
      'an existing asset was replaced without asking (logo.png now holds the imported bytes)'
    );
    const asked = harness.state.warningCalls.length > 0;
    const refused = panel.statuses.some((entry) => entry.type === 'error');
    assert.ok(asked || refused, 'the import neither asked for confirmation nor refused the overwrite');
  });

  await harnessLib.check('two non-ASCII names must not collapse onto one file', async () => {
    const imagesDir = path.join(root, 'assets', 'images');
    const before = new Set(filesUnder(imagesDir));
    harness.state.warnings = [undefined];
    await handler.importAssets([
      { name: ARABIC_LOGO, targetDir: 'assets/images', base64: Buffer.from('LOGO-ARABIC-BYTES').toString('base64') },
      { name: ARABIC_PICTURE, targetDir: 'assets/images', base64: Buffer.from('PICTURE-ARABIC-BYTES').toString('base64') }
    ]);
    const added = filesUnder(imagesDir).filter((file) => !before.has(file));
    assert.ok(
      added.length >= 2,
      `both Arabic-named files must land on disk as separate files (only ${added.length} new file(s): ${added.map((file) => path.basename(file)).join(', ') || 'none'})`
    );
    const contents = added.map((file) => fs.readFileSync(file, 'utf8'));
    assert.ok(contents.some((text) => text.includes('LOGO-ARABIC-BYTES')), 'the first payload was lost');
    assert.ok(contents.some((text) => text.includes('PICTURE-ARABIC-BYTES')), 'the second payload was lost');
  });

  await harnessLib.check('the copy snippet for a non-ASCII name is a real Dart identifier', async () => {
    const dom = new JSDOM('<!DOCTYPE html><html><body><div id="assetFileTree"></div></body></html>', { runScripts: 'outside-only' });
    const { window } = dom;
    const moduleCode = fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'assetAssistantModule.js'), 'utf8');
    window.eval(moduleCode);
    const instance = new window.AirFlutterAssetAssistantModule();
    instance.initAssetAssistant();
    instance.escapeHtml = (value) => String(value);
    instance.currentFilter = 'all';
    instance.currentSort = 'name-asc';
    instance.searchQuery = '';
    instance.currentReport = {
      files: [
        {
          path: `assets/images/${ARABIC_LOGO}`,
          kind: 'image',
          size: 1024,
          declared: true,
          used: true,
          usageCount: 1,
          warnings: []
        }
      ],
      totalBytes: 1024
    };
    instance.filterAndRenderTree();
    const html = window.document.getElementById('assetFileTree').innerHTML;
    const snippets = [...html.matchAll(/data-copy-snippet="([^"]*)"/g)].map((match) => match[1]);
    assert.strictEqual(snippets.length, 1, 'the row must render exactly one copy snippet');
    assert.ok(
      /AppAssets\.[A-Za-z_][A-Za-z0-9_]*\)/.test(snippets[0]),
      `the copy snippet must reference a real Dart identifier, got: ${snippets[0]}`
    );
  });

  harnessLib.finish('asset import');
})();
