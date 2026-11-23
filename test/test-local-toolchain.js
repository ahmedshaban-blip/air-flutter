const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  LocalToolchainDetector,
  parseFlutterMachineJson,
  parseFlutterVersionText,
  parseFlutterConfigJdkDir,
  parseFlutterDoctorJavaBinary,
  parseFlutterDoctorJavaVersion,
  parseJavaVersionText
} = require('../out/domain/local-toolchain');

const machineJson = JSON.stringify({
  frameworkVersion: '3.35.1',
  channel: 'stable',
  repositoryUrl: 'https://github.com/flutter/flutter.git',
  dartSdkVersion: '3.9.0'
});

/** The detector probes `<jdk>/bin/java.exe` on Windows and `<jdk>/bin/java` elsewhere. */
const javaBin = process.platform === 'win32' ? 'java.exe' : 'java';
const javaIn = dir => path.join(dir, 'bin', javaBin);
const versionKey = command => `${command} -version`;

/**
 * Stands in for process spawning: a command that carries a path must be matched by
 * that exact path, so an unreachable JDK stays unreachable in the test.
 */
const fakeRunner = handlers => async (command, args) => {
  const normalized = command.includes('/') || command.includes('\\') ? command : path.basename(command);
  const key = `${normalized} ${args.join(' ')}`;
  const handler = handlers[key];
  if (handler === undefined) return { stdout: '', stderr: '', failed: true };
  return typeof handler === 'string' ? { stdout: handler, stderr: '', failed: false } : handler;
};

(async () => {
  // --- Parsers ----------------------------------------------------------
  assert.deepStrictEqual(parseFlutterMachineJson(machineJson), { version: '3.35.1', channel: 'stable' });
  assert.deepStrictEqual(
    parseFlutterMachineJson(`Downloading Dart SDK...\nWelcome to Flutter\n${machineJson}`),
    { version: '3.35.1', channel: 'stable' }
  );
  assert.strictEqual(parseFlutterMachineJson('not json at all'), null);
  assert.deepStrictEqual(
    parseFlutterMachineJson(JSON.stringify({ channel: 'beta' })),
    { version: null, channel: 'beta' }
  );

  assert.deepStrictEqual(
    parseFlutterVersionText('Flutter 3.35.1 • channel stable • https://github.com/flutter/flutter.git'),
    { version: '3.35.1', channel: 'stable' }
  );
  assert.deepStrictEqual(
    parseFlutterVersionText('Flutter 3.24.0-0.1.pre • channel beta • framework revision abc'),
    { version: '3.24.0-0.1.pre', channel: 'beta' }
  );
  assert.strictEqual(parseFlutterVersionText('command not found'), null);

  assert.strictEqual(parseFlutterConfigJdkDir('Settings:\n  enable-web: (Not set)\n  jdk-dir: /usr/lib/jvm/temurin-17'), '/usr/lib/jvm/temurin-17');
  assert.strictEqual(parseFlutterConfigJdkDir('  jdk-dir: "C:\\Program Files\\Java\\jdk-17"'), 'C:\\Program Files\\Java\\jdk-17');
  assert.strictEqual(parseFlutterConfigJdkDir('  jdk-dir: (Not set)'), null);
  assert.strictEqual(parseFlutterConfigJdkDir('Settings:'), null);

  assert.strictEqual(
    parseFlutterDoctorJavaBinary('    • Java binary at: C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\java'),
    'C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\java'
  );
  assert.deepStrictEqual(
    parseFlutterDoctorJavaVersion('    • Java version OpenJDK Runtime Environment (build 17.0.7+7-b1000.6)'),
    { version: '17', fullVersion: '17.0.7+7-b1000.6' }
  );
  assert.strictEqual(parseFlutterDoctorJavaBinary('no java here'), null);

  assert.deepStrictEqual(parseJavaVersionText('openjdk version "17.0.7" 2023-04-18'), { version: '17', fullVersion: '17.0.7' });
  assert.deepStrictEqual(parseJavaVersionText('java version "1.8.0_312"'), { version: '8', fullVersion: '1.8.0_312' });
  assert.deepStrictEqual(parseJavaVersionText('openjdk version "21" 2023-09-19 LTS'), { version: '21', fullVersion: '21' });
  assert.strictEqual(parseJavaVersionText('java: command not found'), null);

  const resetCache = () => LocalToolchainDetector.resetCache();
  const savedJavaHome = process.env.JAVA_HOME;
  // Host JDK resolution must be explicit in tests: the developer's own JAVA_HOME
  // and Android Studio install would otherwise leak into the assertions.
  delete process.env.JAVA_HOME;

  // Flutter from PATH, JDK pinned through `flutter config`.
  resetCache();
  const configPinned = await LocalToolchainDetector.detect({
    runner: fakeRunner({
      'flutter --version --machine': { stdout: machineJson, stderr: '', failed: false },
      'flutter config --list': 'Settings:\n  jdk-dir: /opt/jdk17\n',
      [versionKey(javaIn('/opt/jdk17'))]: { stdout: '', stderr: 'openjdk version "17.0.7" 2023-04-18', failed: false },
      'java -version': { stdout: '', stderr: 'openjdk version "1.8.0_312"', failed: false }
    })
  });
  assert.deepStrictEqual(configPinned.flutter, { version: '3.35.1', channel: 'stable', source: 'path' });
  assert.deepStrictEqual(configPinned.java, { version: '17', fullVersion: '17.0.7', source: 'flutter-config' });

  // No jdk-dir: `flutter doctor -v` names the JDK the Android toolchain uses.
  resetCache();
  const doctorBinary = javaIn(path.join(os.tmpdir(), 'android-studio', 'jbr'));
  const doctorCalls = [];
  const doctorRunnerBase = fakeRunner({
    'flutter --version --machine': { stdout: machineJson, stderr: '', failed: false },
    'flutter config --list': 'Settings:\n  jdk-dir: (Not set)\n',
    'flutter doctor -v': `[!] Android toolchain\n    • Java binary at: ${doctorBinary}\n`,
    [versionKey(doctorBinary)]: { stdout: '', stderr: 'openjdk version "17.0.6" 2023-04-18', failed: false }
  });
  const doctorResolved = await LocalToolchainDetector.detect({
    runner: async (command, args, timeoutMs) => {
      doctorCalls.push(`${command} ${args.join(' ')}`);
      return doctorRunnerBase(command, args, timeoutMs);
    }
  });
  assert.deepStrictEqual(doctorResolved.java, { version: '17', fullVersion: '17.0.6', source: 'flutter-doctor' });
  assert.ok(doctorCalls.includes(versionKey(doctorBinary)), 'the JDK doctor named must be probed directly');

  // Doctor's binary cannot be probed: fall back to the version it printed.
  resetCache();
  const doctorTextOnly = await LocalToolchainDetector.detect({
    runner: fakeRunner({
      'flutter --version --machine': { stdout: machineJson, stderr: '', failed: false },
      'flutter config --list': 'Settings:\n  jdk-dir: (Not set)\n',
      'flutter doctor -v': '    • Java binary at: /missing/java\n    • Java version OpenJDK Runtime Environment (build 21.0.1+12-LTS)\n'
    })
  });
  assert.deepStrictEqual(doctorTextOnly.java, { version: '21', fullVersion: '21.0.1+12-LTS', source: 'flutter-doctor' });

  // The cheap host paths win: doctor must not run when JAVA_HOME answers.
  resetCache();
  const javaHome = path.join(os.tmpdir(), 'jdk-home');
  process.env.JAVA_HOME = javaHome;
  const hostWinsCalls = [];
  const hostWinsBase = fakeRunner({
    'flutter --version --machine': { stdout: machineJson, stderr: '', failed: false },
    'flutter config --list': 'Settings:\n  jdk-dir: (Not set)\n',
    'flutter doctor -v': '    • Java version OpenJDK Runtime Environment (build 8.0.1+1)\n',
    [versionKey(javaIn(javaHome))]: { stdout: '', stderr: 'openjdk version "17.0.2" 2023-01-17', failed: false }
  });
  const hostWins = await LocalToolchainDetector.detect({
    runner: async (command, args, timeoutMs) => {
      hostWinsCalls.push(`${command} ${args.join(' ')}`);
      return hostWinsBase(command, args, timeoutMs);
    }
  });
  assert.deepStrictEqual(hostWins.java, { version: '17', fullVersion: '17.0.2', source: 'java-home' });
  assert.ok(!hostWinsCalls.some(call => call.startsWith('flutter doctor')), 'doctor must not run when JAVA_HOME answered');

  // Flutter is missing entirely: the JDK still resolves from PATH.
  resetCache();
  delete process.env.JAVA_HOME;
  const noFlutter = await LocalToolchainDetector.detect({
    runner: fakeRunner({
      'java -version': { stdout: '', stderr: 'openjdk version "21.0.1" 2023-10-17', failed: false }
    })
  });
  assert.deepStrictEqual(noFlutter.flutter, { version: null, channel: null, source: null });
  assert.deepStrictEqual(noFlutter.java, { version: '21', fullVersion: '21.0.1', source: 'path' });

  // JAVA_HOME is probed after `flutter config` and before doctor.
  resetCache();
  const javaHome2 = path.join(os.tmpdir(), 'jdk-home-2');
  process.env.JAVA_HOME = javaHome2;
  const viaJavaHome = await LocalToolchainDetector.detect({
    runner: fakeRunner({
      [versionKey(javaIn(javaHome2))]: { stdout: '', stderr: 'openjdk version "17.0.2" 2023-01-17', failed: false }
    })
  });
  assert.deepStrictEqual(viaJavaHome.java, { version: '17', fullVersion: '17.0.2', source: 'java-home' });
  delete process.env.JAVA_HOME;

  // The text parser is the fallback when `--machine` is unsupported.
  resetCache();
  const textOnly = await LocalToolchainDetector.detect({
    runner: fakeRunner({
      'flutter --version --machine': { stdout: '', stderr: '', failed: true },
      'flutter --version': 'Flutter 3.24.0-0.1.pre • channel beta • https://github.com/flutter/flutter.git\n',
      'flutter config --list': 'Settings:\n  jdk-dir: /opt/jdk21\n',
      [versionKey(javaIn('/opt/jdk21'))]: { stdout: '', stderr: 'openjdk version "21.0.1" 2023-10-17', failed: false }
    })
  });
  assert.deepStrictEqual(textOnly.flutter, { version: '3.24.0-0.1.pre', channel: 'beta', source: 'path' });
  assert.strictEqual(textOnly.java.source, 'flutter-config');
  assert.strictEqual(textOnly.java.version, '21');

  // --- Caching ----------------------------------------------------------
  resetCache();
  let machineProbes = 0;
  const countingRunner = async (command, args) => {
    const key = `${path.basename(command)} ${args.join(' ')}`;
    if (key === 'flutter --version --machine') {
      machineProbes += 1;
      return { stdout: machineJson, stderr: '', failed: false };
    }
    if (key === 'flutter config --list') return { stdout: 'jdk-dir: /opt/jdk17\n', stderr: '', failed: false };
    return { stdout: '', stderr: 'openjdk version "17.0.7"', failed: false };
  };

  await LocalToolchainDetector.detect({ projectPath: 'C:\\project-a', runner: countingRunner });
  await LocalToolchainDetector.detect({ projectPath: 'C:\\project-a', runner: countingRunner });
  assert.strictEqual(machineProbes, 1, 'a cached detection must not re-probe');
  await LocalToolchainDetector.detect({ projectPath: 'C:\\project-a', runner: countingRunner, force: true });
  assert.strictEqual(machineProbes, 2, 'force must bypass the cache');
  await LocalToolchainDetector.detect({ projectPath: 'C:\\project-b', runner: countingRunner });
  assert.strictEqual(machineProbes, 3, 'a different project must re-probe, since an FVM pin can change');

  // --- FVM --------------------------------------------------------------
  resetCache();
  const fvmProject = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-fvm-'));
  fs.writeFileSync(path.join(fvmProject, '.fvmrc'), JSON.stringify({ flutter: '3.29.3' }));
  const fvm = await LocalToolchainDetector.detect({
    projectPath: fvmProject,
    runner: fakeRunner({
      'flutter config --list': 'jdk-dir: /opt/jdk17\n',
      [versionKey(javaIn('/opt/jdk17'))]: { stdout: '', stderr: 'openjdk version "17.0.7"', failed: false }
    })
  });
  assert.deepStrictEqual(fvm.flutter, { version: '3.29.3', channel: null, source: 'fvm' });

  // A malformed .fvmrc is ignored and the global SDK is read instead.
  fs.writeFileSync(path.join(fvmProject, '.fvmrc'), '{ not json');
  resetCache();
  const brokenFvmRc = await LocalToolchainDetector.detect({
    projectPath: fvmProject,
    runner: fakeRunner({
      'flutter --version --machine': { stdout: machineJson, stderr: '', failed: false },
      [versionKey(javaIn('/opt/jdk17'))]: { stdout: '', stderr: 'openjdk version "17.0.7"', failed: false }
    })
  });
  assert.deepStrictEqual(brokenFvmRc.flutter, { version: '3.35.1', channel: 'stable', source: 'path' });

  // An FVM SDK checkout wins over .fvmrc, because it is the binary that actually runs.
  const fvmSdkBin = path.join(fvmProject, '.fvm', 'flutter_sdk', 'bin');
  fs.mkdirSync(fvmSdkBin, { recursive: true });
  fs.writeFileSync(path.join(fvmSdkBin, process.platform === 'win32' ? 'flutter.bat' : 'flutter'), '');
  fs.writeFileSync(path.join(fvmProject, '.fvmrc'), JSON.stringify({ flutter: '3.29.3' }));
  resetCache();
  const fvmSdk = await LocalToolchainDetector.detect({
    projectPath: fvmProject,
    runner: fakeRunner({
      [path.join(fvmSdkBin, process.platform === 'win32' ? 'flutter.bat' : 'flutter') + ' --version --machine']:
        { stdout: machineJson, stderr: '', failed: false },
      [versionKey(javaIn('/opt/jdk17'))]: { stdout: '', stderr: 'openjdk version "17.0.7"', failed: false }
    })
  });
  assert.deepStrictEqual(fvmSdk.flutter, { version: '3.35.1', channel: 'stable', source: 'fvm' });

  if (savedJavaHome === undefined) {
    delete process.env.JAVA_HOME;
  } else {
    process.env.JAVA_HOME = savedJavaHome;
  }
  LocalToolchainDetector.resetCache();

  console.log('Local toolchain detection tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
