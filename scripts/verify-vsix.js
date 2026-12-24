#!/usr/bin/env node
/**
 * Refuses to call a vsix shippable unless it can actually load.
 *
 * A package built with `vsce package --no-dependencies` carries no
 * node_modules. The extension declares five runtime dependencies and out/
 * requires them at module load, so main.js throws "Cannot find module
 * 'local-devices'" before activate() runs: the extension never activates, every
 * command does nothing, and the views sit on an empty loading state. Nothing in
 * the packaging step noticed.
 *
 * Usage:
 *   node scripts/verify-vsix.js <path-to.vsix>
 *   node scripts/verify-vsix.js            (the newest *.vsix in the repo root)
 *
 * Exits non-zero with the reason, so a build that would ship a dead package
 * fails instead of handing over an artifact.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const pkg = require(path.join(repoRoot, 'package.json'));
const RUNTIME_DEPS = Object.keys(pkg.dependencies || {});
// A floor, not the gate: the real gate is "every runtime dependency is present
// and activate() runs". This repo's runtime closure (13 packages) plus out/ and
// media/ lands around 660 files, so anything near the bare 284 of a
// --no-dependencies package is caught here before the dependency check runs.
const MINIMUM_FILE_COUNT = 500;

function fail(message) {
  console.error(`❌ vsix check failed: ${message}`);
  process.exit(1);
}

function findVsix(argument) {
  if (argument) {
    return path.resolve(argument);
  }
  const candidates = fs
    .readdirSync(repoRoot)
    .filter(name => name.endsWith('.vsix'))
    .map(name => path.join(repoRoot, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (candidates.length === 0) {
    fail('no .vsix found in the repo root; pass a path');
  }
  return candidates[0];
}

/** Extracts the archive without needing unzip(1) on the host. */
function extract(vsixPath, destination) {
  const python = spawnSync('python3', ['-c', `
import sys, zipfile
zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])
`, vsixPath, destination], { encoding: 'utf8' });
  if (python.status !== 0) {
    fail(`could not extract ${vsixPath}: ${python.stderr || python.stdout}`);
  }
}

function countFiles(directory) {
  let total = 0;
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else total += 1;
    }
  };
  walk(directory);
  return total;
}

/**
 * Loads the packaged extension the way VS Code does: require its main module,
 * call activate(), and report anything that stopped it.
 */
function proveActivation(extensionRoot) {
  const probe = path.join(os.tmpdir(), `verify-vsix-activate-${process.pid}.js`);
  const stub = path.join(os.tmpdir(), `verify-vsix-vscode-${process.pid}.js`);
  fs.writeFileSync(stub, `
const disposable = () => ({ dispose() {} });
class EventEmitter {
  constructor() { this.listeners = []; this.event = fn => { this.listeners.push(fn); return disposable(); }; }
  fire(value) { this.listeners.forEach(fn => fn(value)); }
  dispose() {}
}
const uri = filePath => ({ fsPath: filePath, scheme: 'file', path: filePath, toString: () => 'file://' + filePath });
const commands = [];
module.exports = {
  EventEmitter,
  Disposable: class { constructor(fn) { this.dispose = fn || (() => {}); } static from() { return disposable(); } },
  Uri: { file: uri, joinPath: (base, ...parts) => uri(require('path').join(base.fsPath || String(base), ...parts)), parse: v => uri(String(v)) },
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
  Task: class {}, TaskScope: { Global: 1, Workspace: 2 }, ShellExecution: class {}, TaskDefinition: class {}, Progress: class {},
  CancellationTokenSource: class { constructor() { this.token = { isCancellationRequested: false, onCancellationRequested: () => disposable() }; } },
  window: {
    activeTextEditor: undefined, terminals: [], visibleTextEditors: [],
    createOutputChannel: name => ({ name, lines: [], appendLine(line) { this.lines.push(String(line)); }, append() {}, clear() {}, show() {}, hide() {}, dispose() {} }),
    createWebviewPanel: () => ({ webview: { cspSource: 'vscode-resource:', html: '', options: {}, asWebviewUri: v => ({ toString: () => 'vscode-resource://' + (v.fsPath || '') }), postMessage: async () => true, onDidReceiveMessage: () => disposable() }, reveal() {}, onDidDispose: () => disposable(), onDidChangeViewState: () => disposable(), dispose() {} }),
    registerWebviewViewProvider: () => disposable(),
    showInformationMessage: async () => undefined,
    showWarningMessage: async () => undefined,
    showErrorMessage: async () => undefined,
    showQuickPick: async () => undefined,
    showOpenDialog: async () => undefined,
    showSaveDialog: async () => undefined,
    showInputBox: async () => undefined,
    showTextDocument: async d => ({ document: d }),
    withProgress: async (_o, task) => task({ report() {} }),
    createStatusBarItem: () => ({ text: '', tooltip: '', command: '', show() {}, hide() {}, dispose() {} }),
    createTerminal: () => ({ sendText() {}, show() {}, dispose() {}, processId: Promise.resolve(1) }),
    createTextEditorDecorationType: () => disposable(),
    onDidChangeActiveTerminal: () => disposable()
  },
  workspace: {
    workspaceFolders: [],
    getConfiguration: () => ({ get: (_k, d) => d, update: async () => undefined, has: () => false }),
    onDidChangeConfiguration: () => disposable(),
    onDidChangeWorkspaceFolders: () => disposable(),
    onDidSaveTextDocument: () => disposable(),
    onDidOpenTextDocument: () => disposable(),
    onDidCloseTextDocument: () => disposable(),
    createFileSystemWatcher: () => ({ onDidCreate: () => disposable(), onDidDelete: () => disposable(), onDidChange: () => disposable(), dispose() {} }),
    fs: { writeFile: async () => undefined, readFile: async () => Buffer.from(''), delete: async () => undefined, stat: async () => { throw new Error('missing'); } },
    openTextDocument: async p => ({ fileName: p, getText: () => '', uri: uri(String(p)) }),
    asRelativePath: v => String(v),
    findFiles: async () => []
  },
  commands: { registerCommand: (id, handler) => { commands.push(id); return disposable(); }, executeCommand: async () => undefined, getCommands: async () => [] },
  languages: { registerCodeActionsProvider: () => disposable(), createDiagnosticCollection: () => ({ set() {}, delete() {}, dispose() {} }) },
  env: { openExternal: async () => true, clipboard: { writeText: async () => undefined, readText: async () => '' } },
  extensions: { getExtension: () => undefined, all: [] },
  tasks: { executeTask: async () => ({}) },
  l10n: { t: t => t },
  version: '1.85.0',
  __registeredCommands: commands
};
`);

  fs.writeFileSync(probe, `
const path = require('path');
const Module = require('module');
const stubPath = ${JSON.stringify(stub)};
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stubPath;
  return originalResolve.call(this, request, ...rest);
};
const root = ${JSON.stringify(extensionRoot)};
const vscode = require(stubPath);
const main = require(path.join(root, 'out', 'main.js'));
const context = {
  extension: { packageJSON: require(path.join(root, 'package.json')) },
  extensionPath: root,
  extensionUri: vscode.Uri.file(root),
  globalState: { values: {}, get(k, d) { return k in this.values ? this.values[k] : d; }, async update(k, v) { this.values[k] = v; } },
  workspaceState: { get: (_k, d) => d, update: async () => undefined },
  subscriptions: [],
  asAbsolutePath: p => path.join(root, p)
};
main.activate(context).then(() => {
  console.log('ACTIVATED commands=' + vscode.__registeredCommands.length);
  process.exit(0);
}).catch(error => {
  console.log('ACTIVATION_THREW ' + (error && (error.stack || error.message)));
  process.exit(1);
});
`);

  const result = spawnSync(process.execPath, [probe], { encoding: 'utf8', timeout: 90000, cwd: extensionRoot });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  try { fs.unlinkSync(probe); fs.unlinkSync(stub); } catch {}
  return { status: result.status, output };
}

function main() {
  const vsixPath = findVsix(process.argv[2]);
  const unpacked = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-vsix-'));
  extract(vsixPath, unpacked);

  const extensionRoot = path.join(unpacked, 'extension');
  if (!fs.existsSync(extensionRoot)) {
    fail(`${vsixPath} has no extension/ directory`);
  }

  const fileCount = countFiles(extensionRoot);
  if (fileCount < MINIMUM_FILE_COUNT) {
    fail(
      `${fileCount} files in the package, fewer than ${MINIMUM_FILE_COUNT}: the runtime dependencies are almost certainly missing. Build with "npm ci && npm run package" (never "vsce package --no-dependencies").`
    );
  }

  const missingDeps = RUNTIME_DEPS.filter(name => !fs.existsSync(path.join(extensionRoot, 'node_modules', name, 'package.json')));
  if (missingDeps.length > 0) {
    fail(
      `the package has no node_modules for: ${missingDeps.join(', ')}. The extension would throw "Cannot find module" before activate() and never load.`
    );
  }

  const activation = proveActivation(extensionRoot);
  if (/Cannot find module/.test(activation.output)) {
    fail(`the packaged extension cannot load its own modules:\n${activation.output.trim().split('\n').slice(0, 6).join('\n')}`);
  }
  if (activation.status !== 0 || !/ACTIVATED commands=\d+/.test(activation.output)) {
    fail(`activate() did not run from the packaged extension:\n${activation.output.trim().split('\n').slice(0, 8).join('\n')}`);
  }
  const commandCount = Number((activation.output.match(/ACTIVATED commands=(\d+)/) || [])[1] || 0);
  if (commandCount < 5) {
    fail(`activate() registered only ${commandCount} command(s); the extension is not usable`);
  }

  console.log(`✅ ${path.basename(vsixPath)}: ${fileCount} files, ${RUNTIME_DEPS.length} runtime dependencies present, activate() ran and registered ${commandCount} commands.`);
}

main();
