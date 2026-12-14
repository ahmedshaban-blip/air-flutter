/**
 * The panel must be fully styled with no stylesheet served by the host.
 *
 * A webview that links its stylesheets depends on the host serving them: a
 * host that answers a .css request with a MIME type the browser refuses to
 * parse (text/plain), or with 401/404 for the webview resource, makes the
 * browser download the sheet and ignore it. The panel then paints with
 * whatever was inlined and nothing else - which is how the panel ended up half
 * styled: no button styles, no icons, and the loading overlay sitting in the
 * text flow instead of over the panel.
 *
 * This test renders the panel document with no network at all and asserts the
 * design is there: the panel's look can never depend on a linked stylesheet.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
const outDir = path.join(repoRoot, 'out');

const stub = path.join(os.tmpdir(), '__panel_self_styled_vscode_stub.js');
fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => p }) } };');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) {
  if (r === 'vscode') return stub;
  return origResolve.call(this, r, ...a);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const { getTroubleshootingContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'troubleshootingHtml.js'));

const panelMock = {
  webview: {
    asWebviewUri: u => 'vscode-webview-resource://test' + u.fsPath.replace(/\\/g, '/'),
    cspSource: 'vscode-webview-resource:'
  }
};

const panelHtml = getPanelWebviewContent({ extensionPath: repoRoot }, panelMock, '3.6.2');

// No stylesheet may be linked: the design travels in the document.
const linked = [...panelHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(m => m[0]);
assert.deepStrictEqual(linked, [], `the panel must not link a stylesheet (it links ${linked.length})`);

// The document declares its own content security policy, so the host is not
// left to apply one of its own that the panel's own sheets might not fit.
assert.ok(
  /<meta http-equiv="Content-Security-Policy"[^>]*style-src[^>]*csp/i.test(panelHtml) ||
    /<meta http-equiv="Content-Security-Policy"[^>]*style-src[^>]*vscode-webview-resource/.test(panelHtml),
  'the panel must declare a content security policy that allows its own stylesheets'
);

// The stylesheet the document carries.
const inlineCss = (panelHtml.match(/<style id="air-flutter-bundled-css">([\s\S]*?)<\/style>/) || [])[1] || '';
assert.ok(inlineCss.length > 100000, `the panel must carry its whole design (it carries ${inlineCss.length} characters)`);

// Render with no network: nothing is fetched, so whatever the panel paints
// here is what it paints when the host serves no stylesheet at all.
const dom = new JSDOM(panelHtml, { pretendToBeVisual: true });
const doc = dom.window.document;
const style = (selector, property) => {
  const el = doc.querySelector(selector);
  assert.ok(el, `the panel must render ${selector}`);
  return dom.window.getComputedStyle(el).getPropertyValue(property);
};

// The loading overlay is an overlay: over the panel, not in the text flow.
assert.strictEqual(style('.panel-initial-loading', 'position'), 'fixed',
  'the loading overlay must cover the panel, not sit in the text flow');
assert.strictEqual(style('.panel-initial-loading', 'display'), 'grid',
  'the loading overlay must centre its content');

// The component buttons keep their own design instead of the browser default
// (a default button is 13.33px tall with a 2px border and a grey background).
assert.strictEqual(style('.link-btn', 'font-size'), '10.5px',
  '.link-btn must keep the panel type scale, not the browser default');
assert.strictEqual(style('.link-btn', 'border-top-width'), '0px',
  '.link-btn must not paint a browser default border');
assert.strictEqual(style('.icon-btn', 'padding'), '0px',
  '.icon-btn must keep the panel control padding, not the browser default');
assert.strictEqual(style('.icon-btn', 'display'), 'inline-flex',
  '.icon-btn must keep the panel control shape, not the browser default');
// The icon button in the panel sits in a section head, where the compact
// control (9px) applies rather than the 11px of a full control.
assert.strictEqual(style('.icon-btn', 'font-size'), '9px',
  '.icon-btn must keep the panel type scale, not the browser default');

// The headings and the body copy keep their sizes (the browser defaults for
// h2 and p are 1.5em and 1em, which is what a half styled panel showed).
assert.strictEqual(style('.ff-section-head h2', 'font-size'), '18px',
  'the section heading must keep the panel size');
assert.strictEqual(style('.empty', 'font-size'), '12px',
  'the empty-state copy must keep the panel size');

// The masthead is the one hero of the screen. Its paint is a token, so it is
// asserted in the sheet: the browser cannot resolve a custom property.
assert.ok(
  /\.ff-masthead\s*\{[^}]*background:\s*var\(--gradient-hero\)/.test(inlineCss),
  'the masthead must paint the brand gradient'
);
assert.ok(
  /\.icon-btn\s*\{[^}]*border:\s*1px solid var\(--rule-strong\)/.test(inlineCss),
  '.icon-btn must paint the panel hairline border, not the browser default'
);

// The icon font travels with the document, so the icons are never blank.
const iconRules = [...doc.styleSheets]
  .flatMap(sheet => {
    try { return [...sheet.cssRules]; } catch { return []; }
  })
  .filter(rule => rule.selectorText && rule.selectorText.includes('.fa-rotate'));
assert.ok(iconRules.length > 0, 'the icon font classes must travel with the document');

const fontFaces = [...doc.styleSheets]
  .flatMap(sheet => {
    try { return [...sheet.cssRules]; } catch { return []; }
  })
  .filter(rule => rule.constructor.name === 'CSSFontFaceRule');
assert.ok(fontFaces.length >= 5,
  `the brand faces and the icon font must travel with the document (found ${fontFaces.length} @font-face rules)`);

// The guide is the same story: it carries its own grid and icons.
const guideHtml = getTroubleshootingContent({ extensionPath: repoRoot }, panelMock);
const guideLinks = [...guideHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)].map(m => m[0]);
assert.deepStrictEqual(guideLinks, [], `the guide must not link a stylesheet (it links ${guideLinks.length})`);
assert.ok(guideHtml.includes('.row'), 'the guide must carry the vendored grid');
assert.ok(guideHtml.includes('.fa-'), 'the guide must carry the vendored icon font');

// The bundle is a generated artifact, so it has to match its sources: a stale
// bundle would ship a panel that paints yesterday's design.
const { buildPanelBundle } = require(path.join(repoRoot, 'scripts', 'build-panel-css.js'));
const committedBundle = fs.readFileSync(path.join(repoRoot, 'media', 'css', 'panel.bundle.css'), 'utf8');
assert.strictEqual(
  committedBundle,
  buildPanelBundle(),
  'media/css/panel.bundle.css is stale - run `npm run build:panel-css`'
);

console.log('✅ the panel and the guide carry their whole design in the document - zero linked stylesheets.');
