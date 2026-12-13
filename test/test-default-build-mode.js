/**
 * Default build mode - pins that airFlutter.defaultBuildMode drives the build-mode quick pick.
 *
 * The setting is declared in package.json with a default of "debug" and, before this test, was
 * read nowhere: selectBuildMode always opened the picker with the same three plain strings and no
 * pre-selection. The test drives the compiled controller with a fake `vscode` module, so it proves
 * the real method's behaviour rather than the shape of its source:
 *
 *   1. a configured mode is the item the picker opens on, and is what the picker returns;
 *   2. an unset value falls back to the declared default, "debug";
 *   3. an invalid value falls back the same way instead of breaking the picker;
 *   4. the three mode labels the build commands forward are unchanged.
 */
const assert = require('assert');
const path = require('path');
const Module = require('module');

const repoRoot = process.cwd();

// --- fake vscode -------------------------------------------------------------------------
const state = { configured: undefined, picked: null, offered: null, placeholder: null };

const fakeVscode = {
  window: {
    showQuickPick: async (items, options) => {
      state.offered = items;
      state.placeholder = options && options.placeHolder;
      if (state.picked === null) return undefined;
      if (typeof state.picked === 'number') return items[state.picked];
      return items.find((item) => (item.label || item) === state.picked);
    },
    showInformationMessage: () => undefined,
    showErrorMessage: () => undefined,
    showWarningMessage: () => undefined,
    createTerminal: () => ({ show: () => {}, sendText: () => {} }),
    withProgress: async (_options, task) => task({ report: () => {} })
  },
  workspace: {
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
  return originalLoad.call(this, request, parent, isMain);
};

const { FlutterCommandsController } = require(path.join(repoRoot, 'out', 'controllers', 'flutter-controller', 'index.js'));

// --- helpers ----------------------------------------------------------------------------
const MODES = ['debug', 'profile', 'release'];

async function pickWith(configured, pick) {
  state.configured = configured;
  state.picked = pick;
  state.offered = null;
  const controller = new FlutterCommandsController({ subscriptions: [] });
  const mode = await controller.selectBuildMode();
  return { mode, offered: state.offered, placeholder: state.placeholder };
}

console.log('🧪 Testing airFlutter.defaultBuildMode in the build-mode picker...');

(async () => {
  let checks = 0;

  // 1. a configured mode is offered first, labelled default, and is what the picker returns
  for (const configured of MODES) {
    const { mode, offered, placeholder } = await pickWith(configured, 0);
    assert.deepStrictEqual(offered.map((item) => item.label), [configured, ...MODES.filter((m) => m !== configured)],
      `configured "${configured}" must be offered first, the other two after it`);
    assert.strictEqual(offered[0].description, 'default', 'the pre-selected item is labelled default');
    assert.strictEqual(offered.slice(1).filter((item) => item.description).length, 0,
      'only the default carries the label');
    assert.strictEqual(mode, configured, `picking the pre-selected item returns "${configured}"`);
    assert.strictEqual(placeholder, 'Select build mode', 'the placeholder is unchanged');
    checks += 1;
    console.log(`  ✅ defaultBuildMode="${configured}": offered first, labelled default, returns "${mode}"`);
  }

  // 2. an unset value falls back to the declared default
  const unset = await pickWith(undefined, 0);
  assert.strictEqual(unset.offered[0].label, 'debug', 'unset falls back to the declared default, debug');
  assert.strictEqual(unset.mode, 'debug', 'and picking it builds in debug');
  checks += 1;
  console.log('  ✅ unset falls back to the declared default "debug"');

  // 3. an invalid value falls back the same way instead of breaking the picker
  for (const invalid of ['banana', '', 'Release', 'release ', null]) {
    const result = await pickWith(invalid, 0);
    assert.deepStrictEqual(result.offered.map((item) => item.label), MODES,
      `invalid value ${JSON.stringify(invalid)} must still offer the three modes in order`);
    assert.strictEqual(result.offered[0].label, 'debug', `invalid value ${JSON.stringify(invalid)} falls back to debug`);
    assert.strictEqual(result.mode, 'debug', 'and the picker still returns a usable mode');
    checks += 1;
  }
  console.log('  ✅ invalid or empty values fall back to "debug" and the picker still works');

  // 4. cancelling still returns nothing, so buildAPK/buildAppBundle abort as before
  const cancelled = await pickWith('release', null);
  assert.strictEqual(cancelled.mode, undefined, 'cancelling the picker returns undefined');
  checks += 1;
  console.log('  ✅ cancelling the picker still returns undefined');

  // 5. the labels the build commands forward are unchanged
  const { offered } = await pickWith('release', 0);
  assert.deepStrictEqual(offered.map((item) => item.label).sort(), [...MODES].sort(),
    'the picker offers exactly debug, profile and release');
  checks += 1;
  console.log('  ✅ the three build-mode labels are unchanged');

  console.log(`\n✅ default build mode pinned (${checks} checks)`);
  Module._load = originalLoad;
})().catch((error) => {
  console.error('❌ default build mode test failed');
  console.error(error);
  process.exit(1);
});
