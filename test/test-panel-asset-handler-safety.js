/**
 * Panel-level safety tests for the Asset Assistant.
 *
 * Covers the defects that destroyed user files: deleting declared/in-use
 * assets, silently overwriting on import, non-ASCII names collapsing into one
 * file, a failed WebP conversion removing the original, reporting a deletion
 * that never happened, and two imports losing each other's pubspec write.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { installVscodeStub } = require('./helpers/vscode-stub');

const liveDocuments = [];
const { state, makeDocument } = installVscodeStub({ textDocuments: liveDocuments });
const { PanelAssetHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelAssetHandler');

function writeProject(pubspecAssets) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-panel-assets-'));
  fs.mkdirSync(path.join(project, 'assets', 'images'), { recursive: true });
  fs.mkdirSync(path.join(project, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), [
    'name: panel_demo',
    'environment:',
    "  sdk: '>=3.0.0 <4.0.0'",
    'flutter:',
    '  uses-material-design: true',
    '  assets:',
    ...pubspecAssets.map(asset => `    - ${asset}`),
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(project, 'lib', 'main.dart'), [
    "import 'package:flutter/material.dart';",
    'void main() {',
    "  runApp(const Image.asset('assets/images/logo.png'));",
    '}',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(project, 'assets', 'images', 'logo.png'), 'logo-bytes');
  fs.writeFileSync(path.join(project, 'assets', 'images', 'unused.png'), 'unused-bytes');
  fs.writeFileSync(path.join(project, 'victim.txt'), 'must survive');
  return project;
}

function makeHandler(project) {
  const messages = [];
  const statuses = [];
  const errors = [];
  const ctx = {
    messages,
    statuses,
    errors,
    getPanel: () => ({
      webview: {
        options: {},
        asWebviewUri: (uri) => ({ toString: () => `vscode-resource://${uri.fsPath}` }),
        postMessage: (message) => messages.push(message)
      }
    }),
    getInitialProjectPath: () => project,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: (message) => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => undefined
  };
  return { handler: new PanelAssetHandler(ctx), ctx };
}

function base64(text) {
  return Buffer.from(text).toString('base64');
}

function webpPayload(text) {
  const body = Buffer.from(text);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]).toString('base64');
}

function backupsFor(filePath) {
  return fs.readdirSync(path.dirname(filePath)).filter(name => name.startsWith(`${path.basename(filePath)}.airflutter-backup-`));
}

(async () => {
  // 1. Delete Selected must not delete an asset that is declared and in use.
  {
    const project = writeProject(['assets/images/logo.png', 'assets/images/unused.png']);
    const { handler, ctx } = makeHandler(project);
    state.warningAnswers.push('Delete');
    await handler.deleteAssetsBatch(['assets/images/logo.png', 'assets/images/unused.png']);

    assert.ok(fs.existsSync(path.join(project, 'assets', 'images', 'logo.png')), 'the in-use asset must survive');
    assert.ok(!fs.existsSync(path.join(project, 'assets', 'images', 'unused.png')), 'the unused asset is deleted');
    const status = ctx.statuses.map(entry => entry.message).join('\n');
    assert.match(status, /Deleted 1 of 2/);
    assert.match(status, /assets\/images\/unused\.png/, 'the deleted path is named');
    assert.match(status, /still in use/);
    const pubspec = fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8');
    assert.ok(pubspec.includes('assets/images/logo.png'), 'the in-use declaration stays');
    assert.ok(!pubspec.includes('assets/images/unused.png'), 'the deleted declaration is removed');
    console.log('  ✓ the safeToDelete guard blocks declared/in-use assets');
  }

  // 2. A traversal path is refused before anything is touched.
  {
    const project = writeProject(['assets/images/logo.png']);
    const { handler, ctx } = makeHandler(project);
    const warningsBefore = state.warnings.length;
    await handler.deleteAssetsBatch(['assets/../victim.txt']);

    assert.ok(fs.existsSync(path.join(project, 'victim.txt')), 'a file outside assets/ must survive');
    assert.match(ctx.statuses.map(entry => entry.message).join('\n'), /Nothing deleted/);
    assert.strictEqual(state.warnings.length, warningsBefore, 'no destructive confirmation is shown when nothing qualifies');
    console.log('  ✓ traversal paths are refused and reported');
  }

  // 3. Import never silently replaces an existing file.
  {
    const project = writeProject(['assets/images/logo.png']);
    const target = path.join(project, 'assets', 'images', 'logo.png');
    const { handler, ctx } = makeHandler(project);

    state.warningAnswers.push('Skip existing');
    await handler.importAssets([{ name: 'logo.png', targetDir: 'assets/images', base64: base64('new-bytes') }]);
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'logo-bytes', 'Skip existing must leave the file alone');
    assert.match(state.warnings[state.warnings.length - 1], /would replace a file that is already in the project/);
    assert.match(ctx.statuses.map(entry => entry.message).join('\n'), /already exists in the project/);

    state.warningAnswers.push('Replace');
    await handler.importAssets([{ name: 'logo.png', targetDir: 'assets/images', base64: base64('new-bytes') }]);
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'new-bytes', 'Replace writes the new bytes');
    assert.strictEqual(backupsFor(target).length, 1, 'the replaced file keeps a timestamped backup');
    console.log('  ✓ import lists collisions and asks before replacing');
  }

  // 4. Non-ASCII names stay distinct instead of collapsing into one file.
  {
    const project = writeProject(['assets/images/']);
    const { handler, ctx } = makeHandler(project);
    await handler.importAssets([
      { name: 'شعار.png', targetDir: 'assets/images', base64: base64('shiar-bytes') },
      { name: 'صورة.png', targetDir: 'assets/images', base64: base64('sura-bytes') }
    ]);

    const written = fs.readdirSync(path.join(project, 'assets', 'images')).filter(name => name.endsWith('.png'));
    const imported = written.filter(name => name !== 'logo.png' && name !== 'unused.png');
    assert.strictEqual(imported.length, 2, `expected two imported files, got ${written.join(', ')}`);
    assert.ok(!written.includes('asset.png'), 'non-ASCII names must not collapse to asset.png');
    assert.strictEqual(new Set(imported).size, 2, 'each imported file keeps its own name');
    assert.ok(imported.every(name => /^[a-z0-9_]+\.[a-z0-9]+$/.test(name)), 'imported names are plain ASCII');
    const contents = imported.map(name => fs.readFileSync(path.join(project, 'assets', 'images', name), 'utf8')).sort();
    assert.deepStrictEqual(contents, ['shiar-bytes', 'sura-bytes'], 'both payloads survive');
    assert.match(ctx.statuses.map(entry => entry.message).join('\n'), /Imported 2 asset\(s\)/);
    console.log('  ✓ شعار.png and صورة.png get distinct names and both survive');
  }

  // 5. An import target that escapes the project is refused.
  {
    const project = writeProject(['assets/images/']);
    const { handler, ctx } = makeHandler(project);
    const outside = path.join(path.dirname(project), 'outside');
    await handler.importAssets([{ name: 'escape.png', targetDir: 'assets/../../outside', base64: base64('escape-bytes') }]);

    assert.ok(!fs.existsSync(path.join(outside, 'escape.png')), 'nothing may be written outside the project');
    assert.match(ctx.statuses.map(entry => entry.message).join('\n'), /No asset was imported/);
    assert.match(ctx.errors.join('\n'), /a "\.\." segment/);
    console.log('  ✓ an import target outside assets/ is refused');
  }

  // 6. A failed WebP conversion keeps the original.
  {
    const project = writeProject(['assets/images/logo.png']);
    const original = path.join(project, 'assets', 'images', 'logo.png');
    const { handler, ctx } = makeHandler(project);

    await handler.saveOptimizedAsset('assets/images/logo.png', 'assets/images/logo.webp', '');
    assert.ok(fs.existsSync(original), 'an empty payload must not remove the original');
    assert.ok(!fs.existsSync(path.join(project, 'assets', 'images', 'logo.webp')), 'no empty webp is left behind');
    assert.match(ctx.errors.join('\n'), /payload was empty/);

    await handler.saveOptimizedAsset('assets/images/logo.png', 'assets/images/logo.webp', base64('not-a-webp'));
    assert.ok(fs.existsSync(original), 'a non-WebP payload must not remove the original');
    assert.match(ctx.errors.join('\n'), /not a WebP image/);
    console.log('  ✓ an empty or non-WebP payload leaves the original untouched');
  }

  // 7. A valid conversion replaces the file and says what it cost.
  {
    const project = writeProject(['assets/images/logo.png']);
    const original = path.join(project, 'assets', 'images', 'logo.png');
    const optimized = path.join(project, 'assets', 'images', 'logo.webp');
    const { handler, ctx } = makeHandler(project);

    await handler.saveOptimizedAsset('assets/images/logo.png', 'assets/images/logo.webp', webpPayload('webp-bytes'));
    assert.ok(fs.existsSync(optimized), 'the converted file is written');
    assert.ok(!fs.existsSync(original), 'the original is removed only after a verified write');
    const pubspec = fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8');
    assert.ok(pubspec.includes('assets/images/logo.webp'), 'the declaration follows the new name');
    const status = ctx.statuses.map(entry => entry.message).join('\n');
    assert.match(status, /lossy/);
    assert.match(status, /not rewritten/);
    console.log('  ✓ a verified conversion replaces the asset and states the lossy, literal-path caveat');
  }

  // 8. Pubspec reporting counts what was actually inserted.
  {
    const project = writeProject(['assets/images/logo.png']);
    const { handler, ctx } = makeHandler(project);
    await handler.addAssetsToPubspec(['assets/images/logo.png']);
    const status = ctx.statuses.map(entry => entry.message).join('\n');
    assert.match(status, /Nothing was added to pubspec\.yaml/);
    assert.strictEqual((fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8').match(/assets\/images\/logo\.png/g) || []).length, 1);
    console.log('  ✓ adding an already-declared asset reports no insertion');
  }

  // 9. Concurrent mutations serialise; neither pubspec write is lost.
  {
    const project = writeProject([]);
    const { handler } = makeHandler(project);
    await Promise.all([
      handler.importAssets([{ name: 'first.png', targetDir: 'assets/images', base64: base64('first-bytes') }]),
      handler.importAssets([{ name: 'second.png', targetDir: 'assets/images', base64: base64('second-bytes') }])
    ]);
    const pubspec = fs.readFileSync(path.join(project, 'pubspec.yaml'), 'utf8');
    assert.ok(pubspec.includes('assets/images/first.png'), 'the first import is declared');
    assert.ok(pubspec.includes('assets/images/second.png'), 'the second import is declared');
    console.log('  ✓ concurrent imports both land in pubspec.yaml');
  }

  // 10. An open, dirty pubspec.yaml is edited through the buffer, not overwritten.
  {
    const project = writeProject([]);
    const pubspecPath = path.join(project, 'pubspec.yaml');
    const onDisk = fs.readFileSync(pubspecPath, 'utf8');
    const dirty = `${onDisk}\n# unsaved note the user typed\n`;
    liveDocuments.push(makeDocument(pubspecPath, dirty));
    const { handler } = makeHandler(project);

    await handler.importAssets([{ name: 'buffered.png', targetDir: 'assets/images', base64: base64('buffered-bytes') }]);
    const after = fs.readFileSync(pubspecPath, 'utf8');
    assert.ok(state.appliedEdits.length > 0, 'an open pubspec is written through a WorkspaceEdit');
    assert.ok(after.includes('buffered.png'), 'the import is declared');
    assert.ok(after.includes('# unsaved note the user typed'), 'the unsaved buffer content is preserved');
    liveDocuments.length = 0;
    console.log('  ✓ an open dirty pubspec.yaml keeps its unsaved edits');
  }

  // 11. A delete on an open, dirty pubspec.yaml removes the declaration from the
  //     buffer without throwing away the user's unsaved edits.
  {
    const project = writeProject(['assets/images/logo.png', 'assets/images/unused.png']);
    const pubspecPath = path.join(project, 'pubspec.yaml');
    const dirty = `${fs.readFileSync(pubspecPath, 'utf8')}\n# unsaved note the user typed\n`;
    liveDocuments.push(makeDocument(pubspecPath, dirty));
    const { handler, ctx } = makeHandler(project);
    state.warningAnswers.push('Delete');

    await handler.deleteAssetsBatch(['assets/images/unused.png']);

    const after = fs.readFileSync(pubspecPath, 'utf8');
    assert.ok(!fs.existsSync(path.join(project, 'assets', 'images', 'unused.png')), 'the unused asset is deleted');
    assert.ok(after.includes('# unsaved note the user typed'), 'the unsaved buffer content is preserved');
    assert.ok(!after.includes('assets/images/unused.png'), 'the deleted declaration is removed from the buffer');
    assert.strictEqual(ctx.errors.length, 0, `unexpected errors: ${ctx.errors.join('; ')}`);
    liveDocuments.length = 0;
    console.log('  ✓ a delete keeps unsaved pubspec edits');
  }

  // 12. Generated constants are written through the editor when the file is open.
  {
    const project = writeProject(['assets/images/logo.png']);
    const constantsPath = path.join(project, 'lib', 'core', 'constants', 'app_assets.dart');
    fs.mkdirSync(path.dirname(constantsPath), { recursive: true });
    fs.writeFileSync(constantsPath, [
      '// GENERATED BY AIR FLUTTER ASSET ASSISTANT. DO NOT EDIT.',
      '',
      'abstract class AppAssets {',
      '  const AppAssets._();',
      '}',
      ''
    ].join('\n'));
    liveDocuments.push(makeDocument(constantsPath, fs.readFileSync(constantsPath, 'utf8')));
    const { handler, ctx } = makeHandler(project);
    const editsBefore = state.appliedEdits.length;

    await handler.handleGenerateAssetConstants();

    assert.ok(state.appliedEdits.length > editsBefore, 'generated constants are written through a WorkspaceEdit');
    assert.ok(fs.readFileSync(constantsPath, 'utf8').includes("static const String logo = 'assets/images/logo.png';"));
    assert.strictEqual(ctx.errors.length, 0, `unexpected errors: ${ctx.errors.join('; ')}`);
    liveDocuments.length = 0;
    console.log('  ✓ generated constants are written through the open buffer');
  }

  console.log('✅ Panel asset handler safety tests passed.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
