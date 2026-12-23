'use strict';
/**
 * Area 5 — Build Runner panel lifecycle.
 *
 * Contract under test: a panel close disposes the handler it owned. The next
 * panel must still be connected to the build: it receives log and status
 * events from the build that is still running, and Stop from that panel really
 * stops it.
 *
 * The fake `dart` prints a line every 200ms for ten seconds, so there is a
 * running build to observe after the first panel is gone.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  acheck,
  finish,
  tempDir,
  fakeBin,
  withPathFirst,
  installVscodeStub
} = require('./helpers');

const restoreVscode = installVscodeStub();

const { PanelBuildRunnerHandler } = require(out('controllers', 'flutter-panel-controller', 'handlers', 'panelBuildRunnerHandler'));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await sleep(50);
  }
  throw new Error(`timed out after ${timeoutMs}ms waiting for ${label}`);
}

function makePanel() {
  const messages = [];
  const ctx = {
    panel: { webview: { postMessage: async message => { messages.push(message); return true; } } },
    projectDir: tempDir('af-p4-br-'),
    errors: [],
    statuses: []
  };
  ctx.getPanel = () => ctx.panel;
  ctx.getInitialProjectPath = () => ctx.projectDir;
  ctx.postStatus = (message, type) => ctx.statuses.push({ message, type });
  ctx.showErrorMessage = message => ctx.errors.push(String(message));
  ctx.showSuccessMessage = () => {};
  ctx.openFlutterPanel = async () => {};
  ctx.getActiveDeviceSerial = () => undefined;
  ctx.getADBExecutable = () => 'adb';
  ctx.notifyOfflineState = () => {};
  ctx.logs = () => messages.filter(message => message.command === 'buildRunnerLog');
  ctx.statusEvents = () => messages.filter(message => message.command === 'buildRunnerStatus');
  return ctx;
}

async function main() {
  const dart = fakeBin('dart', [
    'echo "stdout: build_runner started"',
    'echo "stderr: warning from the generator" >&2',
    'i=0',
    'while [ $i -lt 50 ]; do',
    '  sleep 0.2',
    '  echo "tick $i"',
    '  i=$((i+1))',
    'done'
  ].join('\n'));
  const restorePath = withPathFirst(dart.dir);

  const first = makePanel();
  const second = makePanel();
  let handlerOne;
  let handlerTwo;

  try {
    handlerOne = new PanelBuildRunnerHandler(first);
    await handlerOne.startBuildRunner({ watch: false });
    await waitFor(() => first.logs().length > 0, 3000, 'the first panel to receive a log line');

    // A panel close: the controller disposes the handler it created.
    handlerOne.dispose();
    handlerOne = undefined;

    handlerTwo = new PanelBuildRunnerHandler(second);

    await acheck('a second panel receives log events from the running build', async () => {
      const before = second.logs().length;
      await waitFor(() => second.logs().length > before, 3000, 'log events on the second panel');
      const text = second.logs().map(entry => entry.chunk).join('');
      assert.ok(/tick|build_runner/.test(text), 'the second panel got no build output');
    });

    await acheck('Stop from the second panel stops the running build', async () => {
      handlerTwo.stopBuildRunner();
      await waitFor(
        () => second.statusEvents().some(entry => entry.status && entry.status.isRunning === false),
        3000,
        'a not-running status after Stop'
      );
    });

    await acheck('a second panel receives status events', async () => {
      assert.ok(second.statusEvents().length > 0, 'the second panel received no status event at all');
      const status = second.statusEvents().at(-1).status;
      assert.ok(status && typeof status.isRunning === 'boolean', 'the status payload has no isRunning flag');
    });
  } finally {
    restorePath();
    try { handlerOne?.dispose(); } catch {}
    try { handlerTwo?.dispose(); } catch {}
  }
}

main().then(() => {
  restoreVscode();
  finish();
}, error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  restoreVscode();
  finish();
});
