const assert = require('assert');
const path = require('path');
const { discoverDevices } = require(path.join('/downloads/disc-wt', 'out', 'domain', 'device-discovery', 'discoveryService.js'));

const mdns = [
  'List of discovered mdns services',
  'adb-44021FDH2004K5-abcdef _adb-tls-connect._tcp 192.168.1.24:37143'
].join('\n');
const arp = '? (192.168.1.24) at 3c:5a:b4:11:22:33 [ether] on wlan0';
const devices = 'List of devices attached\n192.168.1.24:37143\tdevice product:panther model:Pixel_7 device:panther';

(async () => {
  const result = await discoverDevices({
    runAdb: async (args) => {
      if (args[0] === 'mdns') { return { stdout: mdns, stderr: '' }; }
      if (args[0] === 'devices') { return { stdout: devices, stderr: '' }; }
      return { stdout: '', stderr: '' };
    },
    runHost: async (command) => {
      if (command === 'ip') { throw new Error('ip: not found'); }
      return { stdout: arp, stderr: '' };
    },
    isPortOpen: async () => false,
    scanLocalAddresses: async () => ['192.168.1.24'],
    lastConnectedIdentity: 'adb-44021FDH2004K5-abcdef'
  });
  assert.strictEqual(result.devices.length, 1, 'one device');
  const d = result.devices[0];
  assert.strictEqual(d.port, '37143', 'the mDNS port survives the whole pipeline');
  assert.strictEqual(d.name, 'Pixel 7', 'the model from adb devices -l wins');
  assert.strictEqual(d.vendor, 'Google');
  assert.strictEqual(d.adbState, 'device');
  assert.strictEqual(d.lastConnected, true);
  assert.deepStrictEqual(result.notes, [], 'no notes when every source answered');
  console.log('PASS: discovery service composition');
})().catch((e) => { console.error(e); process.exit(1); });
