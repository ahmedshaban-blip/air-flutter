/**
 * Pins src/mcp/wizard.ts before it is split.
 *
 * The wizard is a six-step QuickPick flow with no test that drives it: the existing MCP tests check
 * the catalog, the adapters and the panel wiring, not the flow that collects answers and writes the
 * files. This runs the real wizard against a scripted set of answers, in a temp workspace, and
 * compares both the install summary and the exact file it writes against a snapshot recorded from
 * the code as it behaves today.
 *
 * Run with RECORD=1 to rewrite the snapshot from current behaviour.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const snapshotPath = path.join(repoRoot, '.refactor-wizard-before.json');

// --- a stubbed vscode, just enough for the wizard ----------------------------------------------
const calls = { quickPick: [], inputBox: [], info: [], warning: [], error: [] };

function pickBy(items, predicate) {
  return items.find(predicate);
}

const vscodeStub = {
  window: {
    showQuickPick: async (items, options = {}) => {
      const title = options.title || '';
      calls.quickPick.push(title);
      const list = Array.isArray(items) ? items : [];
      if (title.includes('Step 1')) {
        return [pickBy(list, (i) => i.adapter && i.adapter.id === 'copilot')];
      }
      if (title.includes('Step 2')) {
        const item = pickBy(list, (i) => i.scope === 'workspace');
        return item;
      }
      if (title.includes('Step 3')) {
        return [pickBy(list, (i) => i.server && i.server.id === 'pubdev-mcp')];
      }
      if (title.includes('Add instructions?')) {
        return pickBy(list, (i) => i.action === 'skip');
      }
      throw new Error('unscripted QuickPick: ' + title);
    },
    showInputBox: async (options = {}) => {
      calls.inputBox.push(options.title || '');
      throw new Error('unscripted InputBox: ' + (options.title || ''));
    },
    showInformationMessage: async (message, options, ...buttons) => {
      calls.info.push(message);
      if (message.includes('Review & Write')) {
        return 'Write integration files';
      }
      if (message.includes('.gitignore')) {
        return 'Skip';
      }
      return undefined;
    },
    showWarningMessage: async (message, options, ...buttons) => {
      calls.warning.push(message);
      if (message.includes('Missing prerequisite')) {
        return 'Continue anyway';
      }
      if (message.includes('plaintext')) {
        return 'I understand';
      }
      return undefined;
    },
    showErrorMessage: async (message) => {
      calls.error.push(message);
      return undefined;
    },
    createOutputChannel: () => ({
      appendLine() {},
      append() {},
      show() {},
      clear() {},
      dispose() {}
    }),
    withProgress: async (options, task) => task({ report() {} }, { isCancellationRequested: false })
  },
  workspace: {
    workspaceFolders: [],
    openTextDocument: async () => ({})
  },
  commands: { executeCommand: async () => undefined },
  Uri: { file: (p) => ({ fsPath: p, toString: () => 'file://' + p }) },
  ProgressLocation: { Notification: 15 },
  QuickPickItemKind: { Separator: -1, Default: 0 },
  ViewColumn: { One: 1 }
};

const stubPath = path.join(os.tmpdir(), '__wizard_vscode_stub.js');
fs.writeFileSync(stubPath, 'module.exports = global.__WIZARD_VSCODE__;');
global.__WIZARD_VSCODE__ = vscodeStub;
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stubPath;
  return originalResolve.call(this, request, ...rest);
};

const { McpWizard } = require(path.join(repoRoot, 'out', 'mcp', 'wizard.js'));

/**
 * Record fields JSON would drop as markers: functions and undefined.
 *
 * `backupPath` is undefined on a first write, so a raw snapshot loses the key entirely and a split
 * that stopped setting it would pass. Same trap as the ten validate callbacks in the catalog pin.
 */
function normalize(value, workspaceRoot) {
  if (typeof value === 'function') {
    return `function:${value.name || 'anonymous'}`;
  }
  if (value === undefined) {
    return '<undefined>';
  }
  if (Array.isArray(value)) {
    return value.map((v) => normalize(v, workspaceRoot));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = normalize(value[key], workspaceRoot);
    }
    return out;
  }
  if (typeof value === 'string' && workspaceRoot) {
    return value.split(workspaceRoot).join('<workspace>');
  }
  return value;
}

function firstDifference(actual, expected, at = '') {
  if (actual === expected) return null;
  if (typeof actual !== typeof expected || actual === null || expected === null) {
    return `${at || '<root>'}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`;
  }
  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) return `${at || '<root>'}: array vs non-array`;
    if (actual.length !== expected.length) return `${at || '<root>'}: length ${actual.length} !== ${expected.length}`;
    for (let i = 0; i < expected.length; i++) {
      const diff = firstDifference(actual[i], expected[i], `${at}[${i}]`);
      if (diff) return diff;
    }
    return null;
  }
  if (typeof expected === 'object') {
    const a = Object.keys(actual).sort().join('\u0000');
    const e = Object.keys(expected).sort().join('\u0000');
    if (a !== e) return `${at || '<root>'}: keys [${Object.keys(actual).sort().join(', ')}] !== [${Object.keys(expected).sort().join(', ')}]`;
    for (const key of Object.keys(expected).sort()) {
      const diff = firstDifference(actual[key], expected[key], at ? `${at}.${key}` : key);
      if (diff) return diff;
    }
    return null;
  }
  return `${at || '<root>'}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`;
}

(async () => {
  console.log('🧪 Testing the MCP wizard flow...');

  // The exported surface, so a split cannot quietly drop or rename a step. Walks the prototype
  // chain on purpose: moving a step onto a base class is allowed, losing one is not.
  const surface = [];
  const seen = new Set();
  for (let proto = McpWizard.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor' || seen.has(name)) continue;
      seen.add(name);
      surface.push(`${name}/${proto[name].length}`);
    }
  }
  surface.sort();

  const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-pin-'));
  vscodeStub.workspace.workspaceFolders = [
    { name: 'proj', index: 0, uri: { fsPath: workspaceRoot, toString: () => 'file://' + workspaceRoot } }
  ];

  const context = {
    subscriptions: [],
    globalState: {
      get: (key, fallback) => (key === 'airFlutter.mcp.secretNoticeAcknowledged' ? true : fallback),
      update: async () => undefined,
      keys: () => []
    },
    extensionPath: repoRoot,
    extension: { packageJSON: { version: '3.6.2' } }
  };

  const wizard = new McpWizard(context);
  const summary = await wizard.run();

  // Everything the run wrote, relative to the temp workspace.
  const written = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(full);
      } else {
        written[path.relative(workspaceRoot, full).replace(/\\/g, '/')] = fs.readFileSync(full, 'utf8');
      }
    }
  };
  walk(workspaceRoot);

  const actual = {
    surface,
    summary: normalize(summary, workspaceRoot),
    written: normalize(written, workspaceRoot),
    prompts: { quickPick: calls.quickPick, info: calls.info, warning: calls.warning, error: calls.error }
  };

  if (process.env.RECORD === '1') {
    fs.writeFileSync(
      snapshotPath,
      JSON.stringify(
        {
          note: 'Recorded from out/mcp/wizard.js at commit 3e404ec before the wizard was split. One scripted run: copilot adapter, workspace scope, pubdev-mcp, instructions skipped, prerequisites waived, gitignore skipped. Paths under the temp workspace are recorded as <workspace>.',
          ...actual
        },
        null,
        2
      ) + '\n'
    );
    console.log('recorded snapshot:', Object.keys(written).join(', ') || '(no files written)');
    console.log('summary:', JSON.stringify(summary));
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
    return;
  }

  const expected = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  for (const key of ['surface', 'summary', 'written', 'prompts']) {
    const diff = firstDifference(actual[key], expected[key]);
    assert.strictEqual(diff, null, `the wizard's ${key} changed - first difference at ${diff}`);
  }
  assert.strictEqual(actual.summary.cancelled, false, 'the scripted run should complete');
  assert.strictEqual(actual.summary.results.length, 1, 'one adapter, one written file');
  assert.strictEqual(actual.prompts.error.length, 0, 'no error notifications during the run');
  assert.ok(Object.keys(actual.written).length > 0, 'the run wrote nothing');
  console.log(`  ✓ ${actual.surface.length} methods with unchanged arity`);
  console.log(`  ✓ run() wrote ${Object.keys(actual.written).join(', ')}`);
  console.log(`  ✓ summary and prompts match the snapshot (${actual.prompts.quickPick.length} QuickPick steps)`);

  fs.rmSync(workspaceRoot, { recursive: true, force: true });
  console.log('🎉 Wizard flow pin passed!');
})().catch((error) => {
  console.error('❌', error && error.message ? error.message : error);
  process.exit(1);
});
