/**
 * Signing key host ↔ webview wiring.
 *
 * The JSDOM tests drive the webview module with a stubbed host, and the domain
 * tests drive the generator with a stubbed keytool: both stop exactly at the
 * boundary that broke in the real window. Here the real handler runs against a
 * fake panel and the real webview dispatcher is checked for every command the
 * host posts, so a reply that nobody listens for cannot ship again.
 */
const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

const repoRoot = path.join(__dirname, '..');

// --- vscode stub, installed before the handler is required -----------------
let openDialogResult = [];
const clipboard = [];
const vscodeStub = {
  window: {
    showOpenDialog: async () => openDialogResult,
    showInformationMessage: () => undefined,
    showWarningMessage: () => undefined,
    showErrorMessage: () => undefined
  },
  env: { clipboard: { writeText: async text => { clipboard.push(text); } } }
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return originalLoad.call(this, request, parent, isMain);
};

const { PanelSigningKeyHandler } = require('../out/controllers/flutter-panel-controller/handlers/panelSigningKeyHandler');

function makeHandler() {
  const posted = [];
  const ctx = {
    openFlutterPanel: async () => undefined,
    getPanel: () => ({ webview: { postMessage: message => posted.push(message) } }),
    getInitialProjectPath: () => '/tmp/demo-app',
    postStatus: () => undefined,
    showErrorMessage: () => undefined
  };
  return { handler: new PanelSigningKeyHandler(ctx), posted };
}

/** A keytool stub that prints a canned -list -v report. */
function installKeytool(script) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-wiring-jdk-'));
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  const file = path.join(home, 'bin', 'keytool');
  fs.writeFileSync(file, script);
  fs.chmodSync(file, 0o755);
  const previous = process.env.JAVA_HOME;
  process.env.JAVA_HOME = home;
  return () => {
    if (previous === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = previous;
  };
}

const REPORT = `Keystore type: PKCS12
Your keystore contains 1 entry

Alias name: upload
Entry type: PrivateKeyEntry
Valid from: Fri Jan 01 10:00:00 EET 2027 until: Tue Dec 30 10:00:00 EET 2054
Certificate fingerprints:
\t SHA1: 11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44
\t SHA256: AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99
Subject Public Key Algorithm: 2048-bit RSA key
`;

const printReport = () => installKeytool(`#!/bin/sh\ncat <<'R'\n${REPORT}R\n`);
const failWith = message => installKeytool(`#!/bin/sh\necho "${message}" 1>&2\nexit 1\n`);

let passed = 0;
const ok = (label, fn) => { fn(); passed += 1; console.log(`  ok ${label}`); };
const okAsync = async (label, fn) => { await fn(); passed += 1; console.log(`  ok ${label}`); };

(async () => {
  console.log('Signing key host wiring test\n');

  const keyPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'air-flutter-wiring-')), 'upload-keystore.jks');
  fs.writeFileSync(keyPath, 'not-a-real-keystore');

  await okAsync('Browse posts the chosen keystore path back to the webview', async () => {
    openDialogResult = [{ fsPath: keyPath }];
    const { handler, posted } = makeHandler();
    await handler.selectSigningKeyFile();
    const reply = posted.find(message => message.command === 'signingKeyInspectPath');
    assert.ok(reply, `nothing was posted: ${JSON.stringify(posted)}`);
    assert.strictEqual(reply.path, keyPath);
  });

  await okAsync('Browse posts nothing when the dialog is cancelled', async () => {
    openDialogResult = undefined;
    const { handler, posted } = makeHandler();
    await handler.selectSigningKeyFile();
    assert.deepStrictEqual(posted, []);
  });

  await okAsync('Inspect answers with a parsed result instead of staying on loading', async () => {
    const restore = printReport();
    try {
      const { handler, posted } = makeHandler();
      await handler.inspectSigningKey(keyPath, 'storepass1');
      const reply = posted.find(message => message.command === 'signingKeyInspected');
      assert.ok(reply, `nothing was posted: ${JSON.stringify(posted)}`);
      assert.strictEqual(reply.result.storeType, 'PKCS12');
      assert.strictEqual(reply.result.aliases.length, 1);
      assert.strictEqual(reply.result.aliases[0].alias, 'upload');
      assert.strictEqual(reply.result.aliases[0].sha256, 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99');
    } finally {
      restore();
    }
  });

  await okAsync('Inspect answers with the failure when keytool refuses the password', async () => {
    const restore = failWith('keytool error: java.io.IOException: keystore password was incorrect');
    try {
      const { handler, posted } = makeHandler();
      await handler.inspectSigningKey(keyPath, 'wrongpass');
      const reply = posted.find(message => message.command === 'signingKeyInspectFailed');
      assert.ok(reply, `nothing was posted: ${JSON.stringify(posted)}`);
      assert.ok(/password was incorrect/.test(reply.message), reply.message);
      assert.ok(!reply.message.includes('wrongpass'), 'the password must never come back');
    } finally {
      restore();
    }
  });

  await okAsync('Inspect answers with a failure when the file is missing', async () => {
    const { handler, posted } = makeHandler();
    await handler.inspectSigningKey(path.join(os.tmpdir(), 'no-such-keystore.jks'), 'storepass1');
    const reply = posted.find(message => message.command === 'signingKeyInspectFailed');
    assert.ok(reply, `nothing was posted: ${JSON.stringify(posted)}`);
    assert.ok(/No keystore file was found/.test(reply.message), reply.message);
  });

  ok('every command the signing key host posts has a webview dispatcher case', () => {
    const handlerSource = fs.readFileSync(
      path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'handlers', 'panelSigningKeyHandler.ts'),
      'utf8'
    );
    const dispatcherSource = fs.readFileSync(path.join(repoRoot, 'media', 'air-flutter.js'), 'utf8');
    const commands = new Set(
      [...handlerSource.matchAll(/command:\s*'([A-Za-z0-9_]+)'/g)].map(match => match[1])
    );
    assert.ok(commands.size >= 6, `expected the signing key commands, found ${commands.size}`);
    const missing = [...commands].filter(command => !dispatcherSource.includes(`case '${command}':`));
    assert.deepStrictEqual(missing, [], `the webview never handles: ${missing.join(', ')}`);
  });

  ok('every signing key dispatcher case calls a method the webview module defines', () => {
    const dispatcherSource = fs.readFileSync(path.join(repoRoot, 'media', 'air-flutter.js'), 'utf8');
    const moduleSource = fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'signingKeyModule.js'), 'utf8');
    const cases = [...dispatcherSource.matchAll(/case '(signingKey[A-Za-z0-9_]*)':\s*\n\s*this\.([A-Za-z0-9_]+)\(/g)];
    assert.ok(cases.length >= 6, `expected the signing key replies to be dispatched, found ${cases.length}`);
    const missing = cases
      .map(match => match[2])
      .filter(method => !new RegExp(`\\b${method}\\(`).test(moduleSource));
    assert.deepStrictEqual(missing, [], `the module does not define: ${missing.join(', ')}`);
  });

  ok('every message the webview module sends has a controller dispatch case', () => {
    const moduleSource = fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'signingKeyModule.js'), 'utf8');
    const controllerSource = fs.readFileSync(
      path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'),
      'utf8'
    );
    const commands = new Set(
      [...moduleSource.matchAll(/sendMessage\('([A-Za-z0-9_]+)'/g)].map(match => match[1])
    );
    assert.ok(commands.size >= 5, `expected the signing key requests, found ${commands.size}`);
    const missing = [...commands].filter(command => !controllerSource.includes(`case '${command}':`));
    assert.deepStrictEqual(missing, [], `the controller never dispatches: ${missing.join(', ')}`);
  });

  console.log(`\n✅ Signing key host wiring: ${passed} checks passed`);
})().catch(error => {
  console.error('\n❌ Signing key host wiring failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
