const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installVscodeStub } = require('./helpers/vscode-stub');

const textDocuments = [];
const stubEnv = installVscodeStub({ textDocuments });
stubEnv.stub.workspace.textDocuments = textDocuments;

const { CompatibilityModule } = require('../out/features/compatibility');
const { CompatibilityEngine } = require('../out/features/compatibility/services/compatibilityEngine');
const { GradleParser } = require('../out/features/compatibility/parsers/gradleParser');
const { PodfileParser } = require('../out/features/compatibility/parsers/podfileParser');

function makeProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-truth-'));
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(dir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}

function env(overrides = {}) {
  return {
    javaVersion: 17,
    rawJavaOutput: 'openjdk version "17.0.2"',
    cocoapodsVersion: null,
    isWindows: false,
    notes: [],
    ...overrides
  };
}

const WRAPPER_87 = [
  'distributionBase=GRADLE_USER_HOME',
  'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-all.zip',
  ''
].join('\n');

const FLUTTER_PODFILE = [
  "# Uncomment this line to define a global platform for your project",
  "# platform :ios, '12.0'",
  '',
  'ENV[\'COCOAPODS_DISABLE_STATS\'] = \'true\'',
  '',
  "target 'Runner' do",
  '  use_frameworks!',
  '  flutter_install_all_ios_pods File.dirname(File.realpath(__FILE__))',
  'end',
  '',
  'post_install do |installer|',
  '  installer.pods_project.targets.each do |target|',
  '    flutter_additional_ios_build_settings(target)',
  '    target.build_configurations.each do |config|',
  "      config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '12.0'",
  '    end',
  '  end',
  'end',
  ''
].join('\n');

async function run() {
  console.log('🧪 Compatibility Doctor: parsers, coverage and edits');

  // --- 1. A version-catalog project is read, not reported healthy ---------
  const catalogProject = makeProject({
    'android/gradle/wrapper/gradle-wrapper.properties': WRAPPER_87,
    'android/gradle/libs.versions.toml': [
      '[versions]',
      'agp = "8.9.1"',
      'kotlin = "2.1.0"',
      '',
      '[plugins]',
      'android-application = { id = "com.android.application", version.ref = "agp" }',
      'kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }',
      ''
    ].join('\n'),
    'android/settings.gradle.kts': [
      'plugins {',
      '    id("dev.flutter.flutter-plugin-loader") version "1.0.0"',
      '    alias(libs.plugins.android.application) apply false',
      '    alias(libs.plugins.kotlin.android) apply false',
      '}',
      ''
    ].join('\n')
  });

  try {
    const gradle = await GradleParser.parse(catalogProject);
    assert.strictEqual(gradle.agpVersion, '8.9.1', 'AGP comes from the version catalog');
    assert.strictEqual(gradle.agpSource, 'version-catalog');
    assert.strictEqual(gradle.kotlinVersion, '2.1.0');
    assert.strictEqual(gradle.gradleVersion, '8.7');
    assert.ok(gradle.versionCatalogPath.endsWith('libs.versions.toml'));
    assert.strictEqual(gradle.buildGradlePath, gradle.versionCatalogPath, 'the fix has to edit the catalog');

    const tomlLines = fs.readFileSync(gradle.versionCatalogPath, 'utf8').split(/\r?\n/);
    const range = gradle.agpRange;
    assert.strictEqual(
      tomlLines[range.startLine].slice(range.startChar, range.endChar),
      '8.9.1',
      'the AGP range points at the catalog value'
    );

    const report = CompatibilityEngine.evaluate(catalogProject, gradle, { exists: false }, env());
    assert.strictEqual(report.matrix.covered, false, 'AGP 8.9.1 is outside the bundled matrix');
    const coverageIssue = report.issues.find(issue => issue.code === 'MATRIX_OUT_OF_DATE');
    assert.ok(coverageIssue, 'an uncovered stack is reported');
    assert.ok(/does not cover/.test(coverageIssue.message));
    assert.strictEqual(report.isHealthy, false);
    assert.strictEqual(report.canAutoUpgrade, false, 'nothing is offered for a stack the matrix cannot judge');
  } finally {
    fs.rmSync(catalogProject, { recursive: true, force: true });
  }
  console.log('✅ a version-catalog project is read from libs.versions.toml and reported as uncovered');

  // --- 2. A block-commented classpath is not a version --------------------
  const commentedProject = makeProject({
    'android/gradle/wrapper/gradle-wrapper.properties': WRAPPER_87,
    'android/build.gradle': [
      'buildscript {',
      '  dependencies {',
      '    /*',
      "      classpath 'com.android.tools.build:gradle:8.5.2'",
      '    */',
      "    classpath 'com.android.tools.build:gradle:8.2.2'",
      '  }',
      '}',
      ''
    ].join('\n')
  });

  try {
    const gradle = await GradleParser.parse(commentedProject);
    assert.strictEqual(gradle.agpVersion, '8.2.2', 'the commented classpath must be ignored');
  } finally {
    fs.rmSync(commentedProject, { recursive: true, force: true });
  }

  const onlyCommentedProject = makeProject({
    'android/gradle/wrapper/gradle-wrapper.properties': WRAPPER_87,
    'android/build.gradle': [
      'buildscript {',
      '  dependencies {',
      '    /* classpath \'com.android.tools.build:gradle:8.5.2\' */',
      '  }',
      '}',
      ''
    ].join('\n')
  });

  try {
    const gradle = await GradleParser.parse(onlyCommentedProject);
    assert.strictEqual(gradle.agpVersion, undefined, 'a commented-out classpath is not a declared AGP');
  } finally {
    fs.rmSync(onlyCommentedProject, { recursive: true, force: true });
  }
  console.log('✅ block comments are masked before versions are read');

  // --- 3. The real Flutter Podfile shape is understood --------------------
  const podfileProject = makeProject({ 'ios/Podfile': FLUTTER_PODFILE });
  try {
    const podfile = await PodfileParser.parse(podfileProject);
    assert.strictEqual(podfile.deploymentTarget, '12.0', 'the post_install build setting is the real target');
    assert.strictEqual(podfile.targetSource, 'post-install-build-settings');
    assert.strictEqual(podfile.hasCommentedPlatformLine, true);

    const report = CompatibilityEngine.evaluate(podfileProject, { isKotlinDsl: false }, podfile, env());
    const iosIssue = report.issues.find(issue => issue.code === 'DEPRECATED_IOS_TARGET');
    assert.ok(iosIssue, 'a deprecated target in post_install is no longer invisible');
    assert.ok(iosIssue.suggestedFix, 'the fix edits the line the build reads');
    assert.strictEqual(iosIssue.suggestedFix.expectedText, '12.0');
  } finally {
    fs.rmSync(podfileProject, { recursive: true, force: true });
  }

  const commentedOnly = makeProject({
    'ios/Podfile': ["# platform :ios, '11.0'", '', "target 'Runner' do", 'end', ''].join('\n')
  });
  try {
    const podfile = await PodfileParser.parse(commentedOnly);
    assert.strictEqual(podfile.deploymentTarget, '11.0');
    assert.strictEqual(podfile.targetSource, 'commented-platform');

    const report = CompatibilityEngine.evaluate(commentedOnly, { isKotlinDsl: false }, podfile, env());
    const iosIssue = report.issues.find(issue => issue.code === 'DEPRECATED_IOS_TARGET');
    assert.ok(iosIssue, 'a commented platform line still reports its target');
    assert.strictEqual(iosIssue.suggestedFix, undefined, 'editing a comment would not change the build');
  } finally {
    fs.rmSync(commentedOnly, { recursive: true, force: true });
  }
  console.log('✅ the Flutter Podfile shape (commented platform + post_install) is read');

  // --- 4. Unknown fields are never folded into "healthy" ------------------
  const unknownProject = makeProject({
    'android/build.gradle': 'buildscript { }\n',
    'ios/Podfile': ["target 'Runner' do", 'end', ''].join('\n')
  });
  try {
    const gradle = await GradleParser.parse(unknownProject);
    const podfile = await PodfileParser.parse(unknownProject);
    const report = CompatibilityEngine.evaluate(unknownProject, gradle, podfile, env({ javaVersion: null }));

    const fields = report.unknowns.map(entry => entry.field).sort();
    assert.deepStrictEqual(fields, ['agp', 'gradle', 'ios', 'java']);
    assert.strictEqual(report.isHealthy, false, 'nothing readable is not "all healthy"');
    const unknownIssues = report.issues.filter(issue => issue.code === 'FIELD_UNKNOWN');
    assert.strictEqual(unknownIssues.length, 4, 'each undetected field is also reported as an issue');
    assert.strictEqual(report.issues.filter(issue => issue.type === 'error').length, 0);
  } finally {
    fs.rmSync(unknownProject, { recursive: true, force: true });
  }
  console.log('✅ undetected fields are reported as unknown, and isHealthy stays false');

  // --- 5. The outdated fix moves AGP and Gradle together, or not at all ---
  const outdatedGradle = {
    isKotlinDsl: false,
    androidDirPresent: true,
    wrapperPath: '/tmp/gradle-wrapper.properties',
    gradleVersion: '8.2',
    gradleRange: { startLine: 1, startChar: 16, endLine: 1, endChar: 19 },
    buildGradlePath: '/tmp/build.gradle',
    agpVersion: '8.2.2',
    agpRange: { startLine: 2, startChar: 40, endLine: 2, endChar: 45 },
    agpSource: 'buildscript-classpath'
  };

  const atomicReport = CompatibilityEngine.evaluate('/tmp/project', outdatedGradle, { exists: false }, env());
  const stackIssues = atomicReport.issues.filter(issue => issue.code === 'OUTDATED_STACK' && issue.suggestedFix);
  const agpFix = stackIssues.find(issue => /build\.gradle$/.test(issue.suggestedFix.filePath));
  const gradleFix = stackIssues.find(issue => /gradle-wrapper\.properties$/.test(issue.suggestedFix.filePath));
  assert.ok(agpFix, 'the AGP half of the fix is offered');
  assert.ok(gradleFix, 'the Gradle half of the fix is offered too, never one alone');
  assert.strictEqual(agpFix.suggestedFix.edits.length, 2, 'AGP and Gradle move as one atomic fix');
  const editTargets = agpFix.suggestedFix.edits.map(edit => edit.newText).sort();
  assert.deepStrictEqual(editTargets, ['8.5.2', '8.7']);

  const oldJdkReport = CompatibilityEngine.evaluate('/tmp/project', outdatedGradle, { exists: false }, env({ javaVersion: 11 }));
  const oldJdkIssue = oldJdkReport.issues.find(issue => issue.code === 'OUTDATED_STACK');
  assert.ok(oldJdkIssue);
  assert.strictEqual(
    oldJdkIssue.suggestedFix,
    undefined,
    'a projection that needs a newer JDK than this machine has is not offered'
  );
  console.log('✅ the outdated fix is atomic and only offered after re-evaluating the projection');

  // --- 6. A downgrade is never pre-selected ------------------------------
  const newerReport = CompatibilityEngine.evaluate(
    '/tmp/project',
    {
      isKotlinDsl: false,
      androidDirPresent: true,
      wrapperPath: '/tmp/gradle-wrapper.properties',
      gradleVersion: '9.6',
      gradleRange: { startLine: 1, startChar: 16, endLine: 1, endChar: 19 },
      buildGradlePath: '/tmp/build.gradle',
      agpVersion: '9.5.0',
      agpRange: { startLine: 2, startChar: 40, endLine: 2, endChar: 45 },
      agpSource: 'plugins-block'
    },
    { exists: false },
    env()
  );

  const diffs = CompatibilityEngine.computeDiffItems(newerReport, {
    agp: '8.5.2',
    gradle: '8.7',
    kotlin: '1.9.24',
    java: 17,
    iosTarget: '13.0'
  });
  const agpDiff = diffs.find(diff => diff.id === 'agp');
  const gradleDiff = diffs.find(diff => diff.id === 'gradle');
  assert.strictEqual(agpDiff.isDowngrade, true);
  assert.strictEqual(agpDiff.selected, false, 'a downgrade is not pre-checked');
  assert.strictEqual(gradleDiff.isDowngrade, true);
  assert.strictEqual(gradleDiff.selected, false);
  console.log('✅ version diffs that move backwards start unselected');

  // --- 7. Applying edits: containment, dirty editors, moved text ---------
  const applyProject = makeProject({
    'android/build.gradle': [
      'plugins {',
      '    id("com.android.application") version "8.2.2"',
      '}',
      ''
    ].join('\n'),
    'android/app/build.gradle': [
      'android {',
      '    compileOptions {',
      '        sourceCompatibility JavaVersion.VERSION_17',
      '    }',
      '}',
      ''
    ].join('\n')
  });
  const outsideFile = path.join(os.tmpdir(), `outside-${Date.now()}.gradle`);
  fs.writeFileSync(outsideFile, 'id("com.android.application") version "8.2.2"\n');

  try {
    const agpPath = path.join(applyProject, 'android', 'build.gradle');
    const javaPath = path.join(applyProject, 'android', 'app', 'build.gradle');

    const agpLine = fs.readFileSync(agpPath, 'utf8').split('\n')[1];
    const agpStart = agpLine.indexOf('8.2.2');
    const agpRange = { startLine: 1, startChar: agpStart, endLine: 1, endChar: agpStart + 5 };
    const javaLine = fs.readFileSync(javaPath, 'utf8').split('\n')[2];
    const javaStart = javaLine.indexOf('JavaVersion.VERSION_17');
    const javaRange = { startLine: 2, startChar: javaStart, endLine: 2, endChar: javaStart + 'JavaVersion.VERSION_17'.length };

    // The Java file is open in the editor with unsaved changes.
    const dirtyDocument = stubEnv.makeDocument(javaPath, fs.readFileSync(javaPath, 'utf8'), true);
    textDocuments.push(dirtyDocument);

    const result = await CompatibilityModule.applyCustomDiffs(
      [
        {
          id: 'agp',
          title: 'AGP',
          filePath: agpPath,
          currentValue: '8.2.2',
          targetValue: '8.5.2',
          description: 'raise AGP',
          range: agpRange,
          selected: true
        },
        {
          id: 'outside',
          title: 'Outside',
          filePath: outsideFile,
          currentValue: '8.2.2',
          targetValue: '8.5.2',
          description: 'escape the project',
          range: { startLine: 0, startChar: 40, endLine: 0, endChar: 45 },
          selected: true
        },
        {
          id: 'stale',
          title: 'Stale',
          filePath: agpPath,
          currentValue: '8.0.0',
          targetValue: '8.5.2',
          description: 'text moved since the scan',
          range: agpRange,
          selected: true
        },
        {
          id: 'dirty',
          title: 'Dirty',
          filePath: javaPath,
          currentValue: 'JavaVersion.VERSION_17',
          targetValue: 'JavaVersion.VERSION_21',
          description: 'unsaved editor',
          range: javaRange,
          selected: true
        },
        {
          id: 'downgrade',
          title: 'Downgrade',
          filePath: agpPath,
          currentValue: '8.2.2',
          targetValue: '8.0.2',
          description: 'backwards',
          range: agpRange,
          selected: true,
          isDowngrade: true
        }
      ],
      applyProject
    );

    assert.strictEqual(result.applied, 1, 'only the contained, unchanged, saved edit is applied');
    const skippedIds = result.skipped.map(entry => entry.id).sort();
    assert.deepStrictEqual(skippedIds, ['dirty', 'downgrade', 'outside', 'stale']);
    assert.ok(/outside the project/.test(result.skipped.find(e => e.id === 'outside').reason));
    assert.ok(/changed since the scan/.test(result.skipped.find(e => e.id === 'stale').reason));
    assert.ok(/unsaved changes/.test(result.skipped.find(e => e.id === 'dirty').reason));
    assert.ok(/backwards/.test(result.skipped.find(e => e.id === 'downgrade').reason));

    const updatedAgp = fs.readFileSync(agpPath, 'utf8');
    assert.ok(updatedAgp.includes('version "8.5.2"'), 'the applied edit lands on the right characters');
    assert.ok(!updatedAgp.includes('8.0.2'), 'the unconfirmed downgrade was not written');
    assert.strictEqual(fs.readFileSync(javaPath, 'utf8').includes('VERSION_21'), false);
  } finally {
    textDocuments.length = 0;
    fs.rmSync(applyProject, { recursive: true, force: true });
    fs.rmSync(outsideFile, { force: true });
  }
  console.log('✅ edits are confined to the project and skipped, not counted, when they cannot be vouched for');

  console.log('✅ Compatibility truth tests passed');
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
