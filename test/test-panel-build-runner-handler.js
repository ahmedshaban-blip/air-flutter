/**
 * The Build Runner cockpit after a panel close.
 *
 * The handler is created once, with the controller. It used to subscribe in its
 * constructor and unsubscribe (and stop the process) when the panel closed, so
 * after one close the badge stayed on IDLE, Stop stayed disabled and the output
 * pane never filled again. Now a panel close only stops the forwarding, and the
 * next panel picks the same running service back up.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { installVscodeStub } = require('./helpers/vscode-stub');

const { state } = installVscodeStub({});
const { PanelBuildRunnerHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelBuildRunnerHandler');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-build-runner-panel-'));

const waitFor = async (predicate, label, timeoutMs = 15000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
};

(async () => {
  if (process.platform === 'win32') {
    console.log('Panel build runner tests skipped on Windows (they use a POSIX fake dart).');
    return;
  }

  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), 'name: panel_fixture\n');

  const binDir = tempDir();
  fs.writeFileSync(
    path.join(binDir, 'dart'),
    '#!/bin/sh\necho "fake dart started"\nsleep 0.6\necho "fake dart finished"\nexit 0\n',
    { mode: 0o755 }
  );
  const originalPath = process.env.PATH;
  process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;

  const messages = [];
  const errors = [];
  let panelOpen = true;

  const ctx = {
    getPanel: () => (panelOpen ? { webview: { postMessage: message => messages.push(message) } } : undefined),
    getInitialProjectPath: () => project,
    postStatus: () => undefined,
    showErrorMessage: message => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => undefined
  };

  const logMessages = () => messages.filter(message => message.command === 'buildRunnerLog');
  const statusMessages = () => messages.filter(message => message.command === 'buildRunnerStatus');

  try {
    const handler = new PanelBuildRunnerHandler(ctx);

    // --- Opening the panel subscribes ------------------------------------
    handler.attach();
    assert.ok(statusMessages().length >= 1, 'attaching tells the panel the current status');
    assert.strictEqual(statusMessages().at(-1).status.isRunning, false);

    // --- A run streams into the open panel -------------------------------
    await handler.startBuildRunner({ watch: false, deleteConflictingOutputs: true, buildFilter: '' });
    await waitFor(() => logMessages().some(message => message.chunk.includes('fake dart started')), 'the first log chunk');
    assert.strictEqual(errors.length, 0, `the run reported no error: ${errors.join(', ')}`);

    // --- Closing the panel stops the forwarding, not the process ---------
    panelOpen = false;
    handler.detach();
    const countWhileDetached = messages.length;
    assert.strictEqual(handler.isRunning(), true, 'a panel close leaves the build running');

    await waitFor(() => !handler.isRunning(), 'the run to finish on its own');
    assert.strictEqual(messages.length, countWhileDetached, 'a detached handler posts nothing');
    const statusWhileDetached = handler.getStatus();
    assert.strictEqual(statusWhileDetached.lastExitCode, 0, 'the run finished normally; closing the panel did not kill it');
    assert.strictEqual(statusWhileDetached.lastRunFailed, false);

    // --- Reopening the panel picks the same service back up --------------
    panelOpen = true;
    handler.attach();
    assert.ok(
      logMessages().some(message => message.chunk.includes('fake dart started')),
      'the output from before the close is replayed'
    );
    assert.ok(
      !logMessages().some(message => message.chunk.includes('fake dart finished')),
      'output produced while the panel was closed belongs to no panel; the live status carries the outcome'
    );
    const reopenedStatus = statusMessages().at(-1).status;
    assert.strictEqual(reopenedStatus.isRunning, false);
    assert.strictEqual(reopenedStatus.lastExitCode, 0);

    // Attaching again does not duplicate the replay.
    const logsAfterReopen = logMessages().length;
    handler.attach();
    assert.strictEqual(logMessages().length, logsAfterReopen, 'attaching twice does not replay twice');
    assert.ok(statusMessages().length >= 1);

    // --- A second run reaches the reopened panel -------------------------
    await handler.startBuildRunner({ watch: true, deleteConflictingOutputs: false, buildFilter: 'lib/**.dart' });
    await waitFor(() => statusMessages().some(message => message.status.isRunning), 'the running status');
    assert.ok(
      statusMessages().some(message => message.status.isWatching),
      'the panel is told this run is a watch'
    );
    handler.stopBuildRunner();
    await waitFor(() => !handler.isRunning(), 'the watch to stop');

    // --- Deactivation stops the process ----------------------------------
    await handler.startBuildRunner({ watch: false, deleteConflictingOutputs: true, buildFilter: '' });
    assert.strictEqual(handler.isRunning(), true);
    handler.shutdown();
    await waitFor(() => !handler.isRunning(), 'shutdown to stop the process');
    assert.strictEqual(handler.isRunning(), false);

    // --- Clean Cache: refused while running, error when the folder is gone -
    await handler.startBuildRunner({ watch: false, deleteConflictingOutputs: true, buildFilter: '' });
    fs.mkdirSync(path.join(project, '.dart_tool', 'build'), { recursive: true });
    handler.clearBuildRunnerCache();
    assert.match(errors.at(-1), /running/i, 'Clean Cache refuses while a build runs');
    assert.ok(fs.existsSync(path.join(project, '.dart_tool', 'build')));
    handler.stopBuildRunner();
    await waitFor(() => !handler.isRunning(), 'the build to stop');

    // A project path that is gone must not read as "already clean".
    const missingCtx = { ...ctx, getInitialProjectPath: () => path.join(project, 'gone') };
    const missingHandler = new PanelBuildRunnerHandler(missingCtx);
    missingHandler.clearBuildRunnerCache();
    assert.match(errors.at(-1), /not found/i);
    assert.ok(!/already clean/i.test(errors.at(-1)));
    missingHandler.shutdown();

    // --- The terminal button honours watch and the checkbox --------------
    // runVisibleTask needs vscode.tasks, which this stub does not model; the
    // command it would run is what matters here, so the call is intercepted.
    const visibleTaskCalls = [];
    const taskModulePath = require.resolve('../out/infra/vscode/run-visible-task');
    const taskModule = require(taskModulePath);
    const originalRunVisibleTask = taskModule.runVisibleTask;
    taskModule.runVisibleTask = async (name, commandLine, cwd) => {
      visibleTaskCalls.push({ name, commandLine, cwd });
    };
    // The handler captured the function at import time, so re-require it fresh.
    delete require.cache[require.resolve('../out/controllers/flutter-panel-controller/handlers/panelBuildRunnerHandler')];
    const { PanelBuildRunnerHandler: ReloadedHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelBuildRunnerHandler');
    const terminalHandler = new ReloadedHandler(ctx);

    await terminalHandler.openInTerminal(true, 'lib/**.dart', false);
    assert.strictEqual(visibleTaskCalls.length, 1);
    assert.strictEqual(visibleTaskCalls[0].commandLine, 'dart run build_runner watch --build-filter="lib/**.dart"');
    assert.ok(!visibleTaskCalls[0].commandLine.includes('--delete-conflicting-outputs'), 'the checkbox is honoured');

    await terminalHandler.openInTerminal(false, '', true);
    assert.strictEqual(visibleTaskCalls[1].commandLine, 'dart run build_runner build --delete-conflicting-outputs');

    // A filter that is not a glob is refused instead of reaching the shell.
    await terminalHandler.openInTerminal(false, 'lib/**; touch /tmp/pwned', true);
    assert.strictEqual(visibleTaskCalls.length, 2, 'an unsafe filter opens no terminal');
    assert.match(errors.at(-1), /build filter/i);

    taskModule.runVisibleTask = originalRunVisibleTask;
    terminalHandler.shutdown();
  } finally {
    process.env.PATH = originalPath;
  }

  // --- The wiring that keeps the cockpit alive --------------------------
  // A source-level check, because instantiating the controller needs a whole
  // VS Code window. It pins the three things that made the cockpit deaf: the
  // handler attaches when the webview is ready, a panel close only detaches, and
  // deactivation is what stops the process.
  const controllerSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'),
    'utf8'
  );
  const panelReadyCase = controllerSource.slice(
    controllerSource.indexOf("case 'panelReady':"),
    controllerSource.indexOf("case 'selectTab':")
  );
  assert.ok(
    panelReadyCase.includes('this.buildRunnerHandler.attach()'),
    'the handler attaches when the webview is ready, not before its scripts run'
  );
  const disposeBlock = controllerSource.slice(
    controllerSource.indexOf('this.currentPanel.onDidDispose('),
    controllerSource.indexOf('// Initial state hydration')
  );
  assert.ok(disposeBlock.includes('this.buildRunnerHandler.detach()'), 'a panel close only detaches');
  assert.ok(
    !disposeBlock.includes('buildRunnerHandler.shutdown()'),
    'a panel close must not stop a running build_runner'
  );
  assert.ok(
    /showInformationMessage\(\s*'Build Runner is still running/.test(disposeBlock),
    'closing the panel says the build is still running'
  );
  assert.ok(
    controllerSource.includes('public shutdownBuildRunner()'),
    'the controller exposes a shutdown for deactivation'
  );
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.ts'), 'utf8');
  const deactivateBody = mainSource.slice(mainSource.indexOf('export async function deactivate()'));
  assert.ok(
    deactivateBody.includes('activeBuildRunnerShutdown?.()'),
    'deactivate stops a running build_runner instead of orphaning the dart process'
  );
  assert.ok(
    mainSource.includes('shutdownBuildRunner()'),
    'the controller shutdown is wired into the extension lifecycle'
  );

  assert.ok(state, 'the vscode stub was installed');
  console.log('Panel build runner handler tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
