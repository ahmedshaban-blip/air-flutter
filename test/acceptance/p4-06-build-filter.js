'use strict';
/**
 * Area 6 — The build filter is data, not shell code.
 *
 * Contract under test:
 *   - a filter containing `;` or `$( )` must not run a second command;
 *   - a filter containing a space reaches `dart` as one argument.
 *
 * The fake `dart` records its argv to a file, so the assertions are about the
 * argument vector the process actually received and about a marker file that
 * would exist only if the shell had run an injected command.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  acheck,
  finish,
  tempDir,
  fakeBin,
  withPathFirst
} = require('./helpers');

const { BuildRunnerService } = require(out('domain', 'build-runner'));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function runOnce(filter, options = {}) {
  const workDir = tempDir('af-p4-filter-');
  const argvFile = path.join(workDir, 'argv.txt');
  const dart = fakeBin('dart', 'printf "%s\\n" "$@" > "$AF_ARGV"\nexit 0');
  process.env.AF_ARGV = argvFile;
  const restore = withPathFirst(dart.dir);

  const service = new BuildRunnerService();
  let exited = false;
  service.onStatus(status => { if (!status.isRunning) exited = true; });
  try {
    await service.start({ cwd: workDir, watch: false, buildFilter: filter, ...options });
    const started = Date.now();
    while (!exited && Date.now() - started < 5000) await sleep(50);
    assert.ok(exited, 'the fake dart never exited');
  } finally {
    restore();
  }

  const argv = fs.existsSync(argvFile) ? fs.readFileSync(argvFile, 'utf8').split('\n').filter(Boolean) : [];
  return { workDir, argv };
}

async function main() {
  await acheck('a filter containing ";" cannot run a second command', async () => {
    const { workDir, argv } = await runOnce('lib/a.dart; touch PWNED');
    assert.ok(!fs.existsSync(path.join(workDir, 'PWNED')), 'the injected `touch PWNED` ran');
    const filters = argv.filter(argument => argument.startsWith('--build-filter'));
    assert.deepStrictEqual(filters, ['--build-filter=lib/a.dart; touch PWNED'], `dart received ${JSON.stringify(argv)}`);
  });

  await acheck('a filter containing "$( )" cannot run a second command', async () => {
    const { workDir, argv } = await runOnce('lib/a.dart$(touch PWNED2)');
    assert.ok(!fs.existsSync(path.join(workDir, 'PWNED2')), 'the injected command substitution ran');
    const filters = argv.filter(argument => argument.startsWith('--build-filter'));
    assert.deepStrictEqual(filters, ['--build-filter=lib/a.dart$(touch PWNED2)'], `dart received ${JSON.stringify(argv)}`);
  });

  await acheck('a filter containing a space reaches dart as one argument', async () => {
    const { argv } = await runOnce('lib/ my file.dart');
    const filters = argv.filter(argument => argument.startsWith('--build-filter'));
    assert.deepStrictEqual(filters, ['--build-filter=lib/ my file.dart'], `dart received ${JSON.stringify(argv)}`);
    assert.ok(!argv.includes('my'), 'the filter was split on its space');
  });

  await acheck('a normal filter still reaches dart', async () => {
    const { argv } = await runOnce('lib/models/**.dart');
    assert.deepStrictEqual(argv.filter(argument => argument.startsWith('--build-filter')), ['--build-filter=lib/models/**.dart']);
    assert.deepStrictEqual(argv.slice(0, 3), ['run', 'build_runner', 'build'], `unexpected base arguments: ${JSON.stringify(argv)}`);
  });

  await acheck('--delete-conflicting-outputs follows the option (unchecked)', async () => {
    const { argv } = await runOnce('', { deleteConflictingOutputs: false });
    assert.ok(!argv.includes('--delete-conflicting-outputs'), `the flag was passed anyway: ${JSON.stringify(argv)}`);
  });

  await acheck('--delete-conflicting-outputs follows the option (checked)', async () => {
    const { argv } = await runOnce('', { deleteConflictingOutputs: true });
    assert.ok(argv.includes('--delete-conflicting-outputs'), `the flag was missing: ${JSON.stringify(argv)}`);
  });
}

main().then(() => finish(), error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  finish();
});
