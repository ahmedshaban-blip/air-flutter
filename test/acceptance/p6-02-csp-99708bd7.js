#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 2: every webview carries a strict CSP, and none of them can
 * load remote code.
 *
 * A webview that renders device and package data is the extension host's most
 * exposed surface. Without a CSP an injected `<img onerror>` (see area 1) is
 * script execution; with a loose one (`script-src 'unsafe-inline'`, or a
 * `script-src` that allows https) the same injection still runs. The panel also
 * used to pull Google Fonts and Font Awesome from a CDN at runtime, which is
 * both a remote-code path and a silent network call from a local tool.
 */
const assert = require('assert');
const { JSDOM } = require('jsdom');
const { check, finish, installVscodeStub, out, repoRoot } = require('./p6-helpers');

installVscodeStub();

function parse(html) {
  const dom = new JSDOM(html, { url: 'https://localhost/' });
  return dom.window.document;
}

function cspOf(document) {
  const meta = document.querySelector('meta[http-equiv="Content-Security-Policy" i]');
  return meta ? meta.getAttribute('content') || '' : '';
}

function directive(csp, name) {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s+([^;]*)`, 'i').exec(csp);
  return match ? match[1].trim() : '';
}

/** The assertions every webview has to satisfy. */
function assertStrict(html, label) {
  const document = parse(html);
  const csp = cspOf(document);
  assert.ok(csp, `${label}: no Content-Security-Policy meta tag`);
  assert.strictEqual(
    directive(csp, 'default-src'),
    "'none'",
    `${label}: default-src is "${directive(csp, 'default-src')}" instead of 'none'`
  );

  const scriptSrc = directive(csp, 'script-src');
  assert.ok(scriptSrc, `${label}: no script-src directive`);
  const nonce = /'nonce-([A-Za-z0-9+/=_-]+)'/.exec(scriptSrc);
  assert.ok(nonce, `${label}: script-src is not nonce-based ("${scriptSrc}")`);
  assert.ok(!/unsafe-inline/i.test(scriptSrc), `${label}: script-src allows 'unsafe-inline'`);
  assert.ok(!/unsafe-eval/i.test(scriptSrc), `${label}: script-src allows 'unsafe-eval'`);
  assert.ok(!/https?:/i.test(scriptSrc), `${label}: script-src allows a remote origin ("${scriptSrc}")`);
  assert.ok(!/(^|\s)\*(\s|$)/.test(scriptSrc), `${label}: script-src allows any host ("${scriptSrc}")`);

  // Every inline script must carry the nonce the CSP declares.
  const inline = Array.from(document.querySelectorAll('script:not([src])'));
  const missing = inline.filter(script => script.getAttribute('nonce') !== nonce[1]);
  assert.strictEqual(
    missing.length,
    0,
    `${label}: ${missing.length} inline script(s) have no matching nonce, so the CSP blocks them`
  );

  // No remote script, style, font or image loads.
  const remote = [];
  for (const element of document.querySelectorAll('script[src], link[href], img[src], iframe[src], source[src], video[src], audio[src]')) {
    const url = element.getAttribute('src') || element.getAttribute('href') || '';
    if (/^(https?:)?\/\//i.test(url) || /^(data|blob):/i.test(url) === false && /^\/\//.test(url)) {
      remote.push(url);
    }
  }
  assert.strictEqual(remote.length, 0, `${label}: the view loads remote resources (${remote.slice(0, 3).join(', ')})`);

  const cspSource = /style-src\s+([^;]*)/i.exec(csp);
  if (cspSource) {
    assert.ok(
      !/https:\/\/fonts\./i.test(cspSource[1]),
      `${label}: style-src still allows a remote font host`
    );
  }
}

(async () => {
  const { getPanelWebviewContent } = require(out('controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
  const { getSidebarWebviewHtml } = require(out('controllers', 'sidebar-controller', 'sidebarHtml.js'));
  const { getEmbeddedMirrorHtml } = require(out('controllers', 'mirror-studio', 'embeddedMirrorHtml.js'));

  const webview = {
    cspSource: 'vscode-webview://p6',
    asWebviewUri: uri => ({ toString: () => `vscode-webview://p6${uri.fsPath || uri.path}` })
  };
  const panelHtml = getPanelWebviewContent(
    { extensionPath: repoRoot, extension: { packageJSON: { version: '3.6.2' } } },
    { webview },
    '3.6.2'
  );
  const sidebarHtml = getSidebarWebviewHtml(webview, webview.asWebviewUri({ fsPath: '/media/sidebar.css' }), webview.asWebviewUri({ fsPath: '/media/sidebar.js' }), '3.6.2', repoRoot);
  const mirrorHtml = getEmbeddedMirrorHtml({
    webview,
    extensionPath: repoRoot,
    deviceSerial: '192.168.1.5:5555',
    deviceName: 'Pixel 7',
    initialSkinId: 's24-ultra',
    initialWidth: 380,
    initialHeight: 800
  });

  const views = [
    ['panel', panelHtml],
    ['sidebar', sidebarHtml],
    ['embedded mirror studio', mirrorHtml]
  ];

  for (const [label, html] of views) {
    await check(`${label}: a strict CSP is declared`, () => assertStrict(html, label));
  }

  await check('panel: no remote script, stylesheet or font is referenced', () => {
    assert.ok(
      !/fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com/i.test(panelHtml),
      'the panel HTML still points at a CDN (Google Fonts / Font Awesome), which is a remote-code and remote-tracking path'
    );
  });

  await check('panel: the CSP does not allow the webview to load remote script at runtime', () => {
    const document = parse(panelHtml);
    const csp = cspOf(document);
    const scriptSrc = directive(csp, 'script-src');
    assert.ok(scriptSrc, 'no script-src directive at all');
    assert.ok(
      !/https?:|\*/i.test(scriptSrc),
      `script-src still admits a remote origin: "${scriptSrc}"`
    );
    const connect = directive(csp, 'connect-src');
    assert.ok(
      connect === "'none'" || connect === '',
      `connect-src is "${connect}", so the webview can still talk to a remote host`
    );
  });

  finish();
})();
