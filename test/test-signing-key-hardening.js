/**
 * Signing key hardening: PKCS12 by default, keytool discovery without a global
 * JAVA_HOME, an exclusive finalize, passwords that never reach the command
 * line, and follow-up steps that report on themselves.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SigningKeyGenerator } = require('../out/domain/signing-key-generator');
const { keytoolBinaryName, resolveKeytoolPath, runKeytool } = require('../out/domain/signing-key-generator/keytool');

const GRADLE = `android {
    namespace = "com.example.demo"

    buildTypes {
        release {
            signingConfig = signingConfigs.debug
        }
    }
}
`;

const createProject = () => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-hardening-'));
  fs.mkdirSync(path.join(projectPath, 'android', 'app'), { recursive: true });
  fs.writeFileSync(path.join(projectPath, 'pubspec.yaml'), 'name: demo\n');
  fs.writeFileSync(path.join(projectPath, 'android', 'app', 'build.gradle'), GRADLE);
  return projectPath;
};

const baseOptions = projectPath => ({
  projectPath,
  fileName: 'upload-keystore.jks',
  alias: 'upload',
  storePassword: 'storepass1',
  keyPassword: 'keypass1',
  fullName: 'Ahmed Shaban',
  countryCode: 'EG'
});

/** A keytool stub that records its arguments and the env it was given. */
function installKeytool(script) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-hardening-jdk-'));
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const file = path.join(home, 'bin', keytoolBinaryName());
  fs.writeFileSync(file, script);
  fs.chmodSync(file, 0o755);
  return { home, file };
}

const recordingScript = `#!/bin/sh
printf '%s\\n' "$@" > "$KEYTOOL_ARG_LOG"
printf 'store=%s key=%s\\n' "$AIR_FLUTTER_STORE_PASSWORD" "$AIR_FLUTTER_KEY_PASSWORD" > "$KEYTOOL_ENV_LOG"
while [ $# -gt 0 ]; do
  if [ "$1" = "-keystore" ]; then shift; : > "$1"; fi
  shift
done
exit 0
`;

/** Runs generate() against the stub and returns the args/env it saw. */
async function generateWithStub(options, script = recordingScript) {
  const argsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-args-')), 'args.txt');
  const envFile = `${argsFile}.env`;
  const stub = installKeytool(script);
  const previousHome = process.env.JAVA_HOME;
  process.env.JAVA_HOME = stub.home;
  process.env.KEYTOOL_ARG_LOG = argsFile;
  process.env.KEYTOOL_ENV_LOG = envFile;
  try {
    const result = await SigningKeyGenerator.generate(options);
    return {
      result,
      args: fs.readFileSync(argsFile, 'utf8').split('\n').filter(Boolean),
      env: fs.readFileSync(envFile, 'utf8').trim()
    };
  } finally {
    if (previousHome === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = previousHome;
    delete process.env.KEYTOOL_ARG_LOG;
    delete process.env.KEYTOOL_ENV_LOG;
  }
}

let passed = 0;
function ok(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${label}`);
}
async function okAsync(label, fn) {
  await fn();
  passed += 1;
  console.log(`  ok ${label}`);
}

(async () => {
  if (process.platform !== 'win32') {
    const project = createProject();
    const run = await generateWithStub(baseOptions(project));

    ok('a new keystore is PKCS12 unless the user asks for JKS', () => {
      const index = run.args.indexOf('-storetype');
      assert.notStrictEqual(index, -1, `no -storetype in ${run.args.join(' ')}`);
      assert.strictEqual(run.args[index + 1], 'PKCS12');
    });

    ok('passwords travel in the environment, never on the command line', () => {
      assert.strictEqual(run.env, 'store=storepass1 key=keypass1');
      const joined = run.args.join(' ');
      assert.ok(!joined.includes('storepass1'), `the store password reached argv: ${joined}`);
      assert.ok(!joined.includes('keypass1'), `the key password reached argv: ${joined}`);
      assert.ok(joined.includes('-storepass:env AIR_FLUTTER_STORE_PASSWORD'));
      assert.ok(joined.includes('-keypass:env AIR_FLUTTER_KEY_PASSWORD'));
    });

    const jksProject = createProject();
    const jksRun = await generateWithStub({ ...baseOptions(jksProject), storeType: 'JKS' });
    ok('an explicit JKS choice is passed to keytool', () => {
      const index = jksRun.args.indexOf('-storetype');
      assert.strictEqual(jksRun.args[index + 1], 'JKS');
    });

    let storeTypeError = '';
    try {
      await SigningKeyGenerator.generate({ ...baseOptions(createProject()), storeType: 'BKS' });
    } catch (error) {
      storeTypeError = error.message;
    }
    ok('an unknown store type is refused before keytool runs', () => {
      assert.ok(/PKCS12 or JKS/.test(storeTypeError), storeTypeError);
    });

    // ---- keytool discovery -------------------------------------------------
    const binary = keytoolBinaryName();
    ok('keytool is found through JAVA_HOME first', () => {
      const found = resolveKeytoolPath({
        javaHome: '/opt/jdk-17',
        jbrHomes: ['/opt/android-studio/jbr'],
        exists: candidate => candidate === '/opt/jdk-17/bin/' + binary
      });
      assert.strictEqual(found, '/opt/jdk-17/bin/' + binary);
    });

    ok('a Windows machine without JAVA_HOME falls back to the Android Studio JBR', () => {
      const jbr = '/Program Files/Android/Android Studio/jbr';
      const found = resolveKeytoolPath({
        javaHome: '',
        jbrHomes: [jbr],
        exists: candidate => candidate === path.join(jbr, 'bin', binary)
      });
      assert.strictEqual(found, path.join(jbr, 'bin', binary));
    });

    ok('with no JDK on disk the bare binary is left to PATH', () => {
      assert.strictEqual(resolveKeytoolPath({ javaHome: '', jbrHomes: [], exists: () => false }), binary);
    });

    // ---- keytool output ----------------------------------------------------
    await okAsync('the failure reason is read from stderr first', async () => {
      const stub = installKeytool(`#!/bin/sh\necho "noise on stdout"\necho "keytool error: java.io.IOException: the real reason" 1>&2\nexit 1\n`);
      let message = '';
      try {
        await runKeytool(stub.file, ['-list'], 'pw');
      } catch (error) {
        message = error.message;
      }
      assert.ok(/the real reason/.test(message), message);
    });

    await okAsync('an error printed only on stdout is still reported', async () => {
      const stub = installKeytool(`#!/bin/sh\necho "keytool error: java.io.IOException: stdout reason"\nexit 1\n`);
      let message = '';
      try {
        await runKeytool(stub.file, ['-list'], 'pw');
      } catch (error) {
        message = error.message;
      }
      assert.ok(/stdout reason/.test(message), message);
    });

    await okAsync('a silent failure falls back to the process error message', async () => {
      const stub = installKeytool('#!/bin/sh\nexit 1\n');
      let message = '';
      try {
        await runKeytool(stub.file, ['-list'], 'pw');
      } catch (error) {
        message = error.message;
      }
      assert.ok(/keytool failed: .+/.test(message), message);
    });

    // ---- the finalize race -------------------------------------------------
    const raceProject = createProject();
    const raceKey = path.join(raceProject, 'android', 'app', 'upload-keystore.jks');
    const racingScript = `#!/bin/sh
printf 'created by a concurrent run' > "$AIR_TEST_RACE_TARGET"
while [ $# -gt 0 ]; do
  if [ "$1" = "-keystore" ]; then shift; : > "$1"; fi
  shift
done
exit 0
`;
    process.env.AIR_TEST_RACE_TARGET = raceKey;
    let raceError = '';
    try {
      await generateWithStub(baseOptions(raceProject), racingScript);
    } catch (error) {
      raceError = error.message;
    } finally {
      delete process.env.AIR_TEST_RACE_TARGET;
    }
    ok('a keystore that appears mid-run is never overwritten', () => {
      assert.ok(/appeared in android\/app/.test(raceError), raceError);
      assert.strictEqual(fs.readFileSync(raceKey, 'utf8'), 'created by a concurrent run');
      const leftovers = fs.readdirSync(path.join(raceProject, 'android', 'app')).filter(name => name.endsWith('.tmp'));
      assert.deepStrictEqual(leftovers, [], 'the temporary keystore must be cleaned up');
    });

    // ---- one warning per step ----------------------------------------------
    const brokenProject = createProject();
    fs.mkdirSync(path.join(brokenProject, 'android', 'key.properties'));
    const brokenRun = await generateWithStub(baseOptions(brokenProject));
    ok('a key.properties failure is named as such and does not stop the Gradle step', () => {
      assert.strictEqual(brokenRun.result.keyPropertiesStatus, 'failed');
      const warning = brokenRun.result.warnings.join(' ');
      assert.ok(/android\/key\.properties and \.gitignore could not be updated/.test(warning), warning);
      assert.ok(!/build\.gradle/.test(warning), `the Gradle step must not be blamed: ${warning}`);
      assert.strictEqual(brokenRun.result.gradleWiringStatus, 'wired');
    });

    await okAsync('the Gradle step reports why it was skipped', async () => {
      const owned = createProject();
      fs.writeFileSync(
        path.join(owned, 'android', 'app', 'build.gradle'),
        `android {
    namespace = "com.example.demo"

    signingConfigs {
        release {
            storeFile rootProject.file('key.properties')
        }
    }
}
`
      );
      const run = await generateWithStub(baseOptions(owned));
      assert.strictEqual(run.result.gradleWiringStatus, 'skipped');
      assert.ok(/key\.properties/.test(run.result.gradleWiringReason), run.result.gradleWiringReason);
    });
  }

  console.log(`\n✅ Signing key hardening: ${passed} checks passed`);
})().catch(error => {
  console.error('\n❌ Signing key hardening failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
