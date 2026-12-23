/**
 * Flavor detection must read the code, not the words.
 *
 * The old scan treated any file containing "productFlavors" as configured
 * (a comment was enough), matched create("x") anywhere (including buildTypes),
 * and missed quoted Groovy names and loop-built flavors.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FlavorManager } = require('../out/domain/flavor-manager');

const createProject = gradleSource => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-detect-'));
  fs.mkdirSync(path.join(projectPath, 'android', 'app'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(projectPath, 'pubspec.yaml'), 'name: demo\n');
  fs.writeFileSync(path.join(projectPath, 'android', 'app', 'build.gradle'), gradleSource);
  fs.writeFileSync(path.join(projectPath, 'lib', 'main.dart'), 'void main() {}\n');
  return projectPath;
};

const readGradle = projectPath => fs.readFileSync(path.join(projectPath, 'android', 'app', 'build.gradle'), 'utf8');

const COMMENT_ONLY = `android {
    namespace = "com.example.demo"

    // We could add productFlavors here later.
    /* productFlavors { dev { } } */
    buildTypes {
        release {
            signingConfig = signingConfigs.debug
        }
    }
}

dependencies {
    implementation "androidx.core:core-ktx:1.13.1"
}
`;

const QUOTED_GROOVY = `android {
    productFlavors {
        "dev" {
            dimension "default"
        }
        'prod' {
            dimension "default"
        }
        // create("ghost") is only a comment
    }
}
`;

const KTS_BUILD_TYPES_ONLY = `android {
    buildTypes {
        create("release") {
            isMinifyEnabled = false
        }
    }
    signingConfigs {
        create("debug") { }
    }
}
`;

const LOOP_BUILT = `android {
    productFlavors {
        ['dev', 'prod'].each { name ->
            create(name) {
                dimension "default"
            }
        }
    }
}
`;

(async () => {
  let checks = 0;
  const check = (label, fn) => {
    fn();
    checks++;
    console.log(`  ok ${label}`);
  };

  const commented = createProject(COMMENT_ONLY);
  const commentedDetection = await FlavorManager.detectFlavors(commented);
  check('a comment-only productFlavors is not "configured"', () => {
    assert.strictEqual(commentedDetection.hasFlavors, false);
    assert.deepStrictEqual(commentedDetection.flavors, []);
  });

  const commentedSetup = await FlavorManager.setupFlavors(commented, ['dev']);
  check('setup still writes the block when the word only appears in comments', () => {
    assert.strictEqual(commentedSetup.gradleModified, true);
    assert.ok(readGradle(commented).includes('productFlavors {'));
  });

  const quoted = createProject(QUOTED_GROOVY);
  const quotedDetection = await FlavorManager.detectFlavors(quoted);
  check('quoted Groovy flavor names are detected', () => {
    assert.deepStrictEqual(quotedDetection.flavors.map(flavor => flavor.name).sort(), ['dev', 'prod']);
  });

  check('a commented-out create("ghost") is not a flavor', () => {
    assert.ok(!quotedDetection.flavors.some(flavor => flavor.name === 'ghost'));
  });

  const quotedSetup = await FlavorManager.setupFlavors(quoted, ['staging']);
  check('an existing productFlavors block is never edited a second time', () => {
    assert.strictEqual(quotedSetup.gradleModified, false);
    assert.strictEqual(quotedSetup.alreadyConfigured, true);
    assert.ok(quotedSetup.warnings.some(warning => warning.includes('staging')));
    assert.strictEqual(readGradle(quoted), QUOTED_GROOVY);
  });

  const ktsProject = createProject(KTS_BUILD_TYPES_ONLY);
  const ktsDetection = await FlavorManager.detectFlavors(ktsProject);
  check('create("release") in buildTypes/signingConfigs is not a flavor', () => {
    assert.strictEqual(ktsDetection.hasFlavors, false);
    assert.deepStrictEqual(ktsDetection.flavors, []);
  });

  const loopProject = createProject(LOOP_BUILT);
  const loopDetection = await FlavorManager.detectFlavors(loopProject);
  check('flavors built in a loop are reported as configured but unnamed', () => {
    assert.strictEqual(loopDetection.hasFlavors, true);
    assert.deepStrictEqual(loopDetection.flavors, []);
    assert.strictEqual(loopDetection.dynamic, true);
    assert.ok(/loop/.test(loopDetection.error));
  });

  const loopSetup = await FlavorManager.setupFlavors(loopProject, ['dev']);
  check('a loop-built productFlavors block is left untouched', () => {
    assert.strictEqual(loopSetup.gradleModified, false);
    assert.strictEqual(readGradle(loopProject), LOOP_BUILT);
  });

  const noGradle = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-detect-empty-'));
  fs.writeFileSync(path.join(noGradle, 'pubspec.yaml'), 'name: demo\n');
  const missing = await FlavorManager.detectFlavors(noGradle);
  check('a project without a Gradle file reports why instead of throwing', () => {
    assert.strictEqual(missing.hasFlavors, false);
    assert.ok(/build\.gradle/.test(missing.error));
  });

  const invalidProject = createProject(COMMENT_ONLY);
  let threw = false;
  try {
    await FlavorManager.setupFlavors(invalidProject, ['release']);
  } catch (error) {
    threw = true;
    assert.ok(/build type/.test(error.message));
  }
  check('"release" is rejected as a flavor name', () => {
    assert.strictEqual(threw, true);
    assert.strictEqual(readGradle(invalidProject), COMMENT_ONLY);
  });

  console.log(`\n${checks} checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
