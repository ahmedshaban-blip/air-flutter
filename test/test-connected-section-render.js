/**
 * The Connected section - a render fixture, not a desktop capture.
 *
 * This exists because of a real defect: a device was connected, the sidebar showed it
 * with battery and state, and the panel still said "No device connected". The cause was
 * a ReferenceError in the connected renderer, so every non-empty update threw and the
 * section kept whatever the empty render had left on screen. The checks below fail if
 * that ever comes back, and they cover the two states the user has to be able to tell
 * apart: a device that is connected, and a network list that deliberately does not repeat
 * it.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const stub = path.join(os.tmpdir(), '__panel_connected_vscode_stub.js');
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

const errors = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  beforeParse(window) {
    window.acquireVsCodeApi = () => ({ postMessage: () => {} });
    window.addEventListener('error', event => errors.push(String(event.message || event.error)));
  }
});
const { document } = dom.window;

let checks = 0;
function ok(label) {
  checks += 1;
  console.log(`  ok  ${label}`);
}

// The phone exactly as his machine reported it.
const phone = {
  id: '5.5.5.100:5555',
  name: 'SM-A15F',
  status: 'online',
  type: 'device',
  transport: 'wireless'
};

// --- connected: the row appears, with its name, address, state and Disconnect -----
dom.window.airFlutterApp.handleMessage({ command: 'updateDevices', devices: [phone] });

const connected = document.getElementById('devicesList');
assert.ok(connected, 'the connected list exists');
assert.ok(!connected.textContent.includes('No device connected'), 'the empty state is gone once a device is connected');
assert.ok(connected.textContent.includes('SM-A15F'), 'the connected row names the phone');
assert.ok(connected.textContent.includes('5.5.5.100:5555'), 'the connected row shows the address it is connected on');
assert.ok(connected.textContent.includes('online'), 'the connected row shows its state');
const disconnectButtons = connected.querySelectorAll('[data-device-action="disconnect"]');
assert.ok(disconnectButtons.length >= 1, 'the connected row offers Disconnect');
assert.ok(
  Array.from(disconnectButtons).some(button => button.textContent.trim().toLowerCase().includes('disconnect')),
  'one of the Disconnect controls is a labelled button, not only an icon'
);
assert.strictEqual(errors.length, 0, `rendering the connected row threw: ${errors.join(' | ')}`);
ok('a connected phone renders with its name, address, state and a labelled Disconnect');

// --- the network list says where the connected phone went -------------------------
dom.window.airFlutterApp.handleMessage({
  command: 'updateNetworkDevices',
  devices: [],
  note: '',
  connectedCount: 1
});
const network = document.getElementById('networkDevicesList');
assert.ok(network.textContent.includes('No device found on this network'), 'the network list is still honest that it found none');
assert.ok(
  network.textContent.includes('Your connected device is shown in Connected above.'),
  'the network list says where the connected phone went instead of leaving it unexplained'
);
ok('with a device connected, the network list points at Connected rather than leaving a dead end');

// --- and says nothing extra when nothing is connected -----------------------------
dom.window.airFlutterApp.handleMessage({
  command: 'updateNetworkDevices',
  devices: [],
  note: '',
  connectedCount: 0
});
assert.ok(
  !document.getElementById('networkDevicesList').textContent.includes('shown in Connected above'),
  'no connected-device hint when nothing is connected'
);
ok('the connected-device hint only appears when a device really is connected');

// --- disconnect: the row leaves Connected, the phone is back in the network list --
dom.window.airFlutterApp.handleMessage({ command: 'updateDevices', devices: [] });
dom.window.airFlutterApp.handleMessage({
  command: 'updateNetworkDevices',
  devices: [{ id: 'adb-RK8X5QWSDZ-wKIZwR', identity: 'adb-RK8X5QWSDZ-wKIZwR', name: 'RK8X5QWSDZ', endpoint: '5.5.5.100:5555', ip: '5.5.5.100', port: '5555' }],
  note: '',
  connectedCount: 0
});
assert.ok(document.getElementById('devicesList').textContent.includes('No device connected'), 'Connected is empty again after a disconnect');
assert.ok(document.getElementById('networkDevicesList').textContent.includes('RK8X5QWSDZ'), 'the phone is back in the network list after a disconnect');
assert.strictEqual(errors.length, 0, `rendering after disconnect threw: ${errors.join(' | ')}`);
ok('disconnect clears Connected and puts the phone back in the network list');

console.log(`PASS: connected section renders, ${checks} checks (fixture render, not a desktop capture)`);
