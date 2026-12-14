// Signing key wiring: the keystore has to reach the build, not just exist.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SigningWiring } = require('../out/domain/signing-key-generator/wiring');

console.log('🧪 Testing signing key wiring (gitignore, key.properties, build script)...');
let passed = 0;
function ok(label, fn) { fn(); passed += 1; console.log(`  ✓ ${label}`); }
async function okAsync(label, fn) { await fn(); passed += 1; console.log(`  ✓ ${label}`); }

const KTS = `plugins {
    id("com.android.application")
}

android {
    namespace = "com.example.my_app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.example.my_app"
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}
`;

const GROOVY = `android {
    namespace "com.example.my_app"
    compileSdkVersion 34

    defaultConfig {
        applicationId "com.example.my_app"
    }

    buildTypes {
        release {
            signingConfig signingConfigs.debug
        }
    }
}
`;

function mkProject(buildFile, content, gitignore) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-signing-'));
  fs.mkdirSync(path.join(root, 'android', 'app'), { recursive: true });
  fs.writeFileSync(path.join(root, 'android', 'app', buildFile), content, 'utf8');
  if (gitignore !== undefined) fs.writeFileSync(path.join(root, '.gitignore'), gitignore, 'utf8');
  return root;
}

const options = (root) => ({
  projectPath: root,
  fileName: 'upload-keystore.jks',
  alias: 'upload',
  storePassword: 'storepass1',
  keyPassword: 'keypass1'
});

(async () => {
  await okAsync('Kotlin DSL: the loader, the signingConfigs block and the release type', async () => {
    const root = mkProject('build.gradle.kts', KTS);
    const result = await SigningWiring.apply(options(root));
    assert.deepStrictEqual(result.written.sort(), ['.gitignore', 'android/app/build.gradle.kts', 'android/key.properties'].sort());
    const kts = fs.readFileSync(path.join(root, 'android/app/build.gradle.kts'), 'utf8');
    assert.ok(kts.includes('val keystoreProperties = Properties()'), 'no loader');
    assert.ok(/signingConfigs\s*\{/.test(kts), 'no signingConfigs block');
    assert.ok(kts.includes('create("release")'), 'no release signing config');
    assert.ok(kts.includes('signingConfig = signingConfigs.getByName("release")'), 'release still signs with the debug key');
    assert.ok(kts.indexOf('val keystoreProperties') < kts.indexOf('android {'), 'loader must come before android {');
  });

  await okAsync('Groovy: same wiring with the Groovy syntax', async () => {
    const root = mkProject('build.gradle', GROOVY);
    await SigningWiring.apply(options(root));
    const groovy = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
    assert.ok(groovy.includes('def keystoreProperties = new Properties()'), 'no loader');
    assert.ok(/signingConfigs\s*\{/.test(groovy), 'no signingConfigs block');
    assert.ok(groovy.includes('signingConfig signingConfigs.release'), 'release still signs with the debug key');
  });

  await okAsync('the gitignore entry is written before the secrets file exists', async () => {
    const root = mkProject('build.gradle.kts', KTS, 'build/\n');
    const gitignoreBefore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert.ok(!gitignoreBefore.includes('key.properties'));
    await SigningWiring.apply(options(root));
    const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert.ok(gitignore.split('\n').includes('android/key.properties'), 'no ignore entry');
    assert.ok(fs.existsSync(path.join(root, 'android/key.properties')));
  });

  await okAsync('an existing signingConfigs block is never replaced', async () => {
    const authored = KTS.replace('    buildTypes {', '    signingConfigs {\n        create("mine") { }\n    }\n\n    buildTypes {');
    const root = mkProject('build.gradle.kts', authored);
    const result = await SigningWiring.apply(options(root));
    assert.ok(result.blocked && /signingConfigs/.test(result.blocked), JSON.stringify(result));
    const kts = fs.readFileSync(path.join(root, 'android/app/build.gradle.kts'), 'utf8');
    assert.strictEqual(kts, authored, 'the authored build script was modified');
    assert.ok(!fs.existsSync(path.join(root, 'android/key.properties')), 'secrets written despite the refusal');
  });

  await okAsync('a second run does not duplicate anything', async () => {
    const root = mkProject('build.gradle.kts', KTS);
    await SigningWiring.apply(options(root));
    const once = fs.readFileSync(path.join(root, 'android/app/build.gradle.kts'), 'utf8');
    const second = await SigningWiring.apply(options(root));
    const twice = fs.readFileSync(path.join(root, 'android/app/build.gradle.kts'), 'utf8');
    assert.strictEqual(twice, once, 'the build script changed on the second run');
    assert.ok(second.blocked || second.written.length === 0, JSON.stringify(second));
  });

  console.log(`\n✅ Signing wiring: ${passed} checks passed`);
})().catch(error => {
  console.error('\n❌ Signing wiring failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
