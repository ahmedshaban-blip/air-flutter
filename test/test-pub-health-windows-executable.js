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
  resolveFlutter,
  flutterNotFoundMessage,
  buildFlutterInvocation,
  pickWhereLine,
  flutterSdkRoot,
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

// --- what `where flutter` prints on a real machine ------------------------

check('win32: where flutter picks the .bat, not the extension-less script', () => {
  // Exactly what Ahmed's machine prints, in that order.
  const stdout = 'C:\\src\\flutter\\bin\\flutter\r\nC:\\src\\flutter\\bin\\flutter.bat\r\n';
  assert.strictEqual(pickWhereLine(stdout, 'win32'), 'C:\\src\\flutter\\bin\\flutter.bat');
});

check('win32: a single .exe line is used as it is', () => {
  assert.strictEqual(pickWhereLine('C:\\tools\\flutter.exe\n', 'win32'), 'C:\\tools\\flutter.exe');
});

check('posix: command -v output is taken as it is', () => {
  assert.strictEqual(pickWhereLine('/usr/local/bin/flutter\n', 'linux'), '/usr/local/bin/flutter');
});

check('the SDK root is derived from the launcher, for the pin offer', () => {
  assert.strictEqual(flutterSdkRoot('C:\\src\\flutter\\bin\\flutter.bat', 'win32'), 'C:\\src\\flutter');
  assert.strictEqual(flutterSdkRoot('/opt/flutter/bin/flutter', 'linux'), '/opt/flutter');
  assert.strictEqual(flutterSdkRoot('/usr/local/bin/flutter', 'linux'), '/usr/local');
  assert.strictEqual(flutterSdkRoot('/opt/flutter/flutter', 'linux'), undefined, 'no bin directory, no SDK root');
});

// --- resolution order -----------------------------------------------------

const win = (extra) => ({
  platform: 'win32',
  env: { LOCALAPPDATA: 'C:\\Users\\ahmed\\AppData\\Local', USERPROFILE: 'C:\\Users\\ahmed', PATH: '', ...(extra || {}) },
  isDirectory: () => false,
  exists: () => false
});

const dartLauncher = 'D:\\tools\\flutter\\bin\\flutter.bat';
const localAppDataLauncher = 'C:\\Users\\ahmed\\AppData\\Local\\flutter\\bin\\flutter.bat';

check('source b: dart.flutterSdkPath resolves when airFlutter.flutterPath is not set', () => {
  const resolution = resolveFlutter({ ...win(), dartSdkPath: 'D:\\tools\\flutter', isDirectory: p => p === 'D:\\tools\\flutter', exists: p => p === dartLauncher });
  assert.strictEqual(resolution.executable, dartLauncher);
  assert.strictEqual(resolution.source, 'dart-setting');
});

check('source c: %LOCALAPPDATA%\\flutter\\bin is tried when no setting is present', () => {
  const resolution = resolveFlutter({ ...win(), exists: p => p === localAppDataLauncher });
  assert.strictEqual(resolution.executable, localAppDataLauncher);
  assert.strictEqual(resolution.source, 'install-root');
});

check('source c: an FVM SDK inside the workspace is tried', () => {
  const fvm = path.win32.join('C:\\projects\\app', '.fvm', 'flutter_sdk', 'bin', 'flutter.bat');
  const resolution = resolveFlutter({ ...win(), workspacePath: 'C:\\projects\\app', exists: p => p === fvm });
  assert.strictEqual(resolution.executable, fvm);
  assert.strictEqual(resolution.source, 'fvm');
});

check('source d: PATH is tried after the install roots', () => {
  const onPath = 'C:\\tools\\bin\\flutter.bat';
  const resolution = resolveFlutter({ ...win({ PATH: 'C:\\tools\\bin' }), exists: p => p === onPath });
  assert.strictEqual(resolution.executable, onPath);
  assert.strictEqual(resolution.source, 'path');
});

check('source e: where flutter is the last resort, and only when given', () => {
  const fromShell = 'C:\\odd place\\flutter\\bin\\flutter.bat';
  const resolution = resolveFlutter({ ...win(), whereFlutter: () => fromShell, exists: p => p === fromShell });
  assert.strictEqual(resolution.executable, fromShell);
  assert.strictEqual(resolution.source, 'where');
  const withoutShell = resolveFlutter({ ...win() });
  assert.strictEqual(withoutShell.executable, undefined);
});

check('order: configured beats dart setting beats install root beats PATH beats where', () => {
  const configured = 'C:\\cfg\\bin\\flutter.bat';
  const all = p => [configured, dartLauncher, localAppDataLauncher, 'C:\\tools\\bin\\flutter.bat', 'C:\\shell\\flutter.bat'].includes(p);
  const base = { ...win({ PATH: 'C:\\tools\\bin' }), exists: all, whereFlutter: () => 'C:\\shell\\flutter.bat', dartSdkPath: 'D:\\tools\\flutter' };

  const first = resolveFlutter({ ...base, configuredPath: 'C:\\cfg' , isDirectory: p => p === 'C:\\cfg' });
  assert.strictEqual(first.executable, configured);
  assert.strictEqual(first.source, 'configured');

  const second = resolveFlutter({ ...base, isDirectory: p => p === 'D:\\tools\\flutter' });
  assert.strictEqual(second.executable, dartLauncher);
  assert.strictEqual(second.source, 'dart-setting');

  const third = resolveFlutter({ ...win({ PATH: 'C:\\tools\\bin' }), exists: p => p === localAppDataLauncher || p === 'C:\\tools\\bin\\flutter.bat', whereFlutter: () => 'C:\\shell\\flutter.bat' });
  assert.strictEqual(third.executable, localAppDataLauncher);
  assert.strictEqual(third.source, 'install-root');

  const fourth = resolveFlutter({ ...win({ PATH: 'C:\\tools\\bin' }), exists: p => p === 'C:\\tools\\bin\\flutter.bat' || p === 'C:\\shell\\flutter.bat', whereFlutter: () => 'C:\\shell\\flutter.bat' });
  assert.strictEqual(fourth.executable, 'C:\\tools\\bin\\flutter.bat');
  assert.strictEqual(fourth.source, 'path');
});

check('the failure message names every place that was looked at', () => {
  const resolution = resolveFlutter({ ...win(), configuredPath: 'C:\\gone\\flutter', dartSdkPath: 'D:\\gone\\flutter', whereFlutter: () => undefined });
  assert.strictEqual(resolution.executable, undefined);
  const message = flutterNotFoundMessage(resolution);
  assert.ok(message.startsWith(FLUTTER_NOT_FOUND_MESSAGE.split(' Set ')[0]), 'the first sentence stays');
  assert.ok(message.includes('airFlutter.flutterPath = C:\\gone\\flutter (not found)'), message);
  assert.ok(message.includes('dart.flutterSdkPath = D:\\gone\\flutter (not found)'), message);
  assert.ok(message.includes('AppData\\Local\\flutter\\bin'), message);
  assert.ok(message.includes('where flutter'), message);
});

(async () => {
  // The service resolves the SDK before spawning, so a missing one is a message
  // the user can act on rather than a raw ENOENT from execFile.
  const result = await PubHealthService.executeProcess(
    'flutter',
    ['pub', 'outdated', '--json'],
    process.cwd(),
    5000,
    {
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\ahmed\\AppData\\Local', USERPROFILE: 'C:\\Users\\ahmed', PATH: '' },
      exists: () => false,
      isDirectory: () => false,
      whereFlutter: () => undefined
    }
  );
  assert.ok(result.errorMessage.startsWith('Flutter SDK not found.'), result.errorMessage);
  assert.ok(result.errorMessage.includes('Looked in:'), result.errorMessage);
  assert.ok(result.errorMessage.includes('airFlutter.flutterPath (not set)'), result.errorMessage);
  assert.strictEqual(result.exitCode, 1);
  assert.ok(!/ENOENT/.test(result.errorMessage), 'the raw spawn error must not reach the user');
  checks += 1;
  console.log('  PASS  a missing SDK produces the settings message, with every place it looked');
  console.log(`\n✅ ${checks}/${checks} Windows Flutter resolution checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
