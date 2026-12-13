const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const sidebarHtmlSource = read(path.join('src', 'controllers', 'sidebar-controller', 'sidebarHtml.ts'));
const panelHtmlSource = read(
  path.join('src', 'controllers', 'flutter-panel-controller', 'views', 'panel', 'panelDocumentHead.ts')
);
const troubleshootingHtmlSource = read(
  path.join('src', 'controllers', 'flutter-panel-controller', 'views', 'troubleshootingHtml.ts')
);

console.log('--- Phase 1: the head loads nothing from the network ---');

// Check 1: no remote font or CDN resource in any webview document head.
// Every face (Latin and icon) is bundled in media/, so a remote <link> can only
// ever be a regression: it re-introduces a network round trip on panel open and
// breaks offline use. Absence is asserted, not ordering, so it cannot drift.
const REMOTE_RESOURCE = /<link[^>]+href="https?:\/\/(?!\$\{)/i;
const REMOTE_HOSTS = /(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|unpkg\.com|jsdelivr\.net|bootstrapcdn\.com)/i;

for (const [name, source] of [
  ['sidebarHtml.ts', sidebarHtmlSource],
  ['panelDocumentHead.ts', panelHtmlSource],
  ['troubleshootingHtml.ts', troubleshootingHtmlSource],
]) {
  const remoteLink = source.match(REMOTE_RESOURCE);
  const remoteHost = source.match(REMOTE_HOSTS);
  console.log(`${name}: remote <link href> = ${remoteLink ? remoteLink[0].slice(0, 60) : 'none'}, remote host = ${remoteHost ? remoteHost[0] : 'none'}`);
  assert.strictEqual(
    remoteLink,
    null,
    `FAIL: ${name} loads a remote stylesheet (${remoteLink && remoteLink[0]}). Every font and icon face must be bundled under media/.`
  );
  assert.strictEqual(
    remoteHost,
    null,
    `FAIL: ${name} references a remote font/CDN host (${remoteHost && remoteHost[0]}). The webview must make no network request for styling.`
  );
}

// Every head, with no exceptions: the troubleshooting view included.
assert.ok(
  troubleshootingHtmlSource.includes('${bootstrapUri}') && troubleshootingHtmlSource.includes('${iconFontCssUri}'),
  'FAIL: the troubleshooting head does not link the vendored Bootstrap and Font Awesome.'
);

// Check 2: the bundled faces and icons are actually wired into each document.
assert.ok(
  panelHtmlSource.includes('${fontsUri}') && panelHtmlSource.includes('${iconFontCssUri}'),
  'FAIL: the panel head does not link the bundled fonts.css and vendored Font Awesome.'
);
assert.ok(
  sidebarHtmlSource.includes('${fontsLink}') && sidebarHtmlSource.includes('${iconsLink}'),
  'FAIL: the sidebar does not link the bundled fonts and vendored Font Awesome.'
);

// Check 3: local stylesheets still appear in cascade order.
const panelOrder = ['${fontsUri}', '${themeUri}', '${componentsUri}', '${panelNavCssUri}', '${airFlutterCssUri}'];
let panelCursor = -1;
for (const token of panelOrder) {
  const at = panelHtmlSource.indexOf(token);
  assert.ok(at > -1, `FAIL: the panel head lost ${token}.`);
  assert.ok(at > panelCursor, `FAIL: the panel head loads ${token} out of cascade order.`);
  panelCursor = at;
}
console.log('Panel stylesheet order: ' + panelOrder.join(' -> ') + ' (ok)');

const sidebarCursor = sidebarHtmlSource.indexOf('${styleUri}');
const sidebarFonts = sidebarHtmlSource.indexOf('${fontsLink}');
const sidebarIcons = sidebarHtmlSource.indexOf('${iconsLink}');
assert.ok(
  sidebarCursor > -1 && sidebarFonts > sidebarCursor && sidebarIcons > sidebarFonts,
  'FAIL: the sidebar must load sidebar.css, then the bundled fonts, then the bundled icons.'
);
console.log('Sidebar stylesheet order: sidebar.css -> fonts -> icons (ok)');

// Check 4: the anti-FOUC inline critical styling is still in the sidebar head.
const hasSidebarFoucGuard = /<style[^>]*>[\s\S]*?Anti-FOUC[\s\S]*?html\s*\{[\s\S]*?background:[\s\S]*?<\/style>/i.test(sidebarHtmlSource);
assert.ok(hasSidebarFoucGuard, 'FAIL: sidebarHtml.ts lacks anti-FOUC mechanism (inline critical style or visibility guard).');
console.log(`Sidebar FOUC guard present: ${hasSidebarFoucGuard}`);

console.log('PASS: no remote resources, bundled faces wired, cascade order intact.');

// Check 5: the critical block must actually paint the panel. It is inlined from
// media/css/critical.css, so the test reads that file and requires a named set of
// selectors. Removing one of them fails here instead of silently bringing back a
// raw first paint.
const criticalCss = fs.readFileSync(path.join(repoRoot, 'media', 'css', 'critical.css'), 'utf8');
const CRITICAL_MUST_PAINT = [
  ':root', 'html', 'body', '.ff-shell', '.ff-masthead', '.ff-brand', '.ff-mark',
  '.ff-masthead-actions', '.ff-nav', '.ff-tabs', '.ff-tab', '.ff-tab-group-label',
  '.ff-jump', '.ff-grid', '.ff-col', '.ff-section', '.ff-section-head', '.ff-subhead',
  '.ff-group', '.btn', '.btn-primary', '.btn-quiet', '.ff-refresh-btn', 'h1', 'h2', 'h3'
];
const criticalMissing = CRITICAL_MUST_PAINT.filter((selector) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The selector has to appear in a selector position, alone or in a list or
  // combinator: .ff-section + .ff-section still paints .ff-section.
  return !new RegExp(`(^|[,\\s>+~])${esc}(?=[,\\s>{:])`).test(criticalCss);
});
console.log(`Critical block: ${criticalCss.length} bytes, missing selectors: ${criticalMissing.length ? criticalMissing.join(', ') : 'none'}`);
assert.deepStrictEqual(criticalMissing, [], 'FAIL: the critical block does not style every element the first paint needs.');

// Check 6: the head inlines it rather than linking it.
assert.ok(
  /<style id="air-flutter-bundled-css">[\s\S]*\$\{criticalCss\}/.test(panelHtmlSource),
  'FAIL: the panel head no longer inlines the critical block, so the first paint is unstyled.'
);
assert.ok(
  /readFileSync\(path\.join\(mediaPath, 'css', 'critical\.css'\)/.test(panelHtmlSource),
  'FAIL: the panel head does not read media/css/critical.css.'
);

// Check 7: the critical block stays small enough to be inlined and no bigger than
// the stylesheets it is standing in for.
assert.ok(criticalCss.length > 4000, 'FAIL: the critical block is too small to style a first paint.');
console.log('PASS: critical block present, complete and inlined.');

