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
const posted = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
  beforeParse(window) {
    window.acquireVsCodeApi = () => ({ postMessage: (message) => posted.push(message) });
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


// --- a phone with a name of its own, in both sections ----------------------------
const namedPhone = {
  id: '5.5.5.100:5555',
  identity: 'serial:RK8X5QWSDZ',
  alias: 'Kitchen phone',
  model: 'SM-A15F',
  name: 'Kitchen phone',
  status: 'online',
  type: 'device',
  transport: 'wireless'
};
dom.window.airFlutterApp.handleMessage({ command: 'updateDevices', devices: [namedPhone] });

const namedConnected = document.getElementById('devicesList');
assert.ok(namedConnected.textContent.includes('Kitchen phone'), 'the connected row shows the name the user gave the phone');
assert.ok(namedConnected.textContent.includes('5.5.5.100:5555'), 'the address stays visible under a custom name');
const connectedRename = namedConnected.querySelector('[data-device-action="rename"]');
assert.ok(connectedRename, 'the connected row offers Rename');
assert.strictEqual(connectedRename.dataset.deviceIdentity, 'serial:RK8X5QWSDZ', 'Rename targets the record, not the address');
assert.strictEqual(connectedRename.dataset.deviceAlias, 'Kitchen phone', 'Rename starts from the name already in use');
ok('a connected phone shows its custom name with the address still visible, and offers Rename');

// --- and on a remembered row -----------------------------------------------------
dom.window.airFlutterApp.handleMessage({
  command: 'updateNetworkDevices',
  devices: [{
    id: 'serial:RK8X5QWSDZ',
    identity: 'serial:RK8X5QWSDZ',
    name: 'Kitchen phone',
    alias: 'Kitchen phone',
    model: 'SM-A15F',
    endpoint: '10.0.0.9:41234',
    ip: '10.0.0.9',
    port: '41234',
    remembered: true
  }],
  note: '',
  connectedCount: 1
});
const namedNetwork = document.getElementById('networkDevicesList');
assert.ok(namedNetwork.textContent.includes('Kitchen phone'), 'the network row shows the custom name');
assert.ok(namedNetwork.textContent.includes('10.0.0.9:41234'), 'the network row keeps ip:port visible');
assert.ok(namedNetwork.textContent.includes('SM-A15F'), 'the model stays on the row as metadata when a name hides it');
const networkRename = namedNetwork.querySelector('[data-device-action="rename"]');
assert.ok(networkRename, 'the network row offers Rename');
assert.strictEqual(networkRename.dataset.deviceIdentity, 'serial:RK8X5QWSDZ', 'Rename on a network row targets the record');
ok('a network row shows the custom name, keeps ip:port and the model, and offers Rename');

// --- Rename edits in place and posts the new name --------------------------------
posted.length = 0;
connectedRename.click();
const editor = namedConnected.querySelector('.device-rename-input');
assert.ok(editor, 'clicking Rename opens an input in the row');
assert.strictEqual(editor.value, 'Kitchen phone', 'the editor starts from the current name');
editor.value = 'Desk phone';
editor.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
const renameMessage = posted.find(message => message.command === 'renameDevice');
assert.ok(renameMessage, 'pressing Enter posts a renameDevice message');
assert.strictEqual(renameMessage.identity, 'serial:RK8X5QWSDZ', 'the message carries the record identity');
assert.strictEqual(renameMessage.alias, 'Desk phone', 'the message carries the typed name');
assert.strictEqual(namedConnected.querySelector('.device-rename-input'), null, 'the editor closes after saving');
ok('Rename edits in place and posts the new name against the record identity');

// --- Escape leaves the name alone, and an empty save clears it -------------------
posted.length = 0;
namedConnected.querySelector('[data-device-action="rename"]').click();
const escaped = namedConnected.querySelector('.device-rename-input');
escaped.value = 'Never saved';
escaped.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
assert.strictEqual(posted.length, 0, 'Escape posts nothing');
assert.strictEqual(namedConnected.querySelector('.device-rename-input'), null, 'Escape closes the editor');

namedConnected.querySelector('[data-device-action="rename"]').click();
const cleared = namedConnected.querySelector('.device-rename-input');
cleared.value = '   ';
cleared.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
const clearMessage = posted.find(message => message.command === 'renameDevice');
assert.ok(clearMessage, 'saving an empty name still tells the host');
assert.strictEqual(clearMessage.alias, '', 'an empty name is sent as an empty alias, which clears it');
assert.strictEqual(errors.length, 0, `renaming threw: ${errors.join(' | ')}`);
ok('Escape cancels without posting, and saving an empty name clears the alias');

console.log(`PASS: connected section renders, ${checks} checks (fixture render, not a desktop capture)`);
