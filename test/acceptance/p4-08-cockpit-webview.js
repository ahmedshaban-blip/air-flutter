'use strict';
/**
 * Area 8 — The Build Runner cockpit.
 *
 * Contract under test:
 *   - stderr is distinguishable from stdout in the log;
 *   - a non-zero exit tells the user the build failed;
 *   - the "VS Code Terminal" button can open watch mode;
 *   - --delete-conflicting-outputs follows its checkbox, in the panel build and
 *     in the terminal command.
 */

const assert = require('assert');
const path = require('path');
const {
  out,
  acheck,
  finish,
  tempDir,
  fakeBin,
  withPathFirst,
  loadWebviewModule,
  installVscodeStub
} = require('./helpers');

const restoreVscode = installVscodeStub();

const { getBuildRunnerViewHtml } = require(out('controllers', 'flutter-panel-controller', 'views', 'tabs', 'buildRunnerViewHtml'));
const { PanelBuildRunnerHandler } = require(out('controllers', 'flutter-panel-controller', 'handlers', 'panelBuildRunnerHandler'));
const runVisibleTaskModule = require(out('infra', 'vscode', 'run-visible-task'));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await sleep(50);
  }
  throw new Error(`timed out after ${timeoutMs}ms waiting for ${label}`);
}

function cockpit() {
  return loadWebviewModule(getBuildRunnerViewHtml(), 'buildRunnerModule.js', 'AirFlutterBuildRunnerModule', 'initBuildRunner');
}

function makePanel(projectDir) {
  const messages = [];
  const ctx = {
    errors: [],
    statuses: [],
    getPanel: () => ({ webview: { postMessage: async message => { messages.push(message); return true; } } }),
    getInitialProjectPath: () => projectDir,
    postStatus: (message, type) => ctx.statuses.push({ message, type }),
    showErrorMessage: message => ctx.errors.push(String(message)),
    showSuccessMessage: () => {},
    openFlutterPanel: async () => {}
  };
  ctx.messages = messages;
  return ctx;
}

async function main() {
  // --- stderr is distinguishable ------------------------------------------
  await acheck('stderr is distinguishable from stdout in the log', async () => {
    const { instance, byId } = cockpit();
    const log = byId('brOutputLog');
    assert.ok(log, 'the cockpit has no log element');

    instance.handleBuildRunnerLog('a normal line\n', false);
    const afterStdout = log.innerHTML;
    instance.handleBuildRunnerLog('a problem line\n', true);
    const afterError = log.innerHTML;

    assert.notStrictEqual(afterError, afterStdout, 'the error chunk changed nothing');
    const marked = [...log.querySelectorAll('*')].filter(element => {
      const className = String(element.className || '');
      const stream = element.getAttribute && element.getAttribute('data-stream');
      return /err|stderr/i.test(className) || /stderr/i.test(String(stream || ''));
    });
    assert.ok(
      marked.length > 0 || /stderr/i.test(log.textContent),
      `the error line is rendered exactly like stdout; markup: ${afterError.slice(0, 300)}`
    );
    assert.ok(
      !/stderr/i.test(log.textContent.split('a problem line')[0] || ''),
      'the stdout line was marked as stderr'
    );
  });

  // --- a non-zero exit is reported ----------------------------------------
    await acheck('a non-zero exit tells the user the build failed', async () => {
    const dart = fakeBin('dart', 'echo "generating"\nexit 3');
    const restore = withPathFirst(dart.dir);
    const projectDir = tempDir('af-p4-exit-');
    const panel = makePanel(projectDir);
    const handler = new PanelBuildRunnerHandler(panel);
    try {
      await handler.startBuildRunner({ watch: false });
      let sawRunning = false;
      await waitFor(
        () => {
          const statuses = panel.messages
            .filter(message => message.command === 'buildRunnerStatus')
            .map(message => message.status);
          if (statuses.some(status => status && status.isRunning)) sawRunning = true;
          const last = statuses.at(-1);
          return sawRunning && last && last.isRunning === false;
        },
        5000,
        'the build to start and then exit'
      );
    } finally {
      restore();
      handler.dispose();
    }

    const logSaid = panel.messages
      .filter(message => message.command === 'buildRunnerLog' && message.isError)
      .map(message => String(message.chunk))
      .join('\n');
    const statusSaid = panel.messages
      .filter(message => message.command === 'buildRunnerStatus')
      .map(message => JSON.stringify(message.status))
      .join('\n');
    const errorSaid = panel.errors.join('\n');
    const told = /fail|error|exit(ed)? (with )?(code )?3/i.test(`${logSaid}\n${statusSaid}\n${errorSaid}`);

    assert.ok(told, `nothing told the user the build failed. log=${JSON.stringify(logSaid)} status=${statusSaid} errors=${JSON.stringify(errorSaid)}`);
  });

  // --- the terminal button can open watch mode ----------------------------
  await acheck('the VS Code Terminal button can open watch mode', async () => {
    const { window, messages, byId } = cockpit();
    for (const button of [...window.document.querySelectorAll('button')]) {
      button.click();
    }
    const terminalMessages = messages.filter(message => message.command === 'openBuildRunnerTerminal');
    assert.ok(terminalMessages.length > 0, 'the cockpit never asks for a terminal');
    assert.ok(
      terminalMessages.some(message => message.payload && message.payload.watch === true),
      `no control opens the terminal in watch mode; payloads: ${JSON.stringify(terminalMessages.map(message => message.payload))}`
    );
  });

  // --- the flag follows the checkbox --------------------------------------
  await acheck('the terminal payload carries the --delete-conflicting-outputs checkbox', async () => {
    const { messages, byId, window } = cockpit();
    const checkbox = byId('brDeleteConflictsCheckbox');
    assert.ok(checkbox, 'the cockpit has no --delete-conflicting-outputs checkbox');
    checkbox.checked = false;
    checkbox.dispatchEvent(new window.Event('change', { bubbles: true }));

    for (const button of [...window.document.querySelectorAll('button')]) {
      button.click();
    }
    const terminalMessages = messages.filter(message => message.command === 'openBuildRunnerTerminal');
    assert.ok(terminalMessages.length > 0, 'the cockpit never asks for a terminal');
    for (const message of terminalMessages) {
      assert.strictEqual(
        message.payload && message.payload.deleteConflictingOutputs,
        false,
        `terminal payload ignores the unchecked box: ${JSON.stringify(message.payload)}`
      );
    }
  });

  await acheck('the terminal command drops the flag when the box is unchecked', async () => {
    const projectDir = tempDir('af-p4-term-');
    const panel = makePanel(projectDir);
    const handler = new PanelBuildRunnerHandler(panel);
    const recorded = [];
    const original = runVisibleTaskModule.runVisibleTask;
    runVisibleTaskModule.runVisibleTask = async (name, commandLine) => { recorded.push({ name, commandLine }); };
    try {
      // The controller calls openInTerminal(watch, filter) today; the third
      // argument is where the checkbox state has to arrive.
      await handler.openInTerminal(true, 'lib/**.dart', false);
    } finally {
      runVisibleTaskModule.runVisibleTask = original;
      handler.dispose();
    }
    assert.strictEqual(recorded.length, 1, `no terminal command was produced (${recorded.length})`);
    const command = recorded[0].commandLine;
    assert.ok(/build_runner watch/.test(command), `watch mode was not used: ${command}`);
    assert.ok(!command.includes('--delete-conflicting-outputs'), `the flag was added despite the unchecked box: ${command}`);
  });

  await acheck('the terminal command keeps the flag when the box is checked', async () => {
    const projectDir = tempDir('af-p4-term-');
    const panel = makePanel(projectDir);
    const handler = new PanelBuildRunnerHandler(panel);
    const recorded = [];
    const original = runVisibleTaskModule.runVisibleTask;
    runVisibleTaskModule.runVisibleTask = async (name, commandLine) => { recorded.push({ name, commandLine }); };
    try {
      await handler.openInTerminal(false, '', true);
    } finally {
      runVisibleTaskModule.runVisibleTask = original;
      handler.dispose();
    }
    assert.strictEqual(recorded.length, 1, `no terminal command was produced (${recorded.length})`);
    assert.ok(recorded[0].commandLine.includes('--delete-conflicting-outputs'), `the flag is missing: ${recorded[0].commandLine}`);
  });
}

main().then(() => {
  restoreVscode();
  finish();
}, error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  restoreVscode();
  finish();
});
