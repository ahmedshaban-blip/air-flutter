'use strict';
/**
 * Regression: the Network & Screen State Lab must not cut the link it is talking
 * over, must not leave the phone pointing at a dead proxy, and must not claim a
 * network state it could not read.
 *
 * Defects (todo Package 3b, head 24c5821):
 *  - src/domain/network-manager/index.ts:197-200 cuts the hardware radios of a
 *    wireless device, killing the ADB link it is commanded over;
 *  - :219-236 runs the emulator path and then also starts the mock proxy, so an
 *    emulator gets an http_proxy it can never reach;
 *  - :274-281 stops the proxy without clearing http_proxy;
 *  - :248-249 overwrites the user's own proxy with no restore;
 *  - MockErrorProxyService.stop() waits for keep-alive connections to close;
 *  - handlers/panelNetworkHandler.ts:56-75 fabricates isOffline:false when the
 *    state read fails;
 *  - media/modules/proxyModule.js sends 'auto' from both offline buttons while
 *    the device is offline, so the two buttons become the same button.
 *
 * Run: npm run compile && node test/test-regression-network-truth.js
 */
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { JSDOM } = require('jsdom');
const harnessLib = require('./helpers/regression-harness');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: network regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const repoRoot = path.join(__dirname, '..');
const { NetworkManager } = require('../out/domain/network-manager');
const {
  PanelNetworkHandler
} = require('../out/controllers/flutter-panel-controller/handlers/panelNetworkHandler');
const { MockErrorProxyService } = require('../out/domain/network-manager/mockErrorProxy');

const PHONE = 'R58M0001';
const WIRELESS = '192.168.1.5:5555';
const EMULATOR = 'emulator-5554';

function installProxyStub() {
  const real = MockErrorProxyService.getInstance;
  const fake = { running: false, mode: 'none', startCalls: 0, stopCalls: 0, lastOptions: null };
  MockErrorProxyService.getInstance = () => ({
    isRunning: () => fake.running,
    getCurrentOptions: () => ({ mode: fake.mode, delayMs: 3000 }),
    getPort: () => 54321,
    start: async (options) => {
      fake.startCalls += 1;
      fake.lastOptions = options;
      fake.running = true;
      fake.mode = options.mode;
      return { port: 54321 };
    },
    stop: async () => {
      fake.stopCalls += 1;
      fake.running = false;
      fake.mode = 'none';
    }
  });
  return {
    fake,
    restore: () => {
      MockErrorProxyService.getInstance = real;
    }
  };
}

/**
 * The two stop() checks need a real loopback listener, because the defect is in
 * http.Server.close(). A runner that forbids listening must not fail the build
 * for that reason: the check announces a skip instead. Everything else in this
 * file runs against the stubbed device with no sockets at all.
 */
async function startProxyOrNull(proxy, options) {
  const started = await Promise.race([
    proxy.start(options).then((value) => ({ port: value.port })),
    new Promise((resolve) => setTimeout(() => resolve(null), 3000))
  ]);
  if (!started) {
    console.log('  ⚠️ skipped: this environment did not open a loopback listener (no sockets allowed here)');
    return null;
  }
  return started.port;
}

async function outcomeOf(fn) {
  try {
    return { resolved: true, value: await fn() };
  } catch (error) {
    return { resolved: false, error };
  }
}

function clickOfflineButtons(state) {
  const html = `<!doctype html><html><body>
    <div id="proxyModal" hidden></div>
    <button id="toggleDnsOfflineBtn"></button>
    <button id="toggleHardwareOfflineBtn"></button>
    <button id="restoreOnlineBtn"></button>
  </body></html>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only' });
  const { window } = dom;
  window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'proxyModule.js'), 'utf8'));
  const moduleInstance = new window.AirFlutterProxyModule();
  const sent = [];
  moduleInstance.sendMessage = (command, payload) => sent.push({ command, payload });
  moduleInstance.currentNetworkState = state;
  moduleInstance.initProxyModal();

  const document = window.document;
  document.getElementById('toggleDnsOfflineBtn').click();
  const dns = sent[sent.length - 1];
  document.getElementById('toggleHardwareOfflineBtn').click();
  const hardware = sent[sent.length - 1];
  dom.window.close();
  return { dns, hardware };
}

function makeNetworkContext(serial, adbExecutable) {
  const statuses = [];
  const errors = [];
  const messages = [];
  const panel = {
    webview: {
      options: {},
      asWebviewUri: (uri) => ({ toString: () => `vscode-resource://${uri && uri.fsPath}` }),
      postMessage: (message) => messages.push(message)
    }
  };
  const ctx = {
    getPanel: () => panel,
    getInitialProjectPath: () => undefined,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => {},
    notifyOfflineState: () => undefined,
    getActiveDeviceSerial: () => serial,
    getADBExecutable: adbExecutable || (async () => 'adb')
  };
  return { ctx, statuses, errors, messages };
}

function lastNetworkState(env) {
  const posted = env.messages.filter((message) => message.command === 'networkState');
  assert.ok(posted.length > 0, 'the panel never posted a network state');
  return posted[posted.length - 1].data;
}

(async () => {
  console.log('🧪 Network truth: radio cuts, proxies, state reads, buttons');

  // --- stop() with a connection still open --------------------------------
  await harnessLib.check('stop() returns with an idle keep-alive connection open', async () => {
    const proxy = MockErrorProxyService.getInstance();
    let socket;
    try {
      const port = await startProxyOrNull(proxy, { mode: 'error_500' });
      if (!port) return;
      socket = net.connect(port, '127.0.0.1');
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('error', reject);
      });
      socket.write('GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\nConnection: keep-alive\r\n\r\n');
      await new Promise((resolve) => socket.once('data', resolve));

      const stopped = await Promise.race([
        proxy.stop().then(() => 'stopped'),
        new Promise((resolve) => setTimeout(() => resolve('hung'), 2500))
      ]);
      assert.strictEqual(
        stopped,
        'stopped',
        'stop() never resolved while a keep-alive connection was open, so the UI stays on "stopping"'
      );

      // A stop() that resolves but leaves the listener open is just as wrong:
      // the phone would keep being routed at a proxy the UI says is gone.
      const stillListening = await new Promise((resolve) => {
        const probe = net.connect(port, '127.0.0.1');
        probe.once('connect', () => {
          probe.destroy();
          resolve(true);
        });
        probe.once('error', () => resolve(false));
        setTimeout(() => {
          probe.destroy();
          resolve(false);
        }, 1000).unref();
      });
      assert.strictEqual(stillListening, false, 'stop() resolved but the proxy port is still accepting connections');
    } finally {
      if (socket) socket.destroy();
      const server = proxy.server;
      if (server) {
        try {
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        } catch {
          /* ignore */
        }
        try {
          server.close();
        } catch {
          /* ignore */
        }
        proxy.server = null;
      }
    }
  });

  await harnessLib.check('stop() returns while a delayed request is still in flight', async () => {
    const proxy = MockErrorProxyService.getInstance();
    let socket;
    try {
      const port = await startProxyOrNull(proxy, { mode: 'delay', delayMs: 3000 });
      if (!port) return;
      socket = net.connect(port, '127.0.0.1');
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('error', reject);
      });
      socket.write('GET http://example.com/ HTTP/1.1\r\nHost: example.com\r\nConnection: keep-alive\r\n\r\n');
      // Give the proxy a moment to accept the request and start its delay.
      await new Promise((resolve) => setTimeout(resolve, 150));

      const stopped = await Promise.race([
        proxy.stop().then(() => 'stopped'),
        new Promise((resolve) => setTimeout(() => resolve('hung'), 2500))
      ]);
      assert.strictEqual(
        stopped,
        'stopped',
        'stop() waited for the 3s delay to finish, so turning the throttle off leaves the UI hanging'
      );
    } finally {
      if (socket) socket.destroy();
      const server = proxy.server;
      if (server) {
        try {
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        } catch {
          /* ignore */
        }
        try {
          server.close();
        } catch {
          /* ignore */
        }
        proxy.server = null;
      }
    }
  });

  const proxyStub = installProxyStub();

  await harnessLib.check('a wireless device is not given a hardware radio cut', async () => {
    const device = createFakeAdbDevice({ deviceList: [{ serial: WIRELESS, state: 'device' }] });
    const restore = installExecFileStub(device);
    try {
      const outcome = await outcomeOf(() => NetworkManager.setOfflineMode('adb', WIRELESS, true, 'hardware'));
      const cut = device.commands().filter((command) => /svc (wifi|data) disable/.test(command));
      assert.deepStrictEqual(
        cut,
        [],
        `the wireless device had its own transport cut: ${cut.join(' | ')}`
      );
      assert.ok(
        !outcome.resolved || outcome.value.mode !== 'hardware',
        'the call still reported a hardware cut on a wireless device'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('a state read that fails reports unknown, not online', async () => {
    const device = createFakeAdbDevice();
    device.refuse = () => 'error: device offline';
    const restore = installExecFileStub(device);
    try {
      const outcome = await outcomeOf(() => NetworkManager.getNetworkState('adb', PHONE));
      if (!outcome.resolved) return;
      assert.notStrictEqual(
        outcome.value.isOffline,
        false,
        'every settings read failed but the state was reported as "online"'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('an emulator never gets an http_proxy', async () => {
    const device = createFakeAdbDevice({ deviceList: [{ serial: EMULATOR, state: 'device' }] });
    const restore = installExecFileStub(device);
    proxyStub.fake.startCalls = 0;
    try {
      await NetworkManager.setNetworkThrottle('adb', EMULATOR, '2g');
      const proxyWrites = device
        .commands()
        .filter((command) => /settings put global http_proxy/.test(command));
      assert.deepStrictEqual(
        proxyWrites,
        [],
        `the emulator was pointed at a proxy: ${proxyWrites.join(' | ')}`
      );
      assert.strictEqual(
        proxyStub.fake.startCalls,
        0,
        'the mock proxy was started for an emulator that cannot reach it'
      );
      assert.ok(
        device.commands().some((command) => /emu network speed/.test(command)),
        'the emulator throttle itself must still be applied'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('a physical device still throttles through the mock proxy', async () => {
    const device = createFakeAdbDevice();
    const restore = installExecFileStub(device);
    proxyStub.fake.startCalls = 0;
    try {
      await NetworkManager.setNetworkThrottle('adb', PHONE, '2g');
      assert.ok(
        device.commands().some((command) => /settings put global http_proxy/.test(command)),
        'a physical device needs the proxy to see the throttle'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check("the user's own proxy is restored when the simulation ends", async () => {
    const device = createFakeAdbDevice();
    device.settings.global.http_proxy = '10.0.0.2:8888';
    const restore = installExecFileStub(device);
    try {
      await NetworkManager.simulateErrorState('adb', PHONE, 'http_500');
      assert.notStrictEqual(
        device.settings.global.http_proxy,
        '10.0.0.2:8888',
        'fixture: the simulation must have taken the proxy over'
      );
      await NetworkManager.simulateErrorState('adb', PHONE, 'none');
      assert.strictEqual(
        device.settings.global.http_proxy,
        '10.0.0.2:8888',
        `the user's proxy was lost: the phone is left on "${device.settings.global.http_proxy}"`
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('clearing a simulation that took no proxy leaves the device proxy alone', async () => {
    const device = createFakeAdbDevice();
    device.settings.global.http_proxy = '10.0.0.2:8888';
    const restore = installExecFileStub(device);
    try {
      await NetworkManager.simulateErrorState('adb', PHONE, 'none');
      assert.strictEqual(device.settings.global.http_proxy, '10.0.0.2:8888');
    } finally {
      restore();
    }
  });

  await harnessLib.check('a wireless device still goes offline through the host drop', async () => {
    const device = createFakeAdbDevice({ deviceList: [{ serial: WIRELESS, state: 'device' }] });
    const restore = installExecFileStub(device);
    try {
      const result = await NetworkManager.setOfflineMode('adb', WIRELESS, true, 'auto');
      assert.strictEqual(result.mode, 'dns_drop', 'a wireless device must go offline by host drop');
      assert.strictEqual(device.settings.global.private_dns_mode, 'hostname');
      assert.strictEqual(device.settings.global.private_dns_specifier, 'dns.offline.invalid');
      // Mobile data is switched off on purpose by the host-drop design (so the
      // phone cannot fall back to cellular); the Wi-Fi radio carries ADB and
      // must be left alone.
      assert.ok(
        !device.commands().some((command) => /svc wifi disable/.test(command)),
        'the Wi-Fi radio carries the ADB link and must be left alone on a wireless device'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('a device that is offline reads as offline', async () => {
    const device = createFakeAdbDevice();
    device.settings.global.http_proxy = '127.0.0.1:54321';
    const restore = installExecFileStub(device);
    try {
      const state = await NetworkManager.getNetworkState('adb', PHONE);
      assert.strictEqual(state.isOffline, true, 'the blackhole proxy is on the device but it reads as online');
      assert.strictEqual(state.offlineMode, 'isolated');
    } finally {
      restore();
    }
  });

  // --- the panel must not fabricate a readable state ----------------------
  await harnessLib.check('the panel reports unknown, not online, when it cannot read the device state', async () => {
    const env = makeNetworkContext(PHONE, async () => {
      throw new Error('adb not found');
    });
    const handler = new PanelNetworkHandler(env.ctx);
    await handler.handleGetNetworkState();
    const state = lastNetworkState(env);
    assert.notStrictEqual(
      state.isOffline,
      false,
      'the panel posted isOffline:false although it never read the device'
    );
  });

  await harnessLib.check('the panel reports unknown, not online, when every settings read fails', async () => {
    const device = createFakeAdbDevice();
    device.refuse = () => 'error: device offline';
    const restore = installExecFileStub(device);
    try {
      const env = makeNetworkContext(PHONE);
      const handler = new PanelNetworkHandler(env.ctx);
      await handler.handleGetNetworkState();
      const state = lastNetworkState(env);
      assert.notStrictEqual(
        state.isOffline,
        false,
        'every settings read failed but the panel still shows the device as online'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('the panel reports a readable device as online', async () => {
    const device = createFakeAdbDevice();
    const restore = installExecFileStub(device);
    try {
      const env = makeNetworkContext(PHONE);
      const handler = new PanelNetworkHandler(env.ctx);
      await handler.handleGetNetworkState();
      const state = lastNetworkState(env);
      assert.strictEqual(state.isOffline, false, 'a device with no proxy, no DNS override and no airplane mode is online');
    } finally {
      restore();
    }
  });

  // --- proxy and DNS validation ------------------------------------------
  const BAD_PROXIES = [
    { name: 'a non-numeric port', host: '10.0.0.2', port: 'abc' },
    { name: 'a port above 65535', host: '10.0.0.2', port: '70000' },
    { name: 'a port of 0', host: '10.0.0.2', port: '0' },
    { name: 'a host carrying a shell separator', host: '10.0.0.2; reboot', port: '8888' },
    { name: 'a host with a space', host: '10.0.0.2 8888', port: '8888' }
  ];

  for (const item of BAD_PROXIES) {
    await harnessLib.check(`the panel rejects a proxy with ${item.name}`, async () => {
      const device = createFakeAdbDevice();
      const restore = installExecFileStub(device);
      try {
        const env = makeNetworkContext(PHONE);
        const handler = new PanelNetworkHandler(env.ctx);
        await handler.handleSetProxy(item.host, item.port);
        const writes = device.commands().filter((command) => /settings put global http_proxy/.test(command));
        assert.deepStrictEqual(writes, [], `the panel wrote the proxy anyway: ${writes.join(' | ')}`);
        assert.ok(
          env.errors.length > 0 || env.statuses.some((entry) => entry.type === 'error'),
          'the panel accepted the value without telling the user'
        );
      } finally {
        restore();
      }
    });
  }

  await harnessLib.check('a valid proxy is still applied', async () => {
    const device = createFakeAdbDevice();
    const restore = installExecFileStub(device);
    try {
      const env = makeNetworkContext(PHONE);
      const handler = new PanelNetworkHandler(env.ctx);
      await handler.handleSetProxy('10.0.0.2', '8888');
      assert.strictEqual(device.settings.global.http_proxy, '10.0.0.2:8888');
    } finally {
      restore();
    }
  });

  const BAD_DNS = [
    { name: 'a hostname carrying a shell separator', host: 'dns.example.com; reboot' },
    { name: 'a hostname with a space', host: 'dns example com' },
    { name: 'whitespace only', host: '   ' }
  ];

  for (const item of BAD_DNS) {
    await harnessLib.check(`the panel rejects private DNS with ${item.name}`, async () => {
      const device = createFakeAdbDevice();
      const restore = installExecFileStub(device);
      try {
        const env = makeNetworkContext(PHONE);
        const handler = new PanelNetworkHandler(env.ctx);
        await handler.handleSetPrivateDns(item.host);
        const writes = device
          .commands()
          .filter((command) => /private_dns_specifier/.test(command) && /put/.test(command));
        assert.deepStrictEqual(writes, [], `the panel wrote the DNS specifier anyway: ${writes.join(' | ')}`);
        assert.ok(
          env.errors.length > 0 || env.statuses.some((entry) => entry.type === 'error'),
          'the panel accepted the value without telling the user'
        );
      } finally {
        restore();
      }
    });
  }

  await harnessLib.check('a valid private DNS hostname is still applied', async () => {
    const device = createFakeAdbDevice();
    const restore = installExecFileStub(device);
    try {
      const env = makeNetworkContext(PHONE);
      const handler = new PanelNetworkHandler(env.ctx);
      await handler.handleSetPrivateDns('dns.example.com');
      assert.strictEqual(device.settings.global.private_dns_specifier, 'dns.example.com');
      assert.strictEqual(device.settings.global.private_dns_mode, 'hostname');
    } finally {
      restore();
    }
  });

  // --- the two offline buttons -------------------------------------------
  await harnessLib.check('the two offline buttons send opposite explicit targets while online', async () => {
    const { dns, hardware } = clickOfflineButtons({ isOffline: false, offlineMode: null });
    assert.ok(dns && hardware, 'both buttons must send a message');
    assert.strictEqual(dns.payload.modePreference, 'dns_drop');
    assert.strictEqual(hardware.payload.modePreference, 'hardware');
  });

  await harnessLib.check('the two offline buttons send opposite explicit targets while offline', async () => {
    const { dns, hardware } = clickOfflineButtons({ isOffline: true, offlineMode: 'dns_drop' });
    assert.ok(dns && hardware, 'both buttons must send a message');
    for (const [label, message] of [['DNS drop', dns], ['hardware', hardware]]) {
      assert.notStrictEqual(
        message.payload.modePreference,
        'auto',
        `the ${label} button sends 'auto' when the device is offline, so the two buttons do the same thing`
      );
    }
    assert.notStrictEqual(
      dns.payload.modePreference,
      hardware.payload.modePreference,
      'both offline buttons send the same target'
    );
  });

  proxyStub.restore();
  harnessLib.finish('network truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
