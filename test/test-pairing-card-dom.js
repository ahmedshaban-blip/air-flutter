/**
 * The pairing card, wired under the real panel load order.
 *
 * Compiles the panel HTML, inlines the webview scripts, runs them under JSDOM,
 * and drives the card the way a person does: type the four values the phone
 * shows, press Pair and connect, then read what the host sends back.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { JSDOM } = require('jsdom');

const repoRoot = process.cwd();
const outDir = path.join(repoRoot, 'out');

const Module = require('module');
const stub = path.join(os.tmpdir(), '__pairing_vscode_stub.js');
fs.writeFileSync(
  stub,
  `module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => 'x' }) }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };`
);
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) {
  if (r === 'vscode') return stub;
  return orig.call(this, r, ...a);
};

const { getPanelWebviewContent } = require(path.join(
  outDir,
  'controllers',
  'flutter-panel-controller',
  'views',
  'panelHtml.js'
));
const panel = {
  webview: {
    cspSource: 'x',
    asWebviewUri: u => ({ toString: () => 'file:///' + u.fsPath.replace(/\\/g, '/') }),
    postMessage: () => {}
  }
};
let html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.5.0');

html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"[^>]*><\/script>/g, (m, fp) => {
  const abs = decodeURIComponent(fp);
  if (!fs.existsSync(abs)) return '';
  return `<script>${fs.readFileSync(abs, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

const posted = [];
const STUB_SCRIPT = '<script>window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (window.__post) window.__post(m); }, getState: function(){return {};}, setState: function(){} }; };</script>';
// The panel's inline scripts are nonced now, so the stub goes in before the
// first script of the document rather than into a literal '<script>' string.
html = html.replace('<head>', '<head>' + STUB_SCRIPT);

const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
const w = dom.window;
w.__post = m => posted.push(m);
w.__errors = [];
w.addEventListener('error', event => {
  w.__errors.push(event.message);
  event.preventDefault();
});

let pass = 0;
let fail = 0;
function ok(label, cond, detail) {
  if (cond) {
    pass += 1;
    console.log('  ✅ ' + label);
  } else {
    fail += 1;
    console.error('  ❌ ' + label + (detail ? ' — ' + detail : ''));
  }
}

setTimeout(() => {
  console.log('🧪 Pairing card wiring\n');
  const d = w.document;

  const ids = ['pairHostInput', 'pairPortInput', 'pairCodeInput', 'pairConnectPortInput', 'pairDeviceBtn', 'pairStatusLine'];
  for (const id of ids) {
    ok('#' + id + ' exists', Boolean(d.getElementById(id)));
  }

  const button = d.getElementById('pairDeviceBtn');
  const line = d.getElementById('pairStatusLine');
  ok('the pair button ships enabled', button && !button.disabled);
  ok('the card says no cable is needed', /no cable/i.test(d.body.textContent || ''));

  // Type what the phone's dialog shows, then press the button.
  d.getElementById('pairHostInput').value = '192.168.1.20';
  d.getElementById('pairPortInput').value = '37123';
  d.getElementById('pairCodeInput').value = '123456';
  d.getElementById('pairConnectPortInput').value = '';
  button.click();

  const sent = posted.filter(m => m && m.command === 'pairDevice').pop();
  ok('clicking sends pairDevice', Boolean(sent));
  if (sent) {
    ok('it sends the address', sent.host === '192.168.1.20', JSON.stringify(sent));
    ok('it sends the pairing port', sent.port === '37123', JSON.stringify(sent));
    ok('it sends the six-digit code', sent.code === '123456', JSON.stringify(sent));
    ok('it sends the debug port field', sent.connectPort === '', JSON.stringify(sent));
  }
  ok('the button is busy while adb works', button.disabled === true);
  ok('the status line says it is pairing', /Pairing/i.test(line.textContent), line.textContent);

  // The host reports progress, then the outcome.
  w.postMessage({ command: 'pairProgress', message: 'Paired. Finding the debugging port…' }, '*');

  setTimeout(() => {
    ok(
      'progress replaces the pairing line',
      /Finding the debugging port/.test(line.textContent),
      line.textContent
    );

    w.postMessage(
      { command: 'pairResult', ok: false, message: 'The phone rejected the code for 192.168.1.20:37123.' },
      '*'
    );

    setTimeout(() => {
      ok('a failure reaches the card', /rejected the code/.test(line.textContent), line.textContent);
      ok('a failure is styled as an error', line.className.includes('is-error'), line.className);
      ok('the button is usable again after a failure', button.disabled === false);

      w.postMessage(
        { command: 'pairResult', ok: true, model: 'SM-G991B', endpoint: '192.168.1.20:41234', message: 'SM-G991B is paired and answering adb at 192.168.1.20:41234.' },
        '*'
      );

      setTimeout(() => {
        ok('a success reaches the card', /paired and answering adb/.test(line.textContent), line.textContent);
        ok('a success is styled as ok', line.className.includes('is-ok'), line.className);
        ok('no script errors while driving the card', w.__errors.length === 0, w.__errors.join(' | '));

        console.log(`\n${fail === 0 ? '✅' : '❌'} pairing card: ${pass} passed, ${fail} failed`);
        process.exit(fail === 0 ? 0 : 1);
      }, 60);
    }, 60);
  }, 60);
}, 400);
