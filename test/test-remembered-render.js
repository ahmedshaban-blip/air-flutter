/**
 * Remembered rows in the panel - a render fixture, not a desktop capture.
 *
 * The rows below are built from the real RememberedDeviceStore's output, not written
 * by hand, so what renders here is what the controller would send. The point of the
 * fixture is the difference between a live row and a remembered one: a remembered phone
 * is not on the network right now, so it must say so and offer Forget, and a live row
 * must not.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const stub = path.join(os.tmpdir(), '__panel_remembered_vscode_stub.js');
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
const remembered = require('../out/domain/remembered-devices');

const panel = {
  webview: {
    cspSource: 'vscode-resource:',
    asWebviewUri: uri => ({ toString: () => `file:///${uri.fsPath.replace(/\\/g, '/')}` })
  }
};
let html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.6.2');
html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"([^>]*)><\/script>/g, (match, filePath) => {
  const absolutePath = decodeURIComponent(filePath);
  if (!fs.existsSync(absolutePath)) return '';
  return `<script>${fs.readFileSync(absolutePath, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  beforeParse(window) {
    window.acquireVsCodeApi = () => ({ postMessage: () => {} });
  }
});
const { document } = dom.window;

let checks = 0;
function ok(label) {
  checks += 1;
  console.log(`  ok  ${label}`);
}

// --- rows built from the real store, exactly as the controller maps them -------
const memory = new Map();
const store = new remembered.RememberedDeviceStore(
  { get: (key, fallback) => (memory.has(key) ? memory.get(key) : fallback), update: (key, value) => memory.set(key, value) },
  'remembered_devices'
);

(async () => {
  await store.remember({ identity: 'adb-PIXEL-1', name: 'Google Pixel 7', ip: '192.168.1.77', port: '40001' }, Date.now());

  const rememberedRows = store.read().map(device => ({
    id: device.identity,
    identity: device.identity,
    name: device.name,
    endpoint: `${device.ip}:${device.port}`,
    ip: device.ip,
    port: device.port,
    remembered: true
  }));
  const liveRow = {
    id: 'adb-TABLET-9',
    identity: 'adb-TABLET-9',
    name: 'Galaxy Tab S9',
    endpoint: '192.168.1.40:37111',
    ip: '192.168.1.40',
    port: '37111',
    adbState: 'device'
  };

  dom.window.airFlutterApp.handleMessage({
    command: 'updateNetworkDevices',
    devices: [...rememberedRows, liveRow],
    note: ''
  });

  const rows = Array.from(document.querySelectorAll('#networkDevicesList .device'));
  assert.strictEqual(rows.length, 2, 'one row per phone, remembered and live');

  const rememberedRow = rows.find(row => row.textContent.includes('Google Pixel 7'));
  const liveRowEl = rows.find(row => row.textContent.includes('Galaxy Tab S9'));
  assert.ok(rememberedRow, 'the remembered phone renders');
  assert.ok(liveRowEl, 'the live phone renders');

  assert.ok(rememberedRow.textContent.includes('Remembered'), 'a remembered row carries the Remembered pill');
  assert.ok(!liveRowEl.textContent.includes('Remembered'), 'a live row never carries the pill');
  assert.ok(rememberedRow.querySelector('[data-device-action="forget"]'), 'a remembered row offers Forget');
  assert.ok(!liveRowEl.querySelector('[data-device-action="forget"]'), 'a live row does not offer Forget');
  assert.ok(rememberedRow.textContent.includes('192.168.1.77:40001'), 'the remembered row shows the address it was last seen on');
  ok('a remembered phone renders with its pill and Forget, and a live phone renders with neither');

  // --- nothing remembered, nothing on the network: the section still reads sanely ---
  dom.window.airFlutterApp.handleMessage({ command: 'updateNetworkDevices', devices: [], note: '' });
  const emptyText = document.getElementById('networkDevicesList').textContent;
  assert.ok(emptyText.includes('No device found on this network'), 'the empty state is a sentence, not a blank box');
  ok('with nothing remembered and nothing on the network the section still says so in a sentence');

  // --- the adb note still wins over the empty state ------------------------------
  dom.window.airFlutterApp.handleMessage({
    command: 'updateNetworkDevices',
    devices: [],
    note: 'adb was not found, so USB devices and connection state are unavailable.'
  });
  const noted = document.getElementById('networkDevicesList');
  assert.ok(noted.querySelector('.device-note'), 'the adb note renders');
  assert.ok(noted.querySelector('[data-device-action="setup-guide"]'), 'the note carries the Setup guide button');
  ok('the adb note and its Setup guide still render above the empty state');

  console.log(`PASS: remembered rows render, ${checks} checks (fixture render, not a desktop capture)`);
})();
