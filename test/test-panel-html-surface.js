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
 *   4. the document head itself, with the embedded CSS bundle masked out.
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
  'workflowModule.js', 'flavorsModule.js', 'appIdentityModule.js', 'appIdentityApplyModule.js', 'proxyModule.js',
  'recorderModule.js', 'agentScaffoldModule.js', 'compatAuditView.js', 'compatConfigView.js',
  'compatDoctorModule.js', 'signingKeyModule.js', 'assetAssistantModule.js',
  'codeCleanupModule.js', 'permissionManagerModule.js', 'appStateModule.js',
  'deepLinkStudioModule.js', 'localhostBridgeModule.js', 'mcpHubModule.js', 'mcpHubCompanionModule.js', 'mcpHubWizardModule.js',
  'mirrorSetupModule.js', 'storageInspectorModule.js', 'debugOverlaysModule.js',
  'mockGpsModule.js', 'apkSizeModule.js', 'pubHealthModule.js', 'buildRunnerModule.js',
  'splashPreviewModule.js', 'splashOptionsModule.js', 'splashDarkModeModule.js', 'iconStudioTransformModule.js', 'iconInspectionModule.js', 'iconSourceModule.js', 'iconSplashTransformModule.js', 'iconPreviewModule.js', 'iconGradientModule.js', 'iconExportModule.js', 'iconRecordModule.js', 'splashStudioModule.js', 'iconPaintModule.js', 'iconApplyModule.js', 'splashSourceModule.js', 'iconConversionModule.js', 'iconSplashBindModule.js', 'iconSplashModule.js', 'deviceEnvironmentModule.js', 'localizationModule.js',
  'sslDoctorModule.js', 'panelNavModule.js', 'modalControllerModule.js',
  'hostDispatchModule.js', 'air-flutter.js'
];

// The panel carries its stylesheets in the document, so it links none: a host
// that does not serve a linked stylesheet cannot leave the panel half styled.
// The order of the sheets inside the bundle is pinned by
// test/test-css-fouc-diagnose.js, which reads media/css/panel.bundle.css.
const EXPECTED_LOCAL_CSS_ORDER = [];

// sha256 over the sorted id list, one id per line. 862 ids, one duplicate.
//
// Re-pinned deliberately at 4819a3e ("preview and its controls in one block,
// keyboard control on both"), which added the ids the count was missing:
//   icon block   iconPreviewSection, iconPreviewControlStrip, iconPreviewKbdHint,
//                iconPreviewTransformReadout, iconScaleInput, iconScaleOutput
//   splash block splashPreviewBlock, splashPreviewKbdHint,
//                splashPreviewTransformReadout, splashScaleInput,
//                splashScaleOutput, splashBgColorInput, splashBgColorText
// The net rise is 7 because the same commit removed the ids of the old,
// detached size row. Those elements are the preview blocks this panel now keys
// on: the block that takes focus, its readout and the hint row under it.
// 878: the APK size report gained #apkDeltaLine (what changed since the last build).
const EXPECTED_ID_COUNT = 878;
// Re-pinned for the same change: #apkDeltaLine joined the APK size report.
const EXPECTED_ID_HASH = 'd921057cca7b3e92afa8420690fd1b2cb4ff21f83ec5e6d830f8d5fe78a78476';
// Re-pinned when the panel stopped linking its stylesheets and started
// carrying them in the document: the head gained a content security policy and
// lost the thirty <link> tags. The embedded bundle is masked out of the hash,
// so the hash only moves when the head itself changes.
const EXPECTED_HEAD_HASH = '9165bd0a37e77a724dfad38bab507c1a54d345457c61bdc4692036b2aaeb9d65';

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

// 2. Local stylesheets. The panel links none: its design travels in the
// document, so the panel looks the same whether or not the host serves a
// linked stylesheet.
const localCss = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)]
  .map(tag => (/href="([^"]+)"/.exec(tag[0]) || [])[1] || '')
  .filter(href => href.startsWith('file:///'))
  .map(href => href.split('/').pop());
assert.deepStrictEqual(localCss, EXPECTED_LOCAL_CSS_ORDER, 'the panel must not link a stylesheet');

// 3. Element ids, as a multiset.
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
assert.strictEqual(ids.length, EXPECTED_ID_COUNT, `element id count changed (${ids.length} vs ${EXPECTED_ID_COUNT})`);
const idHash = crypto.createHash('sha256').update([...ids].sort().join('\n')).digest('hex');
assert.strictEqual(idHash, EXPECTED_ID_HASH, 'the set of element ids changed - ids are a frozen contract');

// 4. The document head, normalised for the extension path and with the embedded
//    CSS bundle masked out. The head is where the split moved code; the rest of
//    the document belongs to the modal builders, which other suites already pin.
const headHtml = html.slice(html.indexOf('<!DOCTYPE html>'), html.indexOf('</head>') + '</head>'.length)
  .replace(/<style id="air-flutter-bundled-css">[\s\S]*?<\/style>/, '<style id="air-flutter-bundled-css"></style>')
  .split(repoRoot).join('<root>');
const headHash = crypto.createHash('sha256').update(headHtml).digest('hex');
assert.strictEqual(headHash, EXPECTED_HEAD_HASH, 'the generated panel head changed');

console.log(`✅ panel HTML surface pinned: ${scripts.length} scripts, ${localCss.length} stylesheets, ${ids.length} ids, ${html.length} bytes`);
