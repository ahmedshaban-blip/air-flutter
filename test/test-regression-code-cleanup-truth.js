/**
 * Code cleanup truthfulness.
 *
 * The scan used to mis-file an ignored return value as dead code (inviting a
 * delete of a call that still runs), read a 4-space dependency list as empty,
 * count "lints" as used because "flutter_lints" appeared in
 * analysis_options.yaml, and start a second `dart analyze` on every click.
 */
const assert = require('assert');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { installVscodeStub } = require('./helpers/vscode-stub');

// Count analyzer runs, and make each one slow enough that two scans really do
// overlap. The compiled assistant looks `execFile` up on the module object at
// call time, so replacing it here is enough.
let analyzeRuns = 0;
let inFlight = 0;
let maxInFlight = 0;
const realExecFile = childProcess.execFile;
childProcess.execFile = function (file, args, options, callback) {
  if (file === 'dart' && Array.isArray(args) && args[0] === 'analyze') {
    analyzeRuns += 1;
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    const missing = Object.assign(new Error('spawn dart ENOENT'), { code: 'ENOENT' });
    setTimeout(() => {
      inFlight -= 1;
      callback(missing, '', '');
    }, 80);
    return { on: () => undefined, kill: () => undefined };
  }
  return realExecFile.apply(this, arguments);
};

const { state } = installVscodeStub({ textDocuments: [] });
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

function write(project, relativePath, content) {
  const target = path.join(project, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function makeProject() {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-cleanup-truth-'));
  write(project, 'pubspec.yaml', "name: truth_app\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n");
  write(project, 'lib/main.dart', COMMENTED_MAIN);
  write(project, 'lib/src/app.dart', 'void runApp() {}\n');
  write(project, 'lib/orphan.dart', 'void orphaned() {}\n');
  return project;
}

function makeHandler(project) {
  const statuses = [];
  const errors = [];
  const posted = [];
  const ctx = {
    getPanel: () => ({ webview: { postMessage: message => posted.push(message) } }),
    getInitialProjectPath: () => project,
    postStatus: (message, type) => statuses.push({ message, type }),
    showErrorMessage: message => errors.push(message),
    showSuccessMessage: () => undefined,
    openFlutterPanel: async () => undefined
  };
  return { handler: new PanelCodeCleanupHandler(ctx), statuses, errors, posted };
}

function renderCleanupHtml(report) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(
    '<div id="codeCleanupSummary"></div><div id="codeCleanupStatus"></div><div id="codeCleanupResults"></div>',
    { runScripts: 'outside-only' }
  );
  const { window } = dom;
  window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'codeCleanupModule.js'), 'utf8'));
  const module = new window.AirFlutterCodeCleanupModule();
  module.escapeHtml = text =>
    String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  module.renderCodeCleanupReport(report);
  return {
    summary: window.document.getElementById('codeCleanupSummary').innerHTML,
    results: window.document.getElementById('codeCleanupResults').innerHTML
  };
}

(async () => {
  // 1. A dependency list indented with four spaces is read, and a nested key
  //    inside a dependency is not mistaken for one.
  {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-cleanup-indent-'));
    write(project, 'pubspec.yaml', [
      'name: spaced_app',
      'environment:',
      "    sdk: '>=3.0.0 <4.0.0'",
      'dependencies:',
      '    cupertino_icons: ^1.0.8',
      '    http:',
      '        version: ^1.2.0',
      'dev_dependencies:',
      '    lints: ^4.0.0',
      '    build_runner: ^2.4.0',
      'flutter:',
      '    uses-material-design: true',
      ''
    ].join('\n'));
    write(project, 'lib/main.dart', 'void main() {}\n');

    const report = await CodeCleanupAssistant.scan(project);
    const names = report.unusedPackages.map(pkg => pkg.name).sort();
    assert.deepStrictEqual(
      names,
      ['build_runner', 'cupertino_icons', 'http', 'lints'],
      `a 4-space list must yield every dependency, and nothing nested: ${names.join(', ')}`
    );
    const lineOf = name => report.unusedPackages.find(pkg => pkg.name === name).line;
    assert.strictEqual(lineOf('cupertino_icons'), 5);
    assert.strictEqual(lineOf('http'), 6);
    assert.strictEqual(lineOf('lints'), 9);
    console.log('  ✓ a 4-space dependency list is read, nested keys are not dependencies');
  }

  // 2. A package whose name is a fragment of another is not counted as used.
  {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-cleanup-substring-'));
    write(project, 'pubspec.yaml', [
      'name: lints_app',
      "environment:",
      "  sdk: '>=3.0.0 <4.0.0'",
      'dev_dependencies:',
      '  flutter_lints: ^3.0.0',
      '  lints: ^4.0.0',
      ''
    ].join('\n'));
    write(project, 'analysis_options.yaml', 'include: package:flutter_lints/flutter.yaml\n');
    write(project, 'lib/main.dart', 'void main() {}\n');

    let report = await CodeCleanupAssistant.scan(project);
    let flutterLints = report.unusedPackages.find(pkg => pkg.name === 'flutter_lints');
    let lints = report.unusedPackages.find(pkg => pkg.name === 'lints');
    assert.ok(flutterLints, 'flutter_lints is still listed');
    assert.strictEqual(flutterLints.usageType, 'config');
    assert.ok(lints, 'lints is listed');
    assert.strictEqual(
      lints.usageType,
      'unknown',
      'lints must not count as used just because flutter_lints is listed'
    );

    // Control: when the file really names it, it is config again.
    write(project, 'analysis_options.yaml', 'include: package:lints/recommended.yaml\n');
    report = await CodeCleanupAssistant.scan(project);
    lints = report.unusedPackages.find(pkg => pkg.name === 'lints');
    assert.strictEqual(lints.usageType, 'config', 'a real mention still counts');
    console.log('  ✓ a package name that is a fragment of another is not counted as used');
  }

  // 3. An ignored return value is its own category, not dead code.
  {
    const project = makeProject();
    const mainFile = path.join(project, 'lib', 'main.dart');
    const findings = CodeCleanupAssistant.parseAnalyzerOutput([
      `INFO|UNUSED_RESULT|unused_result|${mainFile}|3|1|9|The value of the '...' expression is unused.`,
      `WARNING|DEAD_CODE|dead_code|${mainFile}|4|1|5|Dead code.`,
      `INFO|UNUSED_ELEMENT|unused_element|${mainFile}|5|1|7|The declaration '_x' isn't referenced.`
    ].join('\n'), project);

    const ignored = findings.find(finding => finding.code === 'unused_result');
    assert.ok(ignored, 'the unused_result finding is kept');
    assert.strictEqual(ignored.kind, 'ignored-result', 'an ignored return value is not dead code');
    assert.match(ignored.message, /still runs/i, 'the message says the call still runs');
    assert.strictEqual(findings.find(finding => finding.code === 'dead_code').kind, 'dead-code');
    assert.strictEqual(findings.find(finding => finding.code === 'unused_element').kind, 'unused-declaration');

    const { summary, results } = renderCleanupHtml({
      projectPath: project,
      findings,
      unusedFiles: [
        { file: 'lib/orphan.dart', reason: 'Not reachable from any lib/** file that declares main().', safeToDelete: true },
        { file: 'lib/kept.dart', reason: 'Reached only from a build script.', safeToDelete: false }
      ],
      unusedPackages: []
    });

    assert.match(summary, /<strong>1<\/strong> ignored results/, 'the summary counts them separately');
    assert.match(summary, /<strong>1<\/strong> dead code/);
    assert.match(summary, /<strong>1<\/strong> unused declarations/);
    assert.match(results, /Ignored return values \(the call still runs\)/);

    const ignoredGroup = results.slice(results.indexOf('Ignored return values'));
    const ignoredSection = ignoredGroup.slice(0, ignoredGroup.indexOf('</section>'));
    assert.ok(ignoredSection.includes('data-cleanup-action="open"'), 'the ignored-result row can be opened');
    assert.ok(
      !ignoredSection.includes('data-cleanup-action="remove') && !ignoredSection.includes('data-cleanup-action="delete'),
      'no destructive action is offered for a call that still runs'
    );
    console.log('  ✓ an ignored return value is separated, and no delete is offered for it');
  }

  // 4. The file list only offers Delete for a file the scan judged safe.
  {
    const { results } = renderCleanupHtml({
      projectPath: '/tmp',
      findings: [],
      unusedFiles: [
        { file: 'lib/orphan.dart', reason: 'unreachable', safeToDelete: true },
        { file: 'lib/kept.dart', reason: 'reached from a build script', safeToDelete: false }
      ],
      unusedPackages: []
    });
    const rowFor = file => {
      const at = results.indexOf(`data-file="${file}"`);
      return results.slice(Math.max(0, at - 200), at + 400);
    };
    assert.ok(rowFor('lib/orphan.dart').includes('data-cleanup-action="delete-file"'), 'a safe file keeps its Delete');
    assert.ok(!rowFor('lib/kept.dart').includes('data-cleanup-action="delete-file"'), 'an unsafe file gets no Delete');
    console.log('  ✓ Delete is offered only for a file the scan judged safe');
  }

  // 5. Two clicks never run at once: the second waits, then its report lands last.
  {
    const project = makeProject();
    const { handler, posted } = makeHandler(project);
    analyzeRuns = 0;
    inFlight = 0;
    maxInFlight = 0;

    const first = handler.scan();
    const second = handler.scan();
    await Promise.all([first, second]);

    assert.strictEqual(maxInFlight, 1, `two scans overlapped (${maxInFlight} at once)`);
    assert.strictEqual(analyzeRuns, 2, 'the second click runs after the first, it is not swallowed');
    const reports = posted.filter(message => message.command === 'codeCleanupReport');
    assert.strictEqual(reports.length, 2, 'each scan posts its own report, in order');
    console.log('  ✓ two scans never overlap, and the second report lands last');
  }

  // 6. A removal does not re-run the analyzer; a burst of removals refreshes once.
  {
    const project = makeProject();
    const { handler } = makeHandler(project);
    analyzeRuns = 0;
    state.warningAnswers.push('Remove All Blocks');

    await handler.removeAllCommentedCode();
    assert.strictEqual(analyzeRuns, 0, 'removing blocks must not re-run the analyzer');

    await new Promise(resolve => setTimeout(resolve, 900));
    assert.strictEqual(analyzeRuns, 1, `one refresh after the edits settle, ran ${analyzeRuns}`);
    console.log('  ✓ a removal does not re-run the analyzer, and the burst refreshes once');
  }

  console.log('✅ Code cleanup truthfulness tests passed.');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
