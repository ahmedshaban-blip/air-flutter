'use strict';
/**
 * A stubbed Android device for the device-truth regression tests.
 *
 * It answers `adb` invocations the way a real phone does, including the two
 * details the defects under test depend on:
 *   - adb merges the device's error text into STDOUT, so a command that exits
 *     non-zero still carries output (that is why `if (errorMessage && !stdout)`
 *     never fires);
 *   - a write can exit 0 and still leave the setting unchanged.
 *
 * No real device, no real adb, no network. Everything is in-process.
 */
const cp = require('child_process');

function ok(stdout) {
  return { stdout: stdout || '', stderr: '' };
}

function fail(stdout, command) {
  return { stdout: stdout || '', stderr: '', errorMessage: `Command failed: adb ${command}` };
}

function createFakeAdbDevice(overrides) {
  const device = {
    serial: 'R58M0001',
    settings: {
      system: { font_scale: '1.0', accelerometer_rotation: '1', user_rotation: '0' },
      global: {
        http_proxy: 'null',
        private_dns_mode: 'off',
        private_dns_specifier: 'null',
        airplane_mode_on: '0'
      }
    },
    localeProp: '',
    localeCmd: 'en-US',
    densityOverride: null,
    physicalDensity: 420,
    nightMode: false,
    battery: { level: 100, status: 3, ac: 0, usb: 0, updatesStopped: false },
    wifi: true,
    data: true,
    airplane: false,
    deviceList: [{ serial: 'R58M0001', state: 'device' }],
    // A write exits 0 but the device value never changes (the silent no-op).
    ignoreWrites: false,
    // (command, device, entry) => 'device error text' | null
    refuse: null,
    providers: [],
    emu: { speed: 'full', delay: 'none' },
    log: []
  };
  Object.assign(device, overrides || {});
  device.exec = (argv) => exec(device, argv);
  device.commands = () => device.log.map((entry) => entry.command);
  device.commandsSince = (mark) => device.log.slice(mark).map((entry) => entry.command);
  return device;
}

function exec(device, argv) {
  const args = (argv || []).slice();
  const entry = { argv: args.join(' ') };
  device.log.push(entry);
  if (args[0] === '-s' && args.length > 1) {
    entry.serial = args[1];
    args.splice(0, 2);
  }
  entry.command = args.join(' ');

  if (typeof device.refuse === 'function') {
    // The predicate sees the device-side command: `shell` is adb's transport
    // word, not part of what runs on the phone. Keeping it here made every
    // startsWith('settings put ...') predicate miss and the write go through.
    const deviceCommand = args[0] === 'shell' ? args.slice(1).join(' ') : entry.command;
    const text = device.refuse(deviceCommand, device, entry);
    if (text) return fail(text, deviceCommand);
  }

  if (args[0] === 'devices') {
    const lines = ['List of devices attached'].concat(
      device.deviceList.map((item) => `${item.serial}\t${item.state}`)
    );
    return ok(`${lines.join('\n')}\n`);
  }

  if (args[0] === 'emu') {
    if (args[1] === 'network' && args[2] === 'speed') device.emu.speed = args[3];
    if (args[1] === 'network' && args[2] === 'delay') device.emu.delay = args[3];
    return ok('OK');
  }

  if (args[0] !== 'shell') return ok('');

  const shell = args.slice(1);
  const [cmd, ...rest] = shell;

  if (cmd === 'settings') return shellSettings(device, rest);
  if (cmd === 'getprop') return shellGetprop(device, rest);
  if (cmd === 'wm') return shellWm(device, rest);
  if (cmd === 'dumpsys') return shellDumpsys(device, rest);
  if (cmd === 'svc') {
    if (rest[0] === 'wifi') device.wifi = rest[1] === 'enable';
    if (rest[0] === 'data') device.data = rest[1] === 'enable';
    return ok('');
  }
  if (cmd === 'cmd') return shellCmd(device, rest);
  if (cmd === 'am') return ok('Broadcasting: Intent { }\nBroadcast completed: result=0');
  if (cmd === 'appops') return ok('');
  if (cmd === 'ip') return ok('2: wlan0: <BROADCAST,MULTICAST,UP> mtu 1500\n    inet 192.168.1.20/24 brd 192.168.1.255 scope global wlan0');
  if (cmd === 'setprop') {
    if (rest[0] === 'persist.sys.locale' && !device.ignoreWrites) {
      device.localeProp = rest[1];
      device.localeCmd = rest[1];
    }
    return ok('');
  }
  return ok('');
}

function shellSettings(device, rest) {
  const [op, ns, key, ...values] = rest;
  const store = device.settings[ns] || (device.settings[ns] = {});
  if (op === 'get') return ok(store[key] === undefined ? 'null' : String(store[key]));
  if (op === 'put') {
    if (!device.ignoreWrites) store[key] = values.join(' ');
    return ok('');
  }
  if (op === 'delete') {
    if (!device.ignoreWrites) delete store[key];
    return ok('');
  }
  return ok('');
}

function shellGetprop(device, rest) {
  if (rest[0] === 'persist.sys.locale') return ok(device.localeProp);
  if (rest.length > 0) return ok('');
  return ok(
    [
      '[ro.product.model]: [Pixel 7]',
      '[ro.product.manufacturer]: [Google]',
      '[ro.product.vendor.model]: [Pixel 7]',
      '[ro.build.version.release]: [14]',
      '[ro.build.version.sdk]: [34]',
      '[wifi.interface]: [wlan0]'
    ].join('\n')
  );
}

function shellWm(device, rest) {
  if (rest[0] !== 'density') return ok('');
  if (rest.length === 1) {
    const lines = [`Physical density: ${device.physicalDensity}`];
    if (device.densityOverride !== null) lines.push(`Override density: ${device.densityOverride}`);
    return ok(lines.join('\n'));
  }
  if (rest[1] === 'reset') {
    if (!device.ignoreWrites) device.densityOverride = null;
    return ok('');
  }
  if (!device.ignoreWrites) device.densityOverride = Number(rest[1]);
  return ok('');
}

function shellDumpsys(device, rest) {
  if (rest[0] === 'battery') return shellBattery(device, rest.slice(1));
  if (rest[0] === 'connectivity') {
    return ok('NetworkAgentInfo{ ni{ WIFI CONNECTED}  lp{}}');
  }
  if (rest[0] === 'power') return ok('Display Power: state=ON');
  if (rest[0] === 'wifi') return ok('mWifiInfo SSID: "HomeWifi", BSSID: 00:11:22:33:44:55');
  return ok('');
}

function shellBattery(device, rest) {
  const battery = device.battery;
  if (rest.length === 0) {
    const lines = ['Current Battery Service state:'];
    if (battery.updatesStopped) lines.push("  (UPDATES STOPPED -- use 'reset' to restart)");
    lines.push(`  AC powered: ${battery.ac ? 'true' : 'false'}`);
    lines.push(`  USB powered: ${battery.usb ? 'true' : 'false'}`);
    lines.push(`  status: ${battery.status}`);
    lines.push(`  level: ${battery.level}`);
    return ok(lines.join('\n'));
  }
  if (rest[0] === 'reset') {
    if (!device.ignoreWrites) {
      battery.updatesStopped = false;
      battery.status = 3;
      battery.ac = 0;
      battery.usb = 0;
    }
    return ok('');
  }
  if (rest[0] === 'set') {
    const key = rest[1];
    const value = rest[2];
    if (!device.ignoreWrites) {
      if (key === 'level') battery.level = Number(value);
      if (key === 'status') battery.status = Number(value);
      if (key === 'ac') battery.ac = Number(value);
      if (key === 'usb') battery.usb = Number(value);
      battery.updatesStopped = true;
    }
    return ok('');
  }
  return ok('');
}

function shellCmd(device, rest) {
  if (rest[0] === 'locale') {
    if (rest[1] === 'get') return ok(device.localeCmd);
    if (rest[1] === 'set') {
      if (!device.ignoreWrites) {
        device.localeCmd = rest[2];
        device.localeProp = rest[2];
      }
      return ok('');
    }
    return ok('');
  }
  if (rest[0] === 'uimode' && rest[1] === 'night') {
    if (rest[2] === 'yes') {
      if (!device.ignoreWrites) device.nightMode = true;
      return ok('');
    }
    if (rest[2] === 'no') {
      if (!device.ignoreWrites) device.nightMode = false;
      return ok('');
    }
    return ok(device.nightMode ? 'yes' : 'no');
  }
  if (rest[0] === 'connectivity' && rest[1] === 'airplane-mode') {
    device.airplane = rest[2] === 'enable';
    device.settings.global.airplane_mode_on = device.airplane ? '1' : '0';
    return ok('');
  }
  if (rest[0] === 'location') {
    if (rest[1] === 'providers') {
      const action = rest[2];
      const provider = rest[3];
      if (action === 'add-test-provider') {
        if (!device.providers.includes(provider)) device.providers.push(provider);
        return ok('');
      }
      if (action === 'remove-test-provider') {
        const index = device.providers.indexOf(provider);
        if (index === -1) {
          // Real adb: the console rejects a provider it does not have.
          return fail(`Error: unknown provider '${provider}'`, rest.join(' '));
        }
        device.providers.splice(index, 1);
        return ok('');
      }
      return ok('');
    }
    return ok('');
  }
  return ok('');
}

/**
 * Replace child_process.execFile for the duration of `fn`.
 * Everything that shells out to adb now talks to the fake device instead.
 */
function installExecFileStub(device) {
  const real = cp.execFile;
  cp.execFile = function execFileStub(file, args, options, callback) {
    let cb = callback;
    if (typeof options === 'function') {
      cb = options;
      options = undefined;
    }
    const result = device.exec(args || []);
    process.nextTick(() => {
      if (result.errorMessage) {
        const error = new Error(result.errorMessage);
        error.code = 1;
        cb(error, result.stdout, result.stderr);
      } else {
        cb(null, result.stdout, result.stderr);
      }
    });
    return { on() {}, kill() {}, unref() {} };
  };
  return () => {
    cp.execFile = real;
  };
}

module.exports = { createFakeAdbDevice, installExecFileStub };
