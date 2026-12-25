/**
 * One phone is one row, whatever transport it arrived on.
 *
 * His panel listed the same handset three times: a random wireless-debugging
 * port marked Using and OFFLINE, the classic tcpip port, and an mDNS name that
 * was labelled USB with nothing plugged in.
 */
const assert = require('assert');
const {
  hardwareSerialFromMdns,
  isWirelessSerial,
  mergeDeviceTransports,
  deviceNames
} = require('../out/domain/android-device-manager/merge');
const { DeviceParser } = require('../out/domain/android-device-manager/deviceParser');
const { resolveDeviceSelection } = require('../out/domain/device-tools/device-selection');

// Classification: an mDNS adb name has no colon and is still wireless.
assert.strictEqual(isWirelessSerial('5.5.5.101:5555'), true);
assert.strictEqual(isWirelessSerial('adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp'), true);
assert.strictEqual(isWirelessSerial('R58M1111'), false);
assert.strictEqual(isWirelessSerial('emulator-5554'), false);

// `adb devices -l` line for an mDNS transport must not read as USB.
const mdnsDevice = DeviceParser.parseDeviceLine(
  'adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp device product:a55x model:SM_A155F device:a55x transport_id:5'
);
assert.strictEqual(mdnsDevice.transport, 'wireless', 'an mDNS transport is wireless, never USB');

// The hardware serial is inside the mDNS name.
assert.strictEqual(hardwareSerialFromMdns('adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp'), 'RK8X500WSDZ');
assert.strictEqual(hardwareSerialFromMdns('5.5.5.101:5555'), undefined);

const phone = (id, state) => ({ id, name: 'SM-A155F', state, transport: isWirelessSerial(id) ? 'wireless' : 'usb' });

async function main() {

// Three names, one phone: folded to one row that remembers the others.
const merged = await mergeDeviceTransports(
  [phone('5.5.5.101:43335', 'offline'), phone('5.5.5.101:5555', 'device'), phone('adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp', 'device')],
  async () => 'RK8X500WSDZ'
);
assert.strictEqual(merged.length, 1, 'one handset is one row');
assert.strictEqual(merged[0].id, '5.5.5.101:5555', 'the live classic port is the row the tools act on');
assert.deepStrictEqual(deviceNames(merged[0]).sort(), [
  '5.5.5.101:43335',
  '5.5.5.101:5555',
  'adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp'
].sort(), 'every name is kept so a stored pick still resolves');
assert.deepStrictEqual(merged[0].transports, ['wireless']);
assert.strictEqual(merged[0].hardwareSerial, 'RK8X500WSDZ');

// Two real phones stay two rows.
const two = await mergeDeviceTransports([phone('R58M1111', 'device'), phone('R58M2222', 'device')], async id => id);
assert.strictEqual(two.length, 2);

// An unreadable serial never merges different phones together.
const unknown = await mergeDeviceTransports([phone('A1', 'device'), phone('B2', 'device')], async () => undefined);
assert.strictEqual(unknown.length, 2, 'no serial means no merge');

// A stored pick on a dead port follows the phone to its live one.
const selection = resolveDeviceSelection(
  [
    { id: '5.5.5.101:5555', status: 'online', transport: 'wireless', alternates: ['5.5.5.101:43335'] }
  ],
  '5.5.5.101:43335'
);
assert.strictEqual(selection.serial, '5.5.5.101:5555', 'the pick follows the phone, not the port');
assert.strictEqual(selection.problem, undefined, 'and it is not reported as a fallback to another phone');

// A pick that is genuinely gone still falls back loudly, as before.
const gone = resolveDeviceSelection(
  [{ id: 'R58M1111', status: 'online', transport: 'usb' }],
  'R58M9999'
);
assert.strictEqual(gone.serial, 'R58M1111');
assert.strictEqual(gone.fellBackFrom, 'R58M9999');

console.log('✅ Device identity and transport merging verified');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
