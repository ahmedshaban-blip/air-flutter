/**
 * Panel HTML surface — pins what `getPanelWebviewContent` emits.
 *
 * Wave 0 splits panelHtml.ts into per-region builders. Nothing about the
 * generated document may change, so this test freezes the four things a split
 * could break silently:
 *   1. the ordered list of <script> sources (load order is a contract),
 *   2. the ordered list of local stylesheets,
 *   3. the multiset of element ids (duplicates included - they are part of
 *      today's output, bug or not),
 *   4. the whole document, normalised for the extension path.
 *
 * If a check fails, render the same function at the previous commit and diff:
 *   git stash && npm run compile && node test/test-panel-html-surface.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const repoRoot = process.cwd();
const outDir = path.join(repoRoot, 'out');

// A split may move code between files but must not change this document.
const EXPECTED_SCRIPT_ORDER = [
  'workflowModule.js', 'flavorsModule.js', 'appIdentityModule.js', 'proxyModule.js',
  'recorderModule.js', 'agentScaffoldModule.js', 'compatAuditView.js', 'compatConfigView.js',
  'compatDoctorModule.js', 'signingKeyModule.js', 'assetAssistantModule.js',
  'codeCleanupModule.js', 'permissionManagerModule.js', 'appStateModule.js',
  'deepLinkStudioModule.js', 'localhostBridgeModule.js', 'mcpHubModule.js',
  'mirrorSetupModule.js', 'storageInspectorModule.js', 'debugOverlaysModule.js',
  'mockGpsModule.js', 'apkSizeModule.js', 'pubHealthModule.js', 'buildRunnerModule.js',
  'iconSplashModule.js', 'deviceEnvironmentModule.js', 'localizationModule.js',
  'sslDoctorModule.js', 'panelNavModule.js', 'modalControllerModule.js', 'air-flutter.js'
];

const EXPECTED_LOCAL_CSS_ORDER = [
  'theme.css', 'components.css', 'modals.css', 'stepper.css', 'compat.css',
  'signing-key.css', 'asset-assistant.css', 'code-cleanup.css', 'permission-manager.css',
  'app-state.css', 'deep-link-studio.css', 'localhost-bridge.css', 'mcp-hub.css',
  'storage-inspector.css', 'debug-overlays.css', 'mock-gps.css', 'apk-size.css',
  'pub-health.css', 'build-runner.css', 'icon-splash.css', 'device-environment.css',
  'localization.css', 'ssl-doctor.css', 'panel-nav.css', 'app-identity.css', 'air-flutter.css'
];

// sha256 over the sorted id list, one id per line. 855 ids, one duplicate.
const EXPECTED_ID_COUNT = 855;
const EXPECTED_ID_HASH = 'c0ebd759ba104fb8e410a3fc29b98071db5942e3ac43f95b7d403fbb3cfa2d03';
const EXPECTED_DOCUMENT_HASH = 'd0a6ca8321e158a5392f5e0c6550dec052c1d9f8afd25f31a2df0da0350fa688';

// The panel builder imports `vscode`; the harness supplies the minimum it uses.
const Module = require('module');
const stub = path.join(os.tmpdir(), '__panel_html_surface_vscode_stub.js');
fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => "x" }) }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stub;
  return origResolve.call(this, request, ...rest);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));

const panel = {
  webview: {
    cspSource: 'x',
    asWebviewUri: uri => ({ toString: () => 'file:///' + uri.fsPath.replace(/\\/g, '/') }),
    postMessage: () => {}
  }
};

const html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.6.2');

// 1. Script order: every module is registered before the bridge, exactly once.
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1].split('/').pop());
assert.deepStrictEqual(scripts, EXPECTED_SCRIPT_ORDER, 'the webview script load order changed');

// 2. Local stylesheets, in order (remote font/CDN links are not part of this contract).
const localCss = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)]
  .map(tag => (/href="([^"]+)"/.exec(tag[0]) || [])[1] || '')
  .filter(href => href.startsWith('file:///'))
  .map(href => href.split('/').pop());
assert.deepStrictEqual(localCss, EXPECTED_LOCAL_CSS_ORDER, 'the panel stylesheet order changed');

// 3. Element ids, as a multiset.
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
assert.strictEqual(ids.length, EXPECTED_ID_COUNT, `element id count changed (${ids.length} vs ${EXPECTED_ID_COUNT})`);
const idHash = crypto.createHash('sha256').update([...ids].sort().join('\n')).digest('hex');
assert.strictEqual(idHash, EXPECTED_ID_HASH, 'the set of element ids changed - ids are a frozen contract');

// 4. The document itself, normalised for the machine-specific extension path.
const documentHash = crypto.createHash('sha256').update(html.split(repoRoot).join('<root>')).digest('hex');
assert.strictEqual(documentHash, EXPECTED_DOCUMENT_HASH, 'the generated panel HTML changed');

console.log(`✅ panel HTML surface pinned: ${scripts.length} scripts, ${localCss.length} stylesheets, ${ids.length} ids, ${html.length} bytes`);
