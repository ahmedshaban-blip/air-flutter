/**
 * Flavor setup must write the productFlavors block inside `android { }`.
 *
 * The old writer inserted before the last `}` in the file, which in the
 * standard Flutter template is the end of `dependencies { }`. The build then
 * failed on a flavorDimensions that Gradle found in the wrong scope, while the
 * panel still reported success. These fixtures are the two templates Flutter
 * generates, with the dependencies block last, exactly like a real project.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FlavorManager } = require('../out/domain/flavor-manager');

const GROOVY_TEMPLATE = `plugins {
    id "com.android.application"
    id "kotlin-android"
    id "dev.flutter.flutter-gradle-plugin"
}

def localProperties = new Properties()
def localPropertiesFile = rootProject.file("local.properties")

android {
    namespace = "com.example.demo"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }

    defaultConfig {
        applicationId = "com.example.demo"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        manifestPlaceholders = [hostName: "www.example.com"]
    }

    buildTypes {
        release {
            // Keep this } comment out of the brace count.
            signingConfig = signingConfigs.debug
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation "androidx.core:core-ktx:1.13.1"
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk8:1.9.22"
}
`;

const KTS_TEMPLATE = `plugins {
    id("com.android.application")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.example.demo"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    defaultConfig {
        applicationId = "com.example.demo"
        minSdk = flutter.minSdkVersion
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
}
`;

const createProject = (gradleFile, gradleSource, withMainDart = true) => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-flavors-'));
  fs.mkdirSync(path.join(projectPath, 'android', 'app'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(projectPath, 'pubspec.yaml'), 'name: demo\n');
  fs.writeFileSync(path.join(projectPath, 'android', 'app', gradleFile), gradleSource);
  if (withMainDart) fs.writeFileSync(path.join(projectPath, 'lib', 'main.dart'), 'void main() {}\n');
  return projectPath;
};

/** Independent brace walk: which blocks enclose `needle` in `source`. */
const stripLineComments = source => source.replace(/\/\/[^\n]*/g, '');

const enclosingBlocks = (source, needle) => {
  const text = stripLineComments(source);
  const target = text.indexOf(needle);
  assert.notStrictEqual(target, -1, `"${needle}" should be in the written Gradle file`);
  const stack = [];
  let pendingName = '';
  for (let index = 0; index < target; index++) {
    const char = text[index];
    if (char === '{') {
      stack.push(pendingName.trim());
      pendingName = '';
    } else if (char === '}') {
      stack.pop();
      pendingName = '';
    } else if (char === '\n' || char === ';') {
      pendingName = '';
    } else if (!/\s/.test(char)) {
      pendingName += char;
    }
  }
  return stack;
};

const blockBody = (source, header) => {
  const text = stripLineComments(source);
  const start = text.indexOf(header);
  assert.notStrictEqual(start, -1, `${header} should exist`);
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === '{') depth++;
    if (text[index] === '}') {
      depth--;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  throw new Error(`${header} never closed`);
};

(async () => {
  let checks = 0;
  const check = (label, fn) => {
    fn();
    checks++;
    console.log(`  ok ${label}`);
  };

  // ---- Groovy ---------------------------------------------------------------
  const groovyProject = createProject('build.gradle', GROOVY_TEMPLATE);
  const groovyResult = await FlavorManager.setupFlavors(groovyProject, ['dev', 'staging', 'prod']);
  const groovyWritten = fs.readFileSync(path.join(groovyProject, 'android', 'app', 'build.gradle'), 'utf8');

  check('groovy: setup reports the Gradle file as modified', () => {
    assert.strictEqual(groovyResult.gradleModified, true);
    assert.deepStrictEqual(groovyResult.addedFlavors, ['dev', 'staging', 'prod']);
  });

  check('groovy: productFlavors lands inside android { }', () => {
    const stack = enclosingBlocks(groovyWritten, 'productFlavors');
    assert.ok(stack.includes('android'), `expected android in ${JSON.stringify(stack)}`);
  });

  check('groovy: productFlavors is not inside dependencies { }', () => {
    const stack = enclosingBlocks(groovyWritten, 'productFlavors');
    assert.ok(!stack.includes('dependencies'), `expected no dependencies in ${JSON.stringify(stack)}`);
    assert.ok(!blockBody(groovyWritten, 'dependencies {').includes('productFlavors'));
  });

  check('groovy: flavorDimensions lands inside android { }', () => {
    assert.ok(enclosingBlocks(groovyWritten, 'flavorDimensions').includes('android'));
  });

  check('groovy: each flavor gets its own block, prod keeps the plain id', () => {
    assert.ok(/dev \{/.test(groovyWritten));
    assert.ok(/staging \{/.test(groovyWritten));
    assert.ok(/applicationIdSuffix "\.dev"/.test(groovyWritten));
    assert.ok(!/applicationIdSuffix "\.prod"/.test(groovyWritten));
  });

  check('groovy: the dependencies block is untouched', () => {
    assert.strictEqual(blockBody(groovyWritten, 'dependencies {'), blockBody(GROOVY_TEMPLATE, 'dependencies {'));
  });

  check('groovy: the entrypoints are created next to main.dart', () => {
    assert.deepStrictEqual(groovyResult.createdFiles, ['lib/main_dev.dart', 'lib/main_staging.dart', 'lib/main_prod.dart']);
  });

  const groovyDetected = await FlavorManager.detectFlavors(groovyProject);
  check('groovy: detect lists dev, staging, prod', () => {
    assert.deepStrictEqual(groovyDetected.flavors.map(flavor => flavor.name).sort(), ['dev', 'prod', 'staging']);
    assert.strictEqual(groovyDetected.flavors.find(flavor => flavor.name === 'dev').entrypoint, 'lib/main_dev.dart');
  });

  const groovySecond = await FlavorManager.setupFlavors(groovyProject, ['dev', 'staging', 'prod']);
  check('groovy: a second run leaves the Gradle file alone', () => {
    assert.strictEqual(groovySecond.gradleModified, false);
    assert.strictEqual(groovySecond.alreadyConfigured, true);
    assert.strictEqual(fs.readFileSync(path.join(groovyProject, 'android', 'app', 'build.gradle'), 'utf8'), groovyWritten);
  });

  // ---- Kotlin DSL -----------------------------------------------------------
  const ktsProject = createProject('build.gradle.kts', KTS_TEMPLATE);
  const ktsResult = await FlavorManager.setupFlavors(ktsProject, ['dev', 'prod']);
  const ktsWritten = fs.readFileSync(path.join(ktsProject, 'android', 'app', 'build.gradle.kts'), 'utf8');

  check('kts: setup reports the Gradle file as modified', () => {
    assert.strictEqual(ktsResult.gradleModified, true);
  });

  check('kts: productFlavors lands inside android { } and not dependencies { }', () => {
    const stack = enclosingBlocks(ktsWritten, 'productFlavors');
    assert.ok(stack.includes('android'), `expected android in ${JSON.stringify(stack)}`);
    assert.ok(!stack.includes('dependencies'), `expected no dependencies in ${JSON.stringify(stack)}`);
  });

  check('kts: the block uses create("name") and flavorDimensions +=', () => {
    assert.ok(/flavorDimensions \+= "default"/.test(ktsWritten));
    assert.ok(/create\("dev"\) \{/.test(ktsWritten));
    assert.ok(/dimension = "default"/.test(ktsWritten));
    assert.ok(/applicationIdSuffix = "\.dev"/.test(ktsWritten));
  });

  check('kts: the dependencies block is untouched', () => {
    assert.strictEqual(blockBody(ktsWritten, 'dependencies {'), blockBody(KTS_TEMPLATE, 'dependencies {'));
  });

  // ---- Entrypoints ----------------------------------------------------------
  const noMainDart = createProject('build.gradle', GROOVY_TEMPLATE, false);
  const noMainResult = await FlavorManager.setupFlavors(noMainDart, ['dev']);
  const placeholder = fs.readFileSync(path.join(noMainDart, 'lib', 'main_dev.dart'), 'utf8');

  check('a missing lib/main.dart still leaves a compilable entrypoint', () => {
    assert.deepStrictEqual(noMainResult.createdFiles, ['lib/main_dev.dart']);
    assert.ok(!/import\s+'main\.dart'/.test(placeholder), placeholder);
    assert.ok(/void main\(\)/.test(placeholder), placeholder);
  });

  check('setup says the entrypoint is a placeholder, not a delegation', () => {
    assert.ok(noMainResult.warnings.some(warning => /standalone placeholder/.test(warning)));
  });

  const rerun = await FlavorManager.setupFlavors(noMainDart, ['dev']);
  check('an entrypoint that exists is never overwritten', () => {
    assert.deepStrictEqual(rerun.createdFiles, []);
    assert.strictEqual(rerun.skippedEntrypoints[0].flavor, 'dev');
    assert.strictEqual(fs.readFileSync(path.join(noMainDart, 'lib', 'main_dev.dart'), 'utf8'), placeholder);
  });

  check('the Gradle block is still written when main.dart is missing', () => {
    assert.strictEqual(noMainResult.gradleModified, true);
  });

  console.log(`\n${checks} checks passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
