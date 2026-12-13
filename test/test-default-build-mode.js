/**
 * Default build mode - pins that airFlutter.defaultBuildMode reaches the command a user actually
 * runs, on the panel path that is registered.
 *
 * The first version of this test drove FlutterCommandsController.selectBuildMode, which reads the
 * setting correctly but sits in a controller whose onInit registers no commands at all: it is dead
 * code. A test that passes against dead code proves nothing, so this one drives the registered
 * path end to end:
 *
 *   airFlutter.buildAPK / airFlutter.buildAppBundle  (registered in
 *   FlutterPanelControllerCommandRegistration.ts) -> buildAPK()/buildAAB() -> handleFlutterCommand
 *   -> runVisibleTask('Build APK', 'flutter build apk --<mode>')
 *
 * It asserts on the command string that would be executed, and it also pins that the registration
 * still points at those handlers, so the path cannot quietly go dead again.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const repoRoot = process.cwd();
const controllerDir = path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller');

// --- the registered path is the panel controller's, not the dead flutter-controller's ---------
const registration = fs.readFileSync(path.join(controllerDir, 'FlutterPanelControllerCommandRegistration.ts'), 'utf8');
assert.ok(/registerCommand\('airFlutter\.buildAPK',[^\n]*this\.buildAPK\(\)/.test(registration),
  'airFlutter.buildAPK must still be registered and must still call this.buildAPK()');
assert.ok(/registerCommand\('airFlutter\.buildAppBundle',[^\n]*this\.buildAAB\(\)/.test(registration),
  'airFlutter.buildAppBundle must still be registered and must still call this.buildAAB()');

const deadController = fs.readFileSync(path.join(repoRoot, 'src', 'controllers', 'flutter-controller', 'index.ts'), 'utf8');
const deadRegistrations = [...deadController.matchAll(/registerCommand\(/g)].length;
assert.strictEqual(deadRegistrations, 0,
  'FlutterCommandsController is expected to register nothing; if it starts registering commands, this test and the panel path need reviewing');

console.log('🧪 Testing airFlutter.defaultBuildMode on the registered build path...');
console.log('  ✅ airFlutter.buildAPK and airFlutter.buildAppBundle are registered against the panel handlers');

// --- fake vscode, and a controller instance carrying the panel handlers ----------------------
const state = { configured: undefined, tasks: [], errors: [] };

const fakeVscode = {
  window: {
    withProgress: async (_options, task) => task({ report: () => {} }),
    showErrorMessage: (message) => { state.errors.push(message); return Promise.resolve(undefined); },
    showInformationMessage: () => Promise.resolve(undefined),
    showWarningMessage: () => Promise.resolve(undefined),
    createTerminal: () => ({ show: () => {}, sendText: () => {} })
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: (section) => ({
      get: (key) => {
        assert.strictEqual(section, 'airFlutter', 'the setting is read from the airFlutter section');
        assert.strictEqual(key, 'defaultBuildMode', 'the setting read is defaultBuildMode');
        return state.configured;
      }
    })
  },
  commands: { registerCommand: () => ({ dispose: () => {} }) },
  ProgressLocation: { Notification: 15 },
  ViewColumn: { One: 1 },
  Uri: { file: (p) => ({ fsPath: p }), joinPath: (...p) => ({ fsPath: p.join('/') }) },
  EventEmitter: class { constructor() { this.event = () => ({ dispose: () => {} }); } fire() {} }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  if (/run-visible-task$/.test(request)) {
    return { runVisibleTask: async (title, command, cwd) => { state.tasks.push({ title, command, cwd }); } };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { FlutterPanelControllerCommands } = require(path.join(repoRoot, 'out', 'controllers', 'flutter-panel-controller', 'FlutterPanelControllerCommands.js'));

function makeController() {
  const controller = Object.create(FlutterPanelControllerCommands.prototype);
  controller.currentPanel = { webview: { postMessage: () => {} } };
  controller.extensionVersion = 'test';
  controller.showErrorMessage = (message) => state.errors.push(message);
  controller.showSuccessMessage = () => {};
  controller.getInitialProjectPath = () => repoRoot;
  controller.installApkToDevice = async () => {};
  controller.sendTextToDevice = async () => {};
  return controller;
}

async function run(id, configured) {
  state.configured = configured;
  state.tasks.length = 0;
  state.errors.length = 0;
  await makeController().handleFlutterCommand(id);
  assert.deepStrictEqual(state.errors, [], `handleFlutterCommand('${id}') reported an error: ${state.errors.join(' | ')}`);
  assert.strictEqual(state.tasks.length, 1, `handleFlutterCommand('${id}') must start exactly one task`);
  return state.tasks[0].command;
}

(async () => {
  const cases = [
    ['buildAPK', 'flutter build apk'],
    ['buildAAB', 'flutter build appbundle']
  ];

  // 1. every configured mode reaches the command, for both builds
  for (const [id, base] of cases) {
    for (const mode of ['debug', 'profile', 'release']) {
      const command = await run(id, mode);
      assert.strictEqual(command, `${base} --${mode}`,
        `with defaultBuildMode="${mode}", ${id} must run "${base} --${mode}", not "${command}"`);
    }
    console.log(`  ✅ ${id}: debug, profile and release all reach the command`);
  }

  // 2. an unset value falls back to the declared default
  for (const [id, base] of cases) {
    assert.strictEqual(await run(id, undefined), `${base} --debug`,
      `${id} must fall back to the declared default, debug`);
  }
  console.log('  ✅ unset falls back to the declared default "debug"');

  // 3. invalid values fall back the same way, and never emit a flag flutter would reject
  for (const invalid of ['banana', '', 'Release', 'release ', 'fast', null]) {
    for (const [id, base] of cases) {
      assert.strictEqual(await run(id, invalid), `${base} --debug`,
        `${id} must fall back to debug for ${JSON.stringify(invalid)}`);
    }
  }
  console.log('  ✅ invalid or empty values fall back to "debug"');

  // 4. the flag is always one of the three flutter accepts
  for (const [id] of cases) {
    const command = await run(id, 'release');
    const flag = command.split(' ').pop();
    assert.ok(['--debug', '--profile', '--release'].includes(flag), `unexpected flag ${flag}`);
  }
  console.log('  ✅ the emitted flag is always one flutter accepts');

  Module._load = originalLoad;
  console.log('\n✅ default build mode pinned on the registered path');
})().catch((error) => {
  console.error('❌ default build mode test failed');
  console.error(error);
  process.exit(1);
});
