/**
 * The panel has to boot in a real browser, not only in jsdom.
 *
 * A jsdom run cannot catch what actually kills a VS Code webview: the shipped
 * CSS, the CSP, the module load order and a throw during construction. A panel
 * whose script dies leaves the loading cover up, which is a blank panel behind a
 * spinner — the exact failure this suite exists to catch.
 *
 * It loads the real generated HTML for the real webview origin, serves the real
 * files from media/ and out/, drives the host's own startup messages, and fails
 * on any uncaught exception, any missing resource, or a cover that stays up.
 *
 * Skips (exit 0, clearly labelled) when no Chrome binary or puppeteer-core is
 * available, so it never blocks a machine without a browser.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const Module = require('module');
const os = require('os');

const repoRoot = path.join(__dirname, '..');
const outDir = path.join(repoRoot, 'out');

function skip(reason) {
  console.log(`⏭️  Panel boot (real browser) skipped: ${reason}`);
  process.exit(0);
}

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch {
  skip('puppeteer-core is not installed');
}

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find(candidate => fs.existsSync(candidate));
if (!chromePath) {
  skip('no Chrome binary found');
}

// The view module imports `vscode`; only Uri and workspace are touched here.
const stubPath = path.join(os.tmpdir(), `panel-boot-vscode-${process.pid}.js`);
fs.writeFileSync(stubPath, 'module.exports = global.__panelBootVscode;\n');
global.__panelBootVscode = {
  Uri: {
    file: p => ({ fsPath: p, toString: () => 'file://' + p }),
    joinPath: (base, ...parts) => global.__panelBootVscode.Uri.file(path.join(base.fsPath || String(base), ...parts))
  },
  workspace: { getConfiguration: () => ({ get: (_k, d) => d }) }
};
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stubPath;
  return originalResolve.call(this, request, ...rest);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const extensionVersion = require(path.join(repoRoot, 'package.json')).version;

const PHONES = [
  { id: 'R58M1111', name: 'Pixel 7', status: 'online', transport: 'usb', type: 'device' },
  { id: 'R58M2222', name: 'Pixel 8', status: 'online', transport: 'usb', type: 'device' }
];

let html = '';
const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  // The webview's own origin, the same string VS Code hands the extension as
  // `webview.cspSource`. Using it keeps the shipped CSP intact: the real
  // stylesheets and scripts load or they fail here too.
  const origin = `http://127.0.0.1:${port}`;
  const panel = {
    webview: {
      cspSource: origin,
      asWebviewUri: uri => ({
        toString: () => origin + '/ext' + String(uri.fsPath).replace(repoRoot, '').replace(/\\/g, '/')
      }),
      postMessage: () => {},
      onDidReceiveMessage: () => ({ dispose() {} })
    }
  };
  html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, extensionVersion);

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  const problems = [];
  const served = { css: 0, js: 0 };

  page.on('pageerror', error => problems.push(`uncaught exception: ${error && error.message}`));
  page.on('console', message => {
    const text = message.text();
    // A missing favicon is the harness's own gap, not the panel's.
    // Resource failures are reported by the request handler, which knows the
    // URL; the browser's own "Failed to load resource" line does not, and a
    // missing favicon would otherwise read as a panel defect.
    const isResourceNoise = /Failed to load resource/i.test(text) || /icon\.ico|favicon/i.test(text);
    if (message.type() === 'error' && !isResourceNoise) {
      problems.push(`console.error: ${text}`);
    }
  });

  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = request.url();
    if (url === origin + '/' || url === origin + '/index.html') {
      request.continue();
      return;
    }
    if (url.startsWith(origin + '/ext/')) {
      const relative = decodeURIComponent(url.slice((origin + '/ext/').length).split('?')[0]);
      const file = path.join(repoRoot, relative);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        if (file.endsWith('.css')) served.css += 1;
        if (file.endsWith('.js')) served.js += 1;
        request.respond({
          status: 200,
          contentType: file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
          body: fs.readFileSync(file)
        });
        return;
      }
      problems.push(`missing resource: ${relative}`);
      request.respond({ status: 404, body: 'not found' });
      return;
    }
    if (url.startsWith(origin)) {
      request.continue();
      return;
    }
    request.abort();
  });

  await page.evaluateOnNewDocument(() => {
    window.__sent = [];
    window.acquireVsCodeApi = function () {
      return { postMessage: message => window.__sent.push(message), getState: () => undefined, setState: () => {} };
    };
  });

  await page.goto(`${origin}/`, { waitUntil: 'networkidle2' });
  await new Promise(resolve => setTimeout(resolve, 1000));

  // The bundle has to have booted at all: no app means the panel is dead.
  const booted = await page.evaluate(() => ({
    app: Boolean(window.airFlutterApp),
    banner: document.getElementById('panelStartupError') ? document.getElementById('panelStartupError').hidden : null,
    sent: (window.__sent || []).map(message => message.command)
  }));
  assert.ok(served.js > 10, `the panel's scripts have to load, got ${served.js}`);
  assert.ok(served.css > 10, `the panel's stylesheets have to load, got ${served.css}`);
  assert.strictEqual(booted.app, true, 'the panel script has to finish initializing');
  assert.strictEqual(booted.banner, true, 'a working panel must not show the startup-error banner');
  assert.ok(booted.sent.includes('panelReady'), 'the panel has to tell the host it is ready');

  // The host's own startup sequence, then two phones attached.
  const rendered = await page.evaluate(phones => {
    const send = data => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ command: 'operationLoading', operationId: 'panel-initial-load', operation: 'initialLoad', loading: false });
    send({ command: 'updateDevices', devices: [] });
    send({ command: 'updateUsbDevices', devices: phones });
    send({ command: 'deviceSelection', devices: phones, selectedSerial: phones[1].id });
    const rows = document.querySelectorAll('#attachedPhonesList .attached-device');
    const selected = document.querySelectorAll('#attachedPhonesList .attached-device.is-selected');
    const box = rows[0] ? rows[0].getBoundingClientRect() : null;
    return {
      overlayHidden: document.getElementById('panelInitialLoading').hidden,
      shellInert: document.querySelector('.ff-shell').hasAttribute('inert'),
      rows: rows.length,
      selected: selected.length,
      selectedId: selected[0] ? selected[0].getAttribute('data-device-id') : '',
      usingMarked: /Using/i.test(selected[0] ? selected[0].textContent : ''),
      visible: Boolean(box && box.width > 0 && box.height > 0)
    };
  }, PHONES);

  assert.strictEqual(rendered.overlayHidden, true, 'the loading cover has to be gone');
  assert.strictEqual(rendered.shellInert, false, 'the panel has to be interactive');
  assert.strictEqual(rendered.rows, 2, 'both attached phones have to be listed');
  assert.strictEqual(rendered.selected, 1, 'exactly one phone may be selected');
  assert.strictEqual(rendered.selectedId, PHONES[1].id, 'the picked phone has to be the selected one');
  assert.ok(rendered.usingMarked, 'the picked phone has to be marked Using');
  assert.ok(rendered.visible, 'the device rows have to be laid out, not collapsed');

  // The click has to reach the host with the right phone.
  const clicked = await page.evaluate(() => {
    window.__sent.length = 0;
    const row = document.querySelector('#attachedPhonesList .attached-device[data-device-id="R58M1111"]');
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const after = document.querySelectorAll('#attachedPhonesList .attached-device.is-selected');
    return {
      sent: (window.__sent || []).filter(message => message.command === 'selectDevice'),
      selectedId: after[0] ? after[0].getAttribute('data-device-id') : ''
    };
  });
  assert.strictEqual(clicked.sent.length, 1, 'clicking a phone has to post one selectDevice message');
  assert.strictEqual(clicked.sent[0].deviceId, 'R58M1111', 'the message has to name the phone that was clicked');
  assert.strictEqual(clicked.selectedId, 'R58M1111', 'the row has to switch immediately');

  // The cover must come back down even if the host never answers: that is the
  // blank-panel failure, and it is what the fallback in the HTML is for.
  const fallback = await page.evaluate(() => {
    document.getElementById('panelInitialLoading').hidden = false;
    document.querySelector('.ff-shell').setAttribute('inert', '');
    window.__airFlutterRevealPanel('test');
    return {
      overlayHidden: document.getElementById('panelInitialLoading').hidden,
      shellInert: document.querySelector('.ff-shell').hasAttribute('inert')
    };
  });
  assert.strictEqual(fallback.overlayHidden, true, 'the reveal fallback has to clear the loading cover');
  assert.strictEqual(fallback.shellInert, false, 'the reveal fallback has to make the panel interactive');

  assert.deepStrictEqual(problems, [], `the panel must boot clean: ${problems.join(' | ')}`);

  await browser.close();
  server.close();
  console.log('✅ Panel booted in a real browser with two phones: list, Using marker, click, no exceptions.');
})().catch(error => {
  console.error(error);
  try { server.close(); } catch {}
  process.exit(1);
});
