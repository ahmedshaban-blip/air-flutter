'use strict';
/**
 * Area 1 - Pub Health never reports a failure or a no-op as success, and never
 * writes a version it did not verify.
 *
 * Contract under test (defect list, items 1-5):
 *   1. a pub command that exits non-zero while printing its error to stdout is
 *      a failure carrying pub's own message, for update, upgrade and add;
 *   2. success only after a re-read shows the version changed;
 *   3. pub add never rewrites a path:/git:/sdk: dependency into a hosted
 *      constraint, never re-adds a package removed from pubspec after the
 *      report, and restores pubspec.yaml when the second batch fails;
 *   4. a transitive upgrade either does something verifiable or refuses with a
 *      reason - never "Upgraded" while pubspec.lock is unchanged;
 *   5. a package name containing a space, ';' or '&&' never reaches a shell.
 *
 * No device, network, Flutter SDK or Dart SDK: the process runner is injected.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { out, check, acheck, finish } = require('./helpers');
const {
  project,
  BASE_PUBSPEC,
  stubRunner,
  captureOutcome,
  simulatePubAdd
} = require('./p5-helpers');

const { PubHealthService } = require(out('domain', 'pub-health'));

const PUBSPEC_WITH_DEPS = [
  'name: fixture_app',
  'environment:',
  '  sdk: ">=3.0.0 <4.0.0"',
  'dependencies:',
  '  flutter:',
  '    sdk: flutter',
  '  http: ^1.0.0',
  'dev_dependencies:',
  '  flutter_test:',
  '    sdk: flutter',
  '  lints: ^4.0.0',
  ''
].join('\n');

const PUBSPEC_SOURCED = [
  'name: fixture_app',
  'environment:',
  '  sdk: ">=3.0.0 <4.0.0"',
  'dependencies:',
  '  flutter:',
  '    sdk: flutter',
  '  http: ^1.0.0',
  '  local_core:',
  '    path: ../local_core',
  '  git_tool:',
  '    git:',
  '      url: https://github.com/example/git_tool.git',
  '      ref: main',
  '  local_sdk:',
  '    sdk: flutter',
  ''
].join('\n');

const PUBSPEC_LOCK = [
  'packages:',
  '  collection:',
  '    dependency: transitive',
  '    description:',
  '      name: collection',
  '      url: "https://pub.dev"',
  '    source: hosted',
  '    version: "1.17.0"',
  'sdks:',
  '  dart: ">=3.0.0 <4.0.0"',
  ''
].join('\n');

const readPubspec = root => fs.readFileSync(path.join(root, 'pubspec.yaml'), 'utf8');

const service = runner => new PubHealthService(runner.run);

(async () => {
  // --- 1. A non-zero pub command that prints its error to stdout ------------
  await acheck('pub add that exits non-zero with its error on stdout is a failure', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner(() => ({
      stdout: "Because fixture_app depends on http ^99.0.0 which doesn't exist (no versions match), version solving failed.",
      stderr: '',
      errorMessage: 'Command failed: flutter pub add http:^99.0.0'
    }));
    const outcome = await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: 'http', version: '99.0.0' }])
    );
    assert.ok(outcome.failed, 'a failed `pub add` must not be reported as success');
    assert.ok(
      /version solving failed/i.test(outcome.message),
      `failure must carry pub's own message, got: ${JSON.stringify(outcome.message)}`
    );
  });

  await acheck('pub add of a dev dependency that exits non-zero is a failure', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner(() => ({
      stdout: 'Because fixture_app depends on lints ^99.0.0 which doesn\'t exist, version solving failed.',
      stderr: '',
      errorMessage: 'Command failed: flutter pub add --dev lints:^99.0.0'
    }));
    const outcome = await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: 'lints', version: '99.0.0', isDev: true }])
    );
    assert.ok(outcome.failed, 'a failed dev `pub add` must not be reported as success');
    assert.ok(/version solving failed/i.test(outcome.message), `got: ${JSON.stringify(outcome.message)}`);
  });

  await acheck('pub upgrade that prints "No dependency named" is a failure with that message', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS, 'pubspec.lock': PUBSPEC_LOCK });
    const runner = stubRunner(() => ({
      stdout: "No dependency named 'foo_bar' in pubspec.yaml.",
      stderr: '',
      errorMessage: 'Command failed: flutter pub upgrade foo_bar'
    }));
    const outcome = await captureOutcome(() =>
      service(runner).upgradeTransitivePackage(root, 'foo_bar')
    );
    assert.ok(outcome.failed, 'a `pub upgrade` that printed an error to stdout must not be success');
    assert.ok(
      /No dependency named/i.test(outcome.message),
      `failure must carry pub's message, got: ${JSON.stringify(outcome.message)}`
    );
  });

  // --- 2. Success only after the version actually changed -------------------
  await acheck('a no-op pub add is not reported as success', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner(() => ({ stdout: 'Changed 0 dependencies!', stderr: '' }));
    const outcome = await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: 'http', version: '1.0.0' }])
    );
    assert.ok(
      outcome.failed,
      `pubspec.yaml still says http: ^1.0.0, so the update must not read as success (got ${JSON.stringify(outcome.value)})`
    );
  });

  await acheck('a pub add that really changed the version is reported as success', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner((_exe, args, cwd) => {
      simulatePubAdd(path.join(cwd, 'pubspec.yaml'), args);
      return { stdout: 'Changed 1 dependency!', stderr: '' };
    });
    const outcome = await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: 'http', version: '1.2.0' }])
    );
    assert.ok(!outcome.failed, `a real change must succeed, got: ${JSON.stringify(outcome.message)}`);
    assert.ok(/\^1\.2\.0/.test(readPubspec(root)), 'pubspec.yaml should hold the new constraint');
  });

  // --- 3. pub add must not rewrite a path:/git:/sdk: dependency -------------
  await acheck('a path/git/sdk dependency is not rewritten into a hosted constraint', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_SOURCED });
    const runner = stubRunner((_exe, args, cwd) => {
      simulatePubAdd(path.join(cwd, 'pubspec.yaml'), args);
      return { stdout: 'Changed 2 dependencies!', stderr: '' };
    });
    await captureOutcome(() =>
      service(runner).updatePackages(root, [
        { name: 'local_core', version: '2.0.0' },
        { name: 'git_tool', version: '1.2.0' }
      ])
    );
    const after = readPubspec(root);
    assert.ok(/path: \.\.\/local_core/.test(after), `path dependency was rewritten:\n${after}`);
    assert.ok(/url: https:\/\/github\.com\/example\/git_tool\.git/.test(after), 'git dependency was rewritten');
    const commands = runner.commands();
    assert.ok(
      !commands.some(command => /local_core:\^/.test(command) || /git_tool:\^/.test(command)),
      `a hosted constraint was passed to pub: ${commands.join(' | ')}`
    );
  });

  await acheck('a package removed from pubspec after the report is not re-added', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner((_exe, args, cwd) => {
      simulatePubAdd(path.join(cwd, 'pubspec.yaml'), args);
      return { stdout: 'Changed 1 dependency!', stderr: '' };
    });
    await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: 'dio', version: '5.0.0' }])
    );
    assert.ok(
      !/^\s+dio:/m.test(readPubspec(root)),
      `dio was re-added to pubspec.yaml even though it is not there:\n${readPubspec(root)}`
    );
    assert.ok(
      !runner.commands().some(command => /(^|\s)dio(:|\s|$)/.test(command)),
      `pub was asked to add a package that is no longer a dependency: ${runner.commands().join(' | ')}`
    );
  });

  // Requirement 3, third clause: a failure after the first phase must leave
  // pubspec.yaml exactly as it was. The trigger is mechanism-independent: a
  // probe run discovers how many process invocations the service makes (one
  // `pub add` per batch today, or an in-place edit plus `pub get`), then the
  // last invocation of a second run is made to fail. Both designs are covered.
  await acheck('pubspec.yaml is restored when a later phase fails', async () => {
    const packages = [
      { name: 'http', version: '1.2.0' },
      { name: 'lints', version: '99.0.0', isDev: true }
    ];
    const probeRoot = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const probeRunner = stubRunner((_exe, args, cwd) => {
      if (args.includes('add')) simulatePubAdd(path.join(cwd, 'pubspec.yaml'), args);
      return { stdout: 'Changed 1 dependency!', stderr: '' };
    });
    await captureOutcome(() => service(probeRunner).updatePackages(probeRoot, packages));
    const invocations = probeRunner.calls.length;
    assert.ok(
      invocations >= 1,
      'the service ran no process at all, so the restore path cannot be judged'
    );

    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const original = readPubspec(root);
    const pubspecPath = path.join(root, 'pubspec.yaml');
    const failingIndex = invocations - 1;
    const seen = [];
    let mutationObserved = false;
    const runner = stubRunner((_exe, args, cwd) => {
      const index = seen.length;
      seen.push(args.join(' '));
      const before = fs.readFileSync(pubspecPath, 'utf8');
      if (index === failingIndex) {
        return {
          stdout: 'Because fixture_app depends on lints ^99.0.0 which doesn\'t exist, version solving failed.',
          stderr: '',
          errorMessage: `Command failed: flutter ${args.join(' ')}`
        };
      }
      if (args.includes('add')) simulatePubAdd(pubspecPath, args);
      const after = fs.readFileSync(pubspecPath, 'utf8');
      if (before !== original || after !== original) mutationObserved = true;
      return { stdout: 'Changed 1 dependency!', stderr: '' };
    });

    const outcome = await captureOutcome(() => service(runner).updatePackages(root, packages));
    assert.ok(outcome.failed, `the failing phase must be reported, got ${JSON.stringify(outcome.value)}`);
    assert.strictEqual(
      seen.length,
      invocations,
      `the failing run did not reach the phase the probe found (${JSON.stringify(seen)})`
    );
    assert.strictEqual(
      readPubspec(root),
      original,
      'pubspec.yaml was left changed after a later phase failed'
    );
    if (invocations > 1) {
      assert.ok(
        mutationObserved,
        'the first phase never changed pubspec.yaml, so this run proved nothing about restoring it'
      );
    }
  });

  // --- 4. A transitive upgrade must be verifiable or refused ----------------
  await acheck('a transitive upgrade that did not change pubspec.lock is refused with a reason', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS, 'pubspec.lock': PUBSPEC_LOCK });
    const runner = stubRunner(() => ({ stdout: 'No dependencies changed.', stderr: '' }));
    const outcome = await captureOutcome(() =>
      service(runner).upgradeTransitivePackage(root, 'collection')
    );
    assert.ok(
      outcome.failed,
      `pubspec.lock did not change, so "Upgraded collection" must not be reported (got ${JSON.stringify(outcome.value)})`
    );
    assert.ok(
      /transitive|parent|override|direct/i.test(outcome.message),
      `the refusal must say why (transitive/parent/override), got: ${JSON.stringify(outcome.message)}`
    );
  });

  await acheck('a transitive upgrade that did change pubspec.lock may report success', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS, 'pubspec.lock': PUBSPEC_LOCK });
    const runner = stubRunner((_exe, _args, cwd) => {
      const lock = path.join(cwd, 'pubspec.lock');
      fs.writeFileSync(lock, fs.readFileSync(lock, 'utf8').replace('version: "1.17.0"', 'version: "1.18.0"'));
      return { stdout: 'Changed 1 dependency!', stderr: '' };
    });
    const outcome = await captureOutcome(() =>
      service(runner).upgradeTransitivePackage(root, 'collection')
    );
    assert.ok(
      !outcome.failed,
      `a verifiable upgrade must not be refused, got: ${JSON.stringify(outcome.message)}`
    );
  });

  // --- 5. No package name may reach a shell ---------------------------------
  await acheck('the default runner does not interpret shell metacharacters', async () => {
    const marker = path.join(project({ 'marker-dir/.keep': '' }), 'pwned');
    const payload = `alpha; touch ${marker} && echo beta`;
    const result = await PubHealthService.executeProcess(
      process.execPath,
      ['-e', 'process.stdout.write(process.argv[1])', payload],
      path.dirname(marker),
      20000
    );
    assert.ok(
      result.stdout.includes(payload),
      `the payload must arrive as one argument, got: ${JSON.stringify(result.stdout)} / ${JSON.stringify(result.stderr)}`
    );
    assert.ok(!fs.existsSync(marker), 'a package name reached a shell: the injected command ran');
  });

  await acheck('a hostile package name never becomes a joined command string', async () => {
    const root = project({ 'pubspec.yaml': PUBSPEC_WITH_DEPS });
    const runner = stubRunner(() => ({ stdout: 'Changed 1 dependency!', stderr: '' }));
    const hostile = 'evil; touch /tmp/af-p5-pwned && echo x';
    const outcome = await captureOutcome(() =>
      service(runner).updatePackages(root, [{ name: hostile, version: '1.0.0' }])
    );
    const joined = runner.calls.map(call => call.args.join(' '));
    assert.ok(
      outcome.failed || runner.calls.every(call => Array.isArray(call.args)),
      `the name must be rejected or passed as one argv element: ${joined.join(' | ')}`
    );
    assert.ok(
      !runner.calls.some(call => call.args.some(arg => arg.includes('touch') && arg.includes('echo x') && arg.includes('pub add'))),
      'the name was folded into a single command string'
    );
  });

  finish('p5-01-pub-health');
})();
