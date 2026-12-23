'use strict';
/**
 * Regression: the Device Environment sandbox must never report a state the
 * device is not in, and must never write a value the webview sent as NaN.
 *
 * Defects (todo Package 3a, head 24c5821):
 *  - every setter returns true unconditionally: `runAdb` only throws when
 *    `errorMessage && !stdout`, and adb merges the device's error text into
 *    stdout, so a rejected `settings put` reads as success;
 *  - no setter re-reads the value it wrote, so a silent no-op reads as success;
 *  - PanelDeviceEnvironmentHandler passes Number(message.x) straight through,
 *    so a NaN or out-of-range value becomes `settings put system font_scale NaN`;
 *  - `getState` reports the physical density when there is no override, misses
 *    the `(UPDATES STOPPED ...)` marker that means the battery is simulated,
 *    and ignores `cmd locale get` when persist.sys.locale is empty;
 *  - DeviceToolsService maps battery status 4 (NOT_CHARGING) to 'charging'.
 *
 * Run: npm run compile && node test/test-regression-device-environment-truth.js
 */
const assert = require('assert');
const harnessLib = require('./helpers/regression-harness');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: device-environment regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const { DeviceEnvironmentService } = require('../out/domain/device-environment');
const { DeviceToolsService } = require('../out/domain/device-tools');
const {
  PanelDeviceEnvironmentHandler
} = require('../out/controllers/flutter-panel-controller/handlers/panelDeviceEnvironmentHandler');

const DEVICE = 'R58M0001';
const SECURITY_ERROR =
  "Exception occurred while executing 'put':\njava.lang.SecurityException: Permission denial";

function runnerFor(device) {
  return async (executable, args) => device.exec(args);
}

function serviceFor(device) {
  return new DeviceEnvironmentService(async () => 'adb', runnerFor(device));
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

/** True when the call told the caller the device now has the new value. */
function reportsSuccess(outcome) {
  if (!outcome.resolved) return false;
  const value = outcome.value;
  if (value === false || value === null || value === undefined) return false;
  if (typeof value === 'object') return value.ok !== false;
  return true;
}

function failureSurfaced(env) {
  return env.errors.length > 0 || env.statuses.some((entry) => entry.type === 'error');
}

/** Statuses that claim the device now holds the new value (a progress note is not a claim). */
function appliedClaims(env) {
  const claims = [];
  for (const entry of env.statuses) {
    if (entry.type === 'error' || entry.type === 'warning') continue;
    if (/set to|updated|applied/i.test(entry.message)) claims.push(`status(${entry.type}): ${entry.message}`);
  }
  for (const message of env.successes) {
    if (/set to|updated|applied/i.test(message)) claims.push(`success: ${message}`);
  }
  return claims;
}

function successSurfaced(env) {
  return env.statuses.some((entry) => entry.type === 'success' || entry.type === 'info');
}

/** Everything the next reader needs to tell a harness no-op from a real defect. */
function envDiagnostics(env, device) {
  return [
    `device font_scale=${device.settings.system.font_scale}`,
    `refused-command-logged=${device.commands().some((command) => /settings put system font_scale/.test(command))}`,
    `errors=[${env.errors.join(' | ')}]`,
    `statuses=[${env.statuses.map((entry) => `${entry.type}:${entry.message}`).join(' | ')}]`
  ].join('; ');
}

const SETTERS = [
  { name: 'font scale', put: 'settings put system font_scale', call: (svc) => svc.setFontScale(DEVICE, 2) },
  { name: 'battery level', put: 'dumpsys battery set', call: (svc) => svc.setBatteryLevel(DEVICE, 42) },
  { name: 'locale', put: 'cmd locale set', call: (svc) => svc.setLocale(DEVICE, 'ar-EG') },
  { name: 'density', put: 'wm density', call: (svc) => svc.setDensity(DEVICE, 480) },
  { name: 'rotation', put: 'settings put system', call: (svc) => svc.setRotation(DEVICE, 1) }
];

(async () => {
  console.log('🧪 Device Environment truth: setters, re-reads, validation, parsers');

  // --- 1. A write that fails, with the device's error text in stdout --------
  for (const setter of SETTERS) {
    await harnessLib.check(`a rejected ${setter.name} write is not reported as applied`, async () => {
      const device = createFakeAdbDevice();
      device.refuse = (command) => (command.startsWith(setter.put) ? SECURITY_ERROR : null);
      const outcome = await outcomeOf(() => setter.call(serviceFor(device)));
      assert.ok(
        !reportsSuccess(outcome),
        `${setter.name}: the setter reported success although adb exited non-zero ` +
          `(stdout carried "${SECURITY_ERROR.split('\n')[0]}")`
      );
    });
  }

  await harnessLib.check('the panel shows a failure instead of a success status when a write is rejected', async () => {
    const device = createFakeAdbDevice();
    device.refuse = (command) => (command.startsWith('settings put system font_scale') ? SECURITY_ERROR : null);
    const restore = installExecFileStub(device);
    try {
      const env = makeContext(DEVICE);
      const handler = new PanelDeviceEnvironmentHandler(env.ctx);
      await handler.setFontScale(2);
      const claims = appliedClaims(env);
      assert.deepStrictEqual(
        claims,
        [],
        `the panel told the user the font scale was applied while the device refused it (${envDiagnostics(env, device)})`
      );
      assert.ok(
        failureSurfaced(env),
        `the panel showed nothing when the device refused the font scale (${envDiagnostics(env, device)})`
      );
    } finally {
      restore();
    }
  });

  // --- 2. A write must be confirmed by a re-read ---------------------------
  for (const setter of SETTERS) {
    await harnessLib.check(`${setter.name}: a re-read that shows the old value is a failure`, async () => {
      const device = createFakeAdbDevice();
      device.ignoreWrites = true;
      const outcome = await outcomeOf(() => setter.call(serviceFor(device)));
      assert.ok(
        !reportsSuccess(outcome),
        `${setter.name}: reported success although the device still holds the old value`
      );
    });

    await harnessLib.check(`${setter.name}: a re-read that shows the new value is a success`, async () => {
      const device = createFakeAdbDevice();
      const outcome = await outcomeOf(() => setter.call(serviceFor(device)));
      assert.ok(
        reportsSuccess(outcome),
        `${setter.name}: reported failure although the device accepted and shows the new value`
      );
    });
  }

  // --- 3. NaN and out-of-range values never reach the device --------------
  const INVALID = [
    { name: 'font scale NaN', call: (h) => h.setFontScale(NaN), writes: /settings put system font_scale/ },
    { name: 'font scale 0.4 (below 0.5)', call: (h) => h.setFontScale(0.4), writes: /settings put system font_scale/ },
    { name: 'font scale 3.5 (above 3.0)', call: (h) => h.setFontScale(3.5), writes: /settings put system font_scale/ },
    { name: 'battery NaN', call: (h) => h.setBatteryLevel(NaN), writes: /dumpsys battery set/ },
    { name: 'battery 0 (below 1)', call: (h) => h.setBatteryLevel(0), writes: /dumpsys battery set/ },
    { name: 'battery 101 (above 100)', call: (h) => h.setBatteryLevel(101), writes: /dumpsys battery set/ },
    { name: 'density NaN', call: (h) => h.setDensity(NaN), writes: /wm density/ },
    { name: 'density 99 (below 100)', call: (h) => h.setDensity(99), writes: /wm density/ },
    { name: 'density 801 (above 800)', call: (h) => h.setDensity(801), writes: /wm density/ },
    { name: 'rotation NaN', call: (h) => h.setRotation(NaN), writes: /settings put system/ },
    { name: 'rotation 7 (outside 0-3)', call: (h) => h.setRotation(7), writes: /settings put system/ },
    { name: 'rotation -1 (outside 0-3)', call: (h) => h.setRotation(-1), writes: /settings put system/ }
  ];

  for (const item of INVALID) {
    await harnessLib.check(`the panel rejects ${item.name} before it reaches adb`, async () => {
      const device = createFakeAdbDevice();
      const restore = installExecFileStub(device);
      try {
        const env = makeContext(DEVICE);
        const handler = new PanelDeviceEnvironmentHandler(env.ctx);
        await item.call(handler);
        const writes = device.commands().filter((command) => item.writes.test(command));
        assert.deepStrictEqual(
          writes,
          [],
          `the panel wrote to the device for ${item.name}: ${writes.join(' | ')}`
        );
        assert.ok(failureSurfaced(env), `the panel accepted ${item.name} without telling the user`);
        assert.ok(!successSurfaced(env), `the panel reported success for ${item.name}`);
      } finally {
        restore();
      }
    });
  }

  const VALID = [
    { name: 'font scale 0.5', call: (h) => h.setFontScale(0.5), expect: (d) => d.settings.system.font_scale === '0.50' },
    { name: 'font scale 3.0', call: (h) => h.setFontScale(3), expect: (d) => d.settings.system.font_scale === '3.00' },
    { name: 'battery 1', call: (h) => h.setBatteryLevel(1), expect: (d) => d.battery.level === 1 },
    { name: 'battery 100', call: (h) => h.setBatteryLevel(100), expect: (d) => d.battery.level === 100 },
    { name: 'density 100', call: (h) => h.setDensity(100), expect: (d) => d.densityOverride === 100 },
    { name: 'density 800', call: (h) => h.setDensity(800), expect: (d) => d.densityOverride === 800 },
    { name: 'rotation auto', call: (h) => h.setRotation('auto'), expect: (d) => d.settings.system.accelerometer_rotation === '1' },
    { name: 'rotation 3', call: (h) => h.setRotation(3), expect: (d) => d.settings.system.user_rotation === '3' }
  ];

  for (const item of VALID) {
    await harnessLib.check(`the panel still applies ${item.name}`, async () => {
      const device = createFakeAdbDevice();
      const restore = installExecFileStub(device);
      try {
        const env = makeContext(DEVICE);
        const handler = new PanelDeviceEnvironmentHandler(env.ctx);
        await item.call(handler);
        assert.ok(item.expect(device), `the device did not receive ${item.name}`);
        assert.ok(successSurfaced(env), `the panel did not report ${item.name} as applied`);
      } finally {
        restore();
      }
    });
  }

  // --- 4. Parsers ---------------------------------------------------------
  await harnessLib.check('a device with no density override reports default, not the physical density', async () => {
    const device = createFakeAdbDevice();
    const state = await serviceFor(device).getState(DEVICE);
    assert.strictEqual(
      state.density,
      null,
      `density read ${state.density} (the physical panel) when the device has no override`
    );
  });

  await harnessLib.check('an explicit density override is reported, not the physical density', async () => {
    const device = createFakeAdbDevice({ densityOverride: 480 });
    const state = await serviceFor(device).getState(DEVICE);
    assert.strictEqual(state.density, 480, 'the override density was not read back');
  });

  await harnessLib.check("a battery dump marked (UPDATES STOPPED) reads as simulated", async () => {
    const device = createFakeAdbDevice();
    device.battery.updatesStopped = true;
    device.battery.level = 42;
    const state = await serviceFor(device).getState(DEVICE);
    assert.strictEqual(
      state.isBatteryOverridden,
      true,
      'the battery is simulated but the panel reads it as the real hardware level'
    );
    assert.strictEqual(state.batteryLevel, 42);
  });

  await harnessLib.check('a battery dump with no override marker reads as real', async () => {
    const device = createFakeAdbDevice();
    const state = await serviceFor(device).getState(DEVICE);
    assert.strictEqual(state.isBatteryOverridden, false);
  });

  await harnessLib.check('battery status 4 (NOT_CHARGING) is not reported as charging', async () => {
    const device = createFakeAdbDevice();
    device.battery.status = 4;
    const restore = installExecFileStub(device);
    try {
      const service = new DeviceToolsService({ get: () => '/usr/bin/adb' }, {});
      const info = await service.getDeviceInfo(DEVICE);
      assert.notStrictEqual(
        info.batteryStatus,
        'charging',
        'BatteryManager status 4 means NOT_CHARGING; the sidebar shows the phone as charging'
      );
    } finally {
      restore();
    }
  });

  await harnessLib.check('battery status 2 is still reported as charging', async () => {
    const device = createFakeAdbDevice();
    device.battery.status = 2;
    const restore = installExecFileStub(device);
    try {
      const service = new DeviceToolsService({ get: () => '/usr/bin/adb' }, {});
      const info = await service.getDeviceInfo(DEVICE);
      assert.strictEqual(info.batteryStatus, 'charging');
    } finally {
      restore();
    }
  });

  await harnessLib.check('a locale from cmd locale get wins over an empty persist.sys.locale', async () => {
    const device = createFakeAdbDevice({ localeProp: '', localeCmd: 'ar-EG' });
    const state = await serviceFor(device).getState(DEVICE);
    assert.ok(
      state.locale.toLowerCase().startsWith('ar'),
      `locale read as "${state.locale}" while the device reports ar-EG`
    );
  });

  harnessLib.finish('device-environment truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
