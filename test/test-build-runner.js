/**
 * Build Runner: argv, not a shell.
 *
 * `dart run build_runner build` used to be spawned with `shell: true`, so a
 * build filter containing `;`, `&&` or `$()` ran as a second command. The filter
 * is now one argv entry, and the only place a command line is built (the VS Code
 * Terminal button) holds the filter to the characters a glob is made of.
 *
 * The process tests use a fake `dart` on PATH, so no Flutter SDK is needed and
 * the assertions are about what dart actually received.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  BuildRunnerService,
  buildRunnerArgs,
  resolveDartInvocation,
  assertShellSafeBuildFilter
} = require('../out/domain/build-runner');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-build-runner-'));

const waitFor = async (predicate, label, timeoutMs = 15000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
};

/** A fake `dart` that records its argv and exits with the code in FAKE_DART_EXIT. */
function installFakeDart(argsFile, options = {}) {
  const binDir = tempDir();
  const script = options.script || [
    '#!/bin/sh',
    `printf '%s\\n' "$@" > "${argsFile}"`,
    'echo "fake dart started"',
    'exit ${FAKE_DART_EXIT:-0}',
    ''
  ].join('\n');
  const dartPath = path.join(binDir, 'dart');
  fs.writeFileSync(dartPath, script, { mode: 0o755 });
  return binDir;
}

(async () => {
  // --- argv ---------------------------------------------------------------
  assert.deepStrictEqual(buildRunnerArgs({ watch: false }), [
    'run',
    'build_runner',
    'build',
    '--delete-conflicting-outputs'
  ]);
  assert.deepStrictEqual(buildRunnerArgs({ watch: true, deleteConflictingOutputs: false }), [
    'run',
    'build_runner',
    'watch'
  ]);
  assert.deepStrictEqual(buildRunnerArgs({ deleteConflictingOutputs: false, buildFilter: 'lib/**.dart' }), [
    'run',
    'build_runner',
    'build',
    '--build-filter=lib/**.dart'
  ]);
  // A filter is one argument, however many shell characters it carries.
  const hostileFilter = 'lib/**; touch /tmp/pwned && $(id)';
  const hostileArgs = buildRunnerArgs({ buildFilter: hostileFilter });
  assert.strictEqual(hostileArgs.length, 5, 'a hostile filter adds exactly one argument');
  assert.strictEqual(hostileArgs[4], `--build-filter=${hostileFilter}`);

  // --- dart resolution ----------------------------------------------------
  assert.deepStrictEqual(
    resolveDartInvocation(['run', 'build_runner', 'build'], { platform: 'linux' }),
    { file: 'dart', args: ['run', 'build_runner', 'build'], shell: false }
  );
  assert.strictEqual(
    resolveDartInvocation(['build'], { platform: 'linux' }).shell,
    false,
    'the process is never started through a shell'
  );

  // Windows: the real dart.exe is preferred, because a .bat cannot be spawned directly.
  // A plain path segment: this suite runs on Linux, where path.join would not
  // treat a Windows-style string as a directory. The logic under test is the
  // candidate order and the quoting, not the separator.
  const fakeWindowsPath = '/flutter/bin';
  const winExe = resolveDartInvocation(['build'], {
    platform: 'win32',
    env: { PATH: fakeWindowsPath, ComSpec: 'cmd.exe' },
    fileExists: candidate => candidate.endsWith('dart.exe')
  });
  assert.strictEqual(winExe.file, path.join(fakeWindowsPath, 'dart.exe'));
  assert.deepStrictEqual(winExe.args, ['build']);
  assert.strictEqual(winExe.shell, false);

  // Windows: only the .bat shim exists, so cmd is asked to call it, quoted.
  const winShim = resolveDartInvocation(['run', 'build_runner', 'build', '--build-filter=lib/**.dart'], {
    platform: 'win32',
    env: { PATH: fakeWindowsPath, ComSpec: 'cmd.exe' },
    fileExists: candidate => candidate.endsWith('dart.bat')
  });
  assert.strictEqual(winShim.file, 'cmd.exe');
  assert.strictEqual(winShim.shell, false);
  assert.ok(winShim.args.includes('/c'));
  const shimCommand = winShim.args[winShim.args.length - 1];
  assert.ok(shimCommand.includes('call "'), 'the shim is invoked with call');
  assert.ok(shimCommand.includes('"--build-filter=lib/**.dart"'), 'each argument is quoted');

  // A cmd metacharacter is refused rather than escaped.
  assert.throws(
    () => resolveDartInvocation(['run', 'build_runner', 'build', '--build-filter=a&calc.exe'], {
      platform: 'win32',
      env: { PATH: fakeWindowsPath, ComSpec: 'cmd.exe' },
      fileExists: candidate => candidate.endsWith('dart.bat')
    }),
    /command separator/
  );

  // --- The terminal path only accepts a glob-shaped filter -----------------
  assert.strictEqual(assertShellSafeBuildFilter('  lib/**.dart '), 'lib/**.dart');
  assert.strictEqual(assertShellSafeBuildFilter(''), '');
  assert.strictEqual(assertShellSafeBuildFilter('package:my_app/**'), 'package:my_app/**');
  for (const unsafe of ['lib/**; rm -rf /', 'lib/**.dart && calc', '$(id)', 'lib/`id`', 'lib/a b']) {
    assert.throws(() => assertShellSafeBuildFilter(unsafe), /build filter/i, `${unsafe} must be refused`);
  }

  // --- A real run, through a fake dart ------------------------------------
  if (process.platform === 'win32') {
    console.log('Build runner process tests skipped on Windows (they use a POSIX fake dart).');
    return;
  }

  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pubspec.yaml'), 'name: runner_fixture\n');
  const argsFile = path.join(tempDir(), 'args.txt');
  const marker = path.join(tempDir(), 'pwned');
  const binDir = installFakeDart(argsFile);
  const originalPath = process.env.PATH;
  process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;

  try {
    const service = new BuildRunnerService();
    const logs = [];
    const statuses = [];
    service.onLog((chunk, isError) => logs.push({ chunk, isError }));
    service.onStatus(status => statuses.push(status));

    const filter = `lib/**.dart; touch ${marker}`;
    await service.start({ cwd: project, watch: false, deleteConflictingOutputs: true, buildFilter: filter });
    await waitFor(() => !service.isRunning(), 'the fake dart to exit');

    const received = fs.readFileSync(argsFile, 'utf8').split('\n').filter(Boolean);
    assert.deepStrictEqual(received, ['run', 'build_runner', 'build', '--delete-conflicting-outputs', `--build-filter=${filter}`]);
    assert.ok(
      received.includes(`--build-filter=${filter}`),
      'the filter reached dart as one argument, not as a second command'
    );
    assert.strictEqual(fs.existsSync(marker), false, 'the shell fragment in the filter was never executed');
    assert.strictEqual(statuses.at(-1).lastRunFailed, false);
    assert.strictEqual(statuses.at(-1).lastExitCode, 0);
    assert.ok(logs.some(entry => entry.chunk.includes('fake dart started')));

    // --- A failed build is reported, not swallowed ------------------------
    const exitOneArgsFile = path.join(tempDir(), 'args-fail.txt');
    const exitOneBin = installFakeDart(exitOneArgsFile, {
      script: '#!/bin/sh\necho "boom" >&2\nexit 1\n'
    });
    process.env.PATH = `${exitOneBin}${path.delimiter}${originalPath}`;
    const exitOne = new BuildRunnerService();
    const exitOneLogs = [];
    const exitOneStatuses = [];
    exitOne.onLog((chunk, isError) => exitOneLogs.push({ chunk, isError }));
    exitOne.onStatus(status => exitOneStatuses.push(status));
    await exitOne.start({ cwd: project, watch: false, deleteConflictingOutputs: false });
    await waitFor(() => !exitOne.isRunning(), 'the exit-1 dart to exit');
    assert.strictEqual(exitOneStatuses.at(-1).lastExitCode, 1);
    assert.strictEqual(exitOneStatuses.at(-1).lastRunFailed, true);
    assert.ok(
      exitOneLogs.some(entry => entry.isError && entry.chunk.includes('exited with code 1')),
      'the exit line is marked as an error so the pane shows it in red'
    );

    // --- Clean Cache refuses while a build runs ---------------------------
    const slowArgsFile = path.join(tempDir(), 'args-slow.txt');
    const slowBin = installFakeDart(slowArgsFile, { script: '#!/bin/sh\nsleep 2\nexit 0\n' });
    process.env.PATH = `${slowBin}${path.delimiter}${originalPath}`;
    const slow = new BuildRunnerService();
    await slow.start({ cwd: project, watch: false, deleteConflictingOutputs: false });
    fs.mkdirSync(path.join(project, '.dart_tool', 'build'), { recursive: true });
    const refused = slow.clearCache(project);
    assert.strictEqual(refused.ok, false);
    assert.match(refused.message, /running/i);
    assert.ok(fs.existsSync(path.join(project, '.dart_tool', 'build')), 'the cache survives while the build runs');
    slow.stop();
    await waitFor(() => !slow.isRunning(), 'the slow dart to stop');

    // --- Clean Cache on a folder that is not there is an error ------------
    const missing = slow.clearCache(path.join(tempDir(), 'not-a-project'));
    assert.strictEqual(missing.ok, false);
    assert.match(missing.message, /not found/i, 'a missing project is an error, not "already clean"');
    assert.ok(!/already clean/i.test(missing.message));

    // --- Clean Cache removes the folder when it is there ------------------
    process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;
    const cleaned = new BuildRunnerService().clearCache(project);
    assert.strictEqual(cleaned.ok, true);
    assert.ok(!fs.existsSync(path.join(project, '.dart_tool', 'build')), 'the cache is gone');
    const alreadyClean = new BuildRunnerService().clearCache(project);
    assert.strictEqual(alreadyClean.ok, true);
    assert.match(alreadyClean.message, /already clean/i);

    // --- Starting in a folder that does not exist fails -------------------
    await assert.rejects(
      () => new BuildRunnerService().start({ cwd: path.join(project, 'nope') }),
      /Project folder not found/
    );

    // --- Two runs at once are refused -------------------------------------
    const busy = new BuildRunnerService();
    process.env.PATH = `${slowBin}${path.delimiter}${originalPath}`;
    await busy.start({ cwd: project, watch: false });
    await assert.rejects(() => busy.start({ cwd: project, watch: false }), /already active/);
    busy.stop();
    await waitFor(() => !busy.isRunning(), 'the busy dart to stop');
  } finally {
    process.env.PATH = originalPath;
  }

  console.log('Build runner tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
