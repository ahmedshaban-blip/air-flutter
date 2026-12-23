// Verifies the one-click network defaults restore:
//  1) NetworkManager.summarizeSimulation counts each mode honestly (no double counting)
//  2) NetworkManager.restoreDefaults issues the full reset sequence on phone AND emulator
//  3) restoreDefaults reports a failing step but still runs the rest
//  4) the modal strip is state-aware (idle vs active)
//  5) the sidebar Restore-network tool is state-aware and posts the reset command
//  6) the old small reset button is gone from the modal markup
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');

const baseState = () => ({
  proxy: null,
  dnsMode: null,
  dnsSpecifier: null,
  localIp: '192.168.1.10',
  isWireless: false,
  isEmulator: false,
  isOffline: false,
  offlineMode: null,
  activeThrottle: null,
  activeErrorSimulation: null
});

(async () => {
  console.log('🧪 Testing network defaults restore...');

  const { NetworkManager, NetworkJournal } = require('../out/domain/network-manager');
  // Keep this run's own journal: the restore path now remembers the device's
  // own proxy/DNS so it can put them back, and a leftover file would leak in.
  const journalFile = path.join(os.tmpdir(), `af-netreset-journal-${process.pid}.json`);
  NetworkJournal.useFile(journalFile);

  // --- 1. summarizeSimulation --------------------------------------------
  assert.deepStrictEqual(NetworkManager.summarizeSimulation(baseState()), { count: 0, items: [] });

  // Offline via DNS drop: the derived error + specifier belong to offline, not extra modes.
  const offline = Object.assign(baseState(), {
    isOffline: true,
    offlineMode: 'dns_drop',
    dnsMode: 'hostname',
    dnsSpecifier: 'dns.offline.invalid',
    activeErrorSimulation: 'Host Lookup Failed (DNS Drop)'
  });
  const offlineSummary = NetworkManager.summarizeSimulation(offline);
  assert.strictEqual(offlineSummary.count, 1, 'offline must count once');
  assert.deepStrictEqual(offlineSummary.items, ['Offline (host drop)']);

  // Throttle uses the internal mock proxy -> proxy must not be counted again.
  const throttled = Object.assign(baseState(), { activeThrottle: '3000ms Delay', proxy: '192.168.1.10:55001' });
  assert.deepStrictEqual(NetworkManager.summarizeSimulation(throttled), { count: 1, items: ['3000ms Delay'] });

  // Error simulation likewise hides its internal proxy.
  const errored = Object.assign(baseState(), { activeErrorSimulation: 'HTTP 500', proxy: '192.168.1.10:55002' });
  assert.deepStrictEqual(NetworkManager.summarizeSimulation(errored), { count: 1, items: ['HTTP 500'] });

  // A user proxy alone counts.
  const proxied = Object.assign(baseState(), { proxy: '192.168.1.15:8888' });
  assert.deepStrictEqual(NetworkManager.summarizeSimulation(proxied), { count: 1, items: ['HTTP proxy'] });

  // Private DNS alone counts.
  const dns = Object.assign(baseState(), { dnsMode: 'hostname', dnsSpecifier: 'dns.google' });
  assert.deepStrictEqual(NetworkManager.summarizeSimulation(dns), { count: 1, items: ['Private DNS'] });

  // Combination keeps every distinct mode (a real proxy + Private DNS).
  const combo = Object.assign(baseState(), {
    proxy: '192.168.1.15:8888',
    dnsMode: 'hostname',
    dnsSpecifier: 'dns.google'
  });
  assert.strictEqual(NetworkManager.summarizeSimulation(combo).count, 2);

  // Throttling replaces the device proxy with its own internal mock proxy, so the
  // two must never be counted as separate modes.
  const throttlePlusDns = Object.assign(baseState(), {
    activeThrottle: 'Slow 2G',
    proxy: '192.168.1.10:55001',
    dnsMode: 'hostname',
    dnsSpecifier: 'dns.google'
  });
  assert.strictEqual(NetworkManager.summarizeSimulation(throttlePlusDns).count, 2);

  // --- 2. restoreDefaults command sequence --------------------------------
  const cp = require('child_process');
  const realExecFile = cp.execFile;
  let calls = [];
  let failPredicate = () => false;

  // A device that answers the way Android does: settings persist, `svc` flips the
  // radio flags, and the emulator console acknowledges its network commands. The
  // previous stub answered "" to everything, which is exactly the shape that hid
  // "the write never landed" bugs. It starts hardware-cut: both radios off.
  const devices = new Map();
  const deviceState = serial => {
    if (!devices.has(serial)) {
      devices.set(serial, {
        http_proxy: ':0',
        private_dns_mode: 'off',
        private_dns_specifier: 'null',
        airplane_mode_on: '0',
        wifi_on: '0',
        mobile_data: '0'
      });
    }
    return devices.get(serial);
  };

  const answer = list => {
    const settings = deviceState(list[1]);
    const shell = list[2] === 'shell' ? list.slice(3) : null;
    if (shell && shell[0] === 'settings') {
      const verb = shell[1];
      const key = shell[3];
      if (verb === 'get') {
        return settings[key] === undefined ? 'null' : settings[key];
      }
      if (verb === 'put') {
        settings[key] = shell[4];
        return '';
      }
      if (verb === 'delete') {
        settings[key] = 'null';
        return '';
      }
    }
    if (shell && shell[0] === 'svc') {
      if (shell[1] === 'wifi') {
        settings.wifi_on = shell[2] === 'enable' ? '1' : '0';
      }
      if (shell[1] === 'data') {
        settings.mobile_data = shell[2] === 'enable' ? '1' : '0';
      }
      return '';
    }
    if (shell && shell[0] === 'cmd' && shell[2] === 'airplane-mode') {
      settings.airplane_mode_on = shell[3] === 'enable' ? '1' : '0';
      return '';
    }
    if (list[2] === 'emu' && list[3] === 'network') {
      return 'OK';
    }
    return '';
  };

  cp.execFile = (exe, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const list = Array.isArray(args) ? args : [];
    const line = list.join(' ');
    calls.push(line);
    if (failPredicate(line)) {
      cb(new Error('simulated failure'), '', 'simulated failure');
      return;
    }
    cb(null, answer(list), '');
  };

  // Phone
  devices.clear();
  calls = [];
  failPredicate = () => false;
  const phoneResult = await NetworkManager.restoreDefaults('adb', 'R58M12345');
  assert.deepStrictEqual(phoneResult, { failedSteps: [] });
  assert.ok(calls.some(c => c.includes('settings put global http_proxy :0')), 'must clear HTTP proxy');
  assert.ok(calls.some(c => c === '-s R58M12345 shell svc wifi enable'), 'must restore Wi-Fi');
  assert.ok(calls.some(c => c === '-s R58M12345 shell svc data enable'), 'must restore mobile data');
  assert.ok(calls.some(c => c.includes('airplane-mode disable')), 'must turn airplane mode off');
  assert.ok(calls.some(c => c.includes('settings put global private_dns_mode off')), 'must turn private DNS off');
  assert.ok(!calls.some(c => c.includes('emu network')), 'a phone must not receive emulator commands');

  // Emulator: throttle reset must go through `adb emu network`
  devices.clear();
  calls = [];
  const emuResult = await NetworkManager.restoreDefaults('adb', 'emulator-5554');
  assert.deepStrictEqual(emuResult, { failedSteps: [] });
  assert.ok(calls.some(c => c === '-s emulator-5554 emu network speed full'), 'emulator speed must reset to full');
  assert.ok(calls.some(c => c === '-s emulator-5554 emu network delay none'), 'emulator delay must reset to none');

  // --- 3. partial failure still runs the rest -----------------------------
  devices.clear();
  calls = [];
  let failedOnce = false;
  failPredicate = line => {
    // Fail only the first `http_proxy :0` (step 1), then let everything through.
    if (!failedOnce && line === '-s R58M12345 shell settings put global http_proxy :0') {
      failedOnce = true;
      return true;
    }
    return false;
  };
  const partial = await NetworkManager.restoreDefaults('adb', 'R58M12345');
  assert.deepStrictEqual(partial.failedSteps, ['restore own HTTP proxy'], 'the failing step is named');
  assert.ok(
    calls.some(c => c === '-s R58M12345 shell svc wifi enable'),
    'later steps must still run after an earlier failure'
  );
  assert.ok(
    calls.some(c => c.includes('settings put global private_dns_mode off')),
    'the final step must still run after an earlier failure'
  );

  cp.execFile = realExecFile;

  // --- 4. Modal strip is state-aware --------------------------------------
  const modalDom = new JSDOM(`
    <!DOCTYPE html><html><body>
      <div id="proxyModal" hidden>
        <span id="stateLabOfflineBadge"></span><span id="stateLabLinkBadge"></span>
        <span id="stateLabThrottleBadge"></span><span id="stateLabErrorBadge"></span>
        <span id="currentProxyBadge"></span><span id="currentDnsBadge"></span>
        <span id="offlineStateHint"></span>
        <button id="closeProxyModalBtn"></button><button id="cancelProxyModalBtn"></button>
        <button id="applyProxyBtn"></button><button id="clearProxyBtn"></button>
        <button id="applyDnsBtn"></button><button id="clearDnsBtn"></button>
        <button id="refreshNetworkBtn"></button>
        <button id="toggleDnsOfflineBtn"></button><button id="toggleHardwareOfflineBtn"></button>
        <button id="restoreOnlineBtn"></button>
        <button id="generateFlutterOverridesBtn"></button><button id="copyFlutterOverridesSnippetBtn"></button>
        <div id="networkRestoreBar" data-state="idle">
          <span id="networkRestoreDot"></span>
          <span id="networkRestoreText"></span>
          <button id="networkRestoreBtn" disabled></button>
        </div>
        <input id="proxyHostInput" /><input id="proxyPortInput" /><input id="dnsHostInput" />
        <button class="throttle-btn" data-preset="normal"></button>
        <button class="error-sim-btn" data-error="http_500"></button>
      </div>
    </body></html>
  `, { runScripts: 'dangerously' });

  global.window = modalDom.window;
  global.document = modalDom.window.document;
  require('../media/modules/proxyModule.js');

  const proxyModule = new modalDom.window.AirFlutterProxyModule();
  const sent = [];
  Object.assign(proxyModule, {
    sendMessage: (cmd, payload) => sent.push({ cmd, payload }),
    escapeHtml: s => s,
    showToast: () => {}
  });
  proxyModule.initProxyModal();

  const doc = modalDom.window.document;
  const bar = doc.getElementById('networkRestoreBar');
  const restoreBtn = doc.getElementById('networkRestoreBtn');
  const restoreText = doc.getElementById('networkRestoreText');

  proxyModule.renderNetworkState(Object.assign(baseState(), {
    simulationSummary: { count: 2, items: ['Offline (host drop)', 'HTTP proxy'] }
  }));
  assert.strictEqual(bar.getAttribute('data-state'), 'active', 'strip must be active when modes are live');
  assert.strictEqual(restoreText.textContent, '2 test modes active');
  assert.strictEqual(restoreBtn.disabled, false, 'restore button must enable when active');
  restoreBtn.click();
  assert.ok(sent.some(m => m.cmd === 'resetNetworkSimulation'), 'clicking must request the reset');

  proxyModule.renderNetworkState(Object.assign(baseState(), {
    simulationSummary: { count: 0, items: [] }
  }));
  assert.strictEqual(bar.getAttribute('data-state'), 'idle', 'strip must be idle at defaults');
  assert.strictEqual(restoreText.textContent, 'Network at defaults');
  assert.strictEqual(restoreBtn.disabled, true, 'restore button must disable at rest');

  // --- 5. Sidebar tool is state-aware -------------------------------------
  const stub = path.join(os.tmpdir(), '__af_netreset_sidebar_stub.js');
  fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => p }) } };');
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (r, ...a) {
    if (r === 'vscode') return stub;
    return origResolve.call(this, r, ...a);
  };
  const { getSidebarWebviewHtml } = require('../out/controllers/sidebar-controller/sidebarHtml');
  const sidebarHtml = getSidebarWebviewHtml({ cspSource: 'vscode-webview:' }, { toString: () => 'uri' }, { toString: () => 'uri' }, '3.3.0', repoRoot);
  Module._resolveFilename = origResolve;

  const sidebarDom = new JSDOM(sidebarHtml, { runScripts: 'outside-only', pretendToBeVisual: true });
  const sWindow = sidebarDom.window;
  const sDoc = sWindow.document;
  const posted = [];
  sWindow.acquireVsCodeApi = () => ({ postMessage: m => posted.push(m), getState: () => ({}), setState: () => {} });
  sWindow.eval(fs.readFileSync(path.join(repoRoot, 'media', 'sidebar.js'), 'utf8'));

  const restoreTool = sDoc.getElementById('toolRestoreNetwork');
  assert.ok(restoreTool, 'sidebar must contain the Restore network tool');
  assert.strictEqual(restoreTool.disabled, true, 'restore tool starts disabled');
  assert.strictEqual(restoreTool.getAttribute('data-tool'), 'restoreNetwork');

  sWindow.dispatchEvent(new sWindow.MessageEvent('message', {
    data: { command: 'networkSimState', data: { isOffline: false, summary: { count: 3, items: ['Slow 2G', 'HTTP proxy', 'Private DNS'] } } }
  }));
  assert.strictEqual(restoreTool.disabled, false, 'restore tool enables when modes are live');
  assert.ok(restoreTool.classList.contains('is-restore-active'), 'restore tool takes the active style');
  assert.strictEqual(restoreTool.querySelector('.sf-tool-note').textContent, '3 active');
  restoreTool.click();
  assert.ok(posted.some(m => m.command === 'resetNetworkDefaults'), 'clicking must post resetNetworkDefaults');

  sWindow.dispatchEvent(new sWindow.MessageEvent('message', {
    data: { command: 'networkSimState', data: { isOffline: false, summary: { count: 0, items: [] } } }
  }));
  assert.strictEqual(restoreTool.disabled, true, 'restore tool returns to disabled at defaults');
  assert.ok(!restoreTool.classList.contains('is-restore-active'), 'restore tool drops the active style');

  // --- 6. Modal markup contract -------------------------------------------
  const modalMarkup = fs.readFileSync(
    path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'views', 'modals', 'proxyModalHtml.ts'),
    'utf8'
  );
  assert.ok(modalMarkup.includes('id="networkRestoreBtn"'), 'modal must render the state-aware restore control');
  assert.ok(!modalMarkup.includes('resetNetworkSimulationBtn'), 'the old small reset button must be gone');

  console.log('🎉 Network defaults restore tests passed.');
})().catch(error => {
  console.error('❌ Network defaults restore tests failed:', error);
  process.exit(1);
});
