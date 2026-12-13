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
