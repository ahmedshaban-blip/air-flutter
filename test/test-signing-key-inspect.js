/**
 * Reading an existing keystore: SHA-1 / SHA-256, alias, algorithm, validity.
 *
 * keytool is not installed in CI, so the parser is exercised on real
 * `keytool -list -v` output and the runner on a stub that prints it.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { inspectKeystore, parseKeytoolListOutput } = require('../out/domain/signing-key-generator/inspect');

const KEYTOOL_OUTPUT = `Keystore type: PKCS12
Keystore provider: SUN

Your keystore contains 2 entries

Alias name: upload
Creation date: 01-Jan-2027
Entry type: PrivateKeyEntry
Certificate chain length: 1
Certificate[1]:
Owner: CN=Ahmed Shaban, O=Air Flutter, C=EG
Issuer: CN=Ahmed Shaban, O=Air Flutter, C=EG
Serial number: 1234
Valid from: Fri Jan 01 10:00:00 EET 2027 until: Tue Dec 30 10:00:00 EET 2054
Certificate fingerprints:
\t SHA1: 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44
\t SHA256: AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99
Signature algorithm name: SHA256withRSA
Subject Public Key Algorithm: 2048-bit RSA key

*******************************************
*******************************************

Alias name: staging
Creation date: 02-Jan-2027
Entry type: PrivateKeyEntry
Valid from: Sat Jan 02 10:00:00 EET 2027 until: Wed Dec 31 10:00:00 EET 2053
Certificate fingerprints:
\t SHA1: 44:33:22:11:00:FF:EE:DD:CC:BB:AA:99:88:77:66:55:44:33:22:11
\t SHA256: 99:88:77:66:55:44:33:22:11:00:FF:EE:DD:CC:BB:AA:99:88:77:66:55:44:33:22:11:00:FF:EE:DD:CC:BB:AA
Subject Public Key Algorithm: 4096-bit RSA key
`;

let passed = 0;
function ok(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${label}`);
}

async function okAsync(label, fn) {
  await fn();
  passed += 1;
  console.log(`  ok ${label}`);
}

/** A keytool stub: prints a canned report, or an error, without a real JDK. */
function installKeytool(script) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-inspect-jdk-'));
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const file = path.join(home, 'bin', 'keytool');
  fs.writeFileSync(file, script);
  fs.chmodSync(file, 0o755);
  return file;
}

const printReport = () => installKeytool(`#!/bin/sh\ncat <<'REPORT'\n${KEYTOOL_OUTPUT}REPORT\n`);
const failWith = (stream, message) =>
  installKeytool(`#!/bin/sh\necho "${message}" ${stream === 'stderr' ? '1>&2' : ''}\nexit 1\n`);

(async () => {
  ok('parses every alias with its fingerprints, algorithm and validity', () => {
    const parsed = parseKeytoolListOutput(KEYTOOL_OUTPUT);
    assert.strictEqual(parsed.storeType, 'PKCS12');
    assert.strictEqual(parsed.aliases.length, 2);
    const [upload, staging] = parsed.aliases;
    assert.strictEqual(upload.alias, 'upload');
    assert.strictEqual(upload.entryType, 'PrivateKeyEntry');
    assert.strictEqual(upload.sha1, '11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44');
    assert.strictEqual(
      upload.sha256,
      'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99'
    );
    assert.strictEqual(upload.keyAlgorithm, '2048-bit RSA key');
    assert.strictEqual(upload.validFrom, 'Fri Jan 01 10:00:00 EET 2027');
    assert.strictEqual(upload.validUntil, 'Tue Dec 30 10:00:00 EET 2054');
    assert.strictEqual(staging.alias, 'staging');
    assert.strictEqual(staging.keyAlgorithm, '4096-bit RSA key');
    assert.strictEqual(staging.sha1, '44:33:22:11:00:FF:EE:DD:CC:BB:AA:99:88:77:66:55:44:33:22:11');
  });

  ok('an empty report yields no aliases instead of throwing', () => {
    assert.deepStrictEqual(parseKeytoolListOutput('').aliases, []);
  });

  const keyPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-keystore-')), 'upload-keystore.jks');
  fs.writeFileSync(keyPath, 'not-a-real-keystore');

  await okAsync('inspectKeystore reads a real file through keytool', async () => {
    const result = await inspectKeystore({ keyPath, storePassword: 'storepass1', keytoolPath: printReport() });
    assert.strictEqual(result.keyPath, keyPath);
    assert.strictEqual(result.storeType, 'PKCS12');
    assert.strictEqual(result.aliases[0].alias, 'upload');
  });

  await okAsync('a missing file is reported before keytool runs', async () => {
    let message = '';
    try {
      await inspectKeystore({ keyPath: path.join(os.tmpdir(), 'definitely-not-here.jks'), storePassword: 'x' });
    } catch (error) {
      message = error.message;
    }
    assert.ok(/No keystore file was found/.test(message), message);
  });

  await okAsync('a missing password is refused', async () => {
    let message = '';
    try {
      await inspectKeystore({ keyPath, storePassword: '' });
    } catch (error) {
      message = error.message;
    }
    assert.ok(/password is required/.test(message), message);
  });

  await okAsync('a wrong password reports keytool\'s reason and never leaks the password', async () => {
    let message = '';
    try {
      await inspectKeystore({
        keyPath,
        storePassword: 'wrongpass',
        keytoolPath: failWith('stderr', 'keytool error: java.io.IOException: keystore password was incorrect')
      });
    } catch (error) {
      message = error.message;
    }
    assert.ok(/password was incorrect/.test(message), message);
    assert.ok(!message.includes('wrongpass'), `the password leaked into the message: ${message}`);
  });

  await okAsync('an error printed on stdout is still reported', async () => {
    let message = '';
    try {
      await inspectKeystore({
        keyPath,
        storePassword: 'storepass1',
        keytoolPath: failWith('stdout', 'keytool error: java.lang.Exception: Alias <missing> does not exist')
      });
    } catch (error) {
      message = error.message;
    }
    assert.ok(/Alias <missing> does not exist/.test(message), message);
  });

  console.log(`\n✅ Signing key inspection: ${passed} checks passed`);
})().catch(error => {
  console.error('\n❌ Signing key inspection failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
