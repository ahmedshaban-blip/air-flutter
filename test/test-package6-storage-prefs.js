/**
 * Package 6 — SharedPreferences editing is surgical, and a failed read is a
 * failure.
 *
 * Every edit used to rebuild the file from a regex parse, which deleted any
 * `<set>` key and anything the parser did not model, took the package id
 * straight into a shell command, and reported a `run-as` failure as an empty
 * success. This suite drives the service through a fake device and checks the
 * bytes that would have been written.
 */
const assert = require('assert');
const { StorageInspectorService } = require('../out/domain/storage-inspector');

const PKG = 'com.example.app';
const PREFS_PATH = `/data/data/${PKG}/shared_prefs/FlutterSharedPreferences.xml`;

const PREFS_XML = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="flutter.user_token">abc-123</string>
    <set name="flutter.tags">
        <string>alpha</string>
        <string>beta</string>
    </set>
    <long name="flutter.last_seen" value="1700000000000" />
    <boolean name="flutter.onboarded" value="true" />
</map>`;

/**
 * A device that answers the commands the service issues: ls, cat, cp, the
 * stdin write through `sh -c 'cat > "$1"'`, and mv.
 */
function fakeDevice(initialFiles) {
  const files = new Map(Object.entries(initialFiles));
  const calls = [];
  const runProcess = async (exe, args, timeout, stdin) => {
    calls.push({ exe, args, stdin });
    const shellIndex = args.indexOf('shell');
    const rest = args.slice(shellIndex + 1);
    assert.strictEqual(rest[0], 'run-as', 'every command runs through run-as');
    const [, , command, ...commandArgs] = rest;

    if (command === 'ls') {
      return { stdout: listingFor(commandArgs[commandArgs.length - 1]), stderr: '', code: 0 };
    }
    if (command === 'cat') {
      const target = commandArgs[0];
      if (!files.has(target)) {
        return { stdout: '', stderr: `cat: ${target}: No such file or directory`, code: 0 };
      }
      return { stdout: files.get(target), stderr: '', code: 0 };
    }
    if (command === 'cp') {
      const [from, to] = commandArgs;
      if (!files.has(from)) return { stdout: '', stderr: 'cp: no such file', code: 0 };
      files.set(to, files.get(from));
      return { stdout: '', stderr: '', code: 0 };
    }
    if (command === 'sh') {
      assert.deepStrictEqual(commandArgs.slice(0, 2), ['-c', 'cat > "$1"'], 'the write script is fixed, with the path as an argument');
      const target = commandArgs[3];
      files.set(target, stdin);
      return { stdout: '', stderr: '', code: 0 };
    }
    if (command === 'mv') {
      const [from, to] = commandArgs;
      if (!files.has(from)) return { stdout: '', stderr: 'mv: no such file', code: 0 };
      files.set(to, files.get(from));
      files.delete(from);
      return { stdout: '', stderr: '', code: 0 };
    }
    return { stdout: '', stderr: '', code: 0 };
  };

  function listingFor(root) {
    return [
      `${root}:`,
      'total 16',
      'drwxrwx--x 2 u0_a1 u0_a1 4096 2026-12-01 10:00 shared_prefs',
      '',
      `${root}/shared_prefs:`,
      'total 8',
      '-rw-rw---- 1 u0_a1 u0_a1 512 2026-12-01 10:00 FlutterSharedPreferences.xml'
    ].join('\n');
  }

  return { files, calls, runProcess };
}

function serviceFor(device) {
  return new StorageInspectorService(async () => 'adb', device.runProcess);
}

(async () => {
  console.log('🧪 Package 6: storage inspector writes and failures...');

  // 1. A <set> key and an unmodelled element survive an edit of another key.
  {
    const device = fakeDevice({ [PREFS_PATH]: PREFS_XML });
    const service = serviceFor(device);
    await service.setSharedPreference('serial1', PKG, 'FlutterSharedPreferences.xml', 'flutter.user_token', 'new-token', 'string');

    const written = device.files.get(PREFS_PATH);
    assert.ok(written.includes('<string>alpha</string>') && written.includes('<string>beta</string>'), 'the <set> key survives the edit');
    assert.ok(written.includes('<set name="flutter.tags">'), 'the set element itself is still there');
    assert.ok(written.includes('<long name="flutter.last_seen" value="1700000000000" />'), 'the unmodelled <long> element survives');
    assert.ok(written.includes('<string name="flutter.user_token">new-token</string>'), 'the edited key carries the new value');
    assert.ok(written.includes("<boolean name=\"flutter.onboarded\" value=\"true\" />"), 'the other keys are untouched');

    // A backup is taken before the write, and the file is replaced atomically.
    const cpCall = device.calls.find(call => call.args.includes('cp'));
    assert.ok(cpCall, 'the file is copied before it is written');
    assert.match(cpCall.args[cpCall.args.length - 1], /\.airflutter-backup-/, 'the copy is a named backup next to the file');
    const mvCall = device.calls.find(call => call.args.includes('mv'));
    assert.ok(mvCall, 'the verified temporary file replaces the original');
    assert.ok(!device.files.has(`${PREFS_PATH}.airflutter-new`), 'no temporary file is left behind');
  }

  // 2. Deleting one key leaves every other key alone.
  {
    const device = fakeDevice({ [PREFS_PATH]: PREFS_XML });
    const service = serviceFor(device);
    await service.deleteSharedPreference('serial1', PKG, 'FlutterSharedPreferences.xml', 'flutter.onboarded');
    const written = device.files.get(PREFS_PATH);
    assert.ok(!written.includes('flutter.onboarded'), 'the deleted key is gone');
    assert.ok(written.includes('flutter.tags'), 'the set key survives a delete of another key');
    assert.ok(written.includes('flutter.user_token'), 'the remaining string key survives');
  }

  // 3. A run-as failure is reported as a failure, with the device's message.
  {
    const device = fakeDevice({});
    const failing = new StorageInspectorService(async () => 'adb', async () => ({
      stdout: '',
      stderr: `run-as: package '${PKG}' is not debuggable`,
      code: 0
    }));
    await assert.rejects(
      () => failing.readSharedPreferences('serial1', PKG, 'FlutterSharedPreferences.xml'),
      /is not debuggable/,
      'a non-debuggable package reports the device message'
    );
    await assert.rejects(
      () => failing.listStorageFiles('serial1', PKG),
      /is not debuggable/,
      'listing a non-debuggable package reports the device message'
    );
    assert.ok(!device.calls.length, 'no other command ran');
  }

  // 4. The package id is validated before it reaches the device.
  {
    const device = fakeDevice({});
    const service = serviceFor(device);
    await assert.rejects(() => service.listStorageFiles('serial1', 'com.example.app; rm -rf /sdcard'), /not a valid Android package id/);
    await assert.rejects(() => service.listStorageFiles('serial1', '   '), /package id is required/);
    await assert.rejects(
      () => service.readSharedPreferences('serial1', PKG, '../../etc/passwd'),
      /not a valid SharedPreferences file name/
    );
    assert.deepStrictEqual(device.calls, [], 'nothing reached the device');
  }

  // 5. A file that is not understood is never overwritten.
  {
    const device = fakeDevice({ [PREFS_PATH]: 'this is not a prefs file' });
    const service = serviceFor(device);
    await assert.rejects(
      () => service.setSharedPreference('serial1', PKG, 'FlutterSharedPreferences.xml', 'k', 'v', 'string'),
      /no <map> root/
    );
    assert.strictEqual(device.files.get(PREFS_PATH), 'this is not a prefs file', 'the original bytes are untouched');
    assert.ok(!device.calls.some(call => call.args.includes('cp')), 'no backup and no write were attempted');
  }

  // 6. A write that does not land intact fails instead of truncating the file.
  {
    const device = fakeDevice({ [PREFS_PATH]: PREFS_XML });
    const truncating = new StorageInspectorService(async () => 'adb', async (exe, args, timeout, stdin) => {
      const command = args[args.indexOf('run-as') + 2];
      if (command === 'cat') {
        const target = args[args.indexOf('run-as') + 3];
        if (target.endsWith('.airflutter-new')) return { stdout: '', stderr: '', code: 0 };
        return { stdout: PREFS_XML, stderr: '', code: 0 };
      }
      return device.runProcess(exe, args, timeout, stdin);
    });
    await assert.rejects(
      () => truncating.setSharedPreference('serial1', PKG, 'FlutterSharedPreferences.xml', 'flutter.user_token', 'x', 'string'),
      /did not land intact/
    );
    assert.strictEqual(device.files.get(PREFS_PATH), PREFS_XML, 'the original file was not replaced');
  }

  // 7. Sets are readable and editable, not silently dropped.
  {
    const items = StorageInspectorService.parseSharedPrefsXml(PREFS_XML);
    const set = items.find(item => item.key === 'flutter.tags');
    assert.ok(set, 'the <set> key is parsed');
    assert.strictEqual(set.type, 'set');
    assert.deepStrictEqual(set.values, ['alpha', 'beta']);

    const device = fakeDevice({ [PREFS_PATH]: PREFS_XML });
    const service = serviceFor(device);
    await service.setSharedPreference('serial1', PKG, 'FlutterSharedPreferences.xml', 'flutter.tags', 'gamma, delta', 'set');
    const written = device.files.get(PREFS_PATH);
    assert.ok(written.includes('<set name="flutter.tags">'), 'the set is still a set');
    assert.ok(written.includes('<string>gamma</string>') && written.includes('<string>delta</string>'), 'the new members are written as set members');
  }

  console.log('✅ Package 6 storage inspector passed!');
})().catch(err => {
  console.error('❌', err);
  process.exit(1);
});
