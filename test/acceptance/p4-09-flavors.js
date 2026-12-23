'use strict';
/**
 * Area 9 — Flavors.
 *
 * Contract under test:
 *   - the generated Gradle block lands inside `android { }`, never inside
 *     `dependencies { }`, in both the Groovy and the Kotlin DSL template;
 *   - a comment that merely mentions productFlavors does not count as
 *     configured;
 *   - a flavor entrypoint path containing a space still reaches `flutter` as
 *     one argument;
 *   - a batch build names which flavors succeeded and which failed;
 *   - a generated entrypoint does not import a main.dart that is not there.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  acheck,
  finish,
  flutterProject,
  fakeBin,
  withPathFirst,
  installVscodeStub
} = require('./helpers');

const restoreVscode = installVscodeStub();

const { FlavorManager } = require(out('domain', 'flavor-manager'));
const { PanelFlavorHandler } = require(out('controllers', 'flutter-panel-controller', 'handlers', 'panelFlavorHandler'));
const runVisibleTaskModule = require(out('infra', 'vscode', 'run-visible-task'));

/** Index range of a named `name { ... }` block, or null. */
function blockRange(text, keyword) {
  const pattern = new RegExp(`\\b${keyword}\\b[^{]*\\{`, 'g');
  const match = pattern.exec(text);
  if (!match) return null;
  const open = text.indexOf('{', match.index);
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    else if (text[index] === '}') {
      depth -= 1;
      if (depth === 0) return { start: open, end: index };
    }
  }
  return null;
}

const inside = (range, index) => Boolean(range) && index > range.start && index < range.end;

async function assertFlavorPlacement(label, gradle) {
  const project = flutterProject({ gradle });
  await FlavorManager.setupFlavors(project.dir, ['dev', 'staging']);
  const text = fs.readFileSync(project.gradlePath, 'utf8');

  const index = text.indexOf('productFlavors');
  assert.ok(index !== -1, `${label}: no productFlavors block was written`);
  const android = blockRange(text, 'android');
  const dependencies = blockRange(text, 'dependencies');
  assert.ok(android, `${label}: the fixture has no android block`);
  assert.ok(inside(android, index), `${label}: productFlavors landed outside android { }`);
  assert.ok(!inside(dependencies, index), `${label}: productFlavors landed inside dependencies { }`);

  const androidText = text.slice(android.start, android.end);
  assert.ok(/flavorDimensions/.test(androidText), `${label}: flavorDimensions is not inside android { }`);
  assert.ok(/\bdev\b/.test(androidText) && /\bstaging\b/.test(androidText), `${label}: the flavor entries are missing from android { }`);
}

async function main() {
  await acheck('groovy: the flavor block lands inside android { }, not dependencies { }', async () => {
    await assertFlavorPlacement('groovy', 'groovy');
  });

  await acheck('kts: the flavor block lands inside android { }, not dependencies { }', async () => {
    await assertFlavorPlacement('kts', 'kts');
  });

  await acheck('a comment mentioning productFlavors does not count as configured', async () => {
    const gradle = `android {
    namespace "com.example.fixture"
    compileSdkVersion flutter.compileSdkVersion
    // productFlavors will be added once the environments are settled
    defaultConfig {
        applicationId "com.example.fixture"
    }
}

dependencies {
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.0"
}
`;
    const project = flutterProject({ buildGradle: gradle });
    const result = await FlavorManager.setupFlavors(project.dir, ['dev', 'prod']);
    const text = fs.readFileSync(project.gradlePath, 'utf8');
    assert.ok(result.gradleModified, 'setupFlavors reported no change');
    const realBlock = /productFlavors\s*\{[\s\S]*?(create\(["']dev["']\)|register\(["']dev["']\)|\bdev\s*\{)/.test(text);
    assert.ok(realBlock, 'no real productFlavors block was added; the comment was treated as configuration');
    const android = blockRange(text, 'android');
    assert.ok(inside(android, text.search(/productFlavors\s*\{/)), 'the added block landed outside android { }');
  });

  await acheck('a flavor entrypoint path with a space reaches flutter as one argument', async () => {
    const project = flutterProject();
    const workDir = project.dir;
    const argvFile = path.join(workDir, 'argv.txt');
    const flutter = fakeBin('flutter', 'printf "%s\\n" "$@" > "$AF_ARGV"\nexit 0');
    process.env.AF_ARGV = argvFile;
    const restore = withPathFirst(flutter.dir);
    try {
      await FlavorManager.runBuildFlavor(project.dir, 'dev', 'lib/main dev.dart', 'release');
    } finally {
      restore();
    }
    const argv = fs.readFileSync(argvFile, 'utf8').split('\n').filter(Boolean);
    const targetIndex = argv.indexOf('-t');
    assert.ok(targetIndex !== -1, `flutter received no -t (argv: ${JSON.stringify(argv)})`);
    assert.strictEqual(argv[targetIndex + 1], 'lib/main dev.dart', `the entrypoint was split: ${JSON.stringify(argv)}`);
  });

  await acheck('a batch build names the flavors that succeeded and the ones that failed', async () => {
    const project = flutterProject();
    const messages = [];
    const ctx = {
      getPanel: () => ({ webview: { postMessage: async () => true } }),
      getInitialProjectPath: () => project.dir,
      postStatus: (message, type) => messages.push({ message: String(message), type }),
      showErrorMessage: message => messages.push({ message: String(message), type: 'error' }),
      showSuccessMessage: message => messages.push({ message: String(message), type: 'success' }),
      openFlutterPanel: async () => {}
    };
    const handler = new PanelFlavorHandler(ctx);
    const attempted = [];
    const original = runVisibleTaskModule.runVisibleTask;
    runVisibleTaskModule.runVisibleTask = async (name, commandLine) => {
      attempted.push(commandLine);
      if (/--flavor[= ]staging\b/.test(commandLine)) throw new Error('Gradle task assembleStaging failed');
    };
    try {
      await handler.handleBuildAllFlavors(project.dir, ['dev', 'staging', 'prod']);
    } finally {
      runVisibleTaskModule.runVisibleTask = original;
    }

    const text = messages.map(entry => entry.message).join('\n');
    assert.ok(/staging/i.test(text) && /fail|error/i.test(text), `nothing named staging as failed; messages: ${text}`);
    assert.ok(/dev\b/i.test(text), `nothing named dev as succeeded; messages: ${text}`);
    assert.ok(/prod/i.test(text), `nothing named prod as succeeded; messages: ${text}`);
    assert.ok(
      attempted.some(command => /--flavor[= ]prod\b/.test(command)),
      `the batch stopped at the failure instead of continuing: ${JSON.stringify(attempted)}`
    );
  });

  await acheck('a generated entrypoint does not import a main.dart that does not exist', async () => {
    const project = flutterProject({ mainDart: false });
    await FlavorManager.setupFlavors(project.dir, ['dev']);
    const entrypoint = fs.readFileSync(path.join(project.dir, 'lib', 'main_dev.dart'), 'utf8');
    if (/import\s+'main\.dart'/.test(entrypoint)) {
      assert.ok(
        fs.existsSync(path.join(project.dir, 'lib', 'main.dart')),
        `lib/main_dev.dart imports main.dart, which does not exist: ${entrypoint.split('\n')[0]}`
      );
    }
  });
}

main().then(() => {
  restoreVscode();
  finish();
}, error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  restoreVscode();
  finish();
});
