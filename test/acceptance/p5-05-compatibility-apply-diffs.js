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
 * The extension-host module runs against a `vscode` stub whose WorkspaceEdit
 * applies ranges the way VS Code does. No VS Code, device or JDK.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { out, check, acheck, finish } = require('./helpers');
const { project, replaceRange, readApplyOutcome, installModuleStub } = require('./p5-helpers');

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
  const state = { applied: [], errors: [], infos: [], warnings: [] };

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
            const text = fs.readFileSync(filePath, 'utf8');
            const lines = text.split('\n');
            const line = lines[op.position.line] || '';
            lines[op.position.line] = line.slice(0, op.position.character) + op.text + line.slice(op.position.character);
            fs.writeFileSync(filePath, lines.join('\n'));
          } else {
            const text = fs.readFileSync(filePath, 'utf8');
            fs.writeFileSync(filePath, replaceRange(text, op.range, op.text));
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
      showWarningMessage: async message => { state.warnings.push(message); return undefined; },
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

/** A project dir plus one gradle file with a known AGP range. */
function gradleFixture() {
  const root = project({
    'pubspec.yaml': 'name: fixture_app\n',
    'android/build.gradle': ROOT_GRADLE
  });
  const filePath = path.join(root, 'android', 'build.gradle');
  const lines = ROOT_GRADLE.split('\n');
  const lineIndex = lines.findIndex(line => line.includes('7.4.2'));
  const startChar = lines[lineIndex].indexOf('7.4.2');
  const range = { startLine: lineIndex, startChar, endLine: lineIndex, endChar: startChar + '7.4.2'.length };
  return { root, filePath, range, original: ROOT_GRADLE };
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

(async () => {
  const fixture = gradleFixture();
  const { stub, state } = createVscodeStub({ projectPath: fixture.root });
  const restore = installModuleStub('vscode', stub);
  const { CompatibilityModule } = require(out('features', 'compatibility', 'index'));

  const read = file => fs.readFileSync(file, 'utf8');

  await acheck('a diff outside the project is refused and reported as skipped', async () => {
    const outside = project({ 'gradle-wrapper.properties': 'distributionUrl=https\\://services.gradle.org/distributions/gradle-7.5-all.zip\n' }, 'af-p5-outside-');
    const outsideFile = path.join(outside, 'gradle-wrapper.properties');
    const before = read(outsideFile);
    const outcome = readApplyOutcome(
      await CompatibilityModule.applyCustomDiffs(
        [{ ...agpDiff(outsideFile, { startLine: 0, startChar: 65, endLine: 0, endChar: 68 }), targetValue: '8.7' }],
        fixture.root
      )
    );
    assert.ok(outcome.skipped >= 1, `the outside diff must be reported skipped, got ${JSON.stringify(outcome)}`);
    assert.strictEqual(read(outsideFile), before, 'a file outside the project was modified');
  });

  await acheck('a diff against a dirty document is refused', async () => {
    const dirty = {
      fileName: fixture.filePath,
      uri: { fsPath: fixture.filePath },
      isDirty: true,
      getText: () => ROOT_GRADLE.replace('7.4.2', '9.9.9'),
      save: async () => true
    };
    const withDirty = createVscodeStub({ projectPath: fixture.root, documents: [dirty] });
    const restoreDirty = installModuleStub('vscode', withDirty.stub);
    const modulePath = require.resolve(out('features', 'compatibility', 'index'));
    delete require.cache[modulePath];
    const { CompatibilityModule: DirtyModule } = require(modulePath);
    const before = read(fixture.filePath);
    const outcome = readApplyOutcome(
      await DirtyModule.applyCustomDiffs([agpDiff(fixture.filePath, fixture.range)], fixture.root)
    );
    restoreDirty();
    assert.ok(outcome.skipped >= 1, `a dirty document must be skipped, got ${JSON.stringify(outcome)}`);
    assert.strictEqual(read(fixture.filePath), before, 'the dirty document was written anyway');
  });

  await acheck('a range whose text no longer matches is refused', async () => {
    const before = read(fixture.filePath);
    const outcome = readApplyOutcome(
      await CompatibilityModule.applyCustomDiffs(
        [agpDiff(fixture.filePath, fixture.range, { currentValue: '8.0.0' })],
        fixture.root
      )
    );
    assert.ok(outcome.skipped >= 1, `a stale range must be skipped, got ${JSON.stringify(outcome)}`);
    assert.strictEqual(read(fixture.filePath), before, 'a stale range was written anyway');
  });

  await acheck('one good and one refused diff report applied 1 / skipped 1', async () => {
    const outside = project({ 'x.properties': 'distributionUrl=gradle-7.5-all.zip\n' }, 'af-p5-outside2-');
    const outsideFile = path.join(outside, 'x.properties');
    const before = read(fixture.filePath);
    const outcome = readApplyOutcome(
      await CompatibilityModule.applyCustomDiffs(
        [
          agpDiff(fixture.filePath, fixture.range),
          { ...agpDiff(outsideFile, { startLine: 0, startChar: 17, endLine: 0, endChar: 20 }), targetValue: '8.7' }
        ],
        fixture.root
      )
    );
    assert.strictEqual(outcome.applied, 1, `applied count: ${JSON.stringify(outcome)}`);
    assert.strictEqual(outcome.skipped, 1, `skipped count: ${JSON.stringify(outcome)}`);
    assert.ok(read(fixture.filePath).includes('gradle:8.5.2'), 'the valid diff did not land');
    assert.strictEqual(read(outsideFile), 'distributionUrl=gradle-7.5-all.zip\n', 'the outside file changed');
  });

  await acheck('only the target range changes, nothing else is saved', async () => {
    const fresh = gradleFixture();
    const withFresh = createVscodeStub({ projectPath: fresh.root });
    const restoreFresh = installModuleStub('vscode', withFresh.stub);
    const modulePath = require.resolve(out('features', 'compatibility', 'index'));
    delete require.cache[modulePath];
    const { CompatibilityModule: FreshModule } = require(modulePath);
    await FreshModule.applyCustomDiffs([agpDiff(fresh.filePath, fresh.range)], fresh.root);
    restoreFresh();
    const expected = replaceRange(fresh.original, fresh.range, '8.5.2');
    assert.strictEqual(
      read(fresh.filePath),
      expected,
      'the file differs from the original outside the edited range'
    );
  });

  restore();
  finish('p5-05-compatibility-apply-diffs');
})();
