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

  // --- the model comes from adb only, and survives later sightings ---------------
  let modelled = [];
  modelled = remembered.rememberDevice(modelled, { identity: 'adb-RK8X5QWSDZ-wKIZwR', name: 'RK8X5QWSDZ', ip: '5.5.5.100', port: '5555' }, T0);
  assert.strictEqual(modelled[0].model, undefined, 'a phone we have never connected to has no model, only its mDNS name');
  modelled = remembered.rememberDevice(modelled, { identity: 'adb-RK8X5QWSDZ-wKIZwR', ip: '5.5.5.100', port: '5555', model: 'SM A15F' }, T0 + 10);
  assert.strictEqual(modelled[0].model, 'SM A15F', 'the model adb reported is stored');
  modelled = remembered.rememberDevice(modelled, { identity: 'adb-RK8X5QWSDZ-wKIZwR', ip: '5.5.5.101', port: '40001' }, T0 + 20);
  assert.strictEqual(modelled[0].model, 'SM A15F', 'a later sighting without a model does not erase it');
  assert.strictEqual(modelled[0].ip, '5.5.5.101', 'the address still follows the newest sighting');
  assert.strictEqual(modelled[0].name, 'RK8X5QWSDZ', 'the mDNS name is kept as the name, never replaced by a model');
  ok('the model is stored from adb, survives an address change and is never invented or used as the name');

  let vendored = [];
  vendored = remembered.rememberDevice(vendored, { identity: 'mac:3c:5a:b4:11:22:33', name: '192.168.1.24', vendor: 'Google' }, T0);
  assert.strictEqual(vendored[0].vendor, 'Google');
  assert.strictEqual(vendored[0].model, undefined, 'a vendor from the OUI never becomes a model');
  ok('a vendor from the MAC is a vendor, never a model');

  // --- the start-up attempt happens once, and its failure is a line, not a toast ---
  const once = new remembered.OncePerStart();
  assert.strictEqual(once.shouldRun(), true, 'the first start-up attempt runs');
  assert.strictEqual(once.shouldRun(), false, 'a re-render does not attempt again');
  assert.strictEqual(once.shouldRun(), false, 'a webview re-announce does not attempt again');
  ok('the start-up reconnect is attempted once per start, however often the panel re-renders');

  const successLine = remembered.autoReconnectSuccessLine('Google Pixel 7');
  assert.strictEqual(successLine, 'Reconnected to Google Pixel 7 on start.');
  const failureLine = remembered.autoReconnectFailureLine('Google Pixel 7', '192.168.1.77:40001', 'failed to connect to 192.168.1.77:40001 after 1000ms');
  assert.ok(failureLine.startsWith('Could not reconnect to Google Pixel 7 at 192.168.1.77:40001 on start:'), 'the line names the phone and where it was tried');
  assert.ok(failureLine.endsWith('Open the panel to connect it again.'), 'the line says what to do');
  const noisy = remembered.autoReconnectFailureLine('Pixel', '10.0.0.2:5555', 'x'.repeat(400));
  assert.ok(noisy.length < 260, 'a long error is trimmed rather than pasted whole');
  assert.strictEqual(remembered.autoReconnectFailureLine('Pixel', '10.0.0.2:5555', ''), 'Could not reconnect to Pixel at 10.0.0.2:5555 on start. Open the panel to connect it again.');
  ok('a failed start-up reconnect reads as one calm line with the phone, the address and what to do');

  console.log(`PASS: remembered devices, ${checks} checks`);
})();
