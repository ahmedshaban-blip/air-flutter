// Verifies that the network tools never report a state the device is not in:
//  1) a wireless device is refused a hardware radio cut (its own ADB link), and
//     Instant DNS Drop still applies and is confirmed by the device
//  2) a failed state read throws, and the panel posts "unknown" instead of Online
//  3) an emulator gets only `adb emu network`, never http_proxy and never the proxy
//  4) a user proxy (Charles) is put back when a simulation ends
//  5) stop() cannot hang on a keep-alive connection
//  6) the two offline buttons send opposite explicit targets
//  7) host / port / DNS values are validated before anything is written
//  8) the webview renders Unknown (not Online) when the read failed
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
const {
  NetworkManager,
  NetworkJournal,
  MockErrorProxyService,
  WirelessHardwareCutRefusedError,
  NetworkStateUnreadableError,
  NetworkValidationError,
  NetworkVerificationError
} = (() => {
  const domain = require('../out/domain/network-manager');
  const proxy = require('../out/domain/network-manager/mockErrorProxy');
  return { ...domain, MockErrorProxyService: proxy.MockErrorProxyService };
})();

const journalFile = path.join(os.tmpdir(), `af-network-truthfulness-${process.pid}.json`);
NetworkJournal.useFile(journalFile);

/** A device that answers like Android: settings persist, `svc` flips radios. */
function createDevice(initial) {
  const settings = Object.assign(
    {
      http_proxy: ':0',
      private_dns_mode: 'off',
      private_dns_specifier: 'null',
      airplane_mode_on: '0',
      wifi_on: '1',
      mobile_data: '1'
    },
    initial || {}
  );
  return settings;
}

function installFakeAdb(devices) {
  const cp = require('child_process');
  const realExecFile = cp.execFile;
  const calls = [];
  let failAll = false;
  let emulatorAnswer = 'OK';

  cp.execFile = (exe, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const list = Array.isArray(args) ? args : [];
    const line = list.join(' ');
    calls.push(line);

    if (failAll) {
      cb(new Error('error: device offline'), '', 'error: device offline');
      return;
    }

    const serial = list[1];
    const settings = devices[serial];
    const shell = list[2] === 'shell' ? list.slice(3) : null;

    if (shell && shell[0] === 'settings') {
      const verb = shell[1];
      const key = shell[3];
      if (verb === 'get') {
        cb(null, settings[key] === undefined ? 'null' : settings[key], '');
        return;
      }
      if (verb === 'put') {
        settings[key] = shell[4];
        cb(null, '', '');
        return;
      }
      if (verb === 'delete') {
        settings[key] = 'null';
        cb(null, '', '');
        return;
      }
    }

    if (shell && shell[0] === 'svc') {
      if (shell[1] === 'wifi') {
        settings.wifi_on = shell[2] === 'enable' ? '1' : '0';
      }
      if (shell[1] === 'data') {
        settings.mobile_data = shell[2] === 'enable' ? '1' : '0';
      }
      cb(null, '', '');
      return;
    }

    if (shell && shell[0] === 'cmd' && shell[2] === 'airplane-mode') {
      settings.airplane_mode_on = shell[3] === 'enable' ? '1' : '0';
      cb(null, '', '');
      return;
    }

    if (shell && String(shell[0]).indexOf('toybox nc') === 0) {
      cb(null, 'AF_PORT_OPEN', '');
      return;
    }

    if (shell && String(shell[0]).indexOf('ping -c 1') === 0) {
      cb(null, 'AF_HOST_UP', '');
      return;
    }

    if (list[2] === 'emu' && list[3] === 'network') {
      cb(null, emulatorAnswer, '');
      return;
    }

    cb(null, '', '');
  };

  return {
    calls,
    failEverything: value => {
      failAll = value;
    },
    setEmulatorAnswer: value => {
      emulatorAnswer = value;
    },
    restore: () => {
      cp.execFile = realExecFile;
    }
  };
}

async function testWirelessHardwareCutRefused() {
  console.log('🧪 1. a wireless device is refused a hardware radio cut...');
  const serial = '192.168.1.50:5555';
  const devices = { [serial]: createDevice({ wifi_on: '1', mobile_data: '1' }) };
  const adb = installFakeAdb(devices);
  try {
    await assert.rejects(
      () => NetworkManager.setOfflineMode('adb', serial, true, 'hardware'),
      err => err instanceof WirelessHardwareCutRefusedError,
      'a wireless device must be refused a hardware cut'
    );
    assert.ok(
      !adb.calls.some(c => c.includes('svc wifi disable')),
      'the refused cut must not touch the Wi-Fi radio'
    );
    assert.ok(
      !adb.calls.some(c => c.includes('svc data disable')),
      'the refused cut must not touch mobile data'
    );

    // The wireless-safe option still works, and the device confirms it.
    const result = await NetworkManager.setOfflineMode('adb', serial, true, 'dns_drop');
    assert.deepStrictEqual(result, { mode: 'dns_drop', offline: true });
    assert.strictEqual(devices[serial].private_dns_specifier, 'dns.offline.invalid');

    // The same cut is allowed once the user confirms it explicitly.
    devices[serial].private_dns_mode = 'off';
    devices[serial].private_dns_specifier = 'null';
    const confirmed = await NetworkManager.setOfflineMode('adb', serial, true, 'hardware', {
      allowWirelessHardwareCut: true
    });
    assert.deepStrictEqual(confirmed, { mode: 'hardware', offline: true });
    assert.ok(adb.calls.some(c => c.includes('svc wifi disable')), 'the confirmed cut turns Wi-Fi off');
  } finally {
    adb.restore();
  }
  console.log('✅ wireless refusal passed.');
}

async function testFailedReadIsUnknown() {
  console.log('🧪 2. a failed state read is unknown, never a healthy device...');
  const serial = 'R58M00001';
  const devices = { [serial]: createDevice({}) };
  const adb = installFakeAdb(devices);
  try {
    adb.failEverything(true);
    await assert.rejects(
      () => NetworkManager.getNetworkState('adb', serial),
      err => err instanceof NetworkStateUnreadableError,
      'an unreadable device must throw instead of returning a clean state'
    );
    adb.failEverything(false);
    const state = await NetworkManager.getNetworkState('adb', serial);
    assert.strictEqual(state.stateKnown, true);
  } finally {
    adb.restore();
  }
  console.log('✅ failed read passed.');
}

async function testEmulatorNeverGetsAProxy() {
  console.log('🧪 3. an emulator never receives http_proxy...');
  const serial = 'emulator-5554';
  const devices = { [serial]: createDevice({}) };
  const adb = installFakeAdb(devices);
  try {
    const result = await NetworkManager.setNetworkThrottle('adb', serial, 'delay3s');
    assert.deepStrictEqual(result, { appliedVia: 'emulator', endpoint: null, reachability: null });
    assert.ok(
      adb.calls.some(c => c === `-s ${serial} emu network speed full`),
      'the emulator console must receive the speed change'
    );
    assert.ok(
      adb.calls.some(c => c === `-s ${serial} emu network delay gprs`),
      'the emulator console must receive the delay change'
    );
    assert.ok(
      !adb.calls.some(c => c.includes('settings put global http_proxy')),
      'an emulator must never be given a mock proxy'
    );
    assert.strictEqual(
      MockErrorProxyService.getInstance().isRunning(),
      false,
      'no mock proxy may be started for an emulator'
    );

    // An emulator that answers KO did not apply the change: say so.
    adb.setEmulatorAnswer('KO: unknown command');
    await assert.rejects(
      () => NetworkManager.setNetworkThrottle('adb', serial, '2g'),
      err => err instanceof NetworkVerificationError,
      'a KO answer must not be reported as applied'
    );
  } finally {
    adb.restore();
    await NetworkManager.stopMockProxy();
  }
  console.log('✅ emulator path passed.');
}

async function testUserProxyRestored() {
  console.log('🧪 4. a user proxy is put back when the simulation ends...');
  const serial = 'R58M00002';
  const devices = { [serial]: createDevice({ http_proxy: '192.168.1.15:8888' }) };
  const adb = installFakeAdb(devices);
  try {
    const res = await NetworkManager.simulateErrorState('adb', serial, 'http_500');
    assert.ok(res.endpoint, 'the mock proxy must hand back the address written to the device');
    assert.strictEqual(res.reachability, 'confirmed', 'the device confirmed the proxy port');
    assert.notStrictEqual(
      devices[serial].http_proxy,
      '192.168.1.15:8888',
      'the simulation replaces the proxy while it runs'
    );

    const state = await NetworkManager.getNetworkState('adb', serial);
    assert.strictEqual(state.proxyIsToolOwned, true, 'the running proxy must be recognised as this tool\'s');
    assert.strictEqual(state.activeErrorSimulation, 'HTTP 500');

    await NetworkManager.simulateErrorState('adb', serial, 'none');
    assert.strictEqual(
      devices[serial].http_proxy,
      '192.168.1.15:8888',
      'the user\'s own proxy must come back, not ":0"'
    );
    const after = await NetworkManager.getNetworkState('adb', serial);
    assert.strictEqual(after.proxyIsToolOwned, false);
    assert.strictEqual(after.proxy, '192.168.1.15:8888');
    assert.strictEqual(MockErrorProxyService.getInstance().isRunning(), false, 'the mock proxy is stopped');
  } finally {
    adb.restore();
    await NetworkManager.stopMockProxy();
  }
  console.log('✅ user proxy restore passed.');
}

async function testStopCannotHang() {
  console.log('🧪 5. stop() cannot hang on an open connection...');
  const proxy = MockErrorProxyService.getInstance();
  const { port, address } = await proxy.start({ mode: 'error_500' });
  assert.strictEqual(address, '127.0.0.1', 'the mock proxy binds loopback by default');

  const socket = net.connect({ host: '127.0.0.1', port });
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('error', reject);
  });
  // A silent, still-open client: server.close() alone would wait for it forever.

  const started = Date.now();
  await proxy.stop();
  const elapsed = Date.now() - started;
  socket.destroy();
  assert.ok(elapsed < 3000, `stop() must not hang (took ${elapsed}ms)`);
  assert.strictEqual(proxy.isRunning(), false);
  console.log('✅ stop bound passed.');
}

async function testOfflineButtonsSendExplicitTargets() {
  console.log('🧪 6. the two offline buttons send opposite explicit targets...');
  const { getProxyModalHtml } = require('../out/controllers/flutter-panel-controller/views/modals/proxyModalHtml');
  const dom = new JSDOM(`<!DOCTYPE html><html><body>${getProxyModalHtml()}</body></html>`, {
    runScripts: 'outside-only'
  });
  dom.window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'proxyModule.js'), 'utf8'));

  const module = new dom.window.AirFlutterProxyModule();
  const sent = [];
  Object.assign(module, {
    sendMessage: (cmd, payload) => sent.push({ cmd, payload }),
    escapeHtml: s => s,
    showToast: () => {}
  });
  module.initProxyModal();

  const doc = dom.window.document;
  const dnsBtn = doc.getElementById('toggleDnsOfflineBtn');
  const hwBtn = doc.getElementById('toggleHardwareOfflineBtn');
  const restoreBtn = doc.getElementById('restoreOnlineBtn');

  // Every state: each button sends its own target, never a toggle, and the two
  // never send the same value. Coming back online is Restore Online's job.
  const states = [
    { isOffline: true, offlineMode: 'hardware', label: 'offline (hardware cut)' },
    { isOffline: true, offlineMode: 'dns_drop', label: 'offline (DNS drop)' },
    { isOffline: false, offlineMode: null, label: 'online' }
  ];
  for (const state of states) {
    module.renderNetworkState({
      isOffline: state.isOffline,
      offlineMode: state.offlineMode,
      isWireless: false,
      isEmulator: false,
      proxy: null,
      dnsMode: null,
      dnsSpecifier: null,
      localIp: '192.168.1.10',
      stateKnown: true,
      simulationSummary: { count: state.isOffline ? 1 : 0, items: state.isOffline ? ['Offline'] : [] }
    });

    sent.length = 0;
    dnsBtn.click();
    assert.deepStrictEqual(
      sent.map(m => m.payload.modePreference),
      ['dns_drop'],
      `${state.label}: the DNS button must ask for dns_drop, never a toggle`
    );

    sent.length = 0;
    hwBtn.click();
    assert.deepStrictEqual(
      sent.map(m => m.payload.modePreference),
      ['hardware'],
      `${state.label}: the hardware button must ask for hardware, never a toggle`
    );

    sent.length = 0;
    restoreBtn.style.display = 'inline-flex';
    restoreBtn.click();
    assert.deepStrictEqual(
      sent.map(m => m.payload.modePreference),
      ['online'],
      `${state.label}: Restore Online must ask for online`
    );
  }
  console.log('✅ explicit targets passed.');
}

async function testValidation() {
  console.log('🧪 7. host, port and DNS are validated before any write...');
  const serial = 'R58M00003';
  const devices = { [serial]: createDevice({}) };
  const adb = installFakeAdb(devices);
  try {
    for (const [host, port] of [['not a host', '8888'], ['192.168.1.15', '0'], ['192.168.1.15', '70000'], ['', '8888']]) {
      await assert.rejects(
        () => NetworkManager.setHttpProxy('adb', serial, host, port),
        err => err instanceof NetworkValidationError,
        `"${host}:${port}" must be rejected`
      );
    }
    for (const dns of ['https://dns.google', 'dns google', 'dns..google', '-dns.google']) {
      await assert.rejects(
        () => NetworkManager.setPrivateDns('adb', serial, dns),
        err => err instanceof NetworkValidationError,
        `"${dns}" must be rejected as a DNS name`
      );
    }
    assert.ok(
      !adb.calls.some(c => c.includes('settings put global http_proxy 192.168.1.15')),
      'nothing may be written for a rejected target'
    );

    await NetworkManager.setHttpProxy('adb', serial, '192.168.1.15', '8888');
    assert.strictEqual(devices[serial].http_proxy, '192.168.1.15:8888');
    await NetworkManager.setPrivateDns('adb', serial, 'dns.google');
    assert.strictEqual(devices[serial].private_dns_specifier, 'dns.google');
  } finally {
    adb.restore();
  }
  console.log('✅ validation passed.');
}

async function testWebviewUnknownState() {
  console.log('🧪 8. the webview shows Unknown when the read failed...');
  const dom = new JSDOM(
    `<!DOCTYPE html><html><body>
      <div id="proxyModal" hidden>
        <span id="stateLabOfflineBadge"></span><span id="stateLabLinkBadge"></span>
        <span id="stateLabThrottleBadge"></span><span id="stateLabErrorBadge"></span>
        <span id="currentProxyBadge"></span><span id="currentDnsBadge"></span>
        <span id="offlineStateHint"></span>
        <div id="networkUnknownBanner" hidden></div>
        <div id="networkRestoreBar" data-state="idle">
          <span id="networkRestoreText"></span><button id="networkRestoreBtn"></button>
        </div>
        <button id="toggleDnsOfflineBtn"></button><button id="toggleHardwareOfflineBtn"></button>
        <button id="restoreOnlineBtn"></button>
        <button id="applyProxyBtn"></button><button id="clearProxyBtn"></button>
        <button id="applyDnsBtn"></button><button id="clearDnsBtn"></button>
        <button id="refreshNetworkBtn"></button>
        <input id="proxyHostInput" /><input id="proxyPortInput" /><input id="dnsHostInput" />
      </div>
    </body></html>`,
    { runScripts: 'outside-only' }
  );
  dom.window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'proxyModule.js'), 'utf8'));
  const module = new dom.window.AirFlutterProxyModule();
  const sent = [];
  Object.assign(module, {
    sendMessage: (cmd, payload) => sent.push({ cmd, payload }),
    escapeHtml: s => s,
    showToast: () => {}
  });
  module.initProxyModal();

  const doc = dom.window.document;
  module.renderNetworkState({
    stateKnown: false,
    stateError: 'error: device offline',
    isOffline: false,
    offlineMode: null,
    isWireless: true,
    isEmulator: false,
    proxy: null,
    dnsMode: null,
    dnsSpecifier: null,
    localIp: '192.168.1.10'
  });

  assert.strictEqual(doc.getElementById('stateLabOfflineBadge').textContent, 'Unknown', 'offline badge must say Unknown');
  assert.strictEqual(doc.getElementById('currentProxyBadge').textContent, 'Unknown', 'proxy badge must say Unknown');
  assert.strictEqual(doc.getElementById('currentDnsBadge').textContent, 'Unknown', 'DNS badge must say Unknown');
  assert.strictEqual(doc.getElementById('networkRestoreText').textContent, 'State unknown');
  assert.strictEqual(doc.getElementById('networkRestoreBtn').disabled, true);
  assert.strictEqual(doc.getElementById('toggleDnsOfflineBtn').disabled, true, 'no state-dependent action while unknown');
  assert.strictEqual(doc.getElementById('toggleHardwareOfflineBtn').disabled, true);
  const banner = doc.getElementById('networkUnknownBanner');
  assert.strictEqual(banner.hidden, false, 'the unknown banner must be visible');
  assert.ok(banner.textContent.includes('error: device offline'), 'the banner must carry the reason');
  assert.ok(!doc.getElementById('offlineStateHint').textContent.includes('Online'), 'never say Online when unknown');

  // A good read clears the banner again.
  module.renderNetworkState({
    stateKnown: true,
    stateError: null,
    isOffline: false,
    offlineMode: null,
    isWireless: true,
    isEmulator: false,
    proxy: null,
    dnsMode: null,
    dnsSpecifier: null,
    localIp: '192.168.1.10',
    simulationSummary: { count: 0, items: [] }
  });
  assert.strictEqual(banner.hidden, true);
  assert.strictEqual(doc.getElementById('stateLabOfflineBadge').textContent, 'Online');
  console.log('✅ webview unknown state passed.');
}

async function testHandlerReportsUnknownAndRefusesSilently() {
  console.log('🧪 9. the panel handler posts unknown and asks before a wireless cut...');
  const stubPath = path.join(os.tmpdir(), `af-network-vscode-stub-${process.pid}.js`);
  const stubSource = `
const stub = {
  Uri: { file: p => ({ fsPath: p, toString: () => p }) },
  window: {
    showInputBox: async () => undefined,
    showInformationMessage: () => undefined,
    showWarningMessage: () => undefined,
    showErrorMessage: () => undefined
  },
  workspace: {},
  commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => undefined },
  ViewColumn: { One: 1 }
};
module.exports = stub;
module.exports.__stub = stub;
`;
  fs.writeFileSync(stubPath, stubSource);
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    if (request === 'vscode') {
      return stubPath;
    }
    return originalResolve.call(this, request, ...rest);
  };
  const { PanelNetworkHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelNetworkHandler');
  Module._resolveFilename = originalResolve;
  const stub = require(stubPath).__stub;

  const serial = '192.168.1.60:5555';
  const devices = { [serial]: createDevice({ wifi_on: '1', mobile_data: '1' }) };
  const adb = installFakeAdb(devices);
  const posted = [];
  const statuses = [];
  const notified = [];
  const ctx = {
    getPanel: () => ({ webview: { postMessage: message => posted.push(message) } }),
    getInitialProjectPath: () => undefined,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: () => undefined,
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => undefined,
    getActiveDeviceSerial: () => serial,
    getADBExecutable: async () => 'adb',
    notifyOfflineState: value => notified.push(value)
  };
  const handler = new PanelNetworkHandler(ctx);

  try {
    // The device does not answer: the panel must be told the state is unknown.
    adb.failEverything(true);
    await handler.handleGetNetworkState();
    const unknown = posted.filter(m => m.command === 'networkState').pop();
    assert.ok(unknown, 'the panel must receive a networkState message');
    assert.strictEqual(unknown.data.stateKnown, false, 'the state must be marked unknown');
    assert.ok(unknown.data.stateError, 'the state must carry the reason');
    assert.deepStrictEqual(notified, [], 'an unknown read must not be forwarded as offline/online');

    // A wireless hardware cut without the typed confirmation changes nothing.
    adb.failEverything(false);
    stub.window.showInputBox = async () => undefined;
    await handler.handleToggleOffline('hardware');
    assert.ok(
      !adb.calls.some(c => c.includes('svc wifi disable')),
      'cancelling the typed confirmation must not cut the radios'
    );
    assert.ok(!notified.includes(true), 'a cancelled cut must never report the device as offline');
    assert.ok(
      statuses.some(s => s.type === 'warning' && s.message.includes('cancelled')),
      'the panel must say the cut was cancelled'
    );

    // Typing CUT applies it, and only then is offline reported.
    stub.window.showInputBox = async () => 'CUT';
    notified.length = 0;
    await handler.handleToggleOffline('hardware');
    assert.ok(adb.calls.some(c => c.includes('svc wifi disable')), 'a confirmed cut turns the radio off');
    assert.ok(notified.length > 0 && notified.every(value => value === true), 'offline is reported only after the device confirms it');
  } finally {
    adb.restore();
    await NetworkManager.stopMockProxy();
  }
  console.log('✅ handler passed.');
}

(async () => {
  try {
    await testWirelessHardwareCutRefused();
    await testFailedReadIsUnknown();
    await testEmulatorNeverGetsAProxy();
    await testUserProxyRestored();
    await testStopCannotHang();
    await testOfflineButtonsSendExplicitTargets();
    await testValidation();
    await testWebviewUnknownState();
    await testHandlerReportsUnknownAndRefusesSilently();
    fs.rmSync(journalFile, { force: true });
    console.log('\n🎉 ALL NETWORK TRUTHFULNESS TESTS PASSED!');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Network truthfulness test failed:', error);
    process.exit(1);
  }
})();
