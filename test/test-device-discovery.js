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
// Re-pinned: the pairing-dialog service is not a device (its port dies with the dialog).
assert.strictEqual(services.length, 1, 'only the connect service is a device');
assert.strictEqual(services[0].port, '37143', 'the random Android 11+ port is kept, not 5555');
assert.strictEqual(services[0].ip, '192.168.1.24');
ok('mDNS parse keeps the advertised port and ignores unrelated services');

// --- every adb service type counts, including the legacy one -------------------
// This is the exact shape Ahmed's phone advertises: the legacy plain type on 5555.
const legacyOut = [
  'List of discovered mdns services',
  'adb-RK8X5QWSDZ-wKIZwR _adb._tcp 5.5.5.100:5555'
].join('\n');
const legacy = discovery.parseMdnsServices(legacyOut);
assert.strictEqual(legacy.length, 1, 'the legacy _adb._tcp service is a device, not noise');
assert.strictEqual(legacy[0].serviceName, 'adb-RK8X5QWSDZ-wKIZwR', 'the instance name is the identity');
assert.strictEqual(legacy[0].ip, '5.5.5.100');
assert.strictEqual(legacy[0].port, '5555', 'the legacy service carries the fixed port');
ok('the legacy _adb._tcp service is listed, with its fixed port');

const unknownOut = [
  'List of discovered mdns services',
  'adb-UNKNOWN-1 _adb-tls-connect-something._tcp 192.168.1.60:39001',
  'adb-TRAILING-1 _adb._tcp. 192.168.1.61:5555',
  'printer-1 _ipp._tcp 192.168.1.62:631'
].join('\n');
const unknown = discovery.parseMdnsServices(unknownOut);
assert.strictEqual(unknown.length, 2, 'an unknown adb type and a trailing dot are both accepted, a printer is not');
assert.deepStrictEqual(unknown.map((service) => service.port), ['39001', '5555']);
ok('an unknown adb-prefixed type and a trailing dot both count, and a printer does not');

const bothOut = [
  'List of discovered mdns services',
  'adb-RK8X5QWSDZ-wKIZwR _adb._tcp 5.5.5.100:5555',
  'adb-RK8X5QWSDZ-wKIZwR _adb-tls-connect._tcp 5.5.5.100:37143'
].join('\n');
const both = discovery.parseMdnsServices(bothOut);
assert.strictEqual(both.length, 1, 'one phone, one service entry');
assert.strictEqual(both[0].port, '37143', 'the TLS connect port wins over the fixed one');
ok('a phone advertising both services is one row, on the TLS port');

const bothMerged = discovery.mergeDiscoveredDevices({
  mdns: both,
  adb: [],
  arp: new Map(),
  hostnames: new Map(),
  lastConnectedIdentity: undefined
});
assert.strictEqual(bothMerged.length, 1, 'the merge keeps one row for a phone seen under two service types');
assert.strictEqual(bothMerged[0].identity, 'adb-RK8X5QWSDZ-wKIZwR', 'mDNS identity first');
ok('the merge keeps one row per phone when it is advertised under two service types');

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
  arp: new Map(),
  hostnames: new Map(),
  lastConnectedIdentity: 'adb-AAA-1'
});
assert.strictEqual(moved[0].identity, 'adb-AAA-1');
assert.strictEqual(moved[0].ip, '192.168.1.99');
assert.strictEqual(moved[0].lastConnected, true, 'still recognised after changing address');
ok('a remembered device is still recognised after it changes IP');

// an ARP neighbour alone is not a phone: no row, so routers and laptops stay out
const arpOnly = discovery.mergeDiscoveredDevices({
  mdns: [],
  adb: [],
  arp: new Map([['192.168.1.50', 'aa:bb:cc:dd:ee:ff']]),
  hostnames: new Map(),
  lastConnectedIdentity: undefined
});
assert.strictEqual(arpOnly.length, 0, 'an ARP neighbour with no mDNS or adb evidence is not listed as a device');
ok('an ARP neighbour alone is not listed, so the router is not called a phone');

console.log(`PASS: device discovery, ${checks} checks`);

// A pairing-dialog service is not a device and its port is not a connect port.
{
  const assert = require('assert');
  const { parseMdnsServices } = require('../out/domain/device-discovery');
  const rows = parseMdnsServices('adb-X-a _adb-tls-pairing._tcp 192.168.1.5:37123\nadb-Y-b _adb-tls-pairing._tcp 192.168.1.9:40000\nadb-X-a _adb-tls-connect._tcp 192.168.1.5:41001');
  assert.deepStrictEqual(rows.map(r => r.endpoint), ['192.168.1.5:41001']);
  console.log('  ✓ pairing services are never listed or chosen as the connect endpoint');
}
