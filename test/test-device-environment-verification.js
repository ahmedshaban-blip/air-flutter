/**
 * Every Device Environment setter must prove the device changed.
 *
 * The old guard (`errorMessage && !stdout`) never fired because adb merges the
 * device's stderr into stdout, so a failed `settings put` was reported as
 * applied. These tests drive a fake device whose commands can fail with output,
 * or succeed while ignoring the write.
 */
const assert = require('assert');
const { DeviceEnvironmentService } = require('../out/domain/device-environment');

const SERIAL = 'device-1';

function makeDevice(overrides = {}) {
  const device = {
    fontScale: '1.0',
    night: 'no',
    level: 100,
    status: 3,
    overridden: false,
    locale: 'en-US',
    density: null,
    accel: '1',
    userRotation: '0',
    failWrites: false,
    ignoreWrites: false,
    ignoreStatusWrites: false,
    ignorePropertyWrites: false,
    noLocaleService: false,
    calls: [],
    ...overrides
  };

  device.runner = async (_executable, args) => {
    const command = args.slice(3).join(' ');
    device.calls.push(command);
    const ok = (stdout = '') => ({ stdout, stderr: '', exitCode: 0 });
    const failed = detail => ({
      // adb writes the device's error into stdout, not stderr.
      stdout: detail,
      stderr: '',
      errorMessage: `Command failed: adb shell ${command}`,
      exitCode: 255
    });

    if (device.failWrites && /^(settings put|cmd uimode night (yes|no)$|wm density|dumpsys battery set|setprop|cmd locale set)/.test(command)) {
      return failed(`Exception occurred while executing: java.lang.IllegalArgumentException: ${command}`);
    }

    if (command === 'settings get system font_scale') return ok(device.fontScale);
    if (command.startsWith('settings put system font_scale ')) {
      if (!device.ignoreWrites) device.fontScale = command.split(' ').pop();
      return ok();
    }
    if (command === 'cmd uimode night') return ok(`Night mode: ${device.night}`);
    if (command === 'cmd uimode night yes' || command === 'cmd uimode night no') {
      if (!device.ignoreWrites) device.night = command.endsWith('yes') ? 'yes' : 'no';
      return ok(`Night mode: ${device.night}`);
    }
    if (command.startsWith('dumpsys battery set level ')) {
      if (!device.ignoreWrites) device.level = Number(command.split(' ').pop());
      device.overridden = true;
      return ok();
    }
    if (command.startsWith('dumpsys battery set status ')) {
      if (!device.ignoreWrites && !device.ignoreStatusWrites) device.status = Number(command.split(' ').pop());
      return ok();
    }
    if (command.startsWith('dumpsys battery set ac ') || command.startsWith('dumpsys battery set usb ')) {
      return ok();
    }
    if (command === 'dumpsys battery reset') {
      device.overridden = false;
      device.level = 87;
      device.status = 3;
      return ok();
    }
    if (command === 'dumpsys battery') {
      return ok([
        'Current Battery Service state:',
        '  AC powered: false',
        `  status: ${device.status}`,
        `  level: ${device.level}`,
        '  scale: 100',
        ...(device.overridden ? ["  UPDATES STOPPED -- use 'reset' to restart"] : [])
      ].join('\n'));
    }
    if (command === 'wm density') {
      return ok([
        'Physical density: 440',
        ...(device.density === null ? [] : [`Override density: ${device.density}`])
      ].join('\n'));
    }
    if (command === 'wm density reset') {
      if (!device.ignoreWrites) device.density = null;
      return ok();
    }
    if (command.startsWith('wm density ')) {
      if (!device.ignoreWrites) device.density = Number(command.split(' ').pop());
      return ok();
    }
    if (command === 'settings get system accelerometer_rotation') return ok(device.accel);
    if (command === 'settings get system user_rotation') return ok(device.userRotation);
    if (command.startsWith('settings put system accelerometer_rotation ')) {
      if (!device.ignoreWrites) device.accel = command.split(' ').pop();
      return ok();
    }
    if (command.startsWith('settings put system user_rotation ')) {
      if (!device.ignoreWrites) device.userRotation = command.split(' ').pop();
      return ok();
    }
    if (command === 'cmd locale get') return ok(device.locale);
    if (command.startsWith('cmd locale set ')) {
      if (device.noLocaleService) return failed("Unknown command: 'set'");
      if (!device.ignoreWrites) device.locale = command.split(' ').pop();
      return ok();
    }
    if (command === 'am get-config') return ok(`config: ${device.locale.replace('-', '-r')}-ldltr-sw411dp`);
    if (command.startsWith('setprop persist.sys.locale ')) {
      if (!device.ignorePropertyWrites) device.property = command.split(' ').pop();
      return ok();
    }
    if (command === 'getprop persist.sys.locale') return ok(device.property || '');
    return failed(`unexpected command: ${command}`);
  };

  return device;
}

function serviceFor(device) {
  return new DeviceEnvironmentService(async () => 'adb', device.runner);
}

(async () => {
  console.log('🧪 Testing DeviceEnvironmentService verification...');

  // 1. A failed command with stdout text is a failure, not a success.
  {
    const device = makeDevice({ failWrites: true });
    const service = serviceFor(device);
    await assert.rejects(
      () => service.setFontScale(SERIAL, 1.3),
      /IllegalArgumentException: settings put system font_scale 1\.30/,
      'a non-zero exit must surface the device message even though stdout is non-empty'
    );
    assert.strictEqual(device.fontScale, '1.0');
  }

  // 2. A command that exits 0 but changes nothing is a failure too.
  {
    const device = makeDevice({ ignoreWrites: true });
    const service = serviceFor(device);
    await assert.rejects(() => service.setFontScale(SERIAL, 1.3), /did not take the font scale/);
    await assert.rejects(() => service.setDensity(SERIAL, 480), /did not take the density/);
    await assert.rejects(() => service.setBatteryLevel(SERIAL, 12), /did not take the battery level/);
    await assert.rejects(() => service.setDarkMode(SERIAL, true), /did not take night mode/);
    await assert.rejects(() => service.setRotation(SERIAL, 1), /did not take the rotation/);
    await assert.rejects(() => service.setLocale(SERIAL, 'ar-EG'), /still reports "en-US"/);
  }

  // 3. Success is the re-read value, not the requested one.
  {
    const device = makeDevice();
    const service = serviceFor(device);
    assert.deepStrictEqual(await service.setFontScale(SERIAL, 1.3), { fontScale: 1.3 });
    assert.deepStrictEqual(await service.setDarkMode(SERIAL, true), { isDarkMode: true });
    assert.deepStrictEqual(await service.setBatteryLevel(SERIAL, 12), { level: 12, charging: false });
    assert.deepStrictEqual(await service.setDensity(SERIAL, 480), { density: 480 });
    assert.deepStrictEqual(await service.setDensity(SERIAL, 'reset'), { density: null });
    assert.deepStrictEqual(await service.setRotation(SERIAL, 1), { rotation: 1 });
    assert.deepStrictEqual(await service.setRotation(SERIAL, 'auto'), { rotation: 'auto' });
    assert.deepStrictEqual(await service.setLocale(SERIAL, 'ar-EG'), {
      locale: 'ar-EG',
      requiresRestart: true
    });
    assert.deepStrictEqual(await service.resetBattery(SERIAL), { level: 87 });
    // Every write is followed by the read that proves it.
    assert.ok(device.calls.includes('settings get system font_scale'));
    assert.ok(device.calls.includes('wm density'));
    assert.ok(device.calls.includes('dumpsys battery'));
    assert.ok(device.calls.includes('cmd locale get'));
  }

  // 4. Charging cannot be faked: the status must come back from dumpsys.
  {
    const device = makeDevice({ ignoreStatusWrites: true });
    const service = serviceFor(device);
    await assert.rejects(
      () => service.setBatteryLevel(SERIAL, 50, true),
      /did not take the power state/,
      'asked for charging while the device reports status 3'
    );
    const chargingDevice = makeDevice({ status: 2 });
    const chargingService = serviceFor(chargingDevice);
    assert.deepStrictEqual(await chargingService.setBatteryLevel(SERIAL, 50, true), {
      level: 50,
      charging: true
    });
  }

  // 5. A reset that leaves the override in place is reported as a failure.
  {
    const device = makeDevice({ level: 5, overridden: true, status: 3 });
    const stuck = makeDevice({ level: 5, overridden: true, status: 3 });
    stuck.runner = async (_exe, args) => {
      const command = args.slice(3).join(' ');
      if (command === 'dumpsys battery reset') {
        return { stdout: '', stderr: '', exitCode: 0 };
      }
      return {
        stdout: '  status: 3\n  level: 5\n  UPDATES STOPPED -- use \'reset\' to restart',
        stderr: '',
        exitCode: 0
      };
    };
    await assert.rejects(() => serviceFor(stuck).resetBattery(SERIAL), /still reports simulated battery/);
    assert.deepStrictEqual(await serviceFor(device).resetBattery(SERIAL), { level: 87 });
  }

  // 6. A locale the device refuses is reported with the device's own message,
  //    and nothing pretends a property write took effect.
  {
    const device = makeDevice({ noLocaleService: true });
    const service = serviceFor(device);
    await assert.rejects(
      () => service.setLocale(SERIAL, 'ar-EG'),
      /cmd locale set ar-EG" failed: Unknown command: 'set'/
    );
    assert.ok(
      !device.calls.some(call => call.startsWith('setprop persist.sys.locale')),
      'the locale must not be faked through a property the system does not read'
    );
  }

  console.log('✅ DeviceEnvironmentService verification tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
