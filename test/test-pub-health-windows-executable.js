/**
 * Windows Flutter resolution for pub commands.
 *
 * On Windows `flutter` is `flutter.bat`, and execFile of a bare `flutter`
 * reports ENOENT even when the SDK is on PATH. These checks pin the resolution
 * and the launch shape on both platforms, using injected platform, PATH and
 * file-system probes so they run unchanged on Linux CI.
 */

const assert = require('assert');
const path = require('path');
const {
  resolveFlutterExecutable,
  buildFlutterInvocation,
  isWindowsCmdShim,
  FLUTTER_NOT_FOUND_MESSAGE
} = require('../out/domain/pub-health/flutterExecutable');
const { PubHealthService } = require('../out/domain/pub-health');

const winSdk = 'C:\\src\\flutter';
const winLauncher = path.win32.join(winSdk, 'bin', 'flutter.bat');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  PASS  ${name}`);
};

// --- resolution -----------------------------------------------------------

check('win32: a configured SDK root resolves to bin\\flutter.bat', () => {
  const resolved = resolveFlutterExecutable(winSdk, {
    platform: 'win32',
    env: { PATH: '' },
    isDirectory: candidate => candidate === winSdk,
    exists: candidate => candidate === winLauncher
  });
  assert.strictEqual(resolved, winLauncher);
});

check('win32: a configured launcher file is used as it is', () => {
  const resolved = resolveFlutterExecutable('D:\\tools\\flutter\\bin\\flutter.bat', {
    platform: 'win32',
    env: { PATH: '' },
    isDirectory: () => false,
    exists: candidate => candidate === 'D:\\tools\\flutter\\bin\\flutter.bat'
  });
  assert.strictEqual(resolved, 'D:\\tools\\flutter\\bin\\flutter.bat');
});

check('win32: a configured path without an extension gains .bat', () => {
  const resolved = resolveFlutterExecutable('D:\\tools\\flutter\\bin\\flutter', {
    platform: 'win32',
    env: { PATH: '' },
    isDirectory: () => false,
    exists: candidate => candidate === 'D:\\tools\\flutter\\bin\\flutter.bat'
  });
  assert.strictEqual(resolved, 'D:\\tools\\flutter\\bin\\flutter.bat');
});

check('win32: a bare flutter on PATH resolves to the .bat shim', () => {
  const sdkBin = 'C:\\src\\flutter\\bin';
  const resolved = resolveFlutterExecutable(undefined, {
    platform: 'win32',
    env: { PATH: `C:\\Windows\\system32${path.win32.delimiter}${sdkBin}` },
    exists: candidate => candidate === path.win32.join(sdkBin, 'flutter.bat')
  });
  assert.strictEqual(resolved, path.win32.join(sdkBin, 'flutter.bat'));
});

check('win32: nothing configured and nothing on PATH resolves to nothing', () => {
  const resolved = resolveFlutterExecutable(undefined, {
    platform: 'win32',
    env: { PATH: 'C:\\Windows\\system32' },
    exists: () => false
  });
  assert.strictEqual(resolved, undefined);
});

check('win32: a configured path that does not exist resolves to nothing', () => {
  const resolved = resolveFlutterExecutable('C:\\nope\\flutter', {
    platform: 'win32',
    env: { PATH: '' },
    isDirectory: () => false,
    exists: () => false
  });
  assert.strictEqual(resolved, undefined);
});

check('posix: a configured SDK root resolves to bin/flutter', () => {
  const sdk = '/opt/flutter';
  const launcher = path.join(sdk, 'bin', 'flutter');
  const resolved = resolveFlutterExecutable(sdk, {
    platform: 'linux',
    env: { PATH: '' },
    isDirectory: candidate => candidate === sdk,
    exists: candidate => candidate === launcher
  });
  assert.strictEqual(resolved, launcher);
});

check('posix: flutter on PATH is resolved to its full path', () => {
  const bin = '/usr/local/bin';
  const resolved = resolveFlutterExecutable(undefined, {
    platform: 'linux',
    env: { PATH: `/usr/bin${path.posix.delimiter}${bin}` },
    exists: candidate => candidate === path.join(bin, 'flutter')
  });
  assert.strictEqual(resolved, path.join(bin, 'flutter'));
});

// --- launch shape ---------------------------------------------------------

check('win32: a .bat shim is launched through cmd.exe, quoted and verbatim', () => {
  assert.ok(isWindowsCmdShim(winLauncher), 'flutter.bat must be recognised as a cmd shim');
  const invocation = buildFlutterInvocation(winLauncher, ['pub', 'outdated', '--json'], {
    platform: 'win32',
    comSpec: 'C:\\Windows\\System32\\cmd.exe',
    env: { PATH: '' }
  });
  assert.strictEqual(invocation.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.strictEqual(invocation.windowsVerbatimArguments, true);
  assert.deepStrictEqual(invocation.args, ['/d', '/s', '/c', `${winLauncher} pub outdated --json`]);
});

check('win32: a path with a space is quoted so cmd.exe keeps it whole', () => {
  const spaced = 'C:\\Program Files\\flutter\\bin\\flutter.bat';
  const invocation = buildFlutterInvocation(spaced, ['pub', 'outdated', '--json'], {
    platform: 'win32',
    comSpec: 'cmd.exe',
    env: { PATH: '' }
  });
  assert.deepStrictEqual(invocation.args, ['/d', '/s', '/c', `"${spaced}" pub outdated --json`]);
});

check('win32: an .exe is launched directly, with no shell in between', () => {
  const exe = 'C:\\tools\\flutter\\bin\\flutter.exe';
  const invocation = buildFlutterInvocation(exe, ['pub', 'get'], { platform: 'win32', env: { PATH: '' } });
  assert.strictEqual(invocation.command, exe);
  assert.deepStrictEqual(invocation.args, ['pub', 'get']);
  assert.strictEqual(invocation.windowsVerbatimArguments, false);
});

check('posix: the launcher is spawned directly', () => {
  const invocation = buildFlutterInvocation('/opt/flutter/bin/flutter', ['pub', 'get'], { platform: 'linux' });
  assert.strictEqual(invocation.command, '/opt/flutter/bin/flutter');
  assert.deepStrictEqual(invocation.args, ['pub', 'get']);
  assert.strictEqual(invocation.windowsVerbatimArguments, false);
});

check('win32: an argument carrying a double quote is refused, not mangled', () => {
  assert.throws(
    () => buildFlutterInvocation(winLauncher, ['pub', 'add', 'bad"name'], { platform: 'win32', env: { PATH: '' } }),
    /double quote/
  );
});

// --- the message the user sees --------------------------------------------

(async () => {
  // The service resolves the SDK before spawning, so a missing one is a message
  // the user can act on rather than a raw ENOENT from execFile.
  const result = await PubHealthService.executeProcess(
    'flutter',
    ['pub', 'outdated', '--json'],
    process.cwd(),
    5000,
    'C:\\nope\\flutter'
  );
  assert.strictEqual(result.errorMessage, FLUTTER_NOT_FOUND_MESSAGE);
  assert.strictEqual(result.exitCode, 1);
  assert.ok(!/ENOENT/.test(result.errorMessage), 'the raw spawn error must not reach the user');
  checks += 1;
  console.log('  PASS  a missing SDK produces the settings message, not ENOENT');
  console.log(`\n✅ ${checks}/${checks} Windows Flutter resolution checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
