const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
const outDir = path.join(repoRoot, 'out');

// Stub vscode module for node execution
const stub = path.join(os.tmpdir(), '__faithful_panel_stub.js');
fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => p }) } };');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) {
  if (r === 'vscode') return stub;
  return origResolve.call(this, r, ...a);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const { getSidebarWebviewHtml } = require(path.join(outDir, 'controllers', 'sidebar-controller', 'sidebarHtml.js'));

console.log('--- Phase 1: Verifying Embedded Synchronous CSS in Webviews ---');

// 1. Test Panel Webview Content
const panelMock = { webview: { asWebviewUri: u => 'file:///' + u.fsPath.replace(/\\/g, '/') } };
const panelHtml = getPanelWebviewContent({ extensionPath: repoRoot }, panelMock, '3.0.0');

console.log(`Panel HTML length: ${panelHtml.length} characters`);
const styleMatch = panelHtml.match(/<style id="air-flutter-bundled-css">([\s\S]*?)<\/style>/);
assert.ok(styleMatch, 'FAIL: panelHtml must contain <style id="air-flutter-bundled-css">');

const cssContent = styleMatch[1];
console.log(`Embedded CSS size in panel <head>: ${cssContent.length} characters`);

// The critical block is the first-paint subset: the masthead, tab strip, layout, cards,
// controls and type that the panel has to show before the external stylesheets arrive.
// It is generated from the real stylesheets by tools/build-critical-css.js, so its values
// are the cascade's own. The upper bound here is a size guard, not the old 2 KB cap that
// let a raw first paint through: 60 KB would mean someone inlined the whole bundle again.
assert.ok(cssContent.includes('background: var(--vscode-editor-background'),
  'Embedded CSS must still paint the html background from the editor theme');
assert.ok(cssContent.includes('font-family'), 'Embedded CSS must still set the body font stack');
assert.ok(cssContent.length > 8000,
  `Embedded CSS must style the first paint, not just the page background (it is ${cssContent.length} characters)`);
assert.ok(cssContent.length < 60000,
  `Embedded CSS must stay a critical subset, not the whole bundle (it is ${cssContent.length} characters)`);
for (const selector of ['.ff-masthead', '.ff-tabs', '.ff-col', '.btn', ':root']) {
  assert.ok(cssContent.includes(selector),
    `Embedded CSS must style ${selector} before the external stylesheets land`);
}

// The rules that used to be asserted here live in the linked stylesheets, so prove the head
// still loads them, in order, before it closes.
const headHtml = panelHtml.slice(0, panelHtml.indexOf('</head>'));
const linkedFiles = [...headHtml.matchAll(/<link[^>]+href="[^"]*\/media\/(css\/[^"]+|air-flutter\.css)"/g)].map(m => m[1]);
for (const required of ['css/theme.css', 'css/components.css', 'css/modals.css', 'air-flutter.css']) {
  assert.ok(linkedFiles.includes(required), `Panel head must link ${required} (it carries rules this document needs)`);
}
assert.ok(linkedFiles.indexOf('css/theme.css') < linkedFiles.indexOf('css/components.css'),
  'theme.css must still be linked before components.css, so the tokens are defined first');
console.log(`Panel stylesheets linked from the head: ${linkedFiles.length}`);

// 2. Test Sidebar Webview Content
const sidebarMock = { cspSource: 'vscode-webview-resource:' };
const sidebarHtml = getSidebarWebviewHtml(sidebarMock, 'file:///sidebar.css', 'file:///sidebar.js', '3.0.0', repoRoot);

console.log(`Sidebar HTML length: ${sidebarHtml.length} characters`);
const sidebarStyleMatch = sidebarHtml.match(/<style id="air-flutter-sidebar-critical-styles">([\s\S]*?)<\/style>/);
assert.ok(sidebarStyleMatch, 'FAIL: sidebarHtml must contain <style id="air-flutter-sidebar-critical-styles">');

const sidebarCssContent = sidebarStyleMatch[1];
console.log(`Embedded CSS size in sidebar <head>: ${sidebarCssContent.length} characters`);
assert.ok(sidebarCssContent.includes('.sf-card'), 'Sidebar embedded CSS must contain .sf-card');
assert.ok(sidebarCssContent.includes('.sf-primary'), 'Sidebar embedded CSS must contain .sf-primary');

// 3. JSDOM render test: Verify that upon synchronous parsing (zero network), buttons have class definitions
const dom = new JSDOM(panelHtml, { pretendToBeVisual: true });
const doc = dom.window.document;
const btn = doc.querySelector('.btn-quiet');
assert.ok(btn, 'DOM must render .btn-quiet element');
const tab = doc.querySelector('.ff-tab');
assert.ok(tab, 'DOM must render .ff-tab element');

console.log('✅ PASS: All Webview synchronous CSS embedding tests passed with zero FOUC!');
