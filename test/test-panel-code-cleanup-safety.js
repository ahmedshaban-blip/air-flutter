/**
 * Panel-level safety tests for code cleanup.
 *
 * The scan is minutes old by the time the user approves a bulk removal, so the
 * handler must re-detect every block against the live document and abort the
 * whole edit when anything moved. Unused files go to the OS trash, and a
 * failure is reported per file instead of being counted as a success.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { installVscodeStub } = require('./helpers/vscode-stub');

const liveDocuments = [];
const deletedFileThatFails = { path: null };
const { state, makeDocument } = installVscodeStub({
  textDocuments: liveDocuments,
  get failDeletes() {
    return deletedFileThatFails.path ? [deletedFileThatFails.path] : [];
  }
});
const { PanelCodeCleanupHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelCodeCleanupHandler');
const { CodeCleanupAssistant } = require('../out/domain/code-cleanup-assistant');

const COMMENTED_MAIN = [
  "import 'src/app.dart';",
  'void main() { runApp(); }',
  '',
  '// void oldFeature() {',
  "//   print('old');",
  '// }',
  ''
].join('\n');

function makeProject() {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-panel-cleanup-'));
  const write = (relativePath, content) => {
    const target = path.join(project, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  };
  write('pubspec.yaml', "name: cleanup_panel\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n");
  write('lib/main.dart', COMMENTED_MAIN);
  write('lib/src/app.dart', 'void runApp() {}\n');
  write('lib/orphan.dart', 'void orphaned() {}\n');
  write('lib/orphan_two.dart', 'void orphanedToo() {}\n');
  return project;
}

function makeHandler(project) {
  const statuses = [];
  const errors = [];
  const ctx = {
    statuses,
    errors,
    getPanel: () => ({ webview: { postMessage: () => undefined, options: {} } }),
    getInitialProjectPath: () => project,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => undefined
  };
  return { handler: new PanelCodeCleanupHandler(ctx), ctx };
}

(async () => {
  // 0. The fixture really contains a commented-out block.
  {
    const project = makeProject();
    const blocks = await CodeCleanupAssistant.scanCommentedCodeBlocks(project);
    assert.ok(blocks.length >= 1, 'the fixture must contain a commented-out block');
    assert.ok(blocks.some(block => block.file === 'lib/main.dart'));
  }

  // 1. A block that moved since the scan aborts the whole bulk edit.
  {
    const project = makeProject();
    const { handler, ctx } = makeHandler(project);
    const mainPath = path.join(project, 'lib', 'main.dart');
    const before = fs.readFileSync(mainPath, 'utf8');
    liveDocuments.push(makeDocument(mainPath, `// a new comment the user typed\n// and another\n${before}`));
    state.warningAnswers.push('Remove All Blocks');

    await handler.removeAllCommentedCode();

    assert.strictEqual(state.appliedEdits.length, 0, 'nothing may be applied when a block moved');
    assert.strictEqual(fs.readFileSync(mainPath, 'utf8'), before, 'the file on disk is untouched');
    assert.match(ctx.errors.join('\n'), /changed since the scan/);
    liveDocuments.length = 0;
    console.log('  ✓ a bulk edit is aborted when a block moved since the scan');
  }

  // 2. When nothing moved, the bulk edit still applies.
  {
    const project = makeProject();
    const { handler, ctx } = makeHandler(project);
    state.warningAnswers.push('Remove All Blocks');

    await handler.removeAllCommentedCode();

    assert.strictEqual(state.appliedEdits.length, 1, 'the validated bulk edit is applied once');
    assert.strictEqual(ctx.errors.length, 0, `unexpected errors: ${ctx.errors.join('; ')}`);
    console.log('  ✓ a validated bulk edit still applies');
  }

  // 3. Bulk delete moves files to the trash and reports per-file results.
  {
    const project = makeProject();
    const { handler, ctx } = makeHandler(project);
    const failing = path.join(project, 'lib', 'orphan_two.dart');
    deletedFileThatFails.path = failing;
    state.warningAnswers.push('Delete all files');
    const deletesBefore = state.deleted.length;

    await handler.deleteAllUnusedDartFiles();

    const attempted = state.deleted.slice(deletesBefore);
    assert.ok(attempted.length >= 1, 'at least one file is deleted through vscode.workspace.fs');
    assert.ok(
      attempted.every(entry => entry.options && entry.options.useTrash === true),
      'deletes must use the OS trash, never a plain unlink'
    );
    assert.ok(!fs.existsSync(path.join(project, 'lib', 'orphan.dart')), 'the unused file is gone');
    assert.ok(fs.existsSync(failing), 'the file whose delete failed stays on disk');
    const status = ctx.statuses.map(entry => entry.message).join('\n');
    assert.match(status, /Moved 1 of 2 unused Dart file\(s\) to the trash/);
    assert.match(status, /Failed 1/);
    deletedFileThatFails.path = null;
    console.log('  ✓ bulk delete uses the trash and reports each failure');
  }

  // 4. A single delete also goes through the trash.
  {
    const project = makeProject();
    const { handler } = makeHandler(project);
    state.warningAnswers.push('Delete file');
    const deletesBefore = state.deleted.length;

    await handler.deleteUnusedDartFile('lib/orphan.dart');

    const attempted = state.deleted.slice(deletesBefore);
    assert.strictEqual(attempted.length, 1);
    assert.strictEqual(attempted[0].options.useTrash, true);
    assert.ok(!fs.existsSync(path.join(project, 'lib', 'orphan.dart')));
    console.log('  ✓ a single delete goes to the trash too');
  }

  console.log('✅ Panel code-cleanup safety tests passed.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
