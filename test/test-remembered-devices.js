const assert = require('assert');
const {
  rememberDevice,
  renameDevice,
  forgetDevice,
  setDeviceAutoReconnect,
  findDeviceForSighting,
  autoReconnectCandidates,
  extractSerialFromMdnsName,
} = require('../out/domain/remembered-devices');

const t0 = 1_700_000_000_000;
const t1 = t0 + 10_000;
const t2 = t0 + 20_000;

// 1. Remembering a new device stores it at the top with autoReconnect=true
let list = rememberDevice(
  [],
  {
    identity: 'mdns:adb-R5CT123-abc',
    name: 'Samsung S23',
    mac: 'aa:bb:cc:dd:ee:01',
    ip: '192.168.1.42',
    port: 37415,
    endpoint: '192.168.1.42:37415',
  },
  t0,
);
assert.strictEqual(list.length, 1);
assert.strictEqual(list[0].firstConnectedAt, t0);
assert.strictEqual(list[0].lastConnectedAt, t0);
assert.strictEqual(list[0].autoReconnect, true);

// 2. Reconnecting same device on a new dynamic port/IP updates IP/port/lastConnectedAt without duplicating
list = rememberDevice(
  list,
  {
    identity: 'mdns:adb-R5CT123-abc',
    name: 'Samsung S23',
    ip: '192.168.1.99',
    port: 41234,
    endpoint: '192.168.1.99:41234',
  },
  t1,
);
assert.strictEqual(list.length, 1, 'should update existing record rather than duplicate');
assert.strictEqual(list[0].ip, '192.168.1.99');
assert.strictEqual(list[0].port, 41234);
assert.strictEqual(list[0].mac, 'aa:bb:cc:dd:ee:01', 'should preserve known MAC');
assert.strictEqual(list[0].firstConnectedAt, t0, 'should preserve firstConnectedAt');
assert.strictEqual(list[0].lastConnectedAt, t1);

// 3. Adding a second device puts it first in MRU order
list = rememberDevice(
  list,
  {
    identity: 'adb:192.168.1.50:5555',
    name: 'Pixel 8',
    ip: '192.168.1.50',
    port: 5555,
    endpoint: '192.168.1.50:5555',
  },
  t2,
);
assert.strictEqual(list.length, 2);
assert.strictEqual(list[0].name, 'Pixel 8');

// 4. Toggling autoReconnect filters candidates while keeping device remembered
list = setDeviceAutoReconnect(list, 'adb:192.168.1.50:5555', false);
const candidates = autoReconnectCandidates(list);
assert.strictEqual(candidates.length, 1);
assert.strictEqual(candidates[0].identity, 'mdns:adb-R5CT123-abc');

// 5. Sighting matching resolves by identity -> MAC -> IP
assert.strictEqual(
  findDeviceForSighting(list, { identity: 'mdns:adb-R5CT123-abc', ip: '10.0.0.5' }).name,
  'Samsung S23',
);
assert.strictEqual(
  findDeviceForSighting(list, { identity: 'other', mac: 'aa:bb:cc:dd:ee:01' }).name,
  'Samsung S23',
);
assert.strictEqual(
  findDeviceForSighting(list, { identity: 'other', ip: '192.168.1.50' }).name,
  'Pixel 8',
);

// 6. Forgetting removes the entry cleanly
list = forgetDevice(list, 'adb:192.168.1.50:5555');
assert.strictEqual(list.length, 1);
assert.strictEqual(list[0].identity, 'mdns:adb-R5CT123-abc');

// 7. Model name enrichment: connecting via ip:port initially saves ip:port as name,
// and subsequent sighting with real ADB model upgrades name and stores model
let modelList = rememberDevice(
  [],
  {
    identity: 'adb:192.168.1.77:5555',
    name: '192.168.1.77:5555',
    ip: '192.168.1.77',
    port: 5555,
    endpoint: '192.168.1.77:5555',
  },
  t0,
);
assert.strictEqual(modelList[0].name, '192.168.1.77:5555');
assert.strictEqual(modelList[0].model, undefined);

modelList = rememberDevice(
  modelList,
  {
    identity: 'adb:192.168.1.77:5555',
    name: 'SM S918B',
    model: 'SM S918B',
    ip: '192.168.1.77',
    port: 5555,
    endpoint: '192.168.1.77:5555',
  },
  t1,
);
assert.strictEqual(modelList.length, 1);
assert.strictEqual(modelList[0].name, 'SM S918B');
assert.strictEqual(modelList[0].model, 'SM S918B');
assert.strictEqual(modelList[0].firstConnectedAt, t0);

// 8. extractSerialFromMdnsName parses mDNS service names and rejects non-matching strings
assert.strictEqual(extractSerialFromMdnsName('adb-RK8X5QWSDZ-wKIZwR'), 'RK8X5QWSDZ');
assert.strictEqual(extractSerialFromMdnsName('mdns:adb-RK8X5QWSDZ-wKIZwR'), 'RK8X5QWSDZ');
assert.strictEqual(
  extractSerialFromMdnsName('adb-R5CT123456-xyz._adb-tls-connect._tcp.local'),
  'R5CT123456',
);
assert.strictEqual(extractSerialFromMdnsName('192.168.1.10:5555'), undefined);
assert.strictEqual(extractSerialFromMdnsName('emulator-5554'), undefined);
assert.strictEqual(extractSerialFromMdnsName(''), undefined);

// 9. Same serial across new IP/port (home vs work Wi-Fi) updates one row and keeps alias
let serialList = rememberDevice(
  [],
  {
    identity: 'serial:RK8X5QWSDZ',
    name: 'Pixel 7 Pro',
    model: 'Pixel 7 Pro',
    serial: 'RK8X5QWSDZ',
    ip: '192.168.1.15',
    port: 38111,
    endpoint: '192.168.1.15:38111',
  },
  t0,
);
serialList = renameDevice(serialList, 'serial:RK8X5QWSDZ', 'My Work Phone');
assert.strictEqual(serialList[0].alias, 'My Work Phone');

serialList = rememberDevice(
  serialList,
  {
    identity: 'serial:RK8X5QWSDZ',
    name: 'Pixel 7 Pro',
    model: 'Pixel 7 Pro',
    serial: 'RK8X5QWSDZ',
    ip: '10.10.24.88',
    port: 41992,
    endpoint: '10.10.24.88:41992',
  },
  t1,
);
assert.strictEqual(serialList.length, 1, 'same serial on different Wi-Fi should not duplicate');
assert.strictEqual(serialList[0].ip, '10.10.24.88');
assert.strictEqual(serialList[0].port, 41992);
assert.strictEqual(serialList[0].alias, 'My Work Phone', 'alias must survive IP/port change');
assert.strictEqual(serialList[0].firstConnectedAt, t0);

// 10. Merging an old adb:ip:port record with an mDNS record once serial is learned
// preserves alias, earliest firstConnectedAt, and autoReconnect=true if either had it
let legacyList = rememberDevice(
  [],
  {
    identity: 'adb:192.168.1.20:5555',
    name: 'SM A546E',
    model: 'SM A546E',
    ip: '192.168.1.20',
    port: 5555,
    endpoint: '192.168.1.20:5555',
  },
  t0,
);
legacyList = renameDevice(legacyList, 'adb:192.168.1.20:5555', 'Ahmed A54');
legacyList = setDeviceAutoReconnect(legacyList, 'adb:192.168.1.20:5555', false);

legacyList = rememberDevice(
  legacyList,
  {
    identity: 'mdns:adb-R58W90ABC-9kLm',
    name: 'SM A546E',
    ip: '192.168.1.21',
    port: 39001,
    endpoint: '192.168.1.21:39001',
  },
  t1,
);
assert.strictEqual(legacyList.length, 2, 'before serial is known, separate identities exist');

// Now ADB connects and learns serial R58W90ABC matching both records
legacyList = rememberDevice(
  legacyList,
  {
    identity: 'serial:R58W90ABC',
    name: 'SM A546E',
    model: 'SM A546E',
    serial: 'R58W90ABC',
    ip: '192.168.1.21',
    port: 39001,
    endpoint: '192.168.1.21:39001',
  },
  t2,
);
// Also simulate merging when old adb:192.168.1.20:5555 already had serial tagged or matched
const mergeFixtures = [
  {
    identity: 'adb:192.168.1.20:5555',
    name: 'SM A546E',
    model: 'SM A546E',
    serial: 'R58W90ABC',
    alias: 'Ahmed A54',
    ip: '192.168.1.20',
    port: 5555,
    endpoint: '192.168.1.20:5555',
    firstConnectedAt: t0,
    lastConnectedAt: t0,
    autoReconnect: false,
  },
  {
    identity: 'mdns:adb-R58W90ABC-9kLm',
    name: 'SM A546E',
    serial: 'R58W90ABC',
    ip: '192.168.1.21',
    port: 39001,
    endpoint: '192.168.1.21:39001',
    firstConnectedAt: t1,
    lastConnectedAt: t1,
    autoReconnect: true,
  },
];
const merged = rememberDevice(
  mergeFixtures,
  {
    identity: 'serial:R58W90ABC',
    name: 'SM A546E',
    model: 'SM A546E',
    serial: 'R58W90ABC',
    ip: '10.0.0.12',
    port: 40123,
    endpoint: '10.0.0.12:40123',
  },
  t2,
);
assert.strictEqual(merged.length, 1, 'duplicate serial entries must merge into one');
assert.strictEqual(merged[0].identity, 'serial:R58W90ABC');
assert.strictEqual(merged[0].alias, 'Ahmed A54', 'merged record must keep alias');
assert.strictEqual(merged[0].firstConnectedAt, t0, 'merged record must keep earliest firstConnectedAt');
assert.strictEqual(merged[0].autoReconnect, true, 'merged record must keep autoReconnect=true if either had it');
assert.strictEqual(merged[0].ip, '10.0.0.12');

// 11. renameDevice sets and clears alias cleanly; clearing falls back to model/name
let renamedList = renameDevice(merged, 'serial:R58W90ABC', '  Daily Driver  ');
assert.strictEqual(renamedList[0].alias, 'Daily Driver');

// Also works when keyed by raw serial
renamedList = renameDevice(renamedList, 'R58W90ABC', 'Test Phone');
assert.strictEqual(renamedList[0].alias, 'Test Phone');

// Clearing with whitespace/empty removes alias property cleanly
renamedList = renameDevice(renamedList, 'serial:R58W90ABC', '   ');
assert.strictEqual(renamedList[0].alias, undefined);
assert.strictEqual('alias' in renamedList[0], false);
assert.strictEqual(renamedList[0].alias || renamedList[0].model || renamedList[0].name, 'SM A546E');

console.log('test-remembered-devices: OK');
