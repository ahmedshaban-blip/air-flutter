/**
 * The pairing domain: `adb pair <host>:<port> <code>`, then the connect port
 * hunt, then a real getprop before anything is called a success.
 *
 * Everything here runs against a stand-in adb script, so no phone, no network
 * and no real adb binary are needed. What is pinned:
 *  1. the exact argv `adb pair` receives, including an address pasted whole,
 *  2. the six-digit validation and its message,
 *  3. a failed pair carries adb's own last line,
 *  4. the connect port comes from mDNS, with 5555 as the fallback,
 *  5. a device only counts as usable after getprop answers.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const { AndroidDeviceManager } = require(path.join(
  repoRoot,
  'out/domain/android-device-manager'
));
const { DeviceParser } = require(path.join(
  repoRoot,
  'out/domain/android-device-manager/deviceParser'
));

const ADB_SCRIPT = `#!/bin/sh
DIR="$FAKE_ADB_DIR"
printf '%s\\n' "$*" >> "$DIR/calls.log"
case "$1" in
  version) echo "Android Debug Bridge version 1.0.41"; exit 0 ;;
  pair)
    if [ -f "$DIR/pair-exit.txt" ]; then
      cat "$DIR/pair-out.txt" 2>/dev/null
      exit "$(cat "$DIR/pair-exit.txt")"
    fi
    cat "$DIR/pair-out.txt" 2>/dev/null
    exit 0 ;;
  mdns) cat "$DIR/mdns.txt" 2>/dev/null; exit 0 ;;
  connect) cat "$DIR/connect-out.txt" 2>/dev/null; exit 0 ;;
  devices) cat "$DIR/devices.txt" 2>/dev/null; exit 0 ;;
esac
if [ "$1" = "-s" ] && [ "$4" = "getprop" ]; then
  cat "$DIR/model.txt" 2>/dev/null
  exit 0
fi
if [ "$1" = "-s" ]; then exit 0; fi
exit 0
`;

const tmpRoots = [];

function makeFakeAdb(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-pair-'));
  tmpRoots.push(dir);
  const binDir = path.join(dir, 'platform-tools');
  fs.mkdirSync(binDir, { recursive: true });
  const adbPath = path.join(binDir, 'adb');
  fs.writeFileSync(adbPath, ADB_SCRIPT, { mode: 0o755 });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  process.env.FAKE_ADB_DIR = dir;
  const storage = {
    get(key, fallback) {
      return key === 'user_adb_path' ? binDir : fallback;
    }
  };
  return { manager: new AndroidDeviceManager(storage), dir };
}

function calls(dir) {
  const log = path.join(dir, 'calls.log');
  return fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)
    : [];
}

(async () => {
  console.log('🧪 Testing cable-free pairing domain...');

  // --- 1. the exact argv, with the address pasted whole --------------------
  {
    const { manager, dir } = makeFakeAdb({
      'pair-out.txt': 'Successfully paired to 192.168.1.20:37123 [guid=adb-R58M]',
      'mdns.txt':
        'adb-R58M12345-abcdef _adb-tls-connect._tcp 192.168.1.20:41234\n' +
        'adb-R58M12345-ghijkl _adb-tls-pairing._tcp 192.168.1.20:37123\n',
      'devices.txt': 'List of devices attached\n192.168.1.20:41234\tdevice model:SM_G991B\n',
      'connect-out.txt': 'connected to 192.168.1.20:41234\n',
      'model.txt': 'SM-G991B\n'
    });

    const output = await manager.pairDevice('192.168.1.20:37123', '', '123456');
    assert.ok(/successfully paired/i.test(output), 'FAIL: a successful pair was not reported.');
    assert.ok(
      calls(dir).includes('pair 192.168.1.20:37123 123456'),
      'FAIL: adb did not receive "pair 192.168.1.20:37123 123456"; calls were ' +
        JSON.stringify(calls(dir))
    );

    const endpoint = await manager.connectAfterPairing('192.168.1.20');
    assert.strictEqual(
      endpoint,
      '192.168.1.20:41234',
      'FAIL: the connect port did not come from the _adb-tls-connect service.'
    );
    assert.ok(
      calls(dir).includes('connect 192.168.1.20:41234'),
      'FAIL: adb connect did not use the advertised port.'
    );
    assert.ok(
      !calls(dir).some(line => line.startsWith('connect ') && line.includes('37123')),
      'FAIL: the pairing port was used as a connect endpoint. It stops answering when the dialog closes.'
    );

    const model = await manager.verifyPairedDevice('192.168.1.20:41234');
    assert.strictEqual(model, 'SM-G991B', 'FAIL: the device model was not read back.');
    assert.ok(
      calls(dir).includes('-s 192.168.1.20:41234 shell getprop ro.product.model'),
      'FAIL: verification did not ask that exact serial for its model.'
    );
  }

  // --- 2. the code is validated before adb is touched ----------------------
  {
    const { manager, dir } = makeFakeAdb({ 'pair-out.txt': '' });
    await assert.rejects(
      () => manager.pairDevice('192.168.1.20', '37123', '12345'),
      /6 digits shown in the pairing dialog/,
      'FAIL: a five-digit code was not rejected with the message that says what the code is.'
    );
    await assert.rejects(
      () => manager.pairDevice('', '37123', '123456'),
      /phone address shown in the pairing dialog/,
      'FAIL: an empty address was not rejected.'
    );
    await assert.rejects(
      () => manager.pairDevice('192.168.1.20', 'pair', '123456'),
      /pairing port is the number in the pairing dialog/,
      'FAIL: a non-numeric pairing port was not rejected.'
    );
    assert.ok(
      !calls(dir).some(line => line.startsWith('pair ')),
      'FAIL: adb was invoked for input that could never pair.'
    );
  }

  // --- 3. a rejected code says so, in adb's own words ----------------------
  {
    const { manager } = makeFakeAdb({
      'pair-out.txt': 'Failed: Wrong password or connection was dropped.\n',
      'pair-exit.txt': '1'
    });
    await assert.rejects(
      () => manager.pairDevice('192.168.1.20', '37123', '000000'),
      error => {
        assert.ok(
          /rejected the code/i.test(error.message),
          'FAIL: a wrong code was not translated into "the phone rejected the code".'
        );
        assert.ok(
          error.message.includes('adb said: Failed: Wrong password or connection was dropped.'),
          'FAIL: adb\'s own last line was dropped, so nobody can act on the failure. Got: ' + error.message
        );
        return true;
      }
    );
  }

  // --- 4. no mDNS advert: the default port is tried, and said so ----------
  {
    const { manager, dir } = makeFakeAdb({
      'mdns.txt': '',
      'devices.txt': 'List of devices attached\n192.168.1.20:5555\tdevice model:SM_G991B\n',
      'connect-out.txt': 'connected to 192.168.1.20:5555\n'
    });
    const endpoint = await manager.connectAfterPairing('192.168.1.20');
    assert.strictEqual(endpoint, '192.168.1.20:5555', 'FAIL: the 5555 fallback was not used.');
    assert.ok(
      calls(dir).includes('connect 192.168.1.20:5555'),
      'FAIL: adb connect did not run for the fallback port.'
    );
  }

  // --- 5. a paired phone that never answers is not a success --------------
  {
    const { manager } = makeFakeAdb({
      'mdns.txt': '',
      'devices.txt': 'List of devices attached\n',
      'connect-out.txt': 'cannot connect to 192.168.1.20:5555: Connection refused\n'
    });
    await assert.rejects(
      () => manager.connectAfterPairing('192.168.1.20'),
      error => {
        assert.ok(/is paired, but/.test(error.message), 'FAIL: a connect failure did not say the phone is paired.');
        assert.ok(
          /Read the port under Wireless debugging/.test(error.message),
          'FAIL: the fallback failure does not tell the person where the real port is.'
        );
        return true;
      }
    );
  }

  // --- 6. the pairing service is never a device --------------------------
  {
    const devices = DeviceParser.parseMDNSDevices(
      'adb-R58M12345-ghijkl _adb-tls-pairing._tcp 192.168.1.20:37123\n' +
        'adb-R58M12345-abcdef _adb-tls-connect._tcp 192.168.1.20:41234\n'
    );
    assert.strictEqual(devices.length, 1, 'FAIL: the pairing dialog service was listed as a device.');
    assert.strictEqual(
      devices[0].endpoint,
      '192.168.1.20:41234',
      'FAIL: the connect service was not the one kept.'
    );
  }

  for (const dir of tmpRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('✅ pairing domain: pair argv, code validation, adb\'s words, port hunt, real getprop');
})();
