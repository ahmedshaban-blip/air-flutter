/**
 * The two surfaces that had to gain a device picker.
 *
 * The panel's device list and the sidebar's device card both listed phones but
 * neither let the user say which one every tool acts on, so with two phones
 * attached the card said "No phone connected" and Install APK refused. This
 * harness renders both webviews and drives the pick through them.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
const outDir = path.join(repoRoot, 'out');

// The views import `vscode`; the panel and sidebar HTML only need Uri/workspace.
const stub = path.join(require('os').tmpdir(), '__device_pick_stub.js');
fs.writeFileSync(
  stub,
  `module.exports = {
     Uri: { file: (p) => ({ fsPath: p, joinPath: (u, ...parts) => ({ fsPath: path.join(u.fsPath || '', ...parts), toString: () => 'vscode-resource://' + (u.fsPath || '') }) }) },
     workspace: { getConfiguration: () => ({ get: (k, d) => d }) }
   };
   const path = require('path');`
);
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') {
    return stub;
  }
  return origResolve.call(this, request, ...rest);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const { getSidebarWebviewHtml } = require(path.join(outDir, 'controllers', 'sidebar-controller', 'sidebarHtml.js'));

const USB_A = 'R58M1111';
const USB_B = 'R58M2222';
const PHONES = [
  { id: USB_A, name: 'Pixel 7', status: 'online', transport: 'usb', type: 'device' },
  { id: USB_B, name: 'Pixel 8', status: 'online', transport: 'usb', type: 'device' }
];

/** Inline every local script so the webview code runs inside the DOM. */
function inlineScripts(html) {
  const inlined = html.replace(
    /<script\b[^>]*\ssrc="file:\/\/\/([^"]+)"[^>]*><\/script>/g,
    (match, filePath) => {
      const decoded = decodeURIComponent(filePath);
      // `file:///` + an absolute path loses a slash; put it back.
      const abs = fs.existsSync(decoded) ? decoded : '/' + decoded;
      if (!fs.existsSync(abs)) {
        return '';
      }
      const code = fs.readFileSync(abs, 'utf8');
      return `<script>${code.replace(/<\/script>/g, '<\\/script>')}</script>`;
    }
  );
  return inlined.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');
}

function buildPanelDom() {
  const panel = {
    webview: {
      cspSource: 'vscode-resource:',
      asWebviewUri: uri => ({ toString: () => 'file:///' + String(uri.fsPath || '').replace(/\\/g, '/') }),
      postMessage: () => {},
      onDidReceiveMessage: () => ({ dispose() {} })
    }
  };
  const html = inlineScripts(getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.6.2'));
  return new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
}

function buildSidebarDom() {
  const webview = {
    cspSource: 'vscode-resource:',
    asWebviewUri: uri => ({ toString: () => 'file:///' + String(uri.fsPath || '').replace(/\\/g, '/') })
  };
  const html = withHostApi(inlineScripts(
    getSidebarWebviewHtml(
      webview,
      { toString: () => 'file:///' + path.join(repoRoot, 'media', 'sidebar.css') },
      { toString: () => 'file:///' + path.join(repoRoot, 'media', 'sidebar.js') },
      '3.6.2',
      repoRoot
    )
  ));
  return new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
}

/**
 * The sidebar script talks to the host through `acquireVsCodeApi()`, which only
 * exists inside VS Code. This stand-in records what it sends.
 */
const VSCODE_API_BOOTSTRAP = `<script>
  window.__sent = [];
  window.acquireVsCodeApi = function () {
    return {
      postMessage: function (message) { window.__sent.push(message); },
      getState: function () { return undefined; },
      setState: function () {}
    };
  };
</script>`;

function withHostApi(html) {
  return html.includes('</head>') ? html.replace('</head>', VSCODE_API_BOOTSTRAP + '</head>') : VSCODE_API_BOOTSTRAP + html;
}

function deliver(window, data) {
  window.dispatchEvent(new window.MessageEvent('message', { data }));
}

(async () => {
  console.log('🧪 Testing the device picker in the panel and the sidebar...');

  // --- the panel's device list --------------------------------------------
  const panel = buildPanelDom();
  const pdoc = panel.window.document;
  const sent = [];
  panel.window.vscode = { postMessage: message => sent.push(message) };

  assert.ok(pdoc.getElementById('attachedPhonesList'), 'the panel needs a list of every attached phone');

  deliver(panel.window, { command: 'deviceSelection', devices: PHONES, selectedSerial: '' });
  const unpicked = pdoc.querySelectorAll('#attachedPhonesList .attached-device');
  assert.strictEqual(unpicked.length, 2, 'both attached phones have to be listed');
  assert.strictEqual(
    pdoc.querySelectorAll('#attachedPhonesList .attached-device.is-selected').length,
    0,
    'nothing is marked as in use before a pick'
  );
  assert.ok(
    /pick the one every tool should use/i.test(pdoc.getElementById('attachedPhonesList').textContent),
    'with two phones and no pick the list has to say so'
  );

  // Every phone shows its model and its serial, and nothing lies about a
  // disconnected phone.
  const first = unpicked[0];
  assert.ok(first.textContent.includes('Pixel 7'), 'the model has to be on the row');
  assert.ok(first.textContent.includes(USB_A), 'the serial has to be on the row');

  deliver(panel.window, { command: 'deviceSelection', devices: PHONES, selectedSerial: USB_B });
  const selectedRow = pdoc.querySelector(`#attachedPhonesList .attached-device[data-device-id="${USB_B}"]`);
  assert.ok(selectedRow, 'the picked phone has to be in the list');
  assert.ok(selectedRow.classList.contains('is-selected'), 'the picked phone has to be visibly selected');
  assert.strictEqual(selectedRow.getAttribute('aria-checked'), 'true');
  assert.ok(/Using/i.test(selectedRow.textContent), 'the picked phone has to be labelled as in use');
  assert.strictEqual(
    pdoc.querySelectorAll('#attachedPhonesList .attached-device.is-selected').length,
    1,
    'exactly one phone may be selected'
  );
  assert.ok(!/pick the one every tool should use/i.test(pdoc.getElementById('attachedPhonesList').textContent),
    'once a phone is picked the list must stop asking for a pick');

  // Clicking the other phone switches to it.
  sent.length = 0;
  const other = pdoc.querySelector(`#attachedPhonesList .attached-device[data-device-id="${USB_A}"]`);
  other.dispatchEvent(new panel.window.MouseEvent('click', { bubbles: true }));
  const pick = sent.find(message => message.command === 'selectDevice');
  assert.ok(pick, 'clicking a phone has to ask the host to switch to it');
  assert.strictEqual(pick.deviceId, USB_A, 'the click has to name the phone that was clicked');
  assert.ok(
    pdoc.querySelector(`#attachedPhonesList .attached-device[data-device-id="${USB_A}"]`).classList.contains('is-selected'),
    'the row has to switch immediately, without waiting for the host'
  );

  // One phone attached: no picker prompt, still selected.
  deliver(panel.window, { command: 'deviceSelection', devices: [PHONES[0]], selectedSerial: USB_A });
  assert.strictEqual(pdoc.querySelectorAll('#attachedPhonesList .attached-device').length, 1);
  assert.strictEqual(pdoc.getElementById('attachedPhonesCount').textContent, '1');

  // --- the sidebar's device card ------------------------------------------
  const sidebar = buildSidebarDom();
  const sdoc = sidebar.window.document;
  const sidebarSent = sidebar.window.__sent;
  assert.ok(Array.isArray(sidebarSent), 'the sidebar script has to reach the host');

  assert.ok(sdoc.getElementById('devicePicker'), 'the sidebar card needs a place for the picker');
  assert.strictEqual(sdoc.getElementById('devicePicker').hidden, true, 'the picker stays out of the way for one phone');

  deliver(sidebar.window, { command: 'deviceSelection', devices: PHONES, selectedSerial: '' });
  assert.strictEqual(sdoc.getElementById('devicePicker').hidden, false, 'two phones have to offer a pick');
  const items = sdoc.querySelectorAll('#devicePickerList .sf-picker-item');
  assert.strictEqual(items.length, 2, 'both phones have to be listed');
  assert.ok(
    /phones attached/i.test(sdoc.getElementById('deviceEmpty').textContent),
    'the card must not say "No phone connected" while two phones are attached'
  );

  deliver(sidebar.window, { command: 'deviceSelection', devices: PHONES, selectedSerial: USB_B });
  const marked = sdoc.querySelector(`#devicePickerList .sf-picker-item[data-device-id="${USB_B}"]`);
  assert.strictEqual(marked.getAttribute('aria-checked'), 'true');
  assert.ok(/Using/i.test(marked.textContent));

  sidebarSent.length = 0;
  sdoc.querySelector(`#devicePickerList .sf-picker-item[data-device-id="${USB_A}"]`)
    .dispatchEvent(new sidebar.window.MouseEvent('click', { bubbles: true }));
  const sidebarPick = sidebarSent.find(message => message.command === 'selectDevice');
  assert.ok(sidebarPick, 'picking in the sidebar has to reach the host');
  assert.strictEqual(sidebarPick.deviceId, USB_A);

  // With one phone the picker gets out of the way again.
  deliver(sidebar.window, { command: 'deviceSelection', devices: [PHONES[0]], selectedSerial: USB_A });
  assert.strictEqual(sdoc.getElementById('devicePicker').hidden, true);

  console.log('✅ Device picker DOM tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
