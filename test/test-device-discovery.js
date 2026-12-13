const assert = require('assert');
const path = require('path');

const discovery = require(path.join(__dirname, '..', 'out', 'domain', 'device-discovery', 'index.js'));

let checks = 0;
const ok = (name) => { checks += 1; console.log(`  ok  ${name}`); };

// --- mDNS carries the real port -------------------------------------------------
const mdnsOut = [
  'List of discovered mdns services',
  'adb-44021FDH2004K5-abcdef _adb-tls-connect._tcp 192.168.1.24:37143',
  'adb-R58M1234ABC-defghi _adb-tls-pairing._tcp 192.168.1.31:41001',
  'not-a-device something-else 192.168.1.40:5555'
].join('\n');
const services = discovery.parseMdnsServices(mdnsOut);
assert.strictEqual(services.length, 2, 'two adb mDNS services');
assert.strictEqual(services[0].port, '37143', 'the random Android 11+ port is kept, not 5555');
assert.strictEqual(services[0].ip, '192.168.1.24');
assert.strictEqual(services[1].port, '41001');
ok('mDNS parse keeps the advertised port and ignores unrelated services');

// --- ARP parsing across platforms ----------------------------------------------
const arpLinux = [
  '? (192.168.1.24) at 3c:5a:b4:11:22:33 [ether] on wlan0',
  '? (192.168.1.31) at 00:00:00:00:00:00 [ether] on wlan0'
].join('\n');
const arpWindows = [
  '  192.168.1.24          3c-5a-b4-11-22-33     dynamic',
  '  192.168.1.77          ff-ff-ff-ff-ff-ff     static'
].join('\n');
const linux = discovery.parseArpTable(arpLinux);
const windows = discovery.parseArpTable(arpWindows);
assert.strictEqual(linux.get('192.168.1.24'), '3c:5a:b4:11:22:33');
assert.strictEqual(linux.has('192.168.1.31'), false, 'the empty 00:00:00 entry is dropped');
assert.strictEqual(windows.get('192.168.1.24'), '3c:5a:b4:11:22:33', 'dashes normalise to colons');
assert.strictEqual(windows.has('192.168.1.77'), false, 'broadcast is dropped');
ok('ARP parse handles Linux and Windows forms and drops unusable entries');

// --- vendor lookup degrades honestly -------------------------------------------
assert.strictEqual(discovery.vendorFromMac('3c:5a:b4:11:22:33'), 'Google');
assert.strictEqual(discovery.vendorFromMac('aa:bb:cc:11:22:33'), undefined, 'unknown OUI yields nothing');
assert.strictEqual(discovery.vendorFromMac(undefined), undefined);
ok('vendor comes from a small OUI table and is absent when unknown');

// --- name resolution order ------------------------------------------------------
const model = discovery.resolveDeviceName({ model: 'Pixel 7', manufacturer: 'Google', ip: '192.168.1.24' });
assert.deepStrictEqual(model, { name: 'Google Pixel 7', nameSource: 'device' });
const modelOnly = discovery.resolveDeviceName({ model: 'Pixel 7', ip: '192.168.1.24' });
assert.deepStrictEqual(modelOnly, { name: 'Pixel 7', nameSource: 'device' });
const mdnsName = discovery.resolveDeviceName({ mdnsServiceName: 'adb-44021FDH2004K5-abcdef', ip: '192.168.1.24' });
assert.deepStrictEqual(mdnsName, { name: '44021FDH2004K5', nameSource: 'mdns' });
const hostname = discovery.resolveDeviceName({ hostname: 'pixel-kitchen', ip: '192.168.1.24' });
assert.deepStrictEqual(hostname, { name: 'pixel-kitchen', nameSource: 'hostname' });
const vendorName = discovery.resolveDeviceName({ vendor: 'Samsung', ip: '192.168.1.24' });
assert.deepStrictEqual(vendorName, { name: 'Samsung device', nameSource: 'vendor' });
const bare = discovery.resolveDeviceName({ ip: '192.168.1.24' });
assert.deepStrictEqual(bare, { name: '192.168.1.24', nameSource: 'ip' });
ok('name resolution follows device, mDNS, hostname, vendor, IP and never invents one');

// --- merge: mDNS wins for the same device, identity survives an IP change -------
const merged = discovery.mergeDiscoveredDevices({
  mdns: [{ serviceName: 'adb-AAA-1', ip: '192.168.1.24', port: '37143', endpoint: '192.168.1.24:37143' }],
  adb: [{ serial: '192.168.1.24:37143', state: 'device', model: 'Pixel 7', manufacturer: 'Google' }],
  sweep: [{ ip: '192.168.1.24', port: '5555' }],
  arp: new Map([['192.168.1.24', '3c:5a:b4:11:22:33']]),
  hostnames: new Map(),
  lastConnectedIdentity: 'adb-AAA-1'
});
const pixel = merged.find((row) => row.ip === '192.168.1.24');
assert.ok(pixel, 'the device is listed');
assert.strictEqual(pixel.identity, 'adb-AAA-1', 'identity is the mDNS service name, not the address');
assert.strictEqual(pixel.name, 'Google Pixel 7', 'the device model wins over the mDNS name');
assert.strictEqual(pixel.vendor, 'Google');
assert.strictEqual(pixel.adbState, 'device');
assert.strictEqual(pixel.lastConnected, true, 'the last connected device is marked');
assert.strictEqual(merged.filter((row) => row.ip === '192.168.1.24').length, 1, 'one row per device, not one per source');
ok('merge produces one row per device, mDNS identity, model name, last-connected marker');

// a device that moves address keeps its identity
const moved = discovery.mergeDiscoveredDevices({
  mdns: [{ serviceName: 'adb-AAA-1', ip: '192.168.1.99', port: '37143', endpoint: '192.168.1.99:37143' }],
  adb: [],
  sweep: [],
  arp: new Map(),
  hostnames: new Map(),
  lastConnectedIdentity: 'adb-AAA-1'
});
assert.strictEqual(moved[0].identity, 'adb-AAA-1');
assert.strictEqual(moved[0].ip, '192.168.1.99');
assert.strictEqual(moved[0].lastConnected, true, 'still recognised after changing address');
ok('a remembered device is still recognised after it changes IP');

// a device we cannot name shows its address, not a guess
const unnamed = discovery.mergeDiscoveredDevices({
  mdns: [],
  adb: [],
  sweep: [{ ip: '192.168.1.50', port: '5555' }],
  arp: new Map([['192.168.1.50', 'aa:bb:cc:dd:ee:ff']]),
  hostnames: new Map(),
  lastConnectedIdentity: undefined
});
assert.strictEqual(unnamed[0].name, '192.168.1.50');
assert.strictEqual(unnamed[0].nameSource, 'ip');
assert.strictEqual(unnamed[0].vendor, undefined, 'no vendor is invented for an unknown OUI');
assert.strictEqual(unnamed[0].portOpen, true);
ok('an unnamed device reports its IP and no vendor rather than guessing');

console.log(`PASS: device discovery, ${checks} checks`);
