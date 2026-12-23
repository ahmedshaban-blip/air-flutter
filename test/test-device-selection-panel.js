/**
 * The panel used to resolve its own active device ("first online, wireless
 * first"), which is how the panel, the sidebar and mock GPS ended up acting on
 * different phones. All three now read the same selector.
 */
const assert = require('assert');
const { selectTargetFromPanelDevices, selectTargetDevice, DeviceToolsService } = require('../out/domain/device-tools');
const { MockGpsService } = require('../out/domain/mock-gps');
const { createFakeAdbDevice } = require('./helpers/fake-adb-device');

const USB = 'R58M1111';
const WIRELESS = '192.168.1.5:5555';

const connected = (id) => ({ id, status: 'online', transport: 'wireless' });
const usb = (id) => ({ id, status: 'online', transport: 'usb' });

(async () => {
  console.log('🧪 Testing the shared device selector...');

  // The rule itself.
  assert.strictEqual(selectTargetDevice([{ id: USB, state: 'device', transport: 'usb' }]), USB);
  assert.strictEqual(
    selectTargetDevice([
      { id: USB, state: 'device', transport: 'usb' },
      { id: WIRELESS, state: 'device', transport: 'wireless' }
    ]),
    WIRELESS
  );
  assert.strictEqual(
    selectTargetDevice([
      { id: WIRELESS, state: 'device', transport: 'wireless' },
      { id: USB, state: 'device', transport: 'usb' }
    ]),
    WIRELESS
  );
  assert.strictEqual(
    selectTargetDevice([
      { id: 'A', state: 'device', transport: 'usb' },
      { id: 'B', state: 'device', transport: 'usb' }
    ]),
    undefined,
    'two USB phones with no preference must not resolve to the first one'
  );
  assert.strictEqual(
    selectTargetDevice([
      { id: 'A', state: 'offline', transport: 'usb' },
      { id: USB, state: 'device', transport: 'usb' }
    ]),
    USB,
    'offline entries are not candidates'
  );

  // The panel's lists map onto the same rule, in either order.
  assert.strictEqual(selectTargetFromPanelDevices([connected(WIRELESS), usb(USB)]), WIRELESS);
  assert.strictEqual(selectTargetFromPanelDevices([usb(USB), connected(WIRELESS)]), WIRELESS);
  assert.strictEqual(selectTargetFromPanelDevices([usb(USB)]), USB);
  assert.strictEqual(selectTargetFromPanelDevices([connected(WIRELESS)]), WIRELESS);
  assert.strictEqual(selectTargetFromPanelDevices([usb('A'), usb('B')]), undefined);
  assert.strictEqual(selectTargetFromPanelDevices([]), undefined);

  // And the three entry points agree with each other on the same two phones.
  const device = createFakeAdbDevice({
    deviceList: [
      { serial: USB, state: 'device' },
      { serial: WIRELESS, state: 'device' }
    ]
  });
  const mockGps = new MockGpsService(async () => 'adb', async (_exe, args) => device.exec(args));
  const sidebar = new DeviceToolsService(
    { get: () => undefined },
    { listDevices: async () => [{ id: USB, state: 'device', transport: 'usb' }, { id: WIRELESS, state: 'device', transport: 'wireless' }] }
  );
  const panel = selectTargetFromPanelDevices([connected(WIRELESS), usb(USB)]);
  const gpsSerial = await mockGps.getConnectedDeviceSerial();
  const sidebarSerial = await sidebar.listConnectedSerial();
  assert.strictEqual(gpsSerial, panel, 'mock GPS and the panel disagree');
  assert.strictEqual(sidebarSerial, panel, 'the sidebar and the panel disagree');
  await mockGps.dispose();

  console.log('✅ Shared device selector tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
