/**
 * Signing key setup: a keystore is only usable once Gradle can find it.
 *
 * The generator used to create the .jks and stop: no android/key.properties, no
 * .gitignore entry, and the passwords were dropped from the form when the
 * result view opened. It also deleted the keystore path on failure, which could
 * destroy a keystore that a concurrent run had just produced.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SigningKeyGenerator, keyPropertiesContent, writeSigningSetup } = require('../out/domain/signing-key-generator');
const { signingWiringLanded, wireReleaseSigning } = require('../out/domain/signing-key-generator/gradleSigning');


/** The signingConfigs { ... } region of a Gradle file, with its braces matched. */
function braceRegion(content, fromIndex) {
  const open = content.indexOf('{', fromIndex);
  if (open === -1) return undefined;
  let depth = 0;
  for (let i = open; i < content.length; i++) {
    if (content[i] === '{') depth++;
    else if (content[i] === '}') {
      depth--;
      if (depth === 0) return { start: open, end: i, text: content.slice(open, i + 1) };
    }
  }
  return undefined;
}

function signingConfigsRegion(content) {
  const start = content.search(/signingConfigs\s*\{/);
  if (start === -1) return undefined;
  return braceRegion(content, start);
}

/** The `if (keystorePropertiesFile.exists()) { ... }` block inside the signingConfigs region. */
function existenceGuard(region) {
  if (!region) return undefined;
  const start = region.text.indexOf('if (keystorePropertiesFile.exists())');
  if (start === -1) return undefined;
  const block = braceRegion(region.text, start);
  return block ? { start: region.start + block.start, end: region.start + block.end } : undefined;
}

const GROOVY_GRADLE = `plugins {
    id "com.android.application"
    id "dev.flutter.flutter-gradle-plugin"
}

android {
    namespace = "com.example.demo"

    buildTypes {
        release {
            signingConfig = signingConfigs.debug
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation "androidx.core:core-ktx:1.13.1"
}
`;

const KTS_GRADLE = `android {
    namespace = "com.example.demo"

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
}
`;

const createProject = (gradleName = 'build.gradle', gradleBody = GROOVY_GRADLE) => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-signing-'));
  fs.mkdirSync(path.join(projectPath, 'android', 'app'), { recursive: true });
  fs.writeFileSync(path.join(projectPath, 'pubspec.yaml'), 'name: demo\n');
  fs.writeFileSync(path.join(projectPath, 'android', 'app', gradleName), gradleBody);
  return projectPath;
};

/** A keytool that only creates the keystore path it is handed, then succeeds. */
const installFakeKeytool = () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-jdk-'));
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const file = path.join(home, 'bin', 'keytool');
  fs.writeFileSync(
    file,
    '#!/bin/sh\nwhile [ $# -gt 0 ]; do\n  if [ "$1" = "-keystore" ]; then shift; : > "$1"; fi\n  shift\ndone\nexit 0\n'
  );
  fs.chmodSync(file, 0o755);
  const previous = process.env.JAVA_HOME;
  process.env.JAVA_HOME = home;
  return () => {
    if (previous === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = previous;
  };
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

(async () => {
  let checks = 0;
  const check = (label, fn) => {
    fn();
    checks++;
    console.log(`  ok ${label}`);
  };

  // ---- key.properties + .gitignore -----------------------------------------
  const project = createProject();
  const setup = await writeSigningSetup({
    projectPath: project,
    fileName: 'upload-keystore.jks',
    alias: 'upload',
    storePassword: 'storepass1',
    keyPassword: 'keypass1'
  });

  check('android/key.properties is written with the four values Gradle reads', () => {
    assert.strictEqual(setup.keyPropertiesWritten, true);
    const content = fs.readFileSync(path.join(project, 'android', 'key.properties'), 'utf8');
    assert.strictEqual(content, keyPropertiesContent({
      projectPath: project,
      fileName: 'upload-keystore.jks',
      alias: 'upload',
      storePassword: 'storepass1',
      keyPassword: 'keypass1'
    }));
    assert.ok(/^storePassword=storepass1$/m.test(content));
    assert.ok(/^keyPassword=keypass1$/m.test(content));
    assert.ok(/^keyAlias=upload$/m.test(content));
    assert.ok(/^storeFile=upload-keystore\.jks$/m.test(content));
  });

  check('.gitignore gains the key.properties entry and the keystore', () => {
    assert.strictEqual(setup.gitignoreUpdated, true);
    const gitignore = fs.readFileSync(path.join(project, '.gitignore'), 'utf8').split(/\r?\n/);
    assert.ok(gitignore.includes('android/key.properties'));
    assert.ok(gitignore.includes('android/app/upload-keystore.jks'));
  });

  const again = await writeSigningSetup({
    projectPath: project,
    fileName: 'upload-keystore.jks',
    alias: 'upload',
    storePassword: 'storepass1',
    keyPassword: 'keypass1'
  });
  check('a second setup adds no duplicate .gitignore lines', () => {
    assert.strictEqual(again.gitignoreUpdated, false);
    const gitignore = fs.readFileSync(path.join(project, '.gitignore'), 'utf8');
    assert.strictEqual(gitignore.split(/\r?\n/).filter(line => line === 'android/key.properties').length, 1);
  });

  const existing = createProject();
  fs.mkdirSync(path.join(existing, 'android'), { recursive: true });
  fs.writeFileSync(path.join(existing, 'android', 'key.properties'), 'storeFile=old.jks\n');
  fs.writeFileSync(path.join(existing, '.gitignore'), 'build/\n');
  const kept = await writeSigningSetup({
    projectPath: existing,
    fileName: 'upload-keystore.jks',
    alias: 'upload',
    storePassword: 'storepass1',
    keyPassword: 'keypass1'
  });
  check('an existing key.properties is never overwritten', () => {
    assert.strictEqual(kept.keyPropertiesWritten, false);
    assert.strictEqual(kept.keyPropertiesExisted, true);
    assert.strictEqual(fs.readFileSync(path.join(existing, 'android', 'key.properties'), 'utf8'), 'storeFile=old.jks\n');
    assert.ok(kept.warnings.some(warning => warning.includes('already existed')));
  });

  check('existing .gitignore content is kept and the new lines appended', () => {
    const gitignore = fs.readFileSync(path.join(existing, '.gitignore'), 'utf8');
    assert.ok(gitignore.startsWith('build/\n'));
    assert.ok(gitignore.includes('android/key.properties'));
  });

  // ---- Gradle wiring -------------------------------------------------------
  check('the signingConfigs block is added inside android { } and reads key.properties', () => {
    const edit = wireReleaseSigning(GROOVY_GRADLE, false);
    assert.strictEqual(edit.modified, true);
    assert.ok(/signingConfigs\s*\{/.test(edit.content));
    assert.ok(/rootProject\.file\('key\.properties'\)/.test(edit.content));
    assert.ok(/storeFile keystoreProperties\['storeFile'\]/.test(edit.content));
    const androidStart = edit.content.indexOf('android {');
    const androidEnd = edit.content.lastIndexOf('\n}');
    const signingStart = edit.content.search(/signingConfigs\s*\{/);
    assert.ok(signingStart > androidStart && signingStart < androidEnd);
    assert.ok(signingWiringLanded(edit.content));
  });

  check('the release build type is pointed at the release config, not debug', () => {
    const edit = wireReleaseSigning(GROOVY_GRADLE, false);
    assert.ok(/signingConfig signingConfigs\.release/.test(edit.content));
    assert.ok(!/signingConfigs\.debug/.test(edit.content));
  });

  check('the dependencies block is untouched by the wiring', () => {
    const edit = wireReleaseSigning(GROOVY_GRADLE, false);
    assert.ok(edit.content.endsWith(GROOVY_GRADLE.slice(GROOVY_GRADLE.indexOf('dependencies {'))));
  });

  check('the Kotlin DSL gets create("release") and a typed keyAlias', () => {
    const edit = wireReleaseSigning(KTS_GRADLE, true);
    assert.strictEqual(edit.modified, true);
    assert.ok(/create\("release"\) \{/.test(edit.content));
    assert.ok(/keyAlias = keystoreProperties\["keyAlias"\] as String/.test(edit.content));
    assert.ok(/signingConfig = signingConfigs\.getByName\("release"\)/.test(edit.content));
    assert.ok(signingWiringLanded(edit.content));
  });

  check('the Kotlin DSL imports java.util.Properties once and uses the plain name', () => {
    const edit = wireReleaseSigning(KTS_GRADLE, true);
    const imports = (edit.content.match(/^\s*import java\.util\.Properties\s*$/gm) || []).length;
    assert.strictEqual(imports, 1, `expected exactly one import, found ${imports}`);
    assert.ok(edit.content.startsWith('import java.util.Properties\n'), 'the import must sit above the first block');
    assert.ok(/^val keystoreProperties = Properties\(\)$/m.test(edit.content), 'the loader must use Properties()');
    assert.ok(!/java\.util\.Properties\(\)/.test(edit.content), 'java.util.Properties() fails inside a Gradle Kotlin script');
    // The rest of the script keeps its own shape.
    assert.ok(edit.content.includes('implementation("androidx.core:core-ktx:1.13.1")'));
  });

  check('an existing java.util.Properties import is never duplicated', () => {
    const withImport = `import java.util.Properties\nimport java.io.File\n\n${KTS_GRADLE}`;
    const edit = wireReleaseSigning(withImport, true);
    const imports = (edit.content.match(/^\s*import java\.util\.Properties\s*$/gm) || []).length;
    assert.strictEqual(imports, 1, `expected exactly one import, found ${imports}`);
    assert.ok(edit.content.startsWith('import java.util.Properties\nimport java.io.File\n'), 'existing imports must keep their order');
  });

  check('the import goes above plugins { } when the script opens with one', () => {
    const withPlugins = `plugins {\n    id("com.android.application")\n}\n\n${KTS_GRADLE}`;
    const edit = wireReleaseSigning(withPlugins, true);
    assert.ok(edit.content.startsWith('import java.util.Properties\n\nplugins {'), edit.content.slice(0, 60));
    assert.strictEqual((edit.content.match(/^\s*import java\.util\.Properties\s*$/gm) || []).length, 1);
  });

  check('Groovy needs no import and keeps its own loader', () => {
    const edit = wireReleaseSigning(GROOVY_GRADLE, false);
    assert.ok(!/import java\.util\.Properties/.test(edit.content), 'Groovy resolves java.util on its own');
    assert.ok(/def keystoreProperties = new java\.util\.Properties\(\)/.test(edit.content));
  });

  check('the Kotlin DSL only reads key.properties when the file exists', () => {
    const edit = wireReleaseSigning(KTS_GRADLE, true);
    const region = signingConfigsRegion(edit.content);
    const guard = existenceGuard(region);
    assert.ok(guard, 'the signingConfigs block has no keystorePropertiesFile.exists() guard');
    const reads = [...region.text.matchAll(/keystoreProperties\[/g)].map(match => region.start + match.index);
    assert.ok(reads.length >= 4, `expected four property reads, found ${reads.length}`);
    for (const index of reads) {
      assert.ok(index > guard.start && index < guard.end, 'a key.properties read sits outside the guard');
    }
  });

  check('the Groovy build file only reads key.properties when the file exists', () => {
    const edit = wireReleaseSigning(GROOVY_GRADLE, false);
    const region = signingConfigsRegion(edit.content);
    const guard = existenceGuard(region);
    assert.ok(guard, 'the signingConfigs block has no keystorePropertiesFile.exists() guard');
    const reads = [...region.text.matchAll(/keystoreProperties\[/g)].map(match => region.start + match.index);
    assert.ok(reads.length >= 4, `expected four property reads, found ${reads.length}`);
    for (const index of reads) {
      assert.ok(index > guard.start && index < guard.end, 'a key.properties read sits outside the guard');
    }
  });

  check('nothing above the signingConfigs block reads a property, so a clean checkout configures', () => {
    for (const [content, isKts] of [[GROOVY_GRADLE, false], [KTS_GRADLE, true]]) {
      const edit = wireReleaseSigning(content, isKts);
      const beforeSigning = edit.content.slice(0, edit.content.search(/signingConfigs\s*\{/));
      assert.ok(!/keystoreProperties\[/.test(beforeSigning), 'a property is read before the existence guard');
      assert.ok(/if \(keystorePropertiesFile\.exists\(\)\) \{[\s\S]*keystoreProperties\.load/.test(beforeSigning));
    }
  });

  check('a Gradle file that already reads key.properties is left alone', () => {
    const once = wireReleaseSigning(GROOVY_GRADLE, false).content;
    const twice = wireReleaseSigning(once, false);
    assert.strictEqual(twice.modified, false);
    assert.strictEqual(twice.content, once);
    assert.ok(/already reads a key\.properties file/.test(twice.reason), twice.reason);
  });

  // ---- A project that owns its signing setup is never edited --------------
  const OWN_SIGNING_CONFIGS = `android {
    signingConfigs {
        internal {
            storeFile file("internal.jks")
            storePassword "secret"
            keyAlias "internal"
            keyPassword "secret"
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.internal
        }
    }
}
`;

  check('an existing signingConfigs block is left alone, with a reason', () => {
    const edit = wireReleaseSigning(OWN_SIGNING_CONFIGS, false);
    assert.strictEqual(edit.modified, false);
    assert.strictEqual(edit.content, OWN_SIGNING_CONFIGS);
    assert.ok(/already has its own signingConfigs block/.test(edit.reason), edit.reason);
  });

  check('a project reading a different properties file is left alone', () => {
    const source = "def props = new java.util.Properties()\ndef file = rootProject.file('keystore.properties')\n\n" + OWN_SIGNING_CONFIGS;
    const edit = wireReleaseSigning(source, false);
    assert.strictEqual(edit.modified, false);
    assert.strictEqual(edit.content, source);
  });

  check('a release build type pointing at a custom config is not repointed', () => {
    const source = `android {
    buildTypes {
        release {
            signingConfig signingConfigs.custom
        }
    }
}
`;
    const edit = wireReleaseSigning(source, false);
    assert.strictEqual(edit.modified, false);
    assert.ok(/points at its own signingConfig/.test(edit.reason), edit.reason);
    assert.strictEqual(edit.content, source);
  });

  check('a Gradle file without android { } is reported, not edited', () => {
    const edit = wireReleaseSigning('dependencies {\n    implementation "x:y:1.0"\n}\n', false);
    assert.strictEqual(edit.modified, false);
    assert.ok(/no android \{ \} block/.test(edit.reason), edit.reason);
  });

  if (process.platform !== 'win32') {
    const wired = createProject();
    const restoreKeytool = installFakeKeytool();
    let wiredResult;
    try {
      wiredResult = await SigningKeyGenerator.generate(baseOptions(wired));
    } finally {
      restoreKeytool();
    }
    const gradleText = fs.readFileSync(path.join(wired, 'android', 'app', 'build.gradle'), 'utf8');

    check('generate() wires the release signing config in the project', () => {
      assert.strictEqual(wiredResult.gradleWiringModified, true);
      assert.ok(/signingConfigs\s*\{/.test(gradleText));
      assert.ok(/key\.properties/.test(gradleText));
    });

    check('the Gradle file is backed up outside the project before it is rewritten', () => {
      const backup = wiredResult.gradleBackupPath;
      assert.ok(backup, 'no backup path was reported');
      assert.ok(path.isAbsolute(backup), `the backup must live outside the project: ${backup}`);
      assert.ok(fs.existsSync(backup), `the backup file is missing: ${backup}`);
      assert.strictEqual(fs.readFileSync(backup, 'utf8'), GROOVY_GRADLE);
      // A .bak next to build.gradle would sit untracked in the project forever.
      assert.ok(!fs.existsSync(path.join(wired, 'android', 'app', 'build.gradle.bak')));
    });

    const ownSetup = createProject('build.gradle', OWN_SIGNING_CONFIGS);
    const restoreOwn = installFakeKeytool();
    let ownResult;
    try {
      ownResult = await SigningKeyGenerator.generate(baseOptions(ownSetup));
    } finally {
      restoreOwn();
    }

    check('a second key on a project with its own signing setup changes no Gradle file', () => {
      assert.strictEqual(ownResult.gradleWiringModified, false);
      assert.strictEqual(fs.readFileSync(path.join(ownSetup, 'android', 'app', 'build.gradle'), 'utf8'), OWN_SIGNING_CONFIGS);
      assert.ok(ownResult.warnings.some(warning => /was not wired/.test(warning)), ownResult.warnings.join(' | '));
    });

    const restoreSecond = installFakeKeytool();
    let secondResult;
    try {
      secondResult = await SigningKeyGenerator.generate({ ...baseOptions(ownSetup), fileName: 'second.jks', alias: 'second' });
    } finally {
      restoreSecond();
    }

    check('a second key never overwrites an existing key.properties, and says what it still points at', () => {
      assert.strictEqual(secondResult.keyPropertiesWritten, false);
      assert.strictEqual(secondResult.keyPropertiesExisted, true);
      assert.ok(
        secondResult.warnings.some(warning => /still points at upload-keystore\.jks/.test(warning)),
        secondResult.warnings.join(' | ')
      );
    });

    check('the key.properties and the keystore are ignored by Git', () => {
      const gitignore = fs.readFileSync(path.join(wired, '.gitignore'), 'utf8');
      assert.ok(gitignore.includes('android/key.properties'));
      assert.ok(gitignore.includes('android/app/upload-keystore.jks'));
      assert.ok(!gitignore.includes('.bak'), 'no .bak file is produced any more, so it must not be listed');
    });
  }

  // ---- Refusing to overwrite an existing key --------------------------------
  const occupied = createProject();
  const occupiedKey = path.join(occupied, 'android', 'app', 'upload-keystore.jks');
  fs.writeFileSync(occupiedKey, 'existing-keystore');
  let refused = '';
  try {
    await SigningKeyGenerator.generate(baseOptions(occupied));
  } catch (error) {
    refused = error.message;
  }
  check('an existing keystore is refused and left in place', () => {
    assert.ok(/already exists/.test(refused), refused);
    assert.strictEqual(fs.readFileSync(occupiedKey, 'utf8'), 'existing-keystore');
  });

  // ---- A failed keytool must not delete another run's keystore --------------
  if (process.platform === 'win32') {
    console.log('  skipped the failed-keytool fixture on Windows (needs a POSIX shell script)');
  } else {
    const concurrent = createProject();
    const concurrentKey = path.join(concurrent, 'android', 'app', 'upload-keystore.jks');
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-keytool-'));
    fs.mkdirSync(path.join(fakeHome, 'bin'), { recursive: true });
    const fakeKeytool = path.join(fakeHome, 'bin', 'keytool');
    fs.writeFileSync(
      fakeKeytool,
      `#!/bin/sh\n# Emulate a concurrent run that produced the real keystore, then fail.\nprintf 'concurrent-run' > '${concurrentKey}'\nexit 1\n`
    );
    fs.chmodSync(fakeKeytool, 0o755);

    const previousJavaHome = process.env.JAVA_HOME;
    process.env.JAVA_HOME = fakeHome;
    let failure = '';
    try {
      await SigningKeyGenerator.generate(baseOptions(concurrent));
    } catch (error) {
      failure = error.message;
    } finally {
      if (previousJavaHome === undefined) delete process.env.JAVA_HOME;
      else process.env.JAVA_HOME = previousJavaHome;
    }

    check('a failed keytool run reports the failure', () => {
      assert.ok(/keytool failed/.test(failure), failure);
    });

    check('a failed run leaves the keystore a concurrent run created', () => {
      assert.strictEqual(fs.existsSync(concurrentKey), true);
      assert.strictEqual(fs.readFileSync(concurrentKey, 'utf8'), 'concurrent-run');
    });

    check('a failed run leaves no temporary keystore behind', () => {
      const leftovers = fs.readdirSync(path.join(concurrent, 'android', 'app')).filter(name => name.endsWith('.tmp'));
      assert.deepStrictEqual(leftovers, []);
    });
  }

  // ---- Validation ----------------------------------------------------------
  const invalid = createProject();
  let validation = '';
  try {
    await SigningKeyGenerator.generate({ ...baseOptions(invalid), storePassword: 'short' });
  } catch (error) {
    validation = error.message;
  }
  check('a short password is refused before keytool runs', () => {
    assert.ok(/at least 6 characters/.test(validation), validation);
  });

  let lineBreak = '';
  try {
    await SigningKeyGenerator.generate({ ...baseOptions(invalid), storePassword: 'storepass\n1' });
  } catch (error) {
    lineBreak = error.message;
  }
  check('a password with a line break is refused (key.properties is line based)', () => {
    assert.ok(/line break/.test(lineBreak), lineBreak);
  });

  console.log(`\n${checks} checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
