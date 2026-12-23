/**
 * Package 6 — the webview cannot be made to run injected markup.
 *
 * The panel used to ship without a Content-Security-Policy and interpolated
 * device-side names straight into markup: a prefs file named like an `<img
 * onerror>` tag, or a zip entry name inside an APK, was script execution in
 * the extension's webview. This suite proves both halves of the fix through
 * the real render path:
 *
 *   1. every webview document carries a strict policy, every inline script is
 *      nonced, and no inline event handler attribute survives;
 *   2. hostile names come out as text, not as elements.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const stub = path.join(os.tmpdir(), '__package6_vscode_stub.js');
fs.writeFileSync(
  stub,
  `module.exports = {
  Uri: { file: (p) => ({ fsPath: p, toString: () => 'vscode-resource://' + p }) },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }), workspaceFolders: [] },
  window: { showErrorMessage: () => {}, showInformationMessage: () => {} },
  ViewColumn: { One: 1 }
};`
);
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'vscode') return stub;
  return originalResolve.call(this, request, ...args);
};

const { getPanelWebviewContent } = require('../out/controllers/flutter-panel-controller/views/panelHtml');
const { getTroubleshootingContent } = require('../out/controllers/flutter-panel-controller/views/troubleshootingHtml');

const HOSTILE_NAME = '<img src=x onerror="window.__pwned=true">.xml';
const HOSTILE_ENTRY = 'assets/<img src=x onerror="window.__pwned=true">.png';
const HOSTILE_KEY = '<svg onload="window.__pwned=true">greeting';

function renderDocument(html) {
  const inlined = html.replace(
    /<script([^>]*?)src="file:\/\/\/([^"]+)"([^>]*)><\/script>/g,
    (match, pre, filePath) => {
      const absolutePath = decodeURIComponent(filePath);
      if (!fs.existsSync(absolutePath)) return '';
      const body = fs.readFileSync(absolutePath, 'utf8').replace(/<\/script>/g, '<\\/script>');
      return `<script>${body}</script>`;
    }
  ).replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

  const posted = [];
  const dom = new JSDOM(inlined, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://localhost/',
    beforeParse(window) {
      window.acquireVsCodeApi = () => ({ postMessage: message => posted.push(message), getState: () => ({}), setState: () => {} });
    }
  });
  dom.posted = posted;
  return dom;
}

function assertStrictPolicy(html, label) {
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(meta, `${label}: a Content-Security-Policy meta tag is present`);
  const policy = meta[1];

  assert.match(policy, /default-src 'none'/, `${label}: default-src is 'none'`);
  assert.match(policy, /script-src 'nonce-[^']+'/, `${label}: script-src is nonce-based`);

  const scriptSrc = /script-src ([^;]+)/.exec(policy)[1];
  assert.ok(!/unsafe-inline/.test(scriptSrc), `${label}: script-src does not allow unsafe-inline`);
  assert.ok(!/unsafe-eval/.test(scriptSrc), `${label}: script-src does not allow unsafe-eval`);
  assert.match(policy, /object-src 'none'/, `${label}: objects are denied`);
  assert.match(policy, /style-src [^;]*'unsafe-inline'/, `${label}: styles allow the panel's inline CSS`);
  assert.match(policy, /img-src [^;]*data:/, `${label}: images allow data: previews`);

  const nonceInPolicy = /script-src 'nonce-([^']+)'/.exec(policy)[1];
  assert.ok(nonceInPolicy.length >= 16, `${label}: the nonce is long enough to be unguessable`);

  const scriptTags = html.match(/<script\b[^>]*>/g) || [];
  assert.ok(scriptTags.length > 0, `${label}: the document has scripts`);
  for (const tag of scriptTags) {
    assert.ok(
      tag.includes(`nonce="${nonceInPolicy}"`),
      `${label}: every script tag carries the document nonce (${tag.slice(0, 60)}…)`
    );
  }

  // No inline event handler attributes anywhere: the policy would block them,
  // and their presence would mean a silently dead button.
  const handlerAttributes = html.match(/\son(?:click|change|input|submit|load|error|keydown|keyup|focus|blur|mouseover)\s*=/g) || [];
  assert.deepStrictEqual(handlerAttributes, [], `${label}: no inline event handler attributes`);
  assert.ok(!/javascript:/i.test(html), `${label}: no javascript: URLs`);
}

(async () => {
  console.log('🧪 Package 6: CSP and escaping...');

  const panel = {
    webview: {
      cspSource: 'vscode-resource:',
      asWebviewUri: uri => ({ toString: () => `file:///${uri.fsPath.replace(/\\/g, '/')}` })
    }
  };

  // --- 1. the panel document -------------------------------------------------
  const panelHtml = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.6.2');
  assertStrictPolicy(panelHtml, 'panel');

  // --- 2. the troubleshooting webview is a separate document ----------------
  const troubleHtml = getTroubleshootingContent({ extensionPath: repoRoot }, panel);
  assertStrictPolicy(troubleHtml, 'troubleshooting');

  // --- 3. a hostile prefs file name through the real render path -------------
  const dom = renderDocument(panelHtml);
  const { window } = dom;
  const { document } = window;
  const app = window.airFlutterApp;
  assert.ok(app, 'the panel booted its webview instance');

  app.renderStorageFiles([
    { name: HOSTILE_NAME, relativePath: `shared_prefs/${HOSTILE_NAME}`, category: 'shared_prefs', sizeBytes: 2048 }
  ]);
  const listHtml = document.getElementById('storageFilesList').innerHTML;
  const listText = document.getElementById('storageFilesList').textContent;
  assert.ok(!/<img/i.test(listHtml), 'a hostile prefs file name does not become an <img> element');
  assert.ok(listText.includes(HOSTILE_NAME), 'the hostile file name is still shown, as text');
  assert.strictEqual(window.__pwned, undefined, 'the storage inspector ran no injected script');

  // --- 4. a hostile zip entry name through the real render path -------------
  app.renderApkReport({
    filePath: '/tmp/app.apk',
    fileName: 'app.apk',
    layout: 'apk',
    fileSizeBytes: 4096,
    totalUncompressedBytes: 8192,
    categories: [{ category: 'assets', label: 'Flutter Assets & Fonts (assets/)', size: 8192, percentage: 100 }],
    abis: [],
    topFiles: [{ path: HOSTILE_ENTRY, size: 8192, compressedSize: 2048, category: 'assets' }],
    analyzedAt: new Date().toISOString()
  });
  const topFilesHtml = document.getElementById('apkTopFilesTbody').innerHTML;
  const topFilesText = document.getElementById('apkTopFilesTbody').textContent;
  assert.ok(!/<img/i.test(topFilesHtml), 'a hostile zip entry name does not become an <img> element');
  assert.ok(topFilesText.includes(HOSTILE_ENTRY), 'the hostile entry name is still shown, as text');
  assert.strictEqual(window.__pwned, undefined, 'the APK analyzer ran no injected script');

  // --- 5. a hostile translation key and value through the real render path --
  app.handleLocalizationMatrix({
    projectRoot: '/tmp/app',
    arbDir: '/tmp/app/lib/l10n',
    templateArbFile: 'app_en.arb',
    templateLocale: 'en',
    locales: ['en', 'ar'],
    entries: [
      { key: HOSTILE_KEY, translations: { en: '<img src=x onerror="window.__pwned=true">' }, missingInLocales: ['ar'] }
    ],
    totalKeys: 1,
    totalMissing: 1,
    hasL10nYaml: true,
    warnings: []
  });
  const tableHtml = document.getElementById('locTableContainer').innerHTML;
  assert.ok(!/<svg/i.test(tableHtml), 'a hostile translation key does not become an <svg> element');
  assert.ok(!/<img/i.test(tableHtml), 'a hostile translation value does not become an <img> element');
  const keyCell = document.querySelector('#locTableContainer .loc-key-cell');
  assert.strictEqual(keyCell.textContent, HOSTILE_KEY, 'the hostile key is shown as text');
  const inputs = document.querySelectorAll('#locTableContainer .loc-input');
  assert.strictEqual(inputs.length, 2, 'one input per locale');
  assert.strictEqual(inputs[0].value, '<img src=x onerror="window.__pwned=true">', 'the hostile value stays a value');
  assert.strictEqual(window.__pwned, undefined, 'the localization table ran no injected script');

  // --- 6. a blank translation is not sent for a locale that has none --------
  const enInput = inputs[0];
  const arInput = inputs[1];
  enInput.value = 'Hello there';
  arInput.value = '   ';
  document.querySelector('#locTableContainer .loc-save-row-btn').click();
  const save = dom.posted.filter(message => message && message.command === 'saveLocalizationEntry').pop();
  assert.ok(save, 'the save row posted nothing');
  assert.deepStrictEqual(Object.keys(save.translations), ['en'], 'a blank locale is not sent as a translation');
  assert.strictEqual(save.translations.en, 'Hello there', 'the typed value is sent');

  dom.window.close();
  console.log('✅ Package 6 CSP and escaping passed!');
})().catch(err => {
  console.error('❌', err);
  process.exit(1);
});
