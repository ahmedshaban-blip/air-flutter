/**
 * Mock GPS used to discard every adb result and return ok:true, and closing the
 * panel only stopped the timers, so the test providers stayed registered and
 * the phone kept reporting the fake position. These tests fail the device on
 * purpose and require the service to say so.
 */
const assert = require('assert');
const { MockGpsService } = require('../out/domain/mock-gps');

const SERIAL = 'R58M12345';

function makeDevice(options = {}) {
  const device = {
    providers: new Set(options.providers || []),
    calls: [],
    failOn: options.failOn || null,
    broadcasts: [],
    failEmu: Boolean(options.failEmu)
  };

  device.runner = async (_exe, args) => {
    const ok = (stdout = '') => ({ stdout, stderr: '', exitCode: 0 });
    const failed = detail => ({ stdout: detail, stderr: '', errorMessage: 'Command failed', exitCode: 255 });

    if (args[2] === 'emu') {
      device.calls.push(args.slice(2).join(' '));
      return device.failEmu ? failed('ERROR: could not connect to emulator console') : ok('OK');
    }

    const command = args.slice(3).join(' ');
    device.calls.push(command);

    if (device.failOn && command.includes(device.failOn)) {
      return failed(`Error: ${device.failOn} was refused by the device`);
    }

    const add = command.match(/providers add-test-provider (\S+)/);
    if (add) {
      if (device.providers.has(add[1])) {
        return failed(`java.lang.IllegalArgumentException: Provider "${add[1]}" already exists`);
      }
      device.providers.add(add[1]);
      return ok();
    }

    const remove = command.match(/providers remove-test-provider (\S+)/);
    if (remove) {
      if (!device.providers.has(remove[1])) {
        return failed(`java.lang.IllegalArgumentException: Provider "${remove[1]}" not found`);
      }
      device.providers.delete(remove[1]);
      return ok();
    }

    if (command.startsWith('am broadcast')) {
      device.broadcasts.push(command);
      return ok('Broadcasting: Intent');
    }

    return ok();
  };

  return device;
}

function serviceFor(device) {
  return new MockGpsService(async () => 'adb', device.runner);
}

(async () => {
  console.log('🧪 Testing MockGpsService failure reporting...');

  // 1. A refused provider registration is a failure, with the device's words.
  {
    const device = makeDevice({ failOn: 'add-test-provider gps' });
    await assert.rejects(
      () => serviceFor(device).setLocation(SERIAL, 30.0444, 31.2357),
      /Registering the gps test provider failed: .*refused by the device/
    );
    assert.ok(!device.broadcasts.length, 'a failed injection must not broadcast');
  }

  // 2. A refused coordinate write is a failure too.
  {
    const device = makeDevice({ failOn: 'set-test-provider-location fused' });
    await assert.rejects(
      () => serviceFor(device).setLocation(SERIAL, 30.0444, 31.2357),
      /Injecting the fused location failed/
    );
  }

  // 3. A provider that is already registered is not a failure.
  {
    const device = makeDevice({ providers: ['gps', 'fused', 'network'] });
    const service = serviceFor(device);
    const result = await service.setLocation(SERIAL, 30.0444, 31.2357);
    assert.strictEqual(result.ok, true);
    assert.ok(device.broadcasts.some(call => call.includes('com.airflutter.MOCK_LOCATION')));
    assert.ok(!device.broadcasts.some(call => call.includes('MOCK_LOCATION_RESET')));
    // The leftover provider was replaced, not treated as a failure.
    assert.strictEqual(device.providers.size, 3);
    await service.dispose();
  }

  // 4. Resetting a device where nothing was active is not a reset.
  {
    const device = makeDevice();
    const result = await serviceFor(device).resetLocation(SERIAL);
    assert.strictEqual(result.ok, false);
    assert.match(result.message, /nothing to reset/);
    assert.ok(!device.broadcasts.length, 'nothing was active, so nothing is announced');
  }

  // 5. A real reset removes the providers and says how many it removed.
  {
    const device = makeDevice({ providers: ['gps', 'fused', 'network'] });
    const result = await serviceFor(device).resetLocation(SERIAL);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(device.providers.size, 0);
    assert.match(result.message, /removed 3 test providers/);
    assert.ok(device.broadcasts.some(call => call.includes('MOCK_LOCATION_RESET')));
  }

  // 6. Closing the panel hands the real GPS back.
  {
    const device = makeDevice();
    const service = serviceFor(device);
    await service.setLocation(SERIAL, 25.2048, 55.2708);
    assert.strictEqual(device.providers.size, 3);
    await service.dispose();
    assert.strictEqual(device.providers.size, 0, 'test providers must not outlive the panel');
    assert.ok(device.broadcasts.some(call => call.includes('MOCK_LOCATION_RESET')));
  }

  // 7. An emulator that refuses the fix is reported, not swallowed.
  {
    const device = makeDevice({ failEmu: true });
    await assert.rejects(
      () => serviceFor(device).setLocation('emulator-5554', 30.0444, 31.2357),
      /Emulator geo fix failed: .*could not connect/
    );
    await assert.rejects(
      () => serviceFor(device).resetLocation('emulator-5554'),
      /Emulator geo fix reset failed/
    );
  }

  // 8. Coordinates are still validated before anything is sent.
  {
    const device = makeDevice();
    await assert.rejects(() => serviceFor(device).setLocation(SERIAL, NaN, 31.2), /Latitude must be between/);
    assert.strictEqual(device.calls.length, 0);
  }

  console.log('✅ MockGpsService failure tests passed!');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
