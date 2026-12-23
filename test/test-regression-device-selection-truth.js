'use strict';
/**
 * Regression: one selected device, one source of truth.
 *
 * With two phones attached, the mock-GPS path resolved the target from the first
 * line of `adb devices` (src/domain/mock-gps/index.ts:getConnectedDeviceSerial)
 * while the sidebar resolved it from the device manager's transport preference
 * (src/domain/device-tools/index.ts:listConnectedSerial, non-USB first) and the
 * panel resolved it from its own connected/usb lists
 * (FlutterPanelController.getActiveDeviceSerial). Three entry points, three
 * answers, one of them on the wrong phone.
 *
 * Run: npm run compile && node test/test-regression-device-selection-truth.js
 */
const assert = require('assert');
const harnessLib = require('./helpers/regression-harness');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: device-selection regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const { DeviceToolsService } = require('../out/domain/device-tools');
const {
  PanelMockGpsHandler
} = require('../out/controllers/flutter-panel-controller/handlers/panelMockGpsHandler');

const USB = 'R58M1111';
const WIRELESS = '192.168.1.5:5555';

const ATTACHED = [
  { id: USB, name: 'Pixel 7 (USB)', state: 'device', transport: 'usb' },
  { id: WIRELESS, name: 'Pixel 7 (Wireless)', state: 'device', transport: 'wireless' }
];

function makeContext(activeSerial) {
  const messages = [];
  const errors = [];
  const panel = {
    webview: {
      options: {},
      asWebviewUri: (uri) => ({ toString: () => `vscode-resource://${uri && uri.fsPath}` }),
      postMessage: (message) => messages.push(message)
    }
  };
  const ctx = {
    getPanel: () => panel,
    getInitialProjectPath: () => undefined,
    postStatus: () => undefined,
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => {},
    getActiveDeviceSerial: () => activeSerial,
    getADBExecutable: async () => 'adb'
  };
  return { ctx, messages, errors };
}

/** The serial the mock-GPS entry point would act on. '' means it refused. */
async function mockGpsSerial(listing, activeSerial) {
  const device = createFakeAdbDevice({
    deviceList: listing.map((serial) => ({ serial, state: 'device' }))
  });
  const restore = installExecFileStub(device);
  try {
    const env = makeContext(activeSerial);
    const handler = new PanelMockGpsHandler(env.ctx);
    await handler.openModal();
    const posted = env.messages.filter((message) => message.command === 'openMockGpsModal');
    assert.ok(posted.length > 0, 'the mock GPS modal was never opened');
    return posted[posted.length - 1].data.serial || '';
  } finally {
    restore();
  }
}

/** The serial the sidebar's device tools would act on. */
async function sidebarSerial(list) {
  const service = new DeviceToolsService(
    { get: () => undefined },
    { listDevices: async () => list }
  );
  return (await service.listConnectedSerial()) || '';
}

(async () => {
  console.log('🧪 Device selection truth: two phones, one target');

  await harnessLib.check('mock GPS targets the same phone the sidebar acts on', async () => {
    const gps = await mockGpsSerial([USB, WIRELESS]);
    const sidebar = await sidebarSerial(ATTACHED);
    assert.ok(
      gps === '' || gps === sidebar,
      `mock GPS targets ${gps} while the sidebar acts on ${sidebar} - two attached phones, two answers`
    );
  });

  await harnessLib.check("the target does not depend on the order adb lists the phones", async () => {
    const first = await mockGpsSerial([USB, WIRELESS]);
    const second = await mockGpsSerial([WIRELESS, USB]);
    assert.strictEqual(
      first,
      second,
      `the target followed adb's listing order: ${first} then ${second}`
    );
  });

  await harnessLib.check('the sidebar and the mock-GPS path agree in either listing order', async () => {
    const sidebar = await sidebarSerial(ATTACHED);
    const reversed = await sidebarSerial([ATTACHED[1], ATTACHED[0]]);
    assert.strictEqual(sidebar, reversed, 'the sidebar resolver itself depends on list order');
    for (const listing of [[USB, WIRELESS], [WIRELESS, USB]]) {
      const gps = await mockGpsSerial(listing);
      assert.ok(
        gps === '' || gps === sidebar,
        `listing ${listing.join(', ')}: mock GPS targets ${gps}, the sidebar acts on ${sidebar}`
      );
    }
  });

  await harnessLib.check('an explicit panel selection wins over the listing order', async () => {
    const gps = await mockGpsSerial([WIRELESS, USB], USB);
    assert.strictEqual(
      gps,
      USB,
      `the panel selected ${USB} but mock GPS targets ${gps}`
    );
  });

  await harnessLib.check('a single attached phone is still resolved', async () => {
    const gps = await mockGpsSerial([USB]);
    assert.strictEqual(gps, USB, 'with one phone attached the target must be that phone');
  });

  harnessLib.finish('device selection truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
