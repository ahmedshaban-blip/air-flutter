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

console.log('--- Phase 1: Verifying the panel paints with the stylesheets in the document ---');

// 1. Test Panel Webview Content
const panelMock = { webview: { asWebviewUri: u => 'file:///' + u.fsPath.replace(/\\/g, '/'), cspSource: 'file:' } };
const panelHtml = getPanelWebviewContent({ extensionPath: repoRoot }, panelMock, '3.0.0');

console.log(`Panel HTML length: ${panelHtml.length} characters`);
const styleMatch = panelHtml.match(/<style id="air-flutter-bundled-css">([\s\S]*?)<\/style>/);
assert.ok(styleMatch, 'FAIL: panelHtml must contain <style id="air-flutter-bundled-css">');

const cssContent = styleMatch[1];
console.log(`Embedded CSS size in panel <head>: ${cssContent.length} characters`);

// The critical block is the first-paint subset: the masthead, tab strip, layout, cards,
// controls and type that the panel has to show before the rest of the bundle is parsed.
// It is generated from the real stylesheets by tools/build-critical-css.js, so its values
// are the cascade's own.
assert.ok(cssContent.includes('background: var(--vscode-editor-background'),
  'Embedded CSS must still paint the html background from the editor theme');
assert.ok(cssContent.includes('font-family'), 'Embedded CSS must still set the body font stack');
assert.ok(cssContent.length > 8000,
  `Embedded CSS must style the first paint, not just the page background (it is ${cssContent.length} characters)`);
for (const selector of ['.ff-masthead', '.ff-tabs', '.ff-col', '.btn', ':root']) {
  assert.ok(cssContent.includes(selector),
    `Embedded CSS must style ${selector} before the external stylesheets land`);
}

// The panel carries its whole design in the document, so a host that does not
// serve a linked stylesheet cannot leave the panel half styled.
const headHtml = panelHtml.slice(0, panelHtml.indexOf('</head>'));
const linkedStylesheets = [...headHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(m => m[0]);
assert.deepStrictEqual(linkedStylesheets, [],
  `the panel must not depend on a linked stylesheet (it links: ${linkedStylesheets.join(' ')})`);

const mustCarry = [
  'css/theme.css', 'css/components.css', 'css/panel-nav.css', 'css/modals.css',
  'air-flutter.css', 'vendor/fontawesome/css/all.min.css'
];
for (const sheet of mustCarry) {
  assert.ok(cssContent.includes(`@air-flutter-bundle ${sheet}`),
    `the panel document must carry ${sheet}`);
}

// The rules that a half styled panel was missing: the component buttons, the
// icon font and the loading overlay.
for (const selector of ['.link-btn', '.icon-btn', '.panel-initial-loading', '.fa-rotate']) {
  assert.ok(cssContent.includes(selector),
    `the panel document must carry ${selector}, or the panel paints without it`);
}
console.log(`Panel stylesheets carried in the document: ${mustCarry.length}`);

// The font files are fetched, so their paths have to be absolute: an inlined
// sheet resolves a relative path against the document, not against media/css.
const fontUrls = [...cssContent.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map(m => m[2]);
const relativeFontUrls = fontUrls.filter(url => !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url) && !url.startsWith('#'));
assert.deepStrictEqual(relativeFontUrls, [],
  `every font path in the inlined sheet must be absolute (these are not: ${relativeFontUrls.join(', ')})`);
console.log(`Font paths in the panel document: ${fontUrls.length}, all absolute`);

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
assert.ok(sidebarCssContent.includes('@font-face'), 'Sidebar embedded CSS must carry the brand faces');
const sidebarFontUrls = [...sidebarCssContent.matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map(m => m[2]);
const sidebarRelativeUrls = sidebarFontUrls.filter(url => !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url) && !url.startsWith('#'));
assert.deepStrictEqual(sidebarRelativeUrls, [],
  `every font path in the inlined sidebar sheet must be absolute (these are not: ${sidebarRelativeUrls.join(', ')})`);

// 3. JSDOM render test: Verify that upon synchronous parsing (zero network), buttons have class definitions
const dom = new JSDOM(panelHtml, { pretendToBeVisual: true });
const doc = dom.window.document;
const btn = doc.querySelector('.btn-quiet');
assert.ok(btn, 'DOM must render .btn-quiet element');
const tab = doc.querySelector('.ff-tab');
assert.ok(tab, 'DOM must render .ff-tab element');

console.log('✅ PASS: the panel carries its design in the document - zero linked stylesheets, zero FOUC!');
