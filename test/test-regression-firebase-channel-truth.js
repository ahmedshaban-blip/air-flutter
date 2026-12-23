'use strict';
/**
 * Regression: Firebase debug mode must be applied (or reported) truthfully.
 *
 * Defects (todo Package 3a, head 24c5821):
 *  - src/domain/firebase-channel/index.ts:29-36 requires non-empty output before
 *    calling setprop a success, but `adb shell setprop` prints nothing on
 *    success, so enable always throws;
 *  - firebase-controller/index.ts:97-103 routes ADBInterfaceException to a
 *    warning but ADBInterfaceError - the one actually thrown - to a red
 *    "Error:" dialog;
 *  - the package name is interpolated into a shell string, so a name with a
 *    space or ';' becomes a second shell command.
 *
 * Run: npm run compile && node test/test-regression-firebase-channel-truth.js
 */
const assert = require('assert');
const harnessLib = require('./helpers/regression-harness');

const watchdog = setTimeout(() => {
  console.error('TIMEOUT: firebase regression run did not finish');
  process.exit(1);
}, 60000);
watchdog.unref();

const harness = harnessLib.createHarness({});
harness.install();

const { FirebaseManagerChannel } = require('../out/domain/firebase-channel');
const { ADBInterfaceError } = require('../out/domain/adb-wrapper');
const { FirebaseController } = require('../out/controllers/firebase-controller');

const CONSOLE_INTERFACE = {
  execConsoleSync: () => Buffer.from(''),
  execConsoleStringSync: () => ''
};

function channelWith(response) {
  const channel = new FirebaseManagerChannel(CONSOLE_INTERFACE, { get: () => undefined });
  const sent = [];
  channel.resolverInstance = {
    sendADBCommand: async (command) => {
      sent.push(command);
      const value = typeof response === 'function' ? response(command) : response;
      if (value instanceof Error) throw value;
      return Buffer.from(value);
    }
  };
  return { channel, sent };
}

function packageTail(command) {
  const marker = 'analytics.app';
  const index = command.indexOf(marker);
  return index === -1 ? null : command.slice(index + marker.length).trim();
}

function isSafeTail(tail) {
  if (tail === null) return false;
  if (/^(['"]).*\1$/.test(tail)) return true;
  return /^[A-Za-z0-9_.]+$/.test(tail);
}

(async () => {
  console.log('🧪 Firebase channel truth: empty output, shell safety, error routing');

  await harnessLib.check('setprop that prints nothing is a success', async () => {
    const { channel, sent } = channelWith('');
    const message = await channel.enableFirebaseDebugView('com.example.app');
    assert.ok(sent.length === 1, 'the setprop command was not sent');
    assert.ok(
      typeof message === 'string' && message.includes('com.example.app'),
      `enable reported "${message}" instead of success for a setprop that printed nothing`
    );
  });

  await harnessLib.check('setprop that answers "Failed" is not a success', async () => {
    const { channel } = channelWith('Failed to set property');
    let outcome = 'resolved';
    try {
      const message = await channel.enableFirebaseDebugView('com.example.app');
      outcome = `resolved with "${message}"`;
    } catch {
      outcome = 'rejected';
    }
    assert.strictEqual(
      outcome,
      'rejected',
      'a setprop the device rejected must not be reported as applied'
    );
  });

  for (const packageName of ['com.example app', 'com.example; reboot', 'com.example && rm -rf /data', 'com.example|id']) {
    await harnessLib.check(`the package "${packageName}" never becomes a shell fragment`, async () => {
      const { channel, sent } = channelWith('');
      let rejected = false;
      try {
        await channel.enableFirebaseDebugView(packageName);
      } catch {
        rejected = true;
      }
      if (rejected && sent.length === 0) return;
      assert.ok(sent.length > 0, 'neither rejected nor sent - the package went nowhere');
      for (const command of sent) {
        const tail = packageTail(command);
        assert.ok(
          isSafeTail(tail),
          `the package reached the shell unquoted: "${command}"`
        );
      }
    });
  }

  await harnessLib.check('a plain package name is still sent', async () => {
    const { channel, sent } = channelWith('');
    await channel.enableFirebaseDebugView('com.example.app');
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(packageTail(sent[0]), 'com.example.app');
  });

  await harnessLib.check('an ADBInterfaceError is handled, not shown as an unexpected error', async () => {
    harness.vscode.window.showInputBox = async () => 'com.example.app';
    const throwingChannel = {
      enableFirebaseDebugView: async () => {
        throw new ADBInterfaceError('Error cause: device offline');
      },
      disableFirebaseDebugView: async () => 'ok'
    };
    const context = {
      subscriptions: [],
      globalState: { get: (_key, fallback) => fallback, update: async () => undefined },
      workspaceState: { get: (_key, fallback) => fallback, update: async () => undefined }
    };
    const controller = new FirebaseController(context, throwingChannel);

    harness.state.errorCalls.length = 0;
    harness.state.warningCalls.length = 0;
    harness.state.infoCalls.length = 0;

    await controller.enableFirebaseDebugView();

    const rawErrors = harness.state.errorCalls.filter((message) => /^Error:/.test(message));
    assert.deepStrictEqual(
      rawErrors,
      [],
      `a known ADBInterfaceError surfaced as an unexpected error dialog: ${rawErrors.join(' | ')}`
    );
    const told =
      harness.state.warningCalls.length + harness.state.infoCalls.length + harness.state.errorCalls.length;
    assert.ok(told > 0, 'the failure was swallowed: the user was told nothing');
  });

  harnessLib.finish('firebase channel truth');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
