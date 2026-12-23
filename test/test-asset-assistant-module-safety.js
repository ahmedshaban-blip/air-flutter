/**
 * Webview module tests: the copied snippet must be valid Dart, and a failed
 * action must put the tree and the action buttons back into a usable state
 * instead of leaving a spinner forever.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = `<!DOCTYPE html>
<html>
<body>
  <div id="assetFileTree"></div>
  <div id="assetBulkBar" hidden>
    <span id="assetSelectedCount"></span>
    <span id="assetSelectedSize"></span>
    <button id="bulkAddToPubspecBtn"></button>
    <button id="bulkDeleteBtn"></button>
    <button id="bulkCompressBtn"></button>
  </div>
  <input type="checkbox" id="assetSelectAllCheckbox" />
  <button id="scanSyncAssetsBtn"></button>
  <button id="generateAssetConstantsBtn"></button>
  <span id="assetAssistantStatus"></span>
</body>
</html>`;

const dom = new JSDOM(html, { runScripts: 'outside-only' });
const { window } = dom;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'assetAssistantModule.js'), 'utf8'));

const instance = new window.AirFlutterAssetAssistantModule();
instance.escapeHtml = value => value;
instance.sendMessage = () => undefined;
instance.selectedAssetPaths = new Set();
instance.currentFilter = 'all';
instance.searchQuery = '';
instance.currentSort = 'name-asc';

const report = {
  files: [
    { path: 'assets/images/logo.png', size: 10, kind: 'image', warnings: [], declared: true, used: true, usageCount: 1, safeToDelete: false },
    { path: 'assets/images/شعار.png', size: 10, kind: 'image', warnings: [], declared: true, used: true, usageCount: 1, safeToDelete: false }
  ],
  totalBytes: 20,
  missingFromPubspec: [],
  pubspecUpdated: false
};

// 1. Snippets: an ASCII name uses the AppAssets constant, a name with no Latin
//    letters falls back to the literal path instead of `AppAssets.`.
instance.currentReport = report;
instance.filterAndRenderTree();
const tree = window.document.getElementById('assetFileTree');
const snippets = Array.from(tree.querySelectorAll('[data-copy-snippet]')).map(button => button.getAttribute('data-copy-snippet'));
assert.ok(snippets.includes("Image.asset(AppAssets.logo)"), `expected the constant snippet, got ${JSON.stringify(snippets)}`);
assert.ok(
  snippets.includes('Image.asset(AppAssets.assetFile)'),
  `expected the generated-identifier snippet, got ${JSON.stringify(snippets)}`
);
assert.ok(
  snippets.every(snippet => !snippet.includes('AppAssets.)')),
  'no snippet may contain an empty constant name'
);

// 2. A failed action restores the buttons and the tree.
const bulkDelete = window.document.getElementById('bulkDeleteBtn');
bulkDelete.disabled = true;
bulkDelete.innerHTML = '<span class="af-spinner af-spinner-sm"></span> Deleting…';
instance.setAssetAssistantLoading(true, 'scan');
instance.setAssetAssistantLoading(false);

assert.ok(!bulkDelete.innerHTML.includes('af-spinner'), 'the bulk delete button must lose its spinner');
assert.strictEqual(bulkDelete.innerHTML, '<i class="fas fa-trash"></i> Delete Selected');
assert.strictEqual(
  window.document.getElementById('bulkCompressBtn').innerHTML,
  '<i class="fas fa-compress"></i> Convert to WebP'
);
assert.ok(tree.querySelector('.asset-file-row'), 'the tree is rendered again after the failure');
assert.ok(!tree.innerHTML.includes('af-loading-container'), 'the loading placeholder is gone');

// 3. The import preview transliterates the same way the extension does.
assert.strictEqual(instance.toSnakeCase('شعار.png'), 'shaar.png');
assert.strictEqual(instance.toSnakeCase('صورة.png'), 'swrh.png');
assert.notStrictEqual(instance.toSnakeCase('شعار.png'), instance.toSnakeCase('صورة.png'));

console.log('✅ Asset assistant module tests passed (snippet fallback, error recovery, name preview).');
