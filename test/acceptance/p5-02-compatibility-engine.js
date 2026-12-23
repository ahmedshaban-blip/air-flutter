'use strict';
/**
 * Area 2 - the Compatibility Doctor stops creating the mismatches it exists to
 * catch, and never shows the all-clear for a project it could not read.
 *
 * Contract under test (defect list, items 7-9):
 *   7. the OUTDATED_STACK fix moves AGP and Gradle together or not at all, and
 *      the projected stack re-evaluates without an AGP/Gradle mismatch;
 *   8. a project on Java 21 is not mapped to 11, and a downgrade requires
 *      explicit confirmation (it is not pre-selected);
 *   9. a project whose versions cannot be parsed never shows the all-clear -
 *      each undetected field is reported as unknown.
 *
 * Real-shaped Gradle/Podfile fixtures; no Gradle, JDK, network or device.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { out, check, acheck, finish } = require('./helpers');
const { project, writeFiles, replaceRange } = require('./p5-helpers');

const { GradleParser } = require(out('features', 'compatibility', 'parsers', 'gradleParser'));
const { PodfileParser } = require(out('features', 'compatibility', 'parsers', 'podfileParser'));
const { CompatibilityEngine } = require(out('features', 'compatibility', 'services', 'compatibilityEngine'));

const env = javaVersion => ({
  javaVersion,
  rawJavaOutput: javaVersion ? `openjdk version "${javaVersion}"` : '',
  cocoapodsVersion: null,
  isWindows: false,
  notes: []
});

const noPodfile = { exists: false };

const appBuildGradle = javaVersion => `plugins {
    id "com.android.application"
    id "kotlin-android"
    id "dev.flutter.flutter-gradle-plugin"
}

android {
    namespace = "com.example.fixture"
    compileSdk = flutter.compileSdkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_${javaVersion}
        targetCompatibility = JavaVersion.VERSION_${javaVersion}
    }
}

flutter {
    source = "../.."
}
`;

/** A Flutter-shaped Android project: wrapper, root build script, app script. */
function androidProject({ gradle, agp, java = 17 }) {
  return project({
    'pubspec.yaml': 'name: fixture_app\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\n',
    'android/gradle/wrapper/gradle-wrapper.properties': [
      'distributionBase=GRADLE_USER_HOME',
      'distributionPath=wrapper/dists',
      'zipStoreBase=GRADLE_USER_HOME',
      'zipStorePath=wrapper/dists',
      `distributionUrl=https\\://services.gradle.org/distributions/gradle-${gradle}-all.zip`,
      ''
    ].join('\n'),
    'android/build.gradle': `buildscript {
    ext.kotlin_version = '1.9.24'
    repositories {
        google()
        mavenCentral()
    }

    dependencies {
        classpath 'com.android.tools.build:gradle:${agp}'
        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlin_version"
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
`,
    'android/app/build.gradle': appBuildGradle(java)
  });
}

const parse = async root => GradleParser.parse(root);

/** Apply every suggested fix the report offers, in place, like the quick pick. */
function applySuggestedFixes(report) {
  const applied = [];
  for (const issue of report.issues) {
    const fix = issue.suggestedFix;
    if (!fix || !fix.range) continue;
    const before = fs.readFileSync(fix.filePath, 'utf8');
    fs.writeFileSync(fix.filePath, replaceRange(before, fix.range, fix.newText));
    applied.push({ issue: issue.code, file: path.basename(fix.filePath), newText: fix.newText });
  }
  return applied;
}

(async () => {
  // --- 7. AGP and Gradle move together -------------------------------------
  const outdatedRoot = androidProject({ gradle: '7.5', agp: '7.4.2' });
  const outdatedReport = CompatibilityEngine.evaluate(
    outdatedRoot,
    await parse(outdatedRoot),
    noPodfile,
    env(17)
  );

  await acheck('an AGP 7.4.2 / Gradle 7.5 project is reported as an outdated stack', async () => {
    const issue = outdatedReport.issues.find(entry => entry.code === 'OUTDATED_STACK');
    assert.ok(issue, `expected OUTDATED_STACK, got ${JSON.stringify(outdatedReport.issues.map(i => i.code))}`);
  });

  const stackFixes = outdatedReport.issues
    .filter(issue => issue.suggestedFix)
    .map(issue => issue.suggestedFix);
  const gradleFix = stackFixes.filter(fix => path.basename(fix.filePath) === 'gradle-wrapper.properties');
  const agpFix = stackFixes.filter(fix => /build\.gradle(\.kts)?$/.test(fix.filePath));

  await acheck('the stack fix moves AGP and Gradle together or offers neither', async () => {
    assert.strictEqual(
      agpFix.length > 0,
      gradleFix.length > 0,
      `AGP fix offered: ${agpFix.length}, Gradle fix offered: ${gradleFix.length} - ` +
        'bumping one without the other creates the mismatch the doctor exists to catch'
    );
  });

  await acheck('the projected stack re-evaluates without an AGP/Gradle mismatch', async () => {
    if (gradleFix.length === 0) {
      assert.ok(
        outdatedReport.canAutoUpgrade === false || stackFixes.length === 0,
        'no stack fix is offered, so nothing may be presented as auto-fixable'
      );
      return;
    }
    const applied = applySuggestedFixes(outdatedReport);
    const projectedGradle = await parse(outdatedRoot);
    const projected = CompatibilityEngine.evaluate(outdatedRoot, projectedGradle, noPodfile, env(17));
    const mismatch = projected.issues.find(issue => issue.code === 'AGP_GRADLE_MISMATCH');
    assert.ok(
      !mismatch,
      `applying ${JSON.stringify(applied)} produced AGP ${projectedGradle.agpVersion} + Gradle ` +
        `${projectedGradle.gradleVersion}, which is a mismatch: ${mismatch && mismatch.message}`
    );
  });

  // --- 8. Java 21 is not Java 11 -------------------------------------------
  const javaRoot = androidProject({ gradle: '8.7', agp: '8.5.2', java: 21 });
  const javaGradle = await parse(javaRoot);
  const javaReport = CompatibilityEngine.evaluate(javaRoot, javaGradle, noPodfile, env(21));

  await acheck('a project on JDK 21 is not flagged as below the AGP minimum', async () => {
    const mismatch = javaReport.issues.find(issue => issue.code === 'JAVA_AGP_MISMATCH');
    assert.ok(!mismatch, `JDK 21 is newer than the required 17, yet: ${mismatch && mismatch.message}`);
  });

  const target = java => ({
    agp: '8.5.2',
    gradle: '8.7',
    kotlin: '1.9.24',
    java,
    iosTarget: '13.0'
  });

  await acheck('computeDiffItems does not map a Java 21 project to 11', async () => {
    const diffs = CompatibilityEngine.computeDiffItems(javaReport, target(21));
    const downgrades = diffs.filter(diff => /11$/.test(String(diff.targetValue)));
    assert.ok(
      downgrades.length === 0,
      `Java 21 was mapped to 11: ${JSON.stringify(downgrades.map(diff => [diff.id, diff.targetValue]))}`
    );
  });

  await acheck('a Java downgrade is not pre-selected', async () => {
    const diffs = CompatibilityEngine.computeDiffItems(javaReport, target(11));
    const javaDiffs = diffs.filter(diff => ['javaSource', 'javaTarget', 'jvmTarget'].includes(diff.id));
    assert.ok(
      javaDiffs.length > 0,
      'choosing JDK 11 must still produce a diff so the user can confirm it'
    );
    const preSelected = javaDiffs.filter(diff => diff.selected === true && diff.requiresConfirmation !== true);
    assert.ok(
      preSelected.length === 0,
      `a downgrade must require explicit confirmation, but these were pre-checked: ${JSON.stringify(
        preSelected.map(diff => [diff.id, diff.currentValue, diff.targetValue])
      )}`
    );
  });

  // --- 9. Unreadable projects are never "healthy" --------------------------
  const bareRoot = project({
    'pubspec.yaml': 'name: fixture_app\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\n'
  });
  const bareGradle = await parse(bareRoot);
  const barePodfile = await PodfileParser.parse(bareRoot);
  const bareReport = CompatibilityEngine.evaluate(bareRoot, bareGradle, barePodfile, env(null));

  await acheck('a project with nothing parsed is not reported healthy', async () => {
    assert.strictEqual(
      bareReport.isHealthy,
      false,
      `nothing was parsed (AGP ${bareGradle.agpVersion}, Gradle ${bareGradle.gradleVersion}, JDK null), ` +
        'so the report must not show the all-clear'
    );
  });

  const unknownish = /unknown|not detected|not found|missing|could not|couldn't/i;
  const fields = [
    { label: 'Gradle', pattern: /gradle/i },
    { label: 'AGP', pattern: /\bagp\b|android gradle plugin/i },
    { label: 'JDK', pattern: /\bjdk\b|java/i }
  ];
  for (const field of fields) {
    await acheck(`the undetected ${field.label} field is reported as unknown`, async () => {
      const match = bareReport.issues.find(
        issue => field.pattern.test(issue.message) && unknownish.test(issue.message)
      );
      assert.ok(
        match,
        `${field.label} was not detected but no issue says so; issues: ` +
          JSON.stringify(bareReport.issues.map(issue => issue.message))
      );
    });
  }

  finish('p5-02-compatibility-engine');
})();
