#!/usr/bin/env node
'use strict';
/**
 * Package 6, area 4: the device says no, the UI says no.
 *
 * Two failures live here. First, every `run-as` failure used to be swallowed:
 * `execFile` reports the failure in `error`, the prefs/`ls` path only looked at
 * stderr, and an empty file list was posted as a success - so a non-debuggable
 * release build looked like an app with no storage. Second, the package id went
 * into a shell string unvalidated, so a package id with `;` ran a second
 * command as the app's user on the phone.
 *
 * The read loop is the third: an inspector opened with no package id bounced
 * its own open request back to the host, which reopened it.
 */
const assert = require('assert');
const { check, acheck, finish, storageDevice, installVscodeStub, out, renderPanel } = require('./p6-helpers');

installVscodeStub();

const { StorageInspectorService } = require(out('domain', 'storage-inspector'));
const { PanelStorageInspectorHandler } = require(out('controllers', 'flutter-panel-controller', 'handlers', 'panelStorageInspectorHandler'));

const PKG = 'com.example.app';
const PREFS = 'FlutterSharedPreferences.xml';
const PREFS_PATH = `/data/data/${PKG}/shared_prefs/${PREFS}`;
const ORIGINAL = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n    <string name="theme">dark</string>\n</map>\n`;

function service(runProcess) {
  return new StorageInspectorService(async () => 'adb', runProcess);
}

function panelContext(serial = 'R58M0001') {
  const messages = [];
  const errors = [];
  const successes = [];
  const panel = {
    webview: {
      asWebviewUri: uri => ({ toString: () => `vscode-resource://${uri.fsPath}` }),
      postMessage: message => messages.push(message)
    }
  };
  const ctx = {
    getPanel: () => panel,
    getInitialProjectPath: () => undefined,
    postStatus: () => undefined,
    showErrorMessage: message => errors.push(message),
    showSuccessMessage: message => successes.push(message),
    openFlutterPanel: async () => undefined,
    getActiveDeviceSerial: () => serial,
    getADBExecutable: async () => 'adb'
  };
  return { ctx, messages, errors, successes };
}

(async () => {
  await acheck('a failing run-as is reported as a failure, with the device message', async () => {
    const inspector = service(async () => ({
      stdout: '',
      stderr: '',
      errorMessage: 'adb: run-as: package not debuggable: com.example.app'
    }));

    let error = null;
    try {
      await inspector.listStorageFiles('R58M0001', PKG);
    } catch (caught) {
      error = caught;
    }
    assert.ok(error, 'a run-as failure was returned as an empty file list (a release build looks like an empty app)');
    assert.ok(
      /not debuggable/i.test(error.message),
      `the device message was lost: "${error.message}"`
    );
  });

  await acheck('a failing prefs read is reported, not returned as zero preferences', async () => {
    const inspector = service(async (executable, args) => {
      const command = args[args.length - 1] || '';
      if (/^\s*cat\s/.test(command)) {
        return { stdout: '', stderr: '', errorMessage: 'adb: run-as: package not debuggable' };
      }
      return { stdout: '', stderr: '' };
    });

    let error = null;
    try {
      await inspector.readSharedPreferences('R58M0001', PKG, PREFS);
    } catch (caught) {
      error = caught;
    }
    assert.ok(error, 'a failed read was returned as "no preferences recorded"');
    assert.ok(/not debuggable/i.test(error.message), `the device message was lost: "${error.message}"`);
  });

  await acheck('a read with no package id is refused instead of running', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device.run);

    const started = Date.now();
    let error = null;
    try {
      await inspector.listStorageFiles('R58M0001', '   ');
    } catch (caught) {
      error = caught;
    }
    assert.ok(Date.now() - started < 2000, 'the read with no package id did not settle');
    assert.ok(error, 'an empty package id was accepted');
    assert.ok(
      !device.calls.some(call => /run-as\s+(\s|$)/.test(call.command) || /\/data\/data\/\/?shared_prefs/.test(call.command)),
      `an empty package id still reached a shell command: ${JSON.stringify(device.commands())}`
    );
  });

  await acheck('a package id containing ";" never reaches the device shell', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device.run);
    const hostile = 'com.example.app; rm -rf /data/data/com.example.app';

    try {
      await inspector.listStorageFiles('R58M0001', hostile);
    } catch {
      // refusing the id outright is the other correct answer
    }
    const commands = device.commands();
    assert.ok(
      !commands.some(command => command.includes('rm -rf')),
      `the package id was interpolated into a shell command: ${JSON.stringify(commands.slice(0, 2))}`
    );
    assert.ok(
      !commands.some(command => command.includes(hostile)),
      'the raw package id reached the shell'
    );
  });

  await acheck('a package id containing a space never reaches the device shell', async () => {
    const device = storageDevice({ [PREFS_PATH]: ORIGINAL });
    const inspector = service(device.run);
    const hostile = 'com.example.app extra --user 0';

    try {
      await inspector.listStorageFiles('R58M0001', hostile);
    } catch {
      // fine
    }
    assert.ok(
      !device.commands().some(command => command.includes(hostile)),
      'a package id with a space was passed to the shell whole, which splits into two commands'
    );
  });

  await acheck('the inspector handler answers an empty package id once, with an error', async () => {
    const { ctx, messages } = panelContext();
    const handler = new PanelStorageInspectorHandler(ctx);
    await handler.listFiles('R58M0001', '', 'auto', []);

    const states = messages.filter(message => message.command === 'storageInspectorState');
    assert.strictEqual(states.length, 1, `the handler posted ${states.length} states for one request`);
    assert.strictEqual(states[0].status, 'error', 'an empty package id was reported as a successful scan');
  });

  await check('the webview does not bounce an empty package id back to the host (no unbounded loop)', () => {
    const panel = renderPanel();
    assert.ok(panel.app, 'the panel script did not load');
    panel.app.openStorageInspectorModal('');

    const bounced = panel.posted.filter(message => message.command === 'openStorageInspectorModal');
    assert.strictEqual(
      bounced.length,
      0,
      'opening the inspector with no package id posts "openStorageInspectorModal" back to the host, which reopens it'
    );
  });

  finish();
})();
