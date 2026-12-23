'use strict';
/**
 * Regression: Mock GPS must not report a location the phone does not have, and
 * closing the panel must take the mock location back off the phone.
 *
 * Defects (todo Package 3a, head 24c5821):
 *  - src/domain/mock-gps/index.ts:138-155 discards every adb result and returns
 *    ok:true, so a failing `add-test-provider` still shows "injected";
 *  - :214-222 reports a successful reset after removing nothing;
 *  - FlutterPanelController.ts:939-944 calls mockGpsHandler.dispose(), which
 *    only clears the heartbeat timer and leaves the test providers on the phone.
 *
 * Run: npm run compile && node test/test-regression-mock-gps-truth.js
 */
const assert = require('assert');
const harnessLib = require('./helpers/regression-harness');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: mock-gps regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const { MockGpsService } = require('../out/domain/mock-gps');
const {
  PanelMockGpsHandler
} = require('../out/controllers/flutter-panel-controller/handlers/panelMockGpsHandler');

const DEVICE = 'R58M0001';
const PROVIDERS = ['gps', 'fused', 'network'];

function serviceFor(device) {
  return new MockGpsService(async () => 'adb', async (executable, args) => device.exec(args));
}

function makeContext(serial) {
  const statuses = [];
  const errors = [];
  const successes = [];
  const messages = [];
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
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: (message) => successes.push(message),
    openFlutterPanel: async () => {},
    getActiveDeviceSerial: () => serial,
    getADBExecutable: async () => 'adb'
  };
  return { ctx, statuses, errors, successes, messages };
}

async function outcomeOf(fn) {
  try {
    return { resolved: true, value: await fn() };
  } catch (error) {
    return { resolved: false, error };
  }
}

function reportsOk(outcome) {
  if (!outcome.resolved) return false;
  const value = outcome.value;
  if (!value || typeof value !== 'object') return false;
  return value.ok !== false;
}

(async () => {
  console.log('🧪 Mock GPS truth: injection, reset, panel dispose');

  await harnessLib.check('a failing add-test-provider is not reported as an injected location', async () => {
    const device = createFakeAdbDevice();
    device.refuse = (command) =>
      command.startsWith('cmd location providers add-test-provider')
        ? "Error: java.lang.IllegalArgumentException: provider 'gps' already exists"
        : null;
    const service = serviceFor(device);
    try {
      const outcome = await outcomeOf(() => service.setLocation(DEVICE, 30.0444, 31.2357));
      const detail = [
        `providers-on-device=[${device.providers.join(',')}]`,
        `add-test-provider-commands=${device.commands().filter((command) => /add-test-provider/.test(command)).length}`,
        `returned=${outcome.resolved ? JSON.stringify(outcome.value) : `threw: ${outcome.error && outcome.error.message}`}`
      ].join('; ');
      assert.ok(
        !reportsOk(outcome),
        `setLocation returned ok:true although add-test-provider failed on the device (${detail})`
      );
    } finally {
      service.dispose();
    }
  });

  await harnessLib.check('a failing set-test-provider-location is not reported as an injected location', async () => {
    const device = createFakeAdbDevice();
    device.refuse = (command) =>
      command.startsWith('cmd location providers set-test-provider-location')
        ? 'Error: unknown command'
        : null;
    const service = serviceFor(device);
    try {
      const outcome = await outcomeOf(() => service.setLocation(DEVICE, 30.0444, 31.2357));
      const detail = [
        `providers-on-device=[${device.providers.join(',')}]`,
        `refused-commands=${device.commands().filter((command) => /set-test-provider-location/.test(command)).length}`,
        `returned=${outcome.resolved ? JSON.stringify(outcome.value) : `threw: ${outcome.error && outcome.error.message}`}`
      ].join('; ');
      assert.ok(
        !reportsOk(outcome),
        `setLocation returned ok:true although the location was never accepted by the device (${detail})`
      );
    } finally {
      service.dispose();
    }
  });

  await harnessLib.check('reset fails when no test provider was removed', async () => {
    const device = createFakeAdbDevice();
    device.refuse = (command) =>
      command.startsWith('cmd location providers remove-test-provider')
        ? "Error: unknown provider 'gps'"
        : null;
    const service = serviceFor(device);
    try {
      const outcome = await outcomeOf(() => service.resetLocation(DEVICE));
      assert.ok(
        !reportsOk(outcome),
        'resetLocation returned ok:true although nothing was removed from the device'
      );
    } finally {
      service.dispose();
    }
  });

  await harnessLib.check('a successful injection is still reported as applied', async () => {
    const device = createFakeAdbDevice();
    const service = serviceFor(device);
    try {
      const result = await service.setLocation(DEVICE, 30.0444, 31.2357);
      assert.strictEqual(result.ok, true, 'a working injection must still report ok');
      assert.deepStrictEqual(device.providers.slice().sort(), PROVIDERS.slice().sort());
    } finally {
      service.dispose();
    }
  });

  await harnessLib.check('reset clears the providers and reports success', async () => {
    const device = createFakeAdbDevice();
    const service = serviceFor(device);
    try {
      await service.setLocation(DEVICE, 30.0444, 31.2357);
      assert.deepStrictEqual(device.providers.slice().sort(), PROVIDERS.slice().sort(), 'fixture: providers must be registered');
      const result = await service.resetLocation(DEVICE);
      assert.strictEqual(result.ok, true, 'a reset that removed the providers must report success');
      assert.deepStrictEqual(device.providers, [], 'the providers were not removed');
    } finally {
      service.dispose();
    }
  });

  await harnessLib.check('disposing the panel takes the mock location back off the phone', async () => {
    const device = createFakeAdbDevice();
    const restore = installExecFileStub(device);
    const env = makeContext(DEVICE);
    const handler = new PanelMockGpsHandler(env.ctx);
    try {
      await handler.setLocation(30.0444, 31.2357);
      assert.deepStrictEqual(
        device.providers.slice().sort(),
        PROVIDERS.slice().sort(),
        'fixture: the injection must have registered the test providers first'
      );

      const disposed = handler.dispose();
      if (disposed && typeof disposed.then === 'function') await disposed;
      await new Promise((resolve) => setTimeout(resolve, 150));

      assert.deepStrictEqual(
        device.providers,
        [],
        `the test providers ${device.providers.join(', ')} are still on the phone after the panel closed`
      );
    } finally {
      if (handler.service && typeof handler.service.dispose === 'function') handler.service.dispose();
      handler.dispose();
      restore();
    }
  });

  harnessLib.finish('mock GPS truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
