// Verifies emulator parity for the device tools:
//  1) the shared device-kind utility
//  2) DeviceParser classifies an AVD transport
//  3) NetworkManager emulator/wireless detection
//  4) DeviceToolsService.getDeviceInfo is emulator-aware (no Wi-Fi/IP reads, isEmulator flag)
//  5) the sidebar hides phone-only fields + the wireless "Fix Wi-Fi" tool on an emulator
//  6) media/air-flutter.js renders an Emulator badge on the panel device card
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');

(async () => {
  console.log('🧪 Testing emulator support...');

  // --- 1. Shared device-kind utility --------------------------------------
  const { isEmulatorSerial, isWirelessSerial, deviceKindOf } = require('../out/domain/device-kind');
  assert.strictEqual(isEmulatorSerial('emulator-5554'), true);
  assert.strictEqual(isEmulatorSerial('emulator-5556'), true);
  assert.strictEqual(isEmulatorSerial('EMULATOR-5554'), true);
  assert.strictEqual(isEmulatorSerial('  emulator-5554  '), true);
  assert.strictEqual(isEmulatorSerial('R58M12345'), false);
  assert.strictEqual(isEmulatorSerial('192.168.1.5:5555'), false);
  assert.strictEqual(isWirelessSerial('192.168.1.5:5555'), true);
  assert.strictEqual(isWirelessSerial('emulator-5554'), false);
  assert.strictEqual(isWirelessSerial('R58M12345'), false);
  assert.strictEqual(deviceKindOf('emulator-5554'), 'emulator');
  assert.strictEqual(deviceKindOf('192.168.1.5:5555'), 'wireless');
  assert.strictEqual(deviceKindOf('R58M12345'), 'usb');

  // --- 2. DeviceParser transport ------------------------------------------
  const { DeviceParser } = require('../out/domain/android-device-manager/deviceParser');
  const parsed = DeviceParser.parseDevices(
    'List of devices attached\nemulator-5554\tdevice product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64\nR58M12345\tdevice model:SM_G991B'
  );
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].id, 'emulator-5554');
  assert.strictEqual(parsed[0].transport, 'emulator');
  assert.strictEqual(parsed[1].transport, 'usb');

  // --- 3. NetworkManager detection ----------------------------------------
  const { NetworkManager } = require('../out/domain/network-manager');
  assert.strictEqual(NetworkManager.isEmulator('emulator-5554'), true);
  assert.strictEqual(NetworkManager.isEmulator('R58M12345'), false);
  assert.strictEqual(NetworkManager.isWirelessDevice('10.0.0.9:5555'), true);
  assert.strictEqual(NetworkManager.isWirelessDevice('emulator-5554'), false);

  // --- 4. DeviceToolsService.getDeviceInfo is emulator-aware --------------
  const cp = require('child_process');
  const realExecFile = cp.execFile;
  const calls = [];
  cp.execFile = (exe, args, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const list = Array.isArray(args) ? args : [];
    calls.push(list.join(' '));
    let stdout = '';
    if (list.includes('version')) {
      stdout = 'Android Debug Bridge version 1.0.41';
    } else if (list.includes('getprop')) {
      stdout = [
        '[ro.product.model]: [sdk_gphone64_x86_64]',
        '[ro.product.manufacturer]: [Google]',
        '[ro.build.version.release]: [14]',
        '[ro.build.version.sdk]: [34]',
        '[wifi.interface]: [wlan0]'
      ].join('\n');
    } else if (list.includes('battery')) {
      stdout = 'level: 88\nstatus: 2\ntemperature: 0';
    } else if (list.includes('connectivity')) {
      stdout = 'WifiNetworkAgent CONNECTED';
    } else if (list.includes('power')) {
      stdout = 'mWakefulness=Awake';
    } else if (list.some(a => a === 'wifi') || list.some(a => a.includes('wlan0'))) {
      stdout = 'SSID: "AndroidWifi"\ninet 10.0.2.15';
    }
    cb(null, stdout, '');
  };

  const { DeviceToolsService } = require('../out/domain/device-tools');
  const fakeStorage = { get: () => undefined };
  const fakeManager = {
    listDevices: async () => [],
    getADBExecutable: async () => 'adb',
    reconnectWirelessDevice: async (s) => s
  };

  calls.length = 0;
  const service = new DeviceToolsService(fakeStorage, fakeManager);
  const emuInfo = await service.getDeviceInfo('emulator-5554');
  assert.strictEqual(emuInfo.isEmulator, true, 'emulator snapshot must flag isEmulator');
  assert.strictEqual(emuInfo.wifiSsid, '', 'emulator must not report a Wi-Fi SSID');
  assert.strictEqual(emuInfo.ipAddress, '', 'emulator must not report a wlan0 address');
  assert.ok(!calls.some(c => c.includes('dumpsys wifi')), 'emulator must not run `dumpsys wifi`');
  assert.ok(!calls.some(c => c.includes('wlan0')), 'emulator must not read wlan0');

  calls.length = 0;
  const phoneInfo = await service.getDeviceInfo('R58M12345');
  assert.strictEqual(phoneInfo.isEmulator, false, 'physical snapshot must not flag isEmulator');
  assert.ok(calls.some(c => c.includes('dumpsys wifi')), 'physical device still reads Wi-Fi SSID');

  cp.execFile = realExecFile;

  // --- 5. Sidebar: emulator badge + hidden fields + hidden Fix Wi-Fi -------
  const stub = path.join(os.tmpdir(), '__af_emulator_sidebar_stub.js');
  fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => p }) } };');
  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function (r, ...a) {
    if (r === 'vscode') return stub;
    return origResolve.call(this, r, ...a);
  };
  const { getSidebarWebviewHtml } = require('../out/controllers/sidebar-controller/sidebarHtml');
  const html = getSidebarWebviewHtml({ cspSource: 'vscode-webview:' }, { toString: () => 'uri' }, { toString: () => 'uri' }, '3.3.0', repoRoot);
  Module._resolveFilename = origResolve;

  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const document = window.document;
  window.acquireVsCodeApi = () => ({ postMessage: () => {}, getState: () => ({}), setState: () => {} });
  window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'sidebar.js'), 'utf8'));

  const sendInfo = info => window.dispatchEvent(new window.MessageEvent('message', { data: { command: 'deviceInfo', info } }));
  const badge = document.getElementById('devKindBadge');
  const addressRow = document.getElementById('devAddressRow');
  const battTemp = document.getElementById('battTemp');
  const toolWifi = document.getElementById('toolWifi');
  const hint = document.getElementById('toolsCountHint');
  assert.ok(badge && addressRow && battTemp && toolWifi && hint, 'sidebar must expose the new emulator hooks');

  sendInfo({
    serial: 'emulator-5554', model: 'sdk_gphone64_x86_64', androidVersion: '14', apiLevel: '34',
    batteryLevel: 88, batteryStatus: 'charging', batteryTemperature: 0,
    networkType: 'wifi', wifiSsid: '', ipAddress: '', screenOn: true, isEmulator: true
  });
  assert.strictEqual(badge.hidden, false, 'emulator badge must show');
  assert.strictEqual(addressRow.style.display, 'none', 'Address row must hide on an emulator');
  assert.strictEqual(battTemp.style.display, 'none', 'battery temperature must hide on an emulator');
  assert.strictEqual(toolWifi.hidden, true, 'Fix Wi-Fi must be hidden on an emulator');
  assert.ok(/27 tools/.test(hint.textContent), 'tool count must drop by one on an emulator');

  sendInfo({
    serial: 'R58M12345', model: 'SM-G991B', androidVersion: '13', apiLevel: '33',
    batteryLevel: 60, batteryStatus: 'discharging', batteryTemperature: 31.5,
    networkType: 'wifi', wifiSsid: 'HomeNet', ipAddress: '192.168.1.5', screenOn: false, isEmulator: false
  });
  assert.strictEqual(badge.hidden, true, 'emulator badge must hide for a phone');
  assert.notStrictEqual(addressRow.style.display, 'none', 'Address row must return for a phone');
  assert.notStrictEqual(battTemp.style.display, 'none', 'battery temperature must return for a phone');
  assert.strictEqual(toolWifi.hidden, false, 'Fix Wi-Fi must return for a phone');
  assert.ok(/28 tools/.test(hint.textContent), 'tool count must restore for a phone');

  // --- 6. Panel device card badge (static contract) -----------------------
  // The bridge delegates its dispatch table to this module, so it must load first.
  const panelScript = fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'hostDispatchModule.js'), 'utf8') + '\n'
    + fs.readFileSync(path.join(repoRoot, 'media', 'air-flutter.js'), 'utf8');
  assert.ok(panelScript.includes("device.transport === 'emulator'"), 'panel must key the badge off the emulator transport');
  assert.ok(panelScript.includes('device-kind-badge'), 'panel must render the emulator badge element');

  console.log('🎉 Emulator support tests passed.');
})().catch(error => {
  console.error('❌ Emulator support tests failed:', error);
  process.exit(1);
});
