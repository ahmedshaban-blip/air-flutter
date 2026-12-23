'use strict';
/**
 * Area 5 - applying compatibility diffs is confined, checked and honest.
 *
 * Contract under test (defect list, item 11):
 *   - every path stays inside the project;
 *   - a dirty document or a range whose text no longer matches is refused;
 *   - unrelated edits are not saved;
 *   - the result reports applied vs skipped instead of counting skipped as
 *     applied.
 *
 * Each case builds its own project fixture and its own `vscode` stub, so no
 * case can be influenced by what an earlier case did to a file. The same four
 * assertions are also run against a reference implementation (must pass) and
 * against a writer that ignores dirtiness (must be caught), so a green run
 * cannot come from a harness that is not wired to the module under test.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { out, check, acheck, finish } = require('./helpers');
const { project, replaceRange, textInRange, readApplyOutcome, installModuleStub } = require('./p5-helpers');

const ROOT_GRADLE = `buildscript {
    ext.kotlin_version = '1.9.24'
    repositories {
        google()
        mavenCentral()
    }

    dependencies {
        classpath 'com.android.tools.build:gradle:7.4.2'
        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlin_version"
    }
}
`;

function createVscodeStub(options) {
  const state = { applied: [], errors: [], infos: [] };

  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Range {
    constructor(start, end, endLine, endChar) {
      if (typeof start === 'number') {
        this.start = { line: start, character: end };
        this.end = { line: endLine, character: endChar };
      } else {
        this.start = start;
        this.end = end;
      }
    }
  }
  class Disposable { dispose() {} }
  class EventEmitter { constructor() { this.listeners = []; } get event() { return fn => { this.listeners.push(fn); return new Disposable(); }; } fire(value) { for (const fn of this.listeners) fn(value); } }
  class WorkspaceEdit {
    constructor() { this.ops = []; }
    replace(uri, range, text) { this.ops.push({ uri, range, text }); }
    insert(uri, position, text) { this.ops.push({ uri, position, text, insert: true }); }
    delete(uri, range) { this.ops.push({ uri, range, text: '' }); }
  }
  const uri = filePath => ({
    fsPath: filePath,
    path: filePath.replace(/\\/g, '/'),
    scheme: 'file',
    toString: () => `file://${filePath.replace(/\\/g, '/')}`
  });

  const stub = {
    Uri: { file: uri, joinPath: (base, ...rest) => uri(path.join(base.fsPath || base, ...rest)) },
    Position,
    Range,
    Selection: Range,
    WorkspaceEdit,
    Disposable,
    EventEmitter,
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } },
    CodeActionKind: { QuickFix: 'quickfix', Refactor: 'refactor' },
    CodeActionTriggerKind: { Invoke: 1, Automatic: 2 },
    ViewColumn: { One: 1 },
    ProgressLocation: { Notification: 15 },
    languages: {
      registerCodeActionsProvider: () => new Disposable(),
      createDiagnosticCollection: () => ({ set: () => undefined, clear: () => undefined, dispose: () => undefined })
    },
    workspace: {
      workspaceFolders: [{ uri: uri(options.projectPath) }],
      textDocuments: options.documents || [],
      applyEdit: async edit => {
        for (const op of edit.ops || []) {
          const filePath = op.uri && op.uri.fsPath;
          if (!filePath) continue;
          if (op.insert) {
            const lines = fs.readFileSync(filePath, 'utf8').split('\n');
            const line = lines[op.position.line] || '';
            lines[op.position.line] = line.slice(0, op.position.character) + op.text + line.slice(op.position.character);
            fs.writeFileSync(filePath, lines.join('\n'));
          } else {
            fs.writeFileSync(filePath, replaceRange(fs.readFileSync(filePath, 'utf8'), op.range, op.text));
          }
          state.applied.push(filePath);
        }
        return true;
      },
      openTextDocument: async target => {
        const filePath = typeof target === 'string' ? target : target.fsPath;
        const content = fs.readFileSync(filePath, 'utf8');
        return {
          uri: uri(filePath),
          fileName: filePath,
          isDirty: false,
          getText: () => content,
          lineCount: content.split(/\r?\n/).length,
          save: async () => true
        };
      },
      getConfiguration: () => ({ get: () => undefined, has: () => false, update: async () => undefined }),
      onDidSaveTextDocument: () => new Disposable(),
      onDidOpenTextDocument: () => new Disposable(),
      onDidChangeConfiguration: () => new Disposable(),
      getWorkspaceFolder: () => ({ uri: uri(options.projectPath) }),
      fs: {
        writeFile: async (target, data) => fs.writeFileSync(target.fsPath || target, data),
        readFile: async target => fs.readFileSync(target.fsPath || target)
      }
    },
    window: {
      showErrorMessage: async message => { state.errors.push(message); return undefined; },
      showInformationMessage: async message => { state.infos.push(message); return undefined; },
      showWarningMessage: async () => undefined,
      showQuickPick: async () => undefined,
      showTextDocument: async document => ({ document, selection: undefined, revealRange: () => undefined }),
      createOutputChannel: () => ({ appendLine: () => undefined, append: () => undefined, clear: () => undefined, show: () => undefined, dispose: () => undefined }),
      withProgress: async (_options, task) => task({ report: () => undefined }, { isCancellationRequested: false })
    },
    commands: { registerCommand: () => new Disposable(), executeCommand: async () => undefined },
    env: { openExternal: async () => true },
    version: '1.85.0'
  };
  return { stub, state };
}

/** A fresh project with one gradle file and the range of its AGP version. */
function makeFixture(prefix = 'af-p5-diff-') {
  const root = project({ 'pubspec.yaml': 'name: fixture_app\n', 'android/build.gradle': ROOT_GRADLE }, prefix);
  const filePath = path.join(root, 'android', 'build.gradle');
  const lines = ROOT_GRADLE.split('\n');
  const lineIndex = lines.findIndex(line => line.includes('7.4.2'));
  const startChar = lines[lineIndex].indexOf('7.4.2');
  return {
    root,
    filePath,
    range: { startLine: lineIndex, startChar, endLine: lineIndex, endChar: startChar + '7.4.2'.length },
    original: ROOT_GRADLE
  };
}

const agpDiff = (filePath, range, extra = {}) => ({
  id: 'agp',
  title: 'AGP',
  filePath,
  currentValue: '7.4.2',
  targetValue: '8.5.2',
  description: 'Bump AGP to 8.5.2',
  range,
  selected: true,
  ...extra
});

const read = file => fs.readFileSync(file, 'utf8');

/** Load the module under test against a freshly installed `vscode` stub. */
function loadModuleUnderTest(options) {
  const { stub, state } = createVscodeStub(options);
  const restore = installModuleStub('vscode', stub);
  const modulePath = require.resolve(out('features', 'compatibility', 'index'));
  delete require.cache[modulePath];
  const loaded = require(modulePath);
  return { applyCustomDiffs: loaded.CompatibilityModule.applyCustomDiffs.bind(loaded.CompatibilityModule), state, restore };
}

/**
 * A correct implementation of the contract, used to prove the checks can pass.
 * It reads the host module the same way the real module does, so the self-test
 * exercises the vscode access the module under test performs.
 */
function referenceApply(diffs, projectPath) {
  const vscode = require('vscode');
  const documents = (vscode.workspace && vscode.workspace.textDocuments) || [];
  const root = path.resolve(projectPath);
  const applied = [];
  const skipped = [];
  for (const diff of diffs) {
    const resolved = path.resolve(diff.filePath);
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      skipped.push({ diff, reason: 'outside the project' });
      continue;
    }
    const live = (documents || []).find(document => path.resolve(document.fileName) === resolved);
    if (live && live.isDirty) {
      skipped.push({ diff, reason: 'document is dirty' });
      continue;
    }
    const text = fs.readFileSync(resolved, 'utf8');
    if (diff.currentValue !== undefined && textInRange(text, diff.range) !== diff.currentValue) {
      skipped.push({ diff, reason: 'range no longer matches' });
      continue;
    }
    fs.writeFileSync(resolved, replaceRange(text, diff.range, diff.targetValue));
    applied.push(diff);
  }
  return { applied, skipped };
}

/** The defect itself: writes every in-project diff and never checks anything. */
function blindApply(diffs, projectPath) {
  const root = path.resolve(projectPath);
  const applied = [];
  const skipped = [];
  for (const diff of diffs) {
    const resolved = path.resolve(diff.filePath);
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      skipped.push(diff);
      continue;
    }
    fs.writeFileSync(resolved, replaceRange(fs.readFileSync(resolved, 'utf8'), diff.range, diff.targetValue));
    applied.push(diff);
  }
  return { applied, skipped };
}

/**
 * The four cases, run against whatever `load(options)` returns. Each case has
 * its own fixture and its own stub, so results cannot leak between cases.
 */
async function runContract(load) {
  const results = {};

  results.outside = await (async () => {
    try {
      const target = makeFixture();
      const outside = makeFixture('af-p5-outside-');
      const outsideBefore = read(outside.filePath);
      const targetBefore = read(target.filePath);
      const { applyCustomDiffs, restore } = load({ projectPath: target.root });
      let outcome;
      try {
        outcome = readApplyOutcome(await applyCustomDiffs([agpDiff(outside.filePath, outside.range)], target.root));
      } finally { if (restore) restore(); }
      assert.ok(outcome.skipped >= 1, `the outside diff must be reported skipped, got ${JSON.stringify(outcome)}`);
      assert.strictEqual(read(outside.filePath), outsideBefore, 'a file outside the project was modified');
      assert.strictEqual(read(target.filePath), targetBefore, 'an unrelated project file was modified');
      return { ok: true };
    } catch (error) { return { ok: false, error }; }
  })();

  results.dirty = await (async () => {
    try {
      const fixture = makeFixture();
      const dirtyContent = ROOT_GRADLE.replace('7.4.2', '9.9.9');
      const document = {
        fileName: fixture.filePath,
        uri: { fsPath: fixture.filePath },
        isDirty: true,
        getText: () => dirtyContent,
        save: async () => true
      };
      const { applyCustomDiffs, restore } = load({ projectPath: fixture.root, documents: [document] });
      let outcome;
      try {
        outcome = readApplyOutcome(await applyCustomDiffs([agpDiff(fixture.filePath, fixture.range)], fixture.root));
      } finally { if (restore) restore(); }
      assert.ok(outcome.skipped >= 1, `a dirty document must be skipped, got ${JSON.stringify(outcome)}`);
      assert.strictEqual(read(fixture.filePath), fixture.original, 'the dirty document was written anyway');
      return { ok: true };
    } catch (error) { return { ok: false, error }; }
  })();

  results.stale = await (async () => {
    try {
      const fixture = makeFixture();
      const { applyCustomDiffs, restore } = load({ projectPath: fixture.root });
      let outcome;
      try {
        outcome = readApplyOutcome(
          await applyCustomDiffs([agpDiff(fixture.filePath, fixture.range, { currentValue: '8.0.0' })], fixture.root)
        );
      } finally { if (restore) restore(); }
      assert.ok(outcome.skipped >= 1, `a stale range must be skipped, got ${JSON.stringify(outcome)}`);
      assert.strictEqual(read(fixture.filePath), fixture.original, 'a stale range was written anyway');
      return { ok: true };
    } catch (error) { return { ok: false, error }; }
  })();

  results.mixed = await (async () => {
    try {
      const target = makeFixture();
      const outside = makeFixture('af-p5-outside2-');
      const outsideBefore = read(outside.filePath);
      const { applyCustomDiffs, restore } = load({ projectPath: target.root });
      let outcome;
      try {
        outcome = readApplyOutcome(
          await applyCustomDiffs(
            [
              agpDiff(target.filePath, target.range),
              agpDiff(outside.filePath, outside.range)
            ],
            target.root
          )
        );
      } finally { if (restore) restore(); }
      assert.strictEqual(outcome.applied, 1, `applied count: ${JSON.stringify(outcome)}`);
      assert.strictEqual(outcome.skipped, 1, `skipped count: ${JSON.stringify(outcome)}`);
      assert.strictEqual(
        read(target.filePath),
        replaceRange(target.original, target.range, '8.5.2'),
        'the file differs from the original outside the edited range'
      );
      assert.strictEqual(read(outside.filePath), outsideBefore, 'the outside file changed');
      return { ok: true };
    } catch (error) { return { ok: false, error }; }
  })();

  return results;
}

const report = (results, key) => {
  const result = results[key];
  if (!result.ok) throw result.error;
};

(async () => {
  const real = await runContract(options => loadModuleUnderTest(options));

  await acheck('a diff outside the project is refused and reported as skipped', async () => report(real, 'outside'));
  await acheck('a diff against a dirty document is refused', async () => report(real, 'dirty'));
  await acheck('a range whose text no longer matches is refused', async () => report(real, 'stale'));
  await acheck('one good and one refused diff report applied 1 / skipped 1', async () => report(real, 'mixed'));

  await acheck('harness wiring: a module loaded after the install sees the stub from inside itself', async () => {
    const fixture = makeFixture();
    const { stub } = createVscodeStub({
      projectPath: fixture.root,
      documents: [{ fileName: fixture.filePath, isDirty: true, getText: () => '', save: async () => true }]
    });
    const restore = installModuleStub('vscode', stub);
    try {
      const probeDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'af-p5-probe-'));
      const probePath = path.join(probeDir, 'probe.js');
      fs.writeFileSync(
        probePath,
        "const vscode = require('vscode');\nmodule.exports = { count: vscode.workspace.textDocuments.length, same: vscode };\n"
      );
      const probe = require(probePath);
      assert.strictEqual(probe.count, 1, 'a module loaded after the install saw no dirty document');
      assert.strictEqual(probe.same, stub, 'the module did not receive the installed stub object');
    } finally {
      restore();
    }
  });

  // Harness self-tests: the same assertions must pass a correct implementation
  // and catch one that writes to a dirty document.
  const reference = await runContract(options => {
    const { stub } = createVscodeStub(options);
    const restore = installModuleStub('vscode', stub);
    return { applyCustomDiffs: async (diffs, root) => referenceApply(diffs, root), restore };
  });
  await acheck('harness self-test: a correct implementation passes all four checks', async () => {
    for (const key of ['outside', 'dirty', 'stale', 'mixed']) report(reference, key);
  });

  const blind = await runContract(options => {
    const { stub } = createVscodeStub(options);
    const restore = installModuleStub('vscode', stub);
    return { applyCustomDiffs: async (diffs, root) => blindApply(diffs, root), restore };
  });
  await acheck('harness self-test: a writer that ignores a dirty document is caught', async () => {
    assert.strictEqual(blind.dirty.ok, false, 'the dirty-document check accepted a writer that ignores dirtiness');
  });

  finish('p5-05-compatibility-apply-diffs');
})();
