/**
 * Package 6 regressions: the eight failures that came out of the audit, pinned
 * in the repo's own suite so they cannot come back without a red test.
 *
 * Each check names the user-visible failure it prevents. No phone, no network,
 * no Flutter SDK: the pairing path runs against a stand-in adb script, the
 * device paths against the in-process fake device, and the identity path
 * against a generated project tree.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const harnessLib = require('./helpers/regression-harness');
const { createFakeAdbDevice, installExecFileStub } = require('./helpers/fake-adb-device');

const harness = harnessLib.createHarness({});
harness.install();

const { AppIdentityStudio } = require('../out/domain/app-identity-studio');
const { AndroidDeviceManager } = require('../out/domain/android-device-manager');
const { DeviceControlService } = require('../out/domain/mirror-controls');
const { ScreenMirrorManager } = require('../out/domain/screen-mirror');
const { resolvePanelTargetDevice, DeviceToolsService } = require('../out/domain/device-tools');
const {
  FlutterPanelController
} = require('../out/controllers/flutter-panel-controller/FlutterPanelController');

const USB = 'R58M1111';
const WIRELESS = '192.168.1.5:5555';

const tmpRoots = [];
function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

function write(root, relative, contents) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents, 'utf8');
  return target;
}

// --- 1. a USB-only phone is a target ---------------------------------------

/** The two action methods, driven with a fake `this` so the real code runs. */
function actionContext(devices) {
  const statuses = [];
  const errors = [];
  const installed = [];
  const typed = [];
  const ctx = Object.create(FlutterPanelController.prototype);
  Object.assign(ctx, {
    connectedDevices: devices.filter(device => device.transport !== 'usb'),
    usbDevices: devices.filter(device => device.transport === 'usb'),
    showErrorMessage: message => errors.push(message),
    postStatus: (message, type) => statuses.push({ message, type }),
    deviceTools: {
      installApk: async (serial, apkPath) => installed.push({ serial, apkPath }),
      sendText: async (serial, text) => typed.push({ serial, text })
    }
  });
  return { ctx, statuses, errors, installed, typed };
}

// --- 4. a pair failure says what happened ----------------------------------

const ADB_SCRIPT = `#!/bin/sh
DIR="$FAKE_ADB_DIR"
printf '%s\\n' "$*" >> "$DIR/calls.log"
case "$1" in
  version) echo "Android Debug Bridge version 1.0.41"; exit 0 ;;
  pair) cat "$DIR/pair-out.txt" 2>/dev/null; exit "$(cat "$DIR/pair-exit.txt" 2>/dev/null || echo 0)" ;;
  mdns) cat "$DIR/mdns.txt" 2>/dev/null; exit 0 ;;
  connect) cat "$DIR/connect-out.txt" 2>/dev/null; exit 0 ;;
  devices) cat "$DIR/devices.txt" 2>/dev/null; exit 0 ;;
esac
exit 0
`;

function fakeAdb(files) {
  const dir = tempDir('air-flutter-p6-');
  const binDir = path.join(dir, 'platform-tools');
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(path.join(binDir, 'adb'), ADB_SCRIPT, { mode: 0o755 });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  process.env.FAKE_ADB_DIR = dir;
  const storage = { get: key => (key === 'user_adb_path' ? binDir : undefined) };
  return { manager: new AndroidDeviceManager(storage), dir };
}

function adbCalls(dir) {
  const log = path.join(dir, 'calls.log');
  return fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
}

// --- 2/3/5. an Android project with two flavors -----------------------------

function flavorProject() {
  const root = tempDir('air-flutter-p6-flavors-');
  write(root, 'pubspec.yaml', 'name: fixture_app\nversion: 1.0.0+1\n');
  write(
    root,
    'android/app/build.gradle',
    `android {
    namespace = "com.example.base"

    defaultConfig {
        applicationId = "com.example.base"
    }

    productFlavors {
        free {
            applicationId = "com.example.base.free"
        }
        paid {
            applicationId = "com.example.base.paid"
        }
    }
}
`
  );
  write(
    root,
    'android/app/src/main/AndroidManifest.xml',
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="@string/app_name">
        <activity android:name=".MainActivity" />
    </application>
</manifest>
`
  );
  write(
    root,
    'android/app/src/main/res/values/strings.xml',
    '<resources>\n    <string name="app_name">Fixture App</string>\n</resources>\n'
  );
  write(
    root,
    'android/app/src/main/kotlin/com/example/base/MainActivity.kt',
    'package com.example.base\n\nclass MainActivity\n'
  );
  return root;
}

(async () => {
  console.log('🧪 Package 6 regressions...');

  await harnessLib.check('Install APK and Send Text accept a USB-only phone and name it', async () => {
    const devices = [{ id: USB, name: 'Pixel 7', status: 'online', transport: 'usb' }];
    assert.strictEqual(
      resolvePanelTargetDevice(devices).device.id,
      USB,
      'a phone on a cable is not a target'
    );

    const apk = path.join(tempDir('air-flutter-p6-apk-'), 'app-release.apk');
    fs.writeFileSync(apk, 'apk');
    const context = actionContext(devices);
    harness.vscode.window.showOpenDialog = async () => [{ fsPath: apk }];
    await FlutterPanelController.prototype.installApkToDevice.call(context.ctx);

    assert.deepStrictEqual(context.errors, [], `Install APK refused a USB phone: ${context.errors[0]}`);
    assert.strictEqual(context.installed[0].serial, USB, 'the APK went to the wrong serial');
    assert.ok(
      context.statuses.some(status => status.message.includes('Pixel 7') && status.message.includes(USB)),
      `Install APK did not name the phone it used: ${JSON.stringify(context.statuses.map(s => s.message))}`
    );

    harness.vscode.env = { clipboard: { readText: async () => '' } };
    harness.vscode.window.showInputBox = async () => 'hello';
    const textContext = actionContext(devices);
    await FlutterPanelController.prototype.sendTextToDevice.call(textContext.ctx);
    assert.deepStrictEqual(textContext.errors, [], `Send Text refused a USB phone: ${textContext.errors[0]}`);
    assert.strictEqual(textContext.typed[0].serial, USB, 'the text went to the wrong serial');
    assert.ok(
      textContext.statuses.some(status => status.message.includes('Pixel 7')),
      'Send Text did not name the phone it typed on'
    );
  });

  await harnessLib.check('two flavors keep distinct applicationIds after a rename', async () => {
    const root = flavorProject();
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      appId: 'com.example.next'
    });
    assert.deepStrictEqual(result.errors, [], `the apply failed: ${result.errors.join('; ')}`);
    const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle'), 'utf8');
    assert.ok(/applicationId\s*=\s*"com\.example\.next"/.test(gradle), 'the default id did not change');
    assert.ok(gradle.includes('"com.example.next.free"'), 'the free flavor did not follow the rename');
    assert.ok(gradle.includes('"com.example.next.paid"'), 'the paid flavor did not follow the rename');
    assert.ok(!gradle.includes('"com.example.base"'), 'a stale id survived the rename');
  });

  await harnessLib.check('a namespace change moves the Kotlin sources with it', async () => {
    const root = flavorProject();
    await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], appId: 'com.example.next' });
    const moved = path.join(root, 'android', 'app', 'src', 'main', 'kotlin', 'com', 'example', 'next', 'MainActivity.kt');
    assert.ok(fs.existsSync(moved), 'the Kotlin source stayed in the old package folder');
    assert.ok(
      fs.readFileSync(moved, 'utf8').includes('package com.example.next'),
      'the Kotlin package declaration still names the old package'
    );
  });

  await harnessLib.check('@string/app_name stays a reference and its resource is renamed', async () => {
    const root = flavorProject();
    await AppIdentityStudio.apply({ projectPath: root, platforms: ['android'], displayName: 'Next App' });
    const manifest = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
    assert.ok(
      manifest.includes('android:label="@string/app_name"'),
      'the manifest label was replaced with a literal'
    );
    const strings = fs.readFileSync(
      path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'),
      'utf8'
    );
    assert.ok(strings.includes('<string name="app_name">Next App</string>'), 'the app_name resource was not updated');
  });

  await harnessLib.check('a failed write rolls the whole rename back', async () => {
    const root = flavorProject();
    const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
    const before = fs.readFileSync(gradlePath, 'utf8');
    const result = await AppIdentityStudio.apply({
      projectPath: root,
      platforms: ['android'],
      appId: 'not a valid id'
    });
    assert.ok(result.errors.length > 0, 'an invalid id was accepted');
    assert.strictEqual(fs.readFileSync(gradlePath, 'utf8'), before, 'the build script changed despite the failure');
  });

  await harnessLib.check('a pair failure reports its real reason, not a timeout', async () => {
    const { manager } = fakeAdb({
      'pair-out.txt': 'Failed: Wrong password or connection was dropped.\n',
      'pair-exit.txt': '1'
    });
    await assert.rejects(
      () => manager.pairDevice('192.168.1.20', '37123', '000000'),
      error => {
        assert.ok(/rejected the code/i.test(error.message), `the failure was not translated: ${error.message}`);
        assert.ok(!/within 20 seconds/i.test(error.message), 'a rejected code was reported as a timeout');
        assert.ok(
          error.message.includes('Failed: Wrong password or connection was dropped.'),
          "adb's own line was dropped"
        );
        return true;
      }
    );
  });

  await harnessLib.check('a stale :5555 loses to the port the phone advertises', async () => {
    const { manager, dir } = fakeAdb({
      'pair-out.txt': 'Successfully paired to 192.168.1.20:37123 [guid=adb-R58M]',
      'mdns.txt': 'adb-R58M12345-abcdef _adb-tls-connect._tcp 192.168.1.20:41234\n',
      'devices.txt': 'List of devices attached\n192.168.1.20:41234\tdevice model:SM_G991B\n',
      'connect-out.txt': 'connected to 192.168.1.20:41234\n'
    });
    await manager.pairDevice('192.168.1.20', '37123', '123456');
    const endpoint = await manager.connectAfterPairing('192.168.1.20');
    assert.strictEqual(endpoint, '192.168.1.20:41234', 'the discovered port did not win');
    assert.ok(!adbCalls(dir).includes('connect 192.168.1.20:5555'), 'the stale 5555 was tried as well');
  });

  await harnessLib.check('a typed debug port is used', async () => {
    const { manager, dir } = fakeAdb({
      'pair-out.txt': 'Successfully paired to 192.168.1.20:37123 [guid=adb-R58M]',
      'mdns.txt': 'adb-R58M12345-abcdef _adb-tls-connect._tcp 192.168.1.20:41234\n',
      'devices.txt': 'List of devices attached\n192.168.1.20:40001\tdevice model:SM_G991B\n',
      'connect-out.txt': 'connected to 192.168.1.20:40001\n'
    });
    await manager.pairDevice('192.168.1.20', '37123', '123456');
    const endpoint = await manager.connectAfterPairing('192.168.1.20', '40001');
    assert.strictEqual(endpoint, '192.168.1.20:40001', 'the typed port was ignored');
    assert.strictEqual(
      adbCalls(dir).filter(line => line.startsWith('connect '))[0],
      'connect 192.168.1.20:40001',
      'the typed port was not the first thing tried'
    );
  });

  await harnessLib.check('a scrcpy that dies on launch is a failure, not a mirror', async () => {
    const dir = tempDir('air-flutter-p6-scrcpy-');
    // The manager looks in <extensionPath>/bin first, which is where the
    // packaged scrcpy lives.
    fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
    const fake = path.join(dir, 'bin', 'scrcpy');
    fs.writeFileSync(
      fake,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "scrcpy 3.0"; exit 0; fi\necho "ERROR: Could not find any ADB device" >&2\nexit 1\n',
      { mode: 0o755 }
    );
    const manager = new ScreenMirrorManager({ extensionPath: dir });
    await assert.rejects(
      () => manager.start(USB, 'Pixel 7', 'adb', {}),
      error => {
        assert.ok(/exited immediately/i.test(error.message), `the failure was not reported: ${error.message}`);
        assert.ok(/Could not find any ADB device/.test(error.message), 'scrcpy stderr was dropped');
        return true;
      }
    );
    assert.strictEqual(manager.isMirroring(USB), false, 'a dead scrcpy was left registered as a mirror');
  });

  await harnessLib.check('rotate leaves the phone auto-rotate setting alone', async () => {
    const device = createFakeAdbDevice({});
    device.settings.system.accelerometer_rotation = '1';
    device.settings.system.user_rotation = '0';
    const restore = installExecFileStub(device);
    try {
      await DeviceControlService.sendHardwareAction('adb', 'R58M0001', 'rotate');
      assert.notStrictEqual(device.settings.system.user_rotation, '0', 'rotate changed nothing');
      assert.strictEqual(
        device.settings.system.accelerometer_rotation,
        '1',
        'rotate left auto-rotate switched off'
      );
      await DeviceControlService.restoreRotation('adb', 'R58M0001');
      assert.strictEqual(device.settings.system.accelerometer_rotation, '1', 'the restore did not settle the setting');
    } finally {
      restore();
    }
  });

  harnessLib.finish('package 6 regressions');
  for (const dir of tmpRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
