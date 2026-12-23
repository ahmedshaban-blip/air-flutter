'use strict';
/**
 * Area 2 — android/app/build.gradle survives generation.
 *
 * Contract under test:
 *   - a pinned ndkVersion the project already had is still there afterwards;
 *   - every other byte of the file is unchanged (no reflow, no newline churn);
 *   - an edit is preceded by a backup that holds the original bytes;
 *   - a target that needs no Android edit (web, quality) writes nothing there;
 *   - a generation that fails leaves the project exactly as it was.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  check,
  acheck,
  finish,
  flutterProject,
  walk,
  snapshot,
  changedFiles
} = require('./helpers');

// Area 2 is about the Gradle edit, so it sends the payload a non-Windows target
// should receive: no Windows-only options to trip the platform guard first.
const workflowFormPayload = require('./helpers').sanitizedPayload;

const { WorkflowGenerator } = require(out('domain', 'workflow-generator'));

const PINNED = '26.3.11579264';
const CI_DECLARATION = 'ndkVersion = System.getenv("CI_NDK_VERSION") ?: flutter.ndkVersion';

const withPinnedNdk = (newline = '\n') => {
  const gradle = `android {
    namespace "com.example.fixture"
    compileSdkVersion flutter.compileSdkVersion
    ndkVersion "${PINNED}"

    defaultConfig {
        applicationId "com.example.fixture"
    }
}

flutter {
    source '../..'
}

dependencies {
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.0"
}
`;
  return newline === '\n' ? gradle : gradle.replace(/\n/g, newline);
};

const withCiDeclaration = () => `android {
    namespace "com.example.fixture"
    compileSdkVersion flutter.compileSdkVersion
    ${CI_DECLARATION}

    defaultConfig {
        applicationId "com.example.fixture"
    }
}

dependencies {
    implementation "org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.9.0"
}
`;

/** Everything except the ndkVersion line, so the rest can be compared exactly. */
const maskNdkLine = text => text.replace(/^.*ndkVersion.*$/gm, '<<ndkVersion>>');

const workflowFiles = projectDir => {
  const dir = path.join(projectDir, '.github', 'workflows');
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

async function main() {
  // --- 1. A pinned version is not destroyed --------------------------------
  await acheck('android: a pinned ndkVersion is still in build.gradle afterwards', async () => {
    const project = flutterProject({ buildGradle: withPinnedNdk() });
    await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, 'android'));
    const after = fs.readFileSync(project.gradlePath, 'utf8');
    assert.ok(after.includes(PINNED), `pinned ndkVersion ${PINNED} was replaced; file now says: ${(after.match(/^.*ndkVersion.*$/m) || [''])[0].trim()}`);
  });

  await acheck('android: every other byte of build.gradle is unchanged', async () => {
    const original = withPinnedNdk();
    const project = flutterProject({ buildGradle: original });
    await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, 'android'));
    const after = fs.readFileSync(project.gradlePath, 'utf8');
    assert.strictEqual(maskNdkLine(after), maskNdkLine(original), 'bytes outside the ndkVersion line changed');
  });

  await acheck('android: CRLF line endings survive', async () => {
    const original = withPinnedNdk('\r\n');
    const project = flutterProject({ buildGradle: original });
    await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, 'android'));
    const after = fs.readFileSync(project.gradlePath, 'utf8');
    assert.strictEqual(maskNdkLine(after), maskNdkLine(original), 'line endings or surrounding bytes changed');
    assert.ok(!/[^\r]\n/.test(after), 'a bare LF was introduced into a CRLF file');
  });

  await acheck('android: a backup holding the original bytes exists before the edit', async () => {
    const original = withPinnedNdk();
    const project = flutterProject({ buildGradle: original });
    await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, 'android'));
    const candidates = walk(project.dir)
      .filter(relative => !relative.startsWith('.github'))
      .filter(relative => path.join(project.dir, relative) !== project.gradlePath)
      .filter(relative => {
        try { return fs.readFileSync(path.join(project.dir, relative), 'utf8') === original; } catch { return false; }
      });
    assert.ok(candidates.length > 0, 'no file in the project holds the original build.gradle bytes');
  });

  await acheck('android: the generated workflow still passes CI_NDK_VERSION', async () => {
    const project = flutterProject({ buildGradle: withPinnedNdk() });
    await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, 'android'));
    const yaml = fs.readFileSync(path.join(project.dir, '.github', 'workflows', 'build_apk.yml'), 'utf8');
    assert.ok(yaml.includes('CI_NDK_VERSION'), 'the workflow no longer sets CI_NDK_VERSION');
  });

  // --- 2. Targets that need no Android edit write nothing ------------------
  for (const platform of ['web', 'quality']) {
    await acheck(`${platform}: build.gradle is not written at all`, async () => {
      const project = flutterProject({ buildGradle: withCiDeclaration() });
      const before = snapshot(project.dir);
      await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, platform));
      const after = snapshot(project.dir);
      const touched = changedFiles(before, after).filter(file => file === 'android/app/build.gradle');
      assert.deepStrictEqual(touched, [], `${platform} rewrote android/app/build.gradle`);
      assert.strictEqual(fs.readFileSync(project.gradlePath, 'utf8'), withCiDeclaration(), 'build.gradle content changed');
    });

    await acheck(`${platform}: generation succeeds with build.gradle read-only`, async () => {
      const project = flutterProject({ buildGradle: withCiDeclaration() });
      fs.chmodSync(project.gradlePath, 0o444);
      try {
        await WorkflowGenerator.writeWorkflowFiles(workflowFormPayload(project.dir, platform));
      } finally {
        fs.chmodSync(project.gradlePath, 0o644);
      }
    });
  }

  // --- 3. A failed generation leaves no trace ------------------------------
  await acheck('failed generation: build.gradle is restored byte for byte', async () => {
    const original = withPinnedNdk();
    const project = flutterProject({ buildGradle: original });
    const broken = workflowFormPayload(project.dir, 'android', {
      publishToReleases: true,
      releaseNameSource: 'custom',
      releaseCustomName: ''
    });
    let threw = false;
    try {
      await WorkflowGenerator.writeWorkflowFiles(broken);
    } catch {
      threw = true;
    }
    assert.ok(threw, 'the invalid request did not fail at all');
    assert.strictEqual(fs.readFileSync(project.gradlePath, 'utf8'), original, 'the failed generation left build.gradle edited');
  });

  await acheck('failed generation: no workflow file is left behind', async () => {
    const project = flutterProject({ buildGradle: withPinnedNdk() });
    const broken = workflowFormPayload(project.dir, 'android', {
      publishToReleases: true,
      releaseNameSource: 'custom',
      releaseCustomName: ''
    });
    try { await WorkflowGenerator.writeWorkflowFiles(broken); } catch { /* expected */ }
    assert.deepStrictEqual(workflowFiles(project.dir), [], 'a workflow file survived a failed generation');
  });

  await acheck('failed generation: an existing workflow file is not truncated', async () => {
    const project = flutterProject({ buildGradle: withPinnedNdk() });
    const workflowsDir = path.join(project.dir, '.github', 'workflows');
    fs.mkdirSync(workflowsDir, { recursive: true });
    const existing = path.join(workflowsDir, 'build_apk.yml');
    const sentinel = '# hand written\nname: keep me\non: push\njobs: {}\n';
    fs.writeFileSync(existing, sentinel);
    const broken = workflowFormPayload(project.dir, 'android', {
      publishToReleases: true,
      releaseNameSource: 'custom',
      releaseCustomName: ''
    });
    try { await WorkflowGenerator.writeWorkflowFiles(broken); } catch { /* expected */ }
    assert.strictEqual(fs.readFileSync(existing, 'utf8'), sentinel, 'the existing workflow file was overwritten by a failed run');
  });
}

main().then(() => finish(), error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  finish();
});
