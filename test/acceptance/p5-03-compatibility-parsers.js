'use strict';
/**
 * Area 3 - the build-script parsers read what the project actually says.
 *
 * Contract under test (defect list, item 10):
 *   - a classpath line inside a block comment is not the AGP version;
 *   - a Flutter-shaped Podfile whose `platform :ios` line is commented yields
 *     the real target from post_install;
 *   - a version catalog (gradle/libs.versions.toml) referenced through
 *     alias(...) is resolved.
 *
 * Files only: no Gradle, Ruby, JDK or network.
 */

const assert = require('assert');
const path = require('path');
const { out, check, acheck, finish } = require('./helpers');
const { project } = require('./p5-helpers');

const { GradleParser } = require(out('features', 'compatibility', 'parsers', 'gradleParser'));
const { PodfileParser } = require(out('features', 'compatibility', 'parsers', 'podfileParser'));

const PUBSPEC = 'name: fixture_app\nenvironment:\n  sdk: ">=3.0.0 <4.0.0"\n';

const BLOCK_COMMENTED_GRADLE = `buildscript {
    ext.kotlin_version = '1.9.24'
    repositories {
        google()
        mavenCentral()
    }

    dependencies {
        /*
         * Old stack, kept for reference:
        classpath 'com.android.tools.build:gradle:8.1.0'
        */
        classpath 'com.android.tools.build:gradle:8.5.2'
        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlin_version"
    }
}
`;

const FLUTTER_PODFILE = `# Uncomment this line to define a global platform for your project
# platform :ios, '12.0'

target 'Runner' do
  use_frameworks!
  use_modular_headers!

  flutter_install_all_ios_pods File.dirname(File.realpath(__FILE__))
  target 'RunnerTests' do
    inherit! :search_paths
  end
end

post_install do |installer|
  installer.pods_project.targets.each do |target|
    flutter_additional_ios_build_settings(target)
    target.build_configurations.each do |config|
      config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '13.0'
    end
  end
end
`;

const CATALOG_SETTINGS = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
}

include(":app")
`;

const CATALOG_TOML = `[versions]
agp = "8.6.1"
kotlin = "2.0.20"

[libraries]

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
`;

(async () => {
  // --- 10a. Block-commented classpath --------------------------------------
  await acheck('a block-commented classpath line is not read as the AGP version', async () => {
    const root = project({
      'pubspec.yaml': PUBSPEC,
      'android/build.gradle': BLOCK_COMMENTED_GRADLE
    });
    const parsed = await GradleParser.parse(root);
    assert.strictEqual(
      parsed.agpVersion,
      '8.5.2',
      `AGP must come from the live classpath line, got ${JSON.stringify(parsed.agpVersion)}`
    );
    if (parsed.agpRange) {
      const lines = require('fs').readFileSync(parsed.buildGradlePath, 'utf8').split(/\r?\n/);
      const line = lines[parsed.agpRange.startLine] || '';
      assert.ok(
        !line.trim().startsWith('*') && !/^\s*\/\*/.test(line) && line.includes('classpath'),
        `the AGP range points into a comment: ${JSON.stringify(line)}`
      );
    }
  });

  // --- 10b. Podfile with a commented platform line -------------------------
  await acheck('a Flutter Podfile with a commented platform line yields the post_install target', async () => {
    const root = project({
      'pubspec.yaml': PUBSPEC,
      'ios/Podfile': FLUTTER_PODFILE
    });
    const parsed = await PodfileParser.parse(root);
    assert.strictEqual(
      parsed.deploymentTarget,
      '13.0',
      `expected the real target 13.0 from post_install, got ${JSON.stringify(parsed.deploymentTarget)}`
    );
    assert.ok(parsed.targetRange, 'the parsed target must carry a range so the fix has somewhere to go');
    const lines = require('fs').readFileSync(parsed.podfilePath, 'utf8').split(/\r?\n/);
    const line = lines[parsed.targetRange.startLine] || '';
    assert.ok(
      /IPHONEOS_DEPLOYMENT_TARGET/.test(line),
      `the range must point at the real target line, got ${JSON.stringify(line)}`
    );
    assert.strictEqual(line.slice(parsed.targetRange.startChar, parsed.targetRange.endChar), '13.0');
  });

  await acheck('a Podfile with a live platform line still parses', async () => {
    const root = project({
      'pubspec.yaml': PUBSPEC,
      'ios/Podfile': "platform :ios, '14.0'\n\ntarget 'Runner' do\n  use_frameworks!\nend\n"
    });
    const parsed = await PodfileParser.parse(root);
    assert.strictEqual(parsed.deploymentTarget, '14.0');
  });

  // --- 10c. Version catalog ------------------------------------------------
  await acheck('a version catalog reached through alias() is resolved', async () => {
    const root = project({
      'pubspec.yaml': PUBSPEC,
      'android/settings.gradle.kts': CATALOG_SETTINGS,
      'android/gradle/libs.versions.toml': CATALOG_TOML
    });
    const parsed = await GradleParser.parse(root);
    assert.strictEqual(
      parsed.agpVersion,
      '8.6.1',
      `AGP must resolve through libs.versions.toml, got ${JSON.stringify(parsed.agpVersion)}`
    );
    assert.strictEqual(
      parsed.kotlinVersion,
      '2.0.20',
      `Kotlin must resolve through libs.versions.toml, got ${JSON.stringify(parsed.kotlinVersion)}`
    );
  });

  await acheck('a plugins-block version still wins when there is no catalog', async () => {
    const root = project({
      'pubspec.yaml': PUBSPEC,
      'android/settings.gradle.kts': [
        'pluginManagement {',
        '    repositories {',
        '        google()',
        '        mavenCentral()',
        '        gradlePluginPortal()',
        '    }',
        '}',
        '',
        'plugins {',
        '    id("dev.flutter.flutter-plugin-loader") version "1.0.0"',
        '    id("com.android.application") version "8.5.2" apply false',
        '    id("org.jetbrains.kotlin.android") version "1.9.24" apply false',
        '}',
        '',
        'include(":app")',
        ''
      ].join('\n')
    });
    const parsed = await GradleParser.parse(root);
    assert.strictEqual(parsed.agpVersion, '8.5.2');
    assert.strictEqual(parsed.kotlinVersion, '1.9.24');
  });

  finish('p5-03-compatibility-parsers');
})();
