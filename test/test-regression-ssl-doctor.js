'use strict';
/**
 * Regression: the SSL Doctor must not write into a folder that is not a
 * Flutter project, must not weaken release builds, must back up an existing
 * config, and must not claim it linked a manifest it could not edit.
 *
 * Defects (todo Package 2f): applyNetworkSecurityConfig wrote
 * cleartextTrafficPermitted and a user trust anchor into <base-config> (so
 * release builds shipped weakened), overwrote an existing
 * network_security_config.xml with no backup, edited the manifest with a regex
 * that silently no-ops on a bare <application> yet always reported ok, and
 * created android/... in any folder it was pointed at.
 *
 * Run: node test/test-regression-ssl-doctor.js  (after npm run compile)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const harnessLib = require('./helpers/regression-harness');

const { SslDoctorService } = require('../out/domain/ssl-doctor');

const service = new SslDoctorService();

function listFiles(root) {
  const out = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else out.push(path.relative(root, full));
    }
  };
  visit(root);
  return out;
}

function makeFlutterProject(manifest) {
  const root = harnessLib.tmpDir('air-flutter-ssl');
  harnessLib.write(root, 'pubspec.yaml', 'name: ssl_demo\n');
  harnessLib.write(root, 'android/app/src/main/AndroidManifest.xml', manifest);
  return root;
}

const DEFAULT_MANIFEST = [
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
  '    <application android:label="ssl_demo">',
  '        <activity android:name=".MainActivity" />',
  '    </application>',
  '</manifest>',
  ''
].join('\n');

const XML_RELATIVE = 'android/app/src/main/res/xml/network_security_config.xml';

function baseConfigBlock(xml) {
  const match = xml.match(/<base-config\b[\s\S]*?(?:\/>|<\/base-config>)/);
  return match ? match[0] : '';
}

(async () => {
  console.log('SSL Doctor safety');

  await harnessLib.check('a folder with no pubspec.yaml gets nothing written', async () => {
    const root = harnessLib.tmpDir('air-flutter-ssl-empty');
    const result = service.applyNetworkSecurityConfig(root);
    assert.deepStrictEqual(listFiles(root), [], 'files were written into a folder that is not a Flutter project');
    assert.strictEqual(result.ok, false, 'writing into a non-Flutter folder must be refused, not reported ok');
  });

  await harnessLib.check('base-config carries no cleartext permission and no user trust anchor', async () => {
    const root = makeFlutterProject(DEFAULT_MANIFEST);
    const result = service.applyNetworkSecurityConfig(root);
    assert.strictEqual(result.ok, true, `fixture: a valid project should be configured (message: ${result.message})`);
    const xml = fs.readFileSync(path.join(root, ...XML_RELATIVE.split('/')), 'utf8');
    const block = baseConfigBlock(xml);
    assert.ok(block.length > 0, 'the generated config must contain a <base-config> element');
    assert.ok(
      !/cleartextTrafficPermitted\s*=\s*"true"/.test(block),
      'release builds must not ship cleartextTrafficPermitted="true" in <base-config>'
    );
    assert.ok(
      !/<certificates[^>]*src\s*=\s*"user"/.test(block),
      'release builds must not trust a user-installed certificate through <base-config>'
    );
  });

  await harnessLib.check('an existing network_security_config.xml is backed up before it is replaced', async () => {
    const root = makeFlutterProject(DEFAULT_MANIFEST);
    const xmlPath = path.join(root, ...XML_RELATIVE.split('/'));
    fs.mkdirSync(path.dirname(xmlPath), { recursive: true });
    fs.writeFileSync(xmlPath, '<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n    <!-- USER-CONFIG-MARKER -->\n</network-security-config>\n');
    service.applyNetworkSecurityConfig(root);
    const siblings = fs
      .readdirSync(path.dirname(xmlPath))
      .filter((name) => name !== 'network_security_config.xml');
    const backedUp = siblings.some((name) =>
      fs.readFileSync(path.join(path.dirname(xmlPath), name), 'utf8').includes('USER-CONFIG-MARKER')
    );
    assert.ok(backedUp, 'the previous network_security_config.xml was overwritten with no backup');
  });

  await harnessLib.check('a manifest with a bare <application> is reported as not edited', async () => {
    const bareManifest = [
      '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
      '    <application>',
      '        <activity android:name=".MainActivity" />',
      '    </application>',
      '</manifest>',
      ''
    ].join('\n');
    const root = makeFlutterProject(bareManifest);
    const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    const result = service.applyNetworkSecurityConfig(root);
    const manifest = fs.readFileSync(manifestPath, 'utf8');
    assert.ok(
      !manifest.includes('networkSecurityConfig'),
      'fixture: the regex cannot edit a bare <application>, so the manifest must be untouched'
    );
    assert.ok(
      !/linked it in AndroidManifest/i.test(result.message),
      `the manifest was not linked but the result claims it was: "${result.message}"`
    );
    assert.ok(
      result.ok === false || /not|manual|unable|could|add/i.test(result.message),
      `an unedited manifest must be reported as such: "${result.message}"`
    );
  });

  harnessLib.finish('ssl doctor');
})();
