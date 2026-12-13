/**
 * Remembered devices - pure behaviour, no VS Code and no network.
 *
 * The point of this module is that a phone keeps working as "my phone" after its
 * address changes, so the checks below are mostly about identity surviving an IP
 * change, one row per phone, and the auto-reconnect flag staying single.
 */
const assert = require('assert');
const path = require('path');

const built = path.join(process.cwd(), 'out', 'domain', 'remembered-devices', 'index.js');
const remembered = require(built);

let checks = 0;
function ok(label) {
  checks += 1;
  console.log(`  ok  ${label}`);
}

const T0 = 1_700_000_000_000;

// --- remembering the same phone twice updates it, never duplicates ------------
let list = [];
list = remembered.rememberDevice(list, { identity: 'adb-PIXEL-1', name: 'Google Pixel 7', ip: '192.168.1.24', port: '37143' }, T0);
list = remembered.rememberDevice(list, { identity: 'adb-PIXEL-1', name: 'Google Pixel 7', ip: '192.168.1.24', port: '37143' }, T0 + 1000);
assert.strictEqual(list.length, 1, 'one row per phone, not one per connection');
assert.strictEqual(list[0].lastConnectedAt, T0 + 1000, 'the newest sighting wins');
assert.strictEqual(list[0].firstConnectedAt, T0, 'first seen is preserved');
ok('remembering the same phone twice keeps one row and moves it to the top');

// --- a new address keeps the identity and the name ---------------------------
list = remembered.rememberDevice(list, { identity: 'adb-PIXEL-1', ip: '192.168.1.77', port: '40001' }, T0 + 2000);
assert.strictEqual(list.length, 1, 'still one row after the phone moved');
assert.strictEqual(list[0].ip, '192.168.1.77', 'the address follows the newest sighting');
assert.strictEqual(list[0].port, '40001', 'the port follows too');
assert.strictEqual(list[0].name, 'Google Pixel 7', 'a sighting with no name does not erase the name we had');
assert.strictEqual(remembered.rememberedEndpoint(list[0]), '192.168.1.77:40001', 'the endpoint is the last known address and port');
ok('a phone that changes address keeps its identity, its name and its place in the list');

// --- an address-only name never beats a real one -----------------------------
let named = [];
named = remembered.rememberDevice(named, { identity: 'adb-X', name: '192.168.1.5' }, T0);
named = remembered.rememberDevice(named, { identity: 'adb-X', name: 'Galaxy S23' }, T0 + 10);
assert.strictEqual(named[0].name, 'Galaxy S23', 'a real name replaces an address');
named = remembered.rememberDevice(named, { identity: 'adb-X' }, T0 + 20);
assert.strictEqual(named[0].name, 'Galaxy S23', 'a later silent sighting keeps the real name');
ok('an address-only name is replaced by a real one and never wins over it');

// --- the list is capped, newest first ---------------------------------------
let many = [];
for (let i = 0; i < 14; i += 1) {
  many = remembered.rememberDevice(many, { identity: `adb-${i}`, name: `Phone ${i}` }, T0 + i);
}
assert.strictEqual(many.length, remembered.MAX_REMEMBERED_DEVICES, 'the list is capped');
assert.strictEqual(many[0].identity, 'adb-13', 'newest first');
assert.strictEqual(many[many.length - 1].identity, 'adb-4', 'the oldest four fall off');
ok(`the list keeps the newest ${remembered.MAX_REMEMBERED_DEVICES} and drops the rest`);

// --- auto-reconnect is single -------------------------------------------------
let flagged = remembered.setAutoReconnect(many, 'adb-12', true);
assert.strictEqual(flagged.filter((device) => device.autoReconnect).length, 1, 'only one device is flagged');
flagged = remembered.setAutoReconnect(flagged, 'adb-13', true);
assert.strictEqual(flagged.filter((device) => device.autoReconnect).length, 1, 'flagging another clears the first');
assert.strictEqual(remembered.pickAutoReconnect(flagged).identity, 'adb-13', 'the newest flagged device is the one to try');
const cleared = remembered.setAutoReconnect(flagged, 'adb-13', false);
assert.strictEqual(remembered.pickAutoReconnect(cleared), undefined, 'turning it off leaves nothing to try');
ok('auto-reconnect belongs to at most one device and turning it off leaves nothing to try');

// --- forgetting ---------------------------------------------------------------
const forgotten = remembered.forgetDevice(flagged, 'adb-13');
assert.strictEqual(forgotten.some((device) => device.identity === 'adb-13'), false, 'the device is gone');
assert.strictEqual(remembered.forgetDevice(forgotten, 'adb-unknown').length, forgotten.length, 'forgetting an unknown identity changes nothing');
ok('forgetting removes one device and an unknown identity is a no-op');

// --- the store round-trips through storage and survives junk ------------------
const memory = new Map();
const storage = {
  get(key, fallback) {
    return memory.has(key) ? memory.get(key) : fallback;
  },
  update(key, value) {
    memory.set(key, value);
  }
};
const store = new remembered.RememberedDeviceStore(storage, 'remembered_devices');
(async () => {
  await store.remember({ identity: 'adb-PIXEL-1', name: 'Google Pixel 7', ip: '192.168.1.24', port: '37143' }, T0);
  await store.remember({ identity: 'adb-PIXEL-1', ip: '192.168.1.25' }, T0 + 5);
  const read = store.read();
  assert.strictEqual(read.length, 1, 'the store keeps one row');
  assert.strictEqual(read[0].ip, '192.168.1.25', 'the store keeps the newest address');
  assert.strictEqual(read[0].name, 'Google Pixel 7', 'the store keeps the name');

  await store.setAutoReconnect('adb-PIXEL-1', true);
  assert.strictEqual(remembered.pickAutoReconnect(store.read()).identity, 'adb-PIXEL-1', 'the flag survives a round trip');

  memory.set('remembered_devices', [{ nonsense: true }, { identity: '', name: 'x', firstConnectedAt: 1, lastConnectedAt: 1, autoReconnect: false }]);
  assert.deepStrictEqual(store.read(), [], 'a corrupt list reads as empty rather than as broken rows');
  memory.set('remembered_devices', 'not an array');
  assert.deepStrictEqual(store.read(), [], 'a non-array value reads as empty');
  ok('the store round-trips and treats corrupt storage as empty');

  console.log(`PASS: remembered devices, ${checks} checks`);
})();
