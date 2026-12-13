/**
 * Flutter command ids - a generic guard against a call site forwarding an id the switch does not
 * handle.
 *
 * Build App Bundle did nothing on the shipped build: buildAAB() forwarded 'buildAppBundle' while
 * the switch in handleFlutterCommand only has `case 'buildAAB'`, so it fell through to the default
 * arm, showed "Unknown command: buildAppBundle" and returned without ever starting a task. No test
 * noticed because nothing executed that path.
 *
 * This test closes the whole class of mismatch, not just that one id:
 *
 *   1. it collects every `handleFlutterCommand('<id>')` call site in src/;
 *   2. it proves each id is a case label in the handleFlutterCommand switch (source check);
 *   3. it then EXECUTES the switch for every one of those ids with a fake vscode module and fails
 *      if any id reaches the default arm, which is what shows "Unknown command" to the user.
 *
 * Step 3 is the part that would have caught the bug: it drives the real method, so a new call site
 * with a mistyped id fails here instead of in front of the user.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const repoRoot = process.cwd();
const controllerDir = path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller');

// --- collect the call sites and the handled labels from the sources -----------------------
function sources() {
  const files = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.ts')) files.push(full);
    }
  };
  walk(path.join(repoRoot, 'src'));
  return files.sort();
}

const callSites = new Map(); // id -> [file:line]
for (const file of sources()) {
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(/handleFlutterCommand\('([^']+)'\)/g)) {
    const where = `${path.relative(repoRoot, file)}:${text.slice(0, match.index).split('\n').length}`;
    if (!callSites.has(match[1])) callSites.set(match[1], []);
    callSites.get(match[1]).push(where);
  }
}

const switchSource = fs.readFileSync(path.join(controllerDir, 'FlutterPanelControllerCommands.ts'), 'utf8');
const switchBody = switchSource.slice(switchSource.indexOf('async handleFlutterCommand'));
const handled = new Set([...switchBody.matchAll(/case '([^']+)':/g)].map((m) => m[1]));

console.log('🧪 Testing that every forwarded flutter command id is handled by the switch...');
console.log(`  · ${callSites.size} forwarded id(s) found in ${sources().length} source file(s), ${handled.size} handled by the switch`);

assert.ok(callSites.size > 0, 'no handleFlutterCommand call sites were found, so this guard would prove nothing');
assert.ok(handled.size > 0, 'the handleFlutterCommand switch has no case labels');

// --- 2. every forwarded id is a case label ------------------------------------------------
const unhandled = [...callSites.keys()].filter((id) => !handled.has(id));
assert.deepStrictEqual(unhandled, [],
  `these ids are forwarded but the switch has no case for them: ${unhandled
    .map((id) => `${id} (from ${callSites.get(id).join(', ')})`).join('; ')}`);
console.log(`  ✅ all ${callSites.size} forwarded ids are case labels in the switch`);

// --- 3. executing the switch never reaches the default arm --------------------------------
const calls = { tasks: [], errors: [], success: [], messages: [], installs: 0, texts: 0 };

const fakeVscode = {
  window: {
    withProgress: async (_options, task) => task({ report: () => {} }),
    showErrorMessage: (message) => { calls.errors.push(message); return Promise.resolve(undefined); },
    showInformationMessage: (message) => { calls.success.push(message); return Promise.resolve(undefined); },
    showWarningMessage: () => Promise.resolve(undefined),
    createTerminal: () => ({ show: () => {}, sendText: () => {} }),
    createWebviewPanel: () => ({ webview: { postMessage: (m) => calls.messages.push(m) }, reveal: () => {}, onDidDispose: () => {} })
  },
  workspace: {
    workspaceFolders: undefined,
    getConfiguration: () => ({ get: () => undefined })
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
    return {
      runVisibleTask: async (title, command, cwd) => {
        calls.tasks.push({ title, command, cwd });
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { FlutterPanelControllerCommands } = require(path.join(repoRoot, 'out', 'controllers', 'flutter-panel-controller', 'FlutterPanelControllerCommands.js'));

function makeController() {
  const controller = Object.create(FlutterPanelControllerCommands.prototype);
  controller.currentPanel = { webview: { postMessage: (m) => calls.messages.push(m) } };
  controller.extensionVersion = 'test';
  controller.showErrorMessage = (message) => calls.errors.push(message);
  controller.showSuccessMessage = (message) => calls.success.push(message);
  controller.postStatus = () => {};
  controller.getInitialProjectPath = () => repoRoot;
  controller.installApkToDevice = async () => { calls.installs += 1; };
  controller.sendTextToDevice = async () => { calls.texts += 1; };
  return controller;
}

(async () => {
  for (const id of callSites.keys()) {
    calls.tasks.length = 0;
    calls.errors.length = 0;
    const controller = makeController();
    await controller.handleFlutterCommand(id);
    assert.deepStrictEqual(calls.errors, [],
      `handleFlutterCommand('${id}') reached the default arm and showed the user: ${calls.errors.join(' | ')}`);
  }
  console.log(`  ✅ executing the switch for all ${callSites.size} forwarded ids never hits "Unknown command"`);

  // the id Build App Bundle forwards must build an app bundle, not an apk
  // (the build-mode flag comes from airFlutter.defaultBuildMode, unset here, so --debug)
  calls.tasks.length = 0;
  await makeController().handleFlutterCommand('buildAAB');
  assert.strictEqual(calls.tasks.length, 1, 'buildAAB must start exactly one task');
  assert.strictEqual(calls.tasks[0].command, 'flutter build appbundle --debug',
    `buildAAB must run "flutter build appbundle --debug", not "${calls.tasks[0].command}"`);
  console.log(`  ✅ buildAAB starts: ${calls.tasks[0].command}`);

  // and every other id that runs a CLI command still runs the right one
  const expected = {
    runFlutterDoctor: 'flutter doctor',
    getPackages: 'flutter pub get',
    upgradePackages: 'flutter pub upgrade',
    cleanProject: 'flutter clean',
    runApp: 'flutter run',
    buildAPK: 'flutter build apk --debug',
    buildAAB: 'flutter build appbundle --debug'
  };
  for (const [id, command] of Object.entries(expected)) {
    calls.tasks.length = 0;
    await makeController().handleFlutterCommand(id);
    assert.deepStrictEqual(calls.tasks.map((t) => t.command), [command],
      `handleFlutterCommand('${id}') must run "${command}"`);
  }
  console.log(`  ✅ all ${Object.keys(expected).length} CLI command ids still run their own command`);

  Module._load = originalLoad;
  console.log('\n✅ flutter command ids pinned');
})().catch((error) => {
  console.error('❌ flutter command id guard failed');
  console.error(error);
  process.exit(1);
});
