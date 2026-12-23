/**
 * A small `vscode` module stub for tests that exercise panel handlers.
 *
 * The handlers import `vscode` directly, so the stub is installed by
 * intercepting module resolution before the handler is required. Everything the
 * asset and code-cleanup handlers touch is covered: warnings (answers are
 * queued and returned in order), status/error sinks, WorkspaceEdits, the
 * workspace filesystem and open text documents.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

function makeDocument(filePath, content, positionClass, rangeClass, uri) {
  let text = String(content);
  const lines = () => text.split(/\r?\n/);
  return {
    uri: uri(filePath),
    fileName: filePath,
    isDirty: true,
    getText: () => text,
    setText: (next) => {
      text = String(next);
    },
    get lineCount() {
      return lines().length;
    },
    lineAt: (line) => {
      const lineText = lines()[line] || '';
      return {
        text: lineText,
        range: new rangeClass(
          new positionClass(line, 0),
          new positionClass(line, lineText.length)
        )
      };
    },
    positionAt: (offset) => {
      const before = text.slice(0, offset);
      const line = before.split('\n').length - 1;
      const character = offset - (before.lastIndexOf('\n') + 1);
      return new positionClass(line, character);
    },
    save: async () => true
  };
}

/**
 * @param {object} options
 * @param {string[]} [options.warningAnswers] answers returned by showWarningMessage, in order
 * @param {Record<string,string>} [options.documents] path -> live editor content
 * @param {string[]} [options.workspaceFolders] workspace folder paths
 */
function installVscodeStub(options = {}) {
  const state = {
    warningAnswers: [...(options.warningAnswers || [])],
    warnings: [],
    statuses: [],
    errors: [],
    successMessages: [],
    appliedEdits: [],
    deleted: [],
    written: [],
    opened: []
  };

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
  class WorkspaceEdit {
    constructor() {
      this.edits = [];
    }
    replace(uri, range, text) {
      this.edits.push({ kind: 'replace', uri, range, text });
    }
    delete(uri, range) {
      this.edits.push({ kind: 'delete', uri, range });
    }
  }

  const uri = (filePath) => ({
    fsPath: filePath,
    scheme: 'file',
    path: filePath.replace(/\\/g, '/'),
    toString: () => `file://${filePath.replace(/\\/g, '/')}`
  });

  const documentsByPath = new Map(
    Object.entries(options.documents || {}).map(([filePath, content]) => [path.resolve(filePath), content])
  );

  const stub = {
    Uri: { file: uri, joinPath: (base, ...rest) => uri(path.join(base.fsPath || base, ...rest)) },
    Position,
    Range,
    Selection: Range,
    WorkspaceEdit,
    ViewColumn: { One: 1 },
    workspace: {
      workspaceFolders: (options.workspaceFolders || []).map(folder => ({ uri: uri(folder) })),
      textDocuments: options.textDocuments || [],
      applyEdit: async (edit) => {
        state.appliedEdits.push(edit);
        // Model VS Code applying the edit to the buffer and saving it, so later
        // reads from disk see the same content the editor holds.
        for (const change of edit.edits || []) {
          if (change.kind === 'replace' && change.uri && change.uri.fsPath) {
            fs.writeFileSync(change.uri.fsPath, change.text);
            documentsByPath.set(path.resolve(change.uri.fsPath), change.text);
            for (const document of options.textDocuments || []) {
              if (document && document.uri && path.resolve(document.uri.fsPath) === path.resolve(change.uri.fsPath)) {
                if (typeof document.setText === 'function') document.setText(change.text);
              }
            }
          }
        }
        return true;
      },
      openTextDocument: async (target) => {
        const filePath = typeof target === 'string' ? target : target.fsPath;
        state.opened.push(filePath);
        const live = documentsByPath.has(path.resolve(filePath))
          ? documentsByPath.get(path.resolve(filePath))
          : fs.readFileSync(filePath, 'utf8');
        return makeDocument(filePath, live, Position, Range, uri);
      },
      fs: {
        writeFile: async (target, data) => {
          const filePath = target.fsPath || target;
          state.written.push(filePath);
          fs.writeFileSync(filePath, data);
        },
        readFile: async (target) => fs.readFileSync(target.fsPath || target),
        delete: async (target, deleteOptions) => {
          const filePath = target.fsPath || target;
          if ((options.failDeletes || []).includes(filePath)) {
            throw new Error('EPERM: operation not permitted');
          }
          state.deleted.push({ path: filePath, options: deleteOptions });
          fs.unlinkSync(filePath);
        }
      }
    },
    window: {
      showWarningMessage: async (message) => {
        state.warnings.push(message);
        return state.warningAnswers.shift();
      },
      showErrorMessage: async (message) => {
        state.errors.push(message);
      },
      showInformationMessage: async (message) => {
        state.statuses.push(message);
      },
      showQuickPick: async () => undefined,
      showTextDocument: async (document) => ({
        document,
        selection: undefined,
        revealRange: () => undefined
      })
    },
    commands: {
      executeCommand: async () => undefined
    }
  };

  const stubPath = path.join(os.tmpdir(), `__vscode_stub_${process.pid}_${Date.now()}.js`);
  // The stub lives in this process; the module file just re-exports it so the
  // handler sees the same object the test configures.
  fs.writeFileSync(stubPath, 'module.exports = global.__airFlutterVscodeStub;\n');
  global.__airFlutterVscodeStub = stub;

  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function resolve(request, ...rest) {
    if (request === 'vscode') return stubPath;
    return originalResolve.call(this, request, ...rest);
  };

  return {
    stub,
    state,
    makeDocument: (filePath, content) => makeDocument(filePath, content, Position, Range, uri)
  };
}

module.exports = { installVscodeStub };
