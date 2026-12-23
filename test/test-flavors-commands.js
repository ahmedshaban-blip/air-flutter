/**
 * Flavor run/build commands and per-flavor batch reporting.
 *
 * Commands used to be assembled as one unquoted string, so an entrypoint with a
 * space in its path broke the command line, and the batch build aborted on the
 * first failure with a message that named no flavors at all.
 */

const assert = require('assert');
const { buildFlavorArgs, buildFlavorCommand, formatBatchSummary, runBatchFlavors } = require('../out/domain/flavor-manager');

(async () => {
  let checks = 0;
  const check = (label, fn) => {
    fn();
    checks++;
    console.log(`  ok ${label}`);
  };

  check('an entrypoint path with a space is quoted as one argument', () => {
    const command = buildFlavorCommand('buildApk', 'dev', 'lib/main dev.dart');
    assert.strictEqual(command, 'flutter build apk --flavor dev -t "lib/main dev.dart"');
  });

  check('the same command as an argument array keeps the path whole', () => {
    assert.deepStrictEqual(buildFlavorArgs('buildApk', 'dev', 'lib/main dev.dart'), [
      'build',
      'apk',
      '--flavor',
      'dev',
      '-t',
      'lib/main dev.dart'
    ]);
  });

  check('a run command carries the flavor and the entrypoint', () => {
    assert.strictEqual(buildFlavorCommand('run', 'staging', 'lib/main_staging.dart'), 'flutter run --flavor staging -t lib/main_staging.dart');
  });

  check('shell metacharacters in the path stay inside the quotes', () => {
    const command = buildFlavorCommand('run', 'dev', 'lib/main $(rm -rf build).dart');
    assert.ok(command.includes('"lib/main $(rm -rf build).dart"'), command);
  });

  check('no entrypoint means no -t flag', () => {
    assert.deepStrictEqual(buildFlavorArgs('run', 'dev'), ['run', '--flavor', 'dev']);
  });

  check('an invalid flavor name is refused', () => {
    assert.throws(() => buildFlavorCommand('run', 'dev flavor'), /not a valid Gradle flavor name/);
    assert.throws(() => buildFlavorCommand('run', 'release'), /build type/);
  });

  check('an entrypoint with a line break is refused', () => {
    assert.throws(() => buildFlavorCommand('run', 'dev', 'lib/main_dev.dart\nrm -rf /'), /line break or control character/);
  });

  const attempted = [];
  const batch = await runBatchFlavors(['dev', 'staging', 'prod'], async flavor => {
    attempted.push(flavor);
    if (flavor === 'staging') throw new Error('Gradle task assembleStaging failed');
  });

  check('the batch keeps going after a failure and reports every flavor', () => {
    assert.deepStrictEqual(attempted, ['dev', 'staging', 'prod']);
    assert.deepStrictEqual(batch.built, ['dev', 'prod']);
    assert.strictEqual(batch.failed.length, 1);
    assert.strictEqual(batch.failed[0].flavor, 'staging');
    assert.ok(/assembleStaging/.test(batch.failed[0].message));
  });

  check('the summary names what built and what failed', () => {
    const summary = formatBatchSummary(3, batch);
    assert.ok(summary.includes('Built 2/3'), summary);
    assert.ok(summary.includes('dev, prod'), summary);
    assert.ok(summary.includes('staging'), summary);
  });

  check('an all-green batch says so without a failure clause', () => {
    const summary = formatBatchSummary(2, { built: ['dev', 'prod'], failed: [] });
    assert.strictEqual(summary, 'Built 2/2 flavor APKs: dev, prod.');
  });

  console.log(`\n${checks} checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
