'use strict';
/**
 * Area 10 — Signing key setup.
 *
 * Contract under test: a completed setup leaves the project ready to sign —
 * android/key.properties, a .gitignore entry that covers the properties file
 * and the keystore, and a signingConfigs block that reads key.properties — and
 * the passwords stay in the form until the user says they are saved.
 *
 * `keytool` is a shell script that creates the keystore path it is given, so the
 * suite needs no JDK.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  out,
  acheck,
  finish,
  flutterProject,
  tempDir,
  fakeBin,
  loadWebviewModule
} = require('./helpers');

const { SigningKeyGenerator } = require(out('domain', 'signing-key-generator'));
const { getSigningKeyModalHtml } = require(out('controllers', 'flutter-panel-controller', 'views', 'modals', 'signingKeyModalHtml'));

const KEY_FILE = 'upload-keystore.jks';
const STORE_PASSWORD = 'storepass123';
const KEY_PASSWORD = 'keypass123';

function installFakeKeytool() {
  const home = tempDir('af-p4-jdk-');
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const script = [
    'while [ $# -gt 0 ]; do',
    '  if [ "$1" = "-keystore" ]; then',
    '    shift',
    '    : > "$1"',
    '  fi',
    '  shift',
    'done',
    'exit 0'
  ].join('\n');
  const file = path.join(home, 'bin', 'keytool');
  fs.writeFileSync(file, `#!/bin/sh\n${script}\n`);
  fs.chmodSync(file, 0o755);
  const previous = process.env.JAVA_HOME;
  process.env.JAVA_HOME = home;
  return () => {
    if (previous === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = previous;
  };
}

/** True when any gitignore pattern would ignore `target`. */
function ignored(patterns, target) {
  const toRegex = pattern => {
    let regex = '';
    for (let index = 0; index < pattern.length; index += 1) {
      const character = pattern[index];
      if (character === '*') {
        if (pattern[index + 1] === '*') {
          regex += '.*';
          index += 1;
          if (pattern[index + 1] === '/') index += 1;
        } else {
          regex += '[^/]*';
        }
      } else if ('\\^$.|?+()[]{}'.includes(character)) {
        regex += `\\${character}`;
      } else {
        regex += character;
      }
    }
    return new RegExp(pattern.includes('/') ? `^${regex}$` : `^(?:.*/)?${regex}$`);
  };

  return patterns
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#') && !line.startsWith('!'))
    .some(pattern => toRegex(pattern.startsWith('/') ? pattern.slice(1) : pattern).test(target));
}

async function generate(projectDir) {
  return SigningKeyGenerator.generate({
    projectPath: projectDir,
    fileName: KEY_FILE,
    alias: 'upload',
    storePassword: STORE_PASSWORD,
    keyPassword: KEY_PASSWORD,
    fullName: 'Ahmed Shaban',
    countryCode: 'EG',
    validityDays: 10000,
    keySize: 2048
  });
}

async function main() {
  const restoreJavaHome = installFakeKeytool();
  let project;

  try {
    project = flutterProject();
    await generate(project.dir);
  } catch (error) {
    restoreJavaHome();
    process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
    finish();
    return;
  }
  restoreJavaHome();

  await acheck('android/key.properties is written with the four signing values', async () => {
    const file = path.join(project.dir, 'android', 'key.properties');
    assert.ok(fs.existsSync(file), 'android/key.properties was not created');
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(new RegExp(`storePassword\\s*=\\s*${STORE_PASSWORD}`).test(text), 'storePassword missing');
    assert.ok(new RegExp(`keyPassword\\s*=\\s*${KEY_PASSWORD}`).test(text), 'keyPassword missing');
    assert.ok(/keyAlias\s*=\s*upload/.test(text), 'keyAlias missing');
    assert.ok(new RegExp(`storeFile\\s*=\\s*.*${KEY_FILE}`).test(text), 'storeFile missing');
  });

  await acheck('.gitignore covers key.properties and the keystore', async () => {
    const file = path.join(project.dir, '.gitignore');
    assert.ok(fs.existsSync(file), 'no .gitignore was written');
    const patterns = fs.readFileSync(file, 'utf8').split('\n');
    assert.ok(ignored(patterns, 'android/key.properties'), `key.properties is not ignored by: ${patterns.join(' | ')}`);
    assert.ok(ignored(patterns, `android/app/${KEY_FILE}`), `the keystore is not ignored by: ${patterns.join(' | ')}`);
  });

  await acheck('build.gradle gains a signingConfigs block that reads key.properties', async () => {
    const text = fs.readFileSync(project.gradlePath, 'utf8');
    assert.ok(/signingConfigs/.test(text), 'no signingConfigs block');
    assert.ok(/key\.properties/.test(text), 'signingConfigs does not read key.properties');
    assert.ok(/storeFile/.test(text), 'signingConfigs does not set storeFile');
    assert.ok(/storePassword/.test(text), 'signingConfigs does not set storePassword');
  });

  // --- the form keeps the passwords until the user confirms ---------------
  await acheck('the passwords are still in the form after a successful create', async () => {
    const dom = loadWebviewModule(getSigningKeyModalHtml(), 'signingKeyModule.js', 'AirFlutterSigningKeyModule', 'initSigningKeyModal');
    const { byId, messages, instance } = dom;

    byId('signingKeyProjectPath').value = project.dir;
    byId('signingKeyFileName').value = KEY_FILE;
    byId('signingKeyAlias').value = 'upload';
    byId('signingKeyFullName').value = 'Ahmed Shaban';
    byId('signingStorePassword').value = STORE_PASSWORD;
    byId('signingStorePasswordConfirm').value = STORE_PASSWORD;
    byId('signingUseSamePassword').checked = true;

    byId('createSigningKeyBtn').click();
    const posted = messages.filter(message => message.command === 'createSigningKey').pop();
    assert.ok(posted, 'the form posted no createSigningKey message');

    instance.handleSigningKeyCreated({
      keyPath: path.join(project.dir, 'android', 'app', KEY_FILE),
      relativeKeyPath: `android/app/${KEY_FILE}`,
      fileName: KEY_FILE,
      alias: 'upload'
    });

    assert.strictEqual(byId('signingStorePassword').value, STORE_PASSWORD, 'the keystore password was cleared before the user confirmed it was saved');
    assert.strictEqual(byId('signingStorePasswordConfirm').value, STORE_PASSWORD, 'the keystore password confirmation was cleared');
  });
}

main().then(() => finish(), error => {
  process.stdout.write(`CHECK|suite crashed|FAIL|${String(error && error.message || error).replace(/\s+/g, ' ')}\n`);
  finish();
});
