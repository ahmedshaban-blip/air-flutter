const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const stub = path.join(os.tmpdir(), '__panel_loading_vscode_stub.js');
fs.writeFileSync(stub, `module.exports = {
  Uri: { file: (p) => ({ fsPath: p, toString: () => 'vscode-resource://' + p }) },
  workspace: { getConfiguration: () => ({ get: (k, d) => d }) }
};`);
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'vscode') return stub;
  return originalResolve.call(this, request, ...args);
};

const { getPanelWebviewContent } = require('../out/controllers/flutter-panel-controller/views/panelHtml');
const panel = { webview: {
  cspSource: 'vscode-resource:',
  asWebviewUri: uri => ({ toString: () => `file:///${uri.fsPath.replace(/\\/g, '/')}` })
} };
let html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.3.0');
html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"([^>]*)><\/script>/g, (match, filePath) => {
  const absolutePath = decodeURIComponent(filePath);
  if (!fs.existsSync(absolutePath)) return '';
  return `<script>${fs.readFileSync(absolutePath, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

const postedMessages = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  beforeParse(window) {
    window.acquireVsCodeApi = () => ({ postMessage: message => postedMessages.push(message) });
  }
});
const { document } = dom.window;
const overlay = document.getElementById('panelInitialLoading');

console.log('🧪 Testing initial panel loading gate...');
assert.ok(postedMessages.some(message => message.command === 'getIconStudioProjectInfo'), 'icon studio hydration request reaches VS Code');
assert.ok(postedMessages.some(message => message.command === 'panelReady'), 'panel-ready handshake reaches VS Code');
assert.ok(overlay, 'initial loading overlay should exist');
assert.strictEqual(overlay.hidden, false, 'initial loading overlay starts visible');
assert.strictEqual(document.body.getAttribute('aria-busy'), 'true', 'panel starts busy');
assert.strictEqual(document.querySelector('.ff-shell').hasAttribute('inert'), true, 'panel controls start inert');

dom.window.airFlutterApp.handleMessage({
  command: 'operationLoading',
  operationId: 'panel-initial-load',
  operation: 'initialLoad',
  loading: false
});

assert.strictEqual(overlay.hidden, true, 'overlay hides when initial hydration finishes');
assert.strictEqual(document.body.getAttribute('aria-busy'), 'false', 'panel clears busy state');
assert.strictEqual(document.querySelector('.ff-shell').hasAttribute('inert'), false, 'panel controls become interactive');
console.log('✅ Initial panel loading gate test passed!');
