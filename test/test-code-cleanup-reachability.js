/**
 * Reachability tests for the code-cleanup scan.
 *
 * A flavor entrypoint (lib/flavors/dev/main.dart) and every branch of a
 * conditional import must count as reachable, or "remove all unused files"
 * offers to delete a shipped app.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { CodeCleanupAssistant } = require('../out/domain/code-cleanup-assistant');

function write(project, relativePath, content) {
  const target = path.join(project, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

(async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-cleanup-roots-'));
  write(project, 'pubspec.yaml', "name: cleanup_demo\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n");

  write(project, 'lib/main.dart', [
    "import 'src/stub.dart' if (dart.library.io) 'src/io_impl.dart';",
    "import 'src/app.dart';",
    "part 'src/part_of_main.dart';",
    'void main() { runApp(); }',
    ''
  ].join('\n'));
  write(project, 'lib/src/stub.dart', 'String platformName() => "stub";\n');
  write(project, 'lib/src/io_impl.dart', 'String platformName() => "io";\n');
  write(project, 'lib/src/app.dart', 'void runApp() {}\n');
  write(project, 'lib/src/part_of_main.dart', "part of '../main.dart';\n");

  // Flavor entrypoint: its own main() plus an import only it uses.
  write(project, 'lib/flavors/dev/main.dart', [
    "import 'package:cleanup_demo/src/dev_config.dart';",
    'void main() { runDev(); }',
    ''
  ].join('\n'));
  write(project, 'lib/src/dev_config.dart', 'void runDev() {}\n');

  write(project, 'lib/src/orphan.dart', 'void orphaned() {}\n');

  const report = await CodeCleanupAssistant.scan(project);
  const unused = report.unusedFiles.map(file => file.file).sort();

  assert.deepStrictEqual(
    unused,
    ['lib/src/orphan.dart'],
    `only the truly unreachable file may be offered for deletion, got: ${unused.join(', ')}`
  );
  assert.ok(!unused.includes('lib/flavors/dev/main.dart'), 'a flavor entrypoint is a root');
  assert.ok(!unused.includes('lib/src/dev_config.dart'), 'an import of a flavor entrypoint is reachable');
  assert.ok(!unused.includes('lib/src/io_impl.dart'), 'the conditional-import branch is reachable');
  assert.ok(!unused.includes('lib/src/stub.dart'), 'the default conditional-import branch is reachable');
  assert.ok(!unused.includes('lib/src/part_of_main.dart'), 'a part file belongs to its library');

  console.log('✅ Code-cleanup reachability tests passed (flavor entrypoints, conditional imports, parts).');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
