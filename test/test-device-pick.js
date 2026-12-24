/**
 * Two phones attached, one phone to act on.
 *
 * Before this: a wireless phone was preferred and anything else was "no
 * device", so with two phones the sidebar said "No phone connected" and Install
 * APK refused with "neither is the one to use by default" while there was no
 * list to pick from. The pick is now the answer, it is stored, and every
 * device-scoped adb command names it.
 */
const assert = require('assert');
const {
  resolveDeviceSelection,
  readSelectedSerial,
  saveSelectedSerial,
  describeDevice,
  DeviceToolsService
} = require('../out/domain/device-tools');
const { buildPanelCommandArgs } = require('../out/controllers/flutter-panel-controller/panelFlutterCommands');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const USB_A = 'R58M1111';
const USB_B = 'R58M2222';
const WIRELESS = '192.168.1.5:5555';

const phone = (id, extra) => Object.assign({ id, name: 'Pixel 7', status: 'online', transport: 'usb' }, extra || {});
const online = (id, transport) => phone(id, { transport: transport || 'usb' });

/** A global-state stand-in that keeps what is written, like the real one. */
function createStorage(initial) {
  const values = Object.assign({}, initial || {});
  return {
    values,
    get(key) {
      return values[key];
    },
    async update(key, value) {
      values[key] = value;
    }
  };
}

(async () => {
  console.log('🧪 Testing the device pick...');

  // --- the rule ------------------------------------------------------------
  assert.deepStrictEqual(
    resolveDeviceSelection([online(USB_A), online(USB_B)]).problem,
    'ambiguous',
    'two phones with nothing picked must not resolve to one of them'
  );

  assert.strictEqual(
    resolveDeviceSelection([online(USB_A), online(USB_B)], USB_B).serial,
    USB_B,
    'the picked phone wins over the first one listed'
  );

  assert.strictEqual(
    resolveDeviceSelection([online(USB_A, 'usb'), online(WIRELESS, 'wireless')], USB_A).serial,
    USB_A,
    'the pick wins over the wireless preference'
  );

  assert.strictEqual(
    resolveDeviceSelection([online(USB_A, 'usb'), online(WIRELESS, 'wireless')]).serial,
    WIRELESS,
    'with nothing picked the only wireless phone is still the answer'
  );

  assert.strictEqual(resolveDeviceSelection([]).problem, 'no-device');
  assert.strictEqual(resolveDeviceSelection([online(USB_A)]).serial, USB_A, 'one phone needs no pick');

  // A picked phone that is gone falls back only when exactly one is left.
  const fallback = resolveDeviceSelection([online(USB_B)], USB_A);
  assert.strictEqual(fallback.serial, USB_B);
  assert.strictEqual(fallback.fellBackFrom, USB_A, 'the fallback has to be reportable, not silent');
  assert.strictEqual(
    resolveDeviceSelection([online(USB_B), online(WIRELESS, 'wireless')], USB_A).problem,
    'ambiguous',
    'two phones left is a choice, not a fallback'
  );

  // An attached but unauthorized phone is still the user's choice.
  const unauthorized = resolveDeviceSelection([phone(USB_A, { status: 'unauthorized' }), online(USB_B)], USB_A);
  assert.strictEqual(unauthorized.serial, USB_A);
  assert.strictEqual(unauthorized.problem, 'offline', 'the pick is kept, and named as unusable');

  assert.strictEqual(describeDevice({ id: USB_A, name: 'Pixel 7', status: 'online', transport: 'usb' }), `Pixel 7 (${USB_A})`);
  assert.strictEqual(describeDevice({ id: USB_A, name: USB_A, status: 'online', transport: 'usb' }), USB_A);

  // --- it survives a reload ------------------------------------------------
  const storage = createStorage();
  assert.strictEqual(readSelectedSerial(storage), undefined, 'nothing is picked on a fresh install');
  await saveSelectedSerial(storage, USB_B);
  assert.strictEqual(readSelectedSerial(storage), USB_B, 'the pick has to outlive the panel');
  assert.strictEqual(storage.values.selected_device_serial, USB_B);

  // --- every one-shot tool follows it -------------------------------------
  const devices = [
    { id: USB_A, name: 'Pixel 7', state: 'device', transport: 'usb' },
    { id: USB_B, name: 'Pixel 8', state: 'device', transport: 'usb' }
  ];
  const manager = {
    listDevices: async () => devices,
    getADBExecutable: async () => 'adb'
  };
  const picked = createStorage({ selected_device_serial: USB_B });
  const tools = new DeviceToolsService(picked, manager);
  assert.strictEqual(
    await tools.listConnectedSerial(),
    USB_B,
    'the sidebar, logcat and every tool read the picked phone'
  );

  const unpicked = new DeviceToolsService(createStorage(), manager);
  assert.strictEqual(
    await unpicked.listConnectedSerial(),
    undefined,
    'two phones and no pick is still no answer — the caller has to ask'
  );

  const fake = createFakeAdbDevice({ deviceList: [{ serial: USB_B, state: 'device' }] });
  const restore = installExecFileStub(fake);
  try {
    const target = new DeviceToolsService(createStorage({ selected_device_serial: USB_B }), manager);
    const serial = await target.listConnectedSerial();
    assert.strictEqual(serial, USB_B);

    const mark = fake.log.length;
    await target.getDeviceInfo(serial);
    // The fake answers with no pixels; the point here is the adb arguments.
    await target
      .captureScreenshot(serial, require('os').tmpdir() + '/air-flutter-pick-test.png')
      .catch(() => undefined);
    await target.installApk(serial, require('os').tmpdir() + '/app.apk').catch(() => undefined);

    // Commands that address the adb server, not a phone, are allowed to be bare.
    const SERVER_WIDE = ['version', 'start-server', 'kill-server', 'devices', 'connect', 'disconnect', 'pair', 'mdns'];
    const issued = fake.log.slice(mark).map(entry => entry.argv);
    assert.ok(issued.length > 0, 'the tools have to reach adb at all');
    const deviceCalls = issued.filter(argv => !SERVER_WIDE.some(word => argv === word || argv.startsWith(word + ' ')));
    assert.ok(deviceCalls.length > 0, 'the run has to include device-scoped calls');
    deviceCalls.forEach(argv => {
      assert.ok(
        argv.startsWith('-s ' + USB_B + ' '),
        `every device-scoped adb call must name the picked serial, got: ${argv}`
      );
    });
  } finally {
    restore();
  }

  // --- flutter run lands on the same phone --------------------------------
  assert.deepStrictEqual(
    buildPanelCommandArgs('runApp', { serial: USB_B }),
    ['run', '-d', USB_B],
    'flutter run has to be told which phone, or it asks its own question'
  );
  assert.deepStrictEqual(buildPanelCommandArgs('runApp', {}), ['run']);
  assert.deepStrictEqual(
    buildPanelCommandArgs('buildAPK', { buildMode: 'debug', serial: USB_B }),
    ['build', 'apk', '--debug'],
    'a build takes no device'
  );

  console.log('✅ Device pick tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
