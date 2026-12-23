'use strict';
/**
 * Shared harness for the regression tests.
 *
 * It provides two things:
 *  - a fake `vscode` module (module resolution is patched before the extension
 *    code is required) whose document / WorkspaceEdit model is real enough that
 *    a bulk edit's effect on the document text can be observed;
 *  - `check(name, fn)`, which records pass/fail so a run prints a table and
 *    exits non-zero when anything fails.
 */
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');

const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    results.push({ name, ok: false, error: message });
    console.log(`  ✗ ${name}: ${message}`);
  }
}

function finish(label) {
  const failed = results.filter((item) => !item.ok);
  console.log(`\n${label}: ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log('Failing checks:');
    for (const item of failed) console.log(`  - ${item.name}: ${item.error}`);
    process.exitCode = 1;
  }
  return results;
}

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
}

function write(root, relativePath, contents) {
  const target = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
  return target;
}

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

class Selection extends Range {
  constructor(anchor, active) {
    super(anchor, active);
    this.anchor = anchor;
    this.active = active;
  }
}

class WorkspaceEdit {
  constructor() {
    this.ops = [];
  }

  delete(uri, range) {
    this.ops.push({ type: 'delete', uri, range });
  }

  replace(uri, range, text) {
    this.ops.push({ type: 'replace', uri, range, text });
  }

  insert(uri, position, text) {
    this.ops.push({ type: 'insert', uri, position, text });
  }
}

function offsetAt(text, position) {
  const lines = text.split('\n');
  let offset = 0;
  for (let line = 0; line < position.line && line < lines.length; line += 1) {
    offset += lines[line].length + 1;
  }
  const lineText = lines[position.line] || '';
  return offset + Math.min(position.character, lineText.length);
}

function makeDocument(fsPath, initialText) {
  let text = initialText;
  return {
    uri: { fsPath, scheme: 'file', toString: () => `file://${fsPath}` },
    fileName: fsPath,
    getText: () => text,
    setText: (next) => {
      text = next;
    },
    get lineCount() {
      return text.split('\n').length;
    },
    lineAt(line) {
      const value = text.split('\n')[line] || '';
      return {
        text: value,
        range: { start: new Position(line, 0), end: new Position(line, value.length) }
      };
    }
  };
}

function createHarness(options = {}) {
  const state = {
    warnings: [],
    warningCalls: [],
    errorCalls: [],
    infoCalls: [],
    executedCommands: [],
    edits: [],
    fsDeletes: [],
    applyEditResult: true,
    docs: new Map(),
    documentOverrides: new Map(),
    textDocuments: [],
    workspaceRoot: options.workspaceRoot
  };

  state.documentFor = (fsPath) => {
    if (state.docs.has(fsPath)) return state.docs.get(fsPath);
    let text = '';
    if (state.documentOverrides.has(fsPath)) text = state.documentOverrides.get(fsPath);
    else if (fs.existsSync(fsPath)) text = fs.readFileSync(fsPath, 'utf8');
    const doc = makeDocument(fsPath, text);
    state.docs.set(fsPath, doc);
    return doc;
  };

  function applyEdit(edit) {
    state.edits.push(edit);
    if (state.applyEditResult === false) return false;
    const grouped = new Map();
    for (const op of edit.ops) {
      const key = op.uri.fsPath;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(op);
    }
    for (const [fsPath, ops] of grouped.entries()) {
      const doc = state.documentFor(fsPath);
      const original = doc.getText();
      const replacements = ops
        .map((op) => {
          if (op.type === 'insert') {
            const at = offsetAt(original, op.position);
            return { start: at, end: at, text: op.text };
          }
          return {
            start: offsetAt(original, op.range.start),
            end: offsetAt(original, op.range.end),
            text: op.type === 'delete' ? '' : op.text
          };
        })
        .sort((left, right) => right.start - left.start);
      let next = original;
      for (const replacement of replacements) {
        next = next.slice(0, replacement.start) + replacement.text + next.slice(replacement.end);
      }
      doc.setText(next);
    }
    return true;
  }

  const vscode = {
    Position,
    Range,
    Selection,
    WorkspaceEdit,
    Uri: {
      file: (fsPath) => ({ fsPath, scheme: 'file', toString: () => `file://${fsPath}` }),
      joinPath: (base, ...segments) =>
        vscode.Uri.file(path.join(base.fsPath || base, ...segments)),
      parse: (value) => ({ fsPath: value, scheme: 'file' })
    },
    workspace: {
      workspaceFolders: [
        { uri: { fsPath: options.workspaceRoot || process.cwd() }, name: 'workspace', index: 0 }
      ],
      getConfiguration: () => ({ get: (_key, fallback) => fallback }),
      get textDocuments() {
        return state.textDocuments;
      },
      openTextDocument: async (target) => {
        const fsPath = typeof target === 'string' ? target : target.fsPath || target.path;
        return state.documentFor(fsPath);
      },
      applyEdit: async (edit) => applyEdit(edit),
      fs: {
        delete: async (uri, deleteOptions) => {
          state.fsDeletes.push({ fsPath: uri.fsPath, options: deleteOptions });
          fs.rmSync(uri.fsPath, { force: true });
        }
      }
    },
    window: {
      showWarningMessage: async (message) => {
        state.warningCalls.push(message);
        return state.warnings.shift();
      },
      showErrorMessage: async (message) => {
        state.errorCalls.push(message);
      },
      showInformationMessage: async (message) => {
        state.infoCalls.push(message);
        return undefined;
      },
      showQuickPick: async () => undefined,
      showTextDocument: async (doc) => ({
        document: doc,
        selection: undefined,
        revealRange() {}
      }),
      createTerminal: () => ({ show() {}, sendText() {}, dispose() {} }),
      createOutputChannel: () => ({ appendLine() {}, append() {}, show() {}, dispose() {} })
    },
    commands: {
      executeCommand: async (command, ...args) => {
        state.executedCommands.push([command, ...args]);
        return undefined;
      }
    },
    CodeActionKind: { QuickFix: { value: 'quickfix' }, Refactor: { value: 'refactor' }, Empty: { value: '' } },
    CodeAction: class {
      constructor(title, kind) {
        this.title = title;
        this.kind = kind;
      }
    },
    TextEditorRevealType: { InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    env: { openExternal: async () => true },
    Disposable: class {
      dispose() {}
    },
    EventEmitter: class {
      constructor() {
        this.event = () => ({ dispose() {} });
      }
      fire() {}
      dispose() {}
    }
  };

  let stubPath;
  function install() {
    if (stubPath) return vscode;
    stubPath = path.join(os.tmpdir(), `air-flutter-vscode-stub-${process.pid}.js`);
    fs.writeFileSync(
      stubPath,
      `module.exports = require(${JSON.stringify(__filename)}).current();\n`
    );
    const originalResolve = Module._resolveFilename;
    Module._resolveFilename = function resolve(request, ...args) {
      if (request === 'vscode') return stubPath;
      return originalResolve.call(this, request, ...args);
    };
    activeHarness = { vscode };
    return vscode;
  }

  return { state, vscode, install };
}

let activeHarness = null;

function current() {
  if (!activeHarness) throw new Error('vscode stub was not installed');
  return activeHarness.vscode;
}

function createPanelContext(projectPath) {
  const statuses = [];
  const errors = [];
  const successes = [];
  const messages = [];
  const panel = {
    webview: {
      options: { localResourceRoots: [] },
      asWebviewUri: (uri) => ({ toString: () => `vscode-resource://${uri.fsPath}` }),
      postMessage: (message) => messages.push(message)
    }
  };
  const ctx = {
    getPanel: () => panel,
    getInitialProjectPath: () => projectPath,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: (message) => successes.push(message),
    openFlutterPanel: async () => {}
  };
  return { ctx, panel, statuses, errors, successes, messages };
}

module.exports = {
  check,
  finish,
  tmpDir,
  write,
  createHarness,
  createPanelContext,
  current
};
