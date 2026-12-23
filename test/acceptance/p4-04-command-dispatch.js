'use strict';
/**
 * Area 4 — Command dispatch.
 *
 * Contract under test: every command id the panel can dispatch reaches a real
 * handler. The id list is read from the webview sources themselves (every
 * `airFlutter.executeFlutterCommand('...')` in the markup), plus
 * `buildAppBundle`, which the `airFlutter.buildAppBundle` palette command hands
 * to the same dispatcher.
 *
 * The dispatcher is called on the real prototype with a recording `this`, and
 * `runVisibleTask` is swapped for a recorder, so the assertion is about which
 * handler ran and with what command line, not about whether an error surfaced.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  repoRoot,
  out,
  acheck,
  finish,
  tempDir,
  walk,
  installVscodeStub
} = require('./helpers');

const restoreVscode = installVscodeStub();

const { runVisibleTask: realRunVisibleTask } = require(out('infra', 'vscode', 'run-visible-task'));
const { FlutterPanelController } = require(out('controllers', 'flutter-panel-controller', 'FlutterPanelController'));

const runVisibleTaskModule = require(out('infra', 'vscode', 'run-visible-task'));

/** Every command id the webview can post. */
function webviewCommandIds() {
  const ids = new Set();
  const roots = [path.join(repoRoot, 'media'), path.join(repoRoot, 'src')];
  const files = [];
  const collect = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) collect(full);
      else if (/\.(js|ts|html)$/.test(entry.name)) files.push(full);
    }
  };
  roots.forEach(collect);
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    // Two shapes, one contract: the inline onclick form the panel used before the
    // CSP change, and the delegated data-air-action/data-air-arg form it uses now.
    for (const match of text.matchAll(/executeFlutterCommand\('([^']+)'\)|data-air-action="executeFlutterCommand"\s+data-air-arg="([^"]+)"/g)) {
      const id = match[1] || match[2];
      if (id !== '${commandId}') ids.add(id);
    }
  }
  // The palette command airFlutter.buildAppBundle forwards this id.
  ids.add('buildAppBundle');
  return [...ids].sort();
}

function makeDispatcher() {
  const state = { errors: [], successes: [], statuses: [], tasks: [], handlers: [] };

  const target = Object.create(FlutterPanelController.prototype);
  Object.assign(target, {
    currentPanel: { webview: { postMessage: async () => true } },
    showErrorMessage: message => { state.errors.push(String(message)); },
    showSuccessMessage: message => { state.successes.push(String(message)); },
    postStatus: (message, type) => { state.statuses.push({ message: String(message), type }); },
    getInitialProjectPath: () => tempDir('af-p4-dispatch-'),
    installApkToDevice: async () => { state.handlers.push('installApkToDevice'); },
    sendTextToDevice: async () => { state.handlers.push('sendTextToDevice'); }
  });

  const proxy = new Proxy(target, {
    get(object, property) {
      if (property in object) return object[property];
      return (...args) => {
        state.handlers.push(String(property));
        return Promise.resolve(undefined);
      };
    }
  });

  return { proxy, state };
}

async function main() {
  const ids = webviewCommandIds();
  assert.ok(ids.includes('buildAppBundle'), 'the command id list lost buildAppBundle');
  assert.ok(ids.length >= 8, `only found ${ids.length} command ids: ${ids.join(', ')}`);

  for (const id of ids) {
    await acheck(`command ${id} reaches a real handler`, async () => {
      const { proxy, state } = makeDispatcher();
      runVisibleTaskModule.runVisibleTask = async (name, commandLine) => {
        state.tasks.push({ name, commandLine });
      };
      try {
        await FlutterPanelController.prototype.handleFlutterCommand.call(proxy, id);
      } finally {
        runVisibleTaskModule.runVisibleTask = realRunVisibleTask;
      }

      const unknown = state.errors.filter(message => /Unknown command/i.test(message));
      assert.deepStrictEqual(unknown, [], `dispatcher rejected the id: ${unknown.join(' | ')}`);
      const reached = state.tasks.length + state.handlers.length;
      assert.ok(reached > 0, 'no handler ran and no task was started');
    });
  }

  await acheck('buildAppBundle builds an app bundle (the named defect)', async () => {
    const { proxy, state } = makeDispatcher();
    runVisibleTaskModule.runVisibleTask = async (name, commandLine) => {
      state.tasks.push({ name, commandLine });
    };
    try {
      await FlutterPanelController.prototype.handleFlutterCommand.call(proxy, 'buildAppBundle');
    } finally {
      runVisibleTaskModule.runVisibleTask = realRunVisibleTask;
    }
    assert.deepStrictEqual(state.errors.filter(message => /Unknown command/i.test(message)), [], 'still reports Unknown command: buildAppBundle');
    const command = state.tasks.map(task => task.commandLine).join(' ; ');
    assert.ok(/flutter build appbundle/.test(command), `no appbundle build ran; got ${JSON.stringify(command)}`);
  });

  await acheck('the palette command airFlutter.buildAppBundle is wired to that id', async () => {
    const source = fs.readFileSync(path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'), 'utf8');
    assert.ok(
      /registerCommand\('airFlutter\.buildAppBundle'/.test(source),
      'the palette command is no longer registered'
    );
    const handler = source.slice(source.indexOf("registerCommand('airFlutter.buildAppBundle'"));
    assert.ok(
      /buildAAB\(\)|buildAppBundle/.test(handler.slice(0, 200)),
      'the palette command no longer reaches the app bundle build'
    );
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
