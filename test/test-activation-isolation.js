/**
 * One controller that cannot start must not take the other surfaces with it.
 *
 * Activation used to be a single try block, panel first: a throw in the panel
 * meant the sidebar provider was never registered, and VS Code then renders an
 * empty loading view for the Air Flutter icon - the same blank screen the user
 * reported, from a completely different cause. Every component now runs in its
 * own guarded step, the failure is written to the "Air Flutter" output channel
 * with its stack, and the first one is named in a notification.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const repoRoot = path.join(__dirname, '..');
const out = (...parts) => path.join(repoRoot, 'out', ...parts);

// --- the vscode stub -------------------------------------------------------
const registered = { commands: [], webviewViews: [], outputChannels: [] };
const messages = { errors: [], information: [], warnings: [] };

function disposable() {
  return { dispose() {} };
}

class EventEmitter {
  constructor() {
    this.listeners = [];
    this.event = listener => {
      this.listeners.push(listener);
      return disposable();
    };
  }
  fire(value) {
    this.listeners.forEach(listener => listener(value));
  }
  dispose() {}
}

const uri = filePath => ({
  fsPath: filePath,
  scheme: 'file',
  path: filePath,
  toString: () => 'file://' + filePath
});

const stub = {
  EventEmitter,
  Disposable: class {
    constructor(fn) { this.dispose = fn || (() => {}); }
    static from() { return disposable(); }
  },
  Uri: {
    file: uri,
    joinPath: (base, ...parts) => uri(path.join(base.fsPath || String(base), ...parts)),
    parse: value => uri(String(value))
  },
  ViewColumn: { One: 1, Two: 2, Active: -1 },
  ProgressLocation: { Notification: 15, Window: 10, SourceControl: 1 },
  ConfigurationTarget: { Global: 1, Workspace: 2 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  CodeActionKind: { QuickFix: 'quickfix', Refactor: 'refactor', Empty: '' },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  FileType: { File: 1, Directory: 2 },
  ThemeIcon: class { constructor(id) { this.id = id; } },
  ThemeColor: class { constructor(id) { this.id = id; } },
  TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
  CodeAction: class { constructor(title, kind) { this.title = title; this.kind = kind; } },
  Diagnostic: class { constructor(range, message, severity) { this.range = range; this.message = message; this.severity = severity; } },
  Range: class { constructor(start, end) { this.start = start; this.end = end; } },
  Position: class { constructor(line, character) { this.line = line; this.character = character; } },
  Selection: class { constructor(start, end) { this.start = start; this.end = end; } },
  WorkspaceEdit: class { replace() {} insert() {} delete() {} },
  RelativePattern: class { constructor(base, pattern) { this.base = base; this.pattern = pattern; } },
  Task: class {},
  TaskScope: { Global: 1, Workspace: 2 },
  ShellExecution: class {},
  TaskDefinition: class {},
  Progress: class {},
  CancellationTokenSource: class {
    constructor() {
      this.token = { isCancellationRequested: false, onCancellationRequested: () => disposable() };
    }
  },
  window: {
    activeTextEditor: undefined,
    terminals: [],
    createOutputChannel: name => {
      const channel = {
        name,
        lines: [],
        appendLine: line => channel.lines.push(String(line)),
        append: value => channel.lines.push(String(value)),
        clear: () => { channel.lines.length = 0; },
        show: () => { channel.shown = true; },
        hide: () => undefined,
        dispose: () => undefined
      };
      registered.outputChannels.push(channel);
      return channel;
    },
    createWebviewPanel: () => ({
      webview: {
        cspSource: 'vscode-resource:',
        html: '',
        options: {},
        asWebviewUri: value => ({ toString: () => 'vscode-resource://' + (value.fsPath || '') }),
        postMessage: async () => true,
        onDidReceiveMessage: () => disposable()
      },
      reveal() {},
      onDidDispose: () => disposable(),
      onDidChangeViewState: () => disposable(),
      dispose() {}
    }),
    registerWebviewViewProvider: (id, provider) => {
      registered.webviewViews.push({ id, provider });
      return disposable();
    },
    showInformationMessage: async message => { messages.information.push(message); return undefined; },
    showWarningMessage: async message => { messages.warnings.push(message); return undefined; },
    showErrorMessage: async message => { messages.errors.push(message); return undefined; },
    showQuickPick: async () => undefined,
    showOpenDialog: async () => undefined,
    showSaveDialog: async () => undefined,
    showInputBox: async () => undefined,
    showTextDocument: async document => ({ document }),
    withProgress: async (_options, task) => task({ report() {} }),
    createStatusBarItem: () => ({ text: '', tooltip: '', command: '', show() {}, hide() {}, dispose() {} }),
    createTerminal: () => ({ sendText() {}, show() {}, dispose() {}, processId: Promise.resolve(1) }),
    createTextEditorDecorationType: () => disposable(),
    onDidChangeActiveTerminal: () => disposable(),
    visibleTextEditors: []
  },
  workspace: {
    workspaceFolders: [],
    getConfiguration: () => ({ get: (_key, fallback) => fallback, update: async () => undefined, has: () => false }),
    onDidChangeConfiguration: () => disposable(),
    onDidChangeWorkspaceFolders: () => disposable(),
    onDidSaveTextDocument: () => disposable(),
    onDidOpenTextDocument: () => disposable(),
    onDidCloseTextDocument: () => disposable(),
    createFileSystemWatcher: () => ({
      onDidCreate: () => disposable(),
      onDidDelete: () => disposable(),
      onDidChange: () => disposable(),
      dispose: () => undefined
    }),
    fs: {
      writeFile: async () => undefined,
      readFile: async () => Buffer.from(''),
      delete: async () => undefined,
      stat: async () => { throw new Error('missing'); }
    },
    openTextDocument: async filePath => ({ fileName: filePath, getText: () => '', uri: uri(String(filePath)) }),
    asRelativePath: value => String(value),
    findFiles: async () => []
  },
  commands: {
    registerCommand: (id, handler) => {
      registered.commands.push({ id, handler });
      return disposable();
    },
    executeCommand: async () => undefined,
    getCommands: async () => []
  },
  languages: {
    registerCodeActionsProvider: () => disposable(),
    createDiagnosticCollection: () => ({ set() {}, delete() {}, dispose() {} })
  },
  env: { openExternal: async () => true, clipboard: { writeText: async () => undefined, readText: async () => '' } },
  extensions: { getExtension: () => undefined, all: [] },
  tasks: { executeTask: async () => ({}) },
  l10n: { t: text => text },
  version: '1.85.0'
};

const stubPath = path.join(os.tmpdir(), `activation-isolation-${process.pid}.js`);
fs.writeFileSync(stubPath, 'module.exports = global.__activationIsolationStub;\n');
global.__activationIsolationStub = stub;
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stubPath;
  return originalResolve.call(this, request, ...rest);
};

// --- make one component throw on construction ------------------------------
// Which one is chosen by env: the status bar (which runs before both surfaces)
// by default, or the panel, so the sidebar has to survive without it.
const TARGET = process.env.AF_EXPLODE === 'panel' ? 'panel' : 'statusbar';
const exploding = message => class {
  constructor() {
    throw new Error(message);
  }
};
if (TARGET === 'panel') {
  // The barrel re-exports with a getter, so the class itself is replaced.
  const panelModule = require(out('controllers', 'flutter-panel-controller', 'FlutterPanelController.js'));
  panelModule.FlutterPanelController = exploding('panel controller blew up during construction');
} else {
  const statusBarModule = require(out('controllers', 'status-bar-controller', 'index.js'));
  const statusBarExports = statusBarModule.StatusBarController ? statusBarModule : statusBarModule.default || statusBarModule;
  if ('StatusBarController' in statusBarExports) {
    statusBarExports.StatusBarController = exploding('status bar blew up during construction');
  }
}

const { activate } = require(out('main.js'));

const context = {
  extension: { packageJSON: { version: '3.6.4' } },
  extensionPath: repoRoot,
  extensionUri: uri(repoRoot),
  globalState: {
    values: {},
    get(key, fallback) { return key in this.values ? this.values[key] : fallback; },
    async update(key, value) { this.values[key] = value; }
  },
  workspaceState: { get: (_key, fallback) => fallback, update: async () => undefined },
  subscriptions: [],
  asAbsolutePath: relative => path.join(repoRoot, relative)
};

(async () => {
  console.log('🧪 Testing that one broken controller cannot take the other surfaces down...');

  await activate(context);

  const channel = registered.outputChannels.find(entry => entry.name === 'Air Flutter');
  assert.ok(channel, 'activation has to create the "Air Flutter" output channel');
  const logged = channel.lines.join('\n');
  const component = TARGET === 'panel' ? /panel failed/i : /status bar failed/i;
  assert.ok(component.test(logged), `the failure has to be written down, got: ${logged.slice(0, 400)}`);
  assert.ok(/blew up during construction/.test(logged), 'the logged failure has to carry the real message');
  assert.ok(
    /\n\s+at /.test(logged),
    'the logged failure has to carry the stack, not just the sentence'
  );

  assert.strictEqual(
    messages.errors.length,
    1,
    `exactly one notification may name the first failure, got ${JSON.stringify(messages.errors)}`
  );
  assert.ok(
    new RegExp(TARGET === 'panel' ? 'panel' : 'status bar', 'i').test(messages.errors[0]),
    `the notification has to name the component, got: ${messages.errors[0]}`
  );
  assert.ok(/output channel/i.test(messages.errors[0]), 'the notification has to point at the output channel');

  // The sidebar is the surface the activity bar opens: it must be registered
  // whatever else failed.
  const sidebar = registered.webviewViews.find(entry => entry.id === 'air-flutter-panel');
  assert.ok(sidebar, 'the sidebar provider has to be registered even when another component fails');
  assert.strictEqual(typeof sidebar.provider.resolveWebviewView, 'function');

  const ids = registered.commands.map(entry => entry.id);
  if (TARGET === 'statusbar') {
    // A failure before both surfaces must cost neither of them.
    assert.ok(
      ids.some(id => /openFlutterPanel/.test(id)),
      `the panel command has to exist when another controller failed, got: ${ids.slice(0, 10).join(', ')}`
    );
    assert.ok(ids.length > 5, `the other controllers have to keep registering, got ${ids.length} command(s)`);
  } else {
    // With the panel itself dead, everything else still registers.
    assert.ok(
      ids.length > 5,
      `the other controllers have to keep registering without the panel, got ${ids.length} command(s)`
    );
  }

  console.log(`✅ A failing ${TARGET === 'panel' ? 'panel' : 'status bar'} is isolated, logged, and named once.`);

  // The other direction is a separate process: a panel that cannot start must
  // not take the sidebar with it.
  if (TARGET === 'statusbar') {
    const { spawnSync } = require('child_process');
    const child = spawnSync(process.execPath, [__filename], {
      env: { ...process.env, AF_EXPLODE: 'panel' },
      encoding: 'utf8',
      timeout: 60000
    });
    assert.strictEqual(child.status, 0, `the panel-failure scenario failed: ${child.stdout}${child.stderr}`);
    console.log('✅ The panel-failure scenario passes too: the sidebar survives a dead panel.');
  }
})().then(() => {
  // The sidebar's poll timer keeps the loop alive; this suite is done.
  process.exit(0);
}).catch(error => {
  console.error(error);
  process.exit(1);
});
