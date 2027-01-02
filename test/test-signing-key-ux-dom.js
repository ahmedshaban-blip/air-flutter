/**
 * Signing key modal — UX, validation and accessibility in a real DOM.
 *
 * Covers the inline field errors, the password generator, the copy actions,
 * the two-minute password clear, the keytool readiness badge and the
 * post-generation status list. The host is stubbed: nothing touches disk.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
const mediaDir = path.join(repoRoot, 'media');

const modalSource = fs.readFileSync(
  path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'views', 'modals', 'signingKeyModalHtml.ts'),
  'utf8'
);
const modalMatch = modalSource.match(/return `([\s\S]*)`\s*\}/);
if (!modalMatch) {
  console.error('Could not extract the signing key modal markup.');
  process.exit(1);
}
const modalHtml = modalMatch[1];

const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="toast" class="toast"></div>${modalHtml}</body></html>`, {
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const { window } = dom;
window.console = console;

const hostInbox = [];
window.acquireVsCodeApi = () => ({
  postMessage: message => { hostInbox.push(message); },
  getState: () => ({}),
  setState: () => {}
});
const copied = [];
Object.defineProperty(window.navigator, 'clipboard', {
  value: { writeText: async text => { copied.push(text); } },
  configurable: true
});

const moduleSource = fs.readFileSync(path.join(mediaDir, 'modules', 'signingKeyModule.js'), 'utf8');
window.eval(moduleSource);
window.eval(`
  window.vscode = acquireVsCodeApi();
  window.AirFlutterWebview = class AirFlutterWebview {
    showToast(message, type) { window.__toasts = window.__toasts || []; window.__toasts.push({ message, type }); }
    sendMessage(command, data) { window.vscode.postMessage(Object.assign({ command }, data || {})); }
    escapeHtml(value) { return String(value); }
  };
  (function () {
    const mod = window.AirFlutterSigningKeyModule;
    for (const prop of Object.getOwnPropertyNames(mod.prototype)) {
      if (prop !== 'constructor') window.AirFlutterWebview.prototype[prop] = mod.prototype[prop];
    }
  })();
  window.__app = new window.AirFlutterWebview();
  window.__app.initSigningKeyModal();
`);

const app = window.__app;
const doc = window.document;
const setValue = (id, text) => { doc.getElementById(id).value = text; };
const errorText = id => {
  const node = doc.getElementById(`${id}Error`);
  return node && !node.hidden ? node.textContent : '';
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`  ok ${label}`);
};
const checkAsync = async (label, fn) => {
  await fn();
  checks += 1;
  console.log(`  ok ${label}`);
};

(async () => {
  console.log('Signing key modal UX test\n');
  app.openSigningKeyModal('/tmp/demo-app');

  check('the rendered markup has no inline onclick handlers', () => {
    assert.ok(!/\sonclick=/i.test(modalHtml), 'inline onclick would break the nonce-based CSP');
  });

  // ---- inline field errors ------------------------------------------------
  check('an empty required field shows an inline error and marks itself invalid', () => {
    setValue('signingKeyAlias', '');
    doc.getElementById('signingKeyAlias').dispatchEvent(new window.Event('blur'));
    assert.ok(/alias/i.test(errorText('signingKeyAlias')), errorText('signingKeyAlias'));
    assert.strictEqual(doc.getElementById('signingKeyAlias').getAttribute('aria-invalid'), 'true');
    assert.ok(
      doc.getElementById('signingKeyAlias').getAttribute('aria-describedby').includes('signingKeyAliasError'),
      'the input must point at its error element'
    );
  });

  check('typing a valid value clears the error and the invalid state', () => {
    setValue('signingKeyAlias', 'upload');
    doc.getElementById('signingKeyAlias').dispatchEvent(new window.Event('input'));
    assert.strictEqual(errorText('signingKeyAlias'), '');
    assert.strictEqual(doc.getElementById('signingKeyAlias').hasAttribute('aria-invalid'), false);
  });

  check('a mismatched keystore password is reported on the confirm field', () => {
    setValue('signingStorePassword', 'storepass1');
    setValue('signingStorePasswordConfirm', 'storepass2');
    doc.getElementById('signingStorePasswordConfirm').dispatchEvent(new window.Event('input'));
    assert.ok(/do not match/.test(errorText('signingStorePasswordConfirm')));
  });

  check('a three-letter country code is refused inline', () => {
    setValue('signingCountry', 'EGY');
    doc.getElementById('signingCountry').dispatchEvent(new window.Event('input'));
    assert.ok(/two-letter/.test(errorText('signingCountry')), errorText('signingCountry'));
  });

  check('an invalid form is not sent to the host', () => {
    hostInbox.length = 0;
    setValue('signingKeyAlias', '');
    app.submitSigningKey();
    assert.strictEqual(hostInbox.filter(message => message.command === 'createSigningKey').length, 0);
    assert.ok(window.__toasts.some(toast => /highlighted fields/.test(toast.message)));
  });

  // ---- password generator -------------------------------------------------
  check('the generator fills both keystore password fields', () => {
    setValue('signingKeyAlias', 'upload');
    app.generateSigningKeyPassword();
    const password = doc.getElementById('signingStorePassword').value;
    assert.ok(password.length >= 16, `generated password was too short: ${password.length}`);
    assert.strictEqual(doc.getElementById('signingStorePasswordConfirm').value, password);
    assert.ok(/^[A-Za-z0-9!@#$%^&*\-_=+]{20}$/.test(password), `unexpected characters: ${password}`);
    // The alphabet itself must offer letters, digits and symbols, so a password
    // is never drawn from one class by construction.
    assert.ok(/const alphabet = '[^']*[A-Z][^']*[0-9][^']*[!@#$%]/.test(moduleSource.replace(/\n/g, ' ')) ||
      /[A-Z]/.test(moduleSource) && /23456789/.test(moduleSource) && /!@#\$%/.test(moduleSource));
  });

  check('the generator never uses Math.random', () => {
    assert.ok(!/Math\.random\s*\(/.test(moduleSource), 'password generation must use the crypto source');
    assert.ok(/getRandomValues/.test(moduleSource));
  });

  // ---- keytool badge and file conflict -----------------------------------
  check('the readiness badge shows the ready state with the resolved path', () => {
    app.handleSigningKeytoolStatus({ available: true, path: '/opt/jdk-17/bin/keytool' });
    const badge = doc.getElementById('signingKeyKeytoolBadge');
    assert.strictEqual(badge.hidden, false);
    assert.ok(badge.classList.contains('is-ready'));
    assert.ok(/keytool ready/.test(badge.textContent) && badge.textContent.includes('/opt/jdk-17/bin/keytool'));
  });

  check('the readiness badge shows the missing state', () => {
    app.handleSigningKeytoolStatus({ available: false, path: 'keytool' });
    const badge = doc.getElementById('signingKeyKeytoolBadge');
    assert.ok(badge.classList.contains('is-missing'));
    assert.ok(/not found/.test(badge.textContent));
  });

  check('an existing keystore is warned about inline, and the warning clears', () => {
    app.handleSigningKeyFileStatus({ fileName: 'upload-keystore.jks', exists: true });
    const conflict = doc.getElementById('signingKeyFileNameConflict');
    assert.strictEqual(conflict.hidden, false);
    assert.ok(/already exists/.test(conflict.textContent));
    app.handleSigningKeyFileStatus({ fileName: 'upload-keystore.jks', exists: false });
    assert.strictEqual(conflict.hidden, true);
  });

  await checkAsync('typing a project path asks the host to check the file name', async () => {
    hostInbox.length = 0;
    setValue('signingKeyProjectPath', '/tmp/demo-app');
    doc.getElementById('signingKeyProjectPath').dispatchEvent(new window.Event('input'));
    await sleep(350);
    const request = hostInbox.find(message => message.command === 'checkSigningKeyFile');
    assert.ok(request, 'no checkSigningKeyFile was sent');
    assert.strictEqual(request.projectPath, '/tmp/demo-app');
  });

  // ---- result view --------------------------------------------------------
  const created = {
    keyPath: '/tmp/demo-app/android/app/upload-keystore.jks',
    relativeKeyPath: 'android/app/upload-keystore.jks',
    fileName: 'upload-keystore.jks',
    alias: 'upload',
    keyPropertiesWritten: true,
    keyPropertiesExisted: false,
    keyPropertiesStatus: 'created',
    gitignoreUpdated: true,
    gitignoreStatus: 'updated',
    gradleWiringModified: true,
    gradleWiringStatus: 'wired',
    warnings: []
  };

  await checkAsync('submitting a valid form sends the options, including the store type', async () => {
    hostInbox.length = 0;
    setValue('signingCountry', 'EG');
    setValue('signingKeyFullName', 'Ahmed Shaban');
    setValue('signingKeyFileName', 'upload-keystore.jks');
    app.submitSigningKey();
    const request = hostInbox.find(message => message.command === 'createSigningKey');
    assert.ok(request, 'createSigningKey was not sent');
    assert.strictEqual(request.alias, 'upload');
  });

  check('the keystore format defaults to PKCS12 and can be switched to JKS', () => {
    const select = doc.getElementById('signingKeyStoreType');
    assert.ok(select, 'the advanced section must offer a keystore format');
    assert.strictEqual(select.options[select.selectedIndex].value, 'PKCS12');
    const values = [...select.options].map(option => option.value);
    assert.deepStrictEqual(values, ['PKCS12', 'JKS']);
  });

  await checkAsync('a JKS choice travels to the host with the rest of the options', async () => {
    hostInbox.length = 0;
    setValue('signingKeyStoreType', 'JKS');
    app.submitSigningKey();
    const request = hostInbox.find(message => message.command === 'createSigningKey');
    assert.ok(request, 'createSigningKey was not sent');
    assert.strictEqual(request.storeType, 'JKS');
    setValue('signingKeyStoreType', 'PKCS12');
  });

  // ---- the inspector ------------------------------------------------------
  check('the inspector is not nested inside the create form it hides', () => {
    const inspect = doc.getElementById('signingKeyInspectView');
    assert.strictEqual(inspect.closest('#signingKeyFormView'), null, 'hiding the form view must not hide the inspector');
    assert.strictEqual(doc.getElementById('signingKeyKeytoolBadge').closest('#signingKeyFormView'), null);
    assert.strictEqual(doc.getElementById('showSigningInspectBtn').closest('#signingKeyFormView'), null);
  });

  check('the inspector view replaces the create form and hides its submit button', () => {
    app.showSigningInspectView();
    assert.strictEqual(doc.getElementById('signingKeyInspectView').hidden, false);
    assert.strictEqual(doc.getElementById('signingKeyFormView').hidden, true);
    assert.strictEqual(doc.getElementById('createSigningKeyBtn').hidden, true);
    assert.strictEqual(doc.getElementById('showSigningInspectBtn').getAttribute('aria-pressed'), 'true');
    assert.strictEqual(doc.getElementById('showSigningCreateBtn').getAttribute('aria-pressed'), 'false');
  });

  check('an empty inspector form is refused inline', () => {
    hostInbox.length = 0;
    app.submitSigningInspect();
    assert.ok(/keystore file/i.test(errorText('signingInspectPath')), errorText('signingInspectPath'));
    assert.ok(/password/i.test(errorText('signingInspectPassword')));
    assert.strictEqual(doc.getElementById('signingInspectPath').getAttribute('aria-invalid'), 'true');
    assert.strictEqual(hostInbox.filter(message => message.command === 'inspectSigningKey').length, 0);
  });

  await checkAsync('a filled inspector form asks the host to read the key', async () => {
    hostInbox.length = 0;
    setValue('signingInspectPath', '/tmp/demo-app/android/app/upload-keystore.jks');
    setValue('signingInspectPassword', 'storepass1');
    app.submitSigningInspect();
    const request = hostInbox.find(message => message.command === 'inspectSigningKey');
    assert.ok(request, 'inspectSigningKey was not sent');
    assert.strictEqual(request.keyPath, '/tmp/demo-app/android/app/upload-keystore.jks');
    assert.strictEqual(request.storePassword, 'storepass1');
    assert.strictEqual(doc.getElementById('inspectSigningKeyBtn').disabled, true);
  });

  check('the fingerprint list shows alias, algorithm, validity and both fingerprints', () => {
    app.handleSigningKeyInspected({
      keyPath: '/tmp/demo-app/android/app/upload-keystore.jks',
      storeType: 'PKCS12',
      aliases: [{
        alias: 'upload',
        entryType: 'PrivateKeyEntry',
        keyAlgorithm: '2048-bit RSA key',
        validFrom: 'Fri Jan 01 10:00:00 EET 2027',
        validUntil: 'Tue Dec 30 10:00:00 EET 2054',
        sha1: '11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44',
        sha256: 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99'
      }]
    });
    const result = doc.getElementById('signingInspectResult');
    assert.strictEqual(result.hidden, false);
    assert.ok(/PKCS12/.test(doc.getElementById('signingInspectSummary').textContent));
    const text = result.textContent;
    assert.ok(/upload/.test(text) && /2048-bit RSA key/.test(text));
    assert.ok(/2054/.test(text), 'the expiry must be shown');
    assert.ok(/11:22:33/.test(text) && /AA:BB:CC/.test(text));
    const copyButtons = [...result.querySelectorAll('.signing-key-copy')];
    assert.strictEqual(copyButtons.length, 2, 'each fingerprint needs its own copy button');
    for (const button of copyButtons) {
      assert.strictEqual(button.type, 'button');
      assert.ok(/^Copy the SHA-(1|256) fingerprint for upload$/.test(button.getAttribute('aria-label')), button.getAttribute('aria-label'));
    }
    assert.strictEqual(doc.getElementById('inspectSigningKeyBtn').disabled, false);
  });

  await checkAsync('a fingerprint copy button copies that fingerprint', async () => {
    copied.length = 0;
    const buttons = [...doc.querySelectorAll('#signingInspectResult .signing-key-copy')];
    buttons[1].click();
    await sleep(10);
    assert.strictEqual(copied[0], 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99');
  });

  check('a keystore that cannot be read reports the reason on the password field', () => {
    app.handleSigningKeyInspectFailed({ message: 'keytool failed: keytool error: java.io.IOException: keystore password was incorrect' });
    assert.ok(/password was incorrect/.test(errorText('signingInspectPassword')));
    assert.strictEqual(doc.getElementById('signingInspectPassword').getAttribute('aria-invalid'), 'true');
    assert.strictEqual(doc.getElementById('inspectSigningKeyBtn').disabled, false);
  });

  check('the create view comes back with its submit button', () => {
    app.showSigningCreateView();
    assert.strictEqual(doc.getElementById('signingKeyInspectView').hidden, true);
    assert.strictEqual(doc.getElementById('signingKeyFormView').hidden, false);
    assert.strictEqual(doc.getElementById('createSigningKeyBtn').hidden, false);
  });

  check('the copyable Gradle guide carries the existence guard in both flavours', () => {
    const guide = app.buildGradleGuide({ fileName: 'upload-keystore.jks' });
    const guards = (guide.match(/if \(keystorePropertiesFile\.exists\(\)\) \{/g) || []).length;
    assert.ok(guards >= 4, `expected the loader and the signing block to be guarded in both flavours, found ${guards}`);
    assert.ok(/if \(keystorePropertiesFile\.exists\(\)\) \{\s*\n\s+keyAlias keystoreProperties/.test(guide), 'Groovy guard missing');
    assert.ok(/if \(keystorePropertiesFile\.exists\(\)\) \{\s*\n\s+keyAlias = keystoreProperties/.test(guide), 'Kotlin guard missing');
  });

  check('the Kotlin guide imports Properties, uses the plain name, and says where the import goes', () => {
    const guide = app.buildGradleGuide({ fileName: 'upload-keystore.jks' });
    const kotlin = guide.slice(guide.indexOf('Kotlin DSL'));
    assert.strictEqual((kotlin.match(/import java\.util\.Properties/g) || []).length, 1, 'the guide must import Properties once');
    assert.ok(/val keystoreProperties = Properties\(\)/.test(kotlin), 'the guide must use Properties()');
    assert.ok(!/java\.util\.Properties\(\)/.test(kotlin), 'the guide must not teach java.util.Properties()');
    assert.ok(/very top, above plugins/.test(guide), 'the guide must say where the import goes');
  });

  check('the result view names the state of key.properties, .gitignore and Gradle', () => {
    app.handleSigningKeyCreated(created);
    const items = [...doc.querySelectorAll('#signingKeyStatusList .signing-key-status')].map(item => item.textContent);
    assert.strictEqual(items.length, 3);
    assert.ok(/android\/key\.properties/.test(items[0]) && /Created/.test(items[0]), items[0]);
    assert.ok(/\.gitignore/.test(items[1]), items[1]);
    assert.ok(/build\.gradle/.test(items[2]) && /wired/i.test(items[2]), items[2]);
  });

  check('a skipped Gradle step is shown as skipped, with its reason', () => {
    app.handleSigningKeyCreated({
      ...created,
      gradleWiringModified: false,
      gradleWiringStatus: 'skipped',
      gradleWiringReason: 'this Gradle file already reads a key.properties file'
    });
    const items = [...doc.querySelectorAll('#signingKeyStatusList .signing-key-status')];
    assert.ok(items[2].classList.contains('is-warn'));
    assert.ok(/already reads a key\.properties file/.test(items[2].textContent));
  });

  await checkAsync('both password copy buttons exist and copy the shown password', async () => {
    const storeButton = doc.getElementById('copySigningStorePasswordBtn');
    const keyButton = doc.getElementById('copySigningKeyPasswordBtn');
    assert.ok(storeButton && /copy/i.test(storeButton.getAttribute('aria-label')));
    assert.ok(keyButton && /copy/i.test(keyButton.getAttribute('aria-label')));
    const shown = doc.getElementById('signingKeyStorePasswordEcho').textContent;
    assert.ok(shown, 'the recall block must show a password to copy');
    copied.length = 0;
    storeButton.click();
    await sleep(10);
    assert.strictEqual(copied[0], shown);
  });

  check('the Base64 button posts the keystore path to the host', () => {
    hostInbox.length = 0;
    doc.getElementById('copySigningKeyBase64Btn').click();
    const request = hostInbox.find(message => message.command === 'copySigningKeyBase64');
    assert.ok(request, 'copySigningKeyBase64 was not sent');
    assert.strictEqual(request.keyPath, created.keyPath);
  });

  // ---- the two-minute clear ----------------------------------------------
  await checkAsync('the shown passwords clear themselves after the timeout', async () => {
    app.resetSigningKeyResult();
    app.signingPasswordClearMs = 30;
    app.pendingSigningKey = { storePassword: 'storepass1', keyPassword: 'keypass1' };
    app.renderSigningPasswordRecall(app.pendingSigningKey);
    assert.strictEqual(doc.getElementById('signingKeyPasswordRecall').hidden, false);
    assert.strictEqual(doc.getElementById('signingKeyStorePasswordEcho').textContent, 'storepass1');
    await sleep(60);
    assert.strictEqual(doc.getElementById('signingKeyPasswordRecall').hidden, true, 'the recall block must hide itself');
    assert.strictEqual(doc.getElementById('signingKeyStorePasswordEcho').textContent, '');
    assert.strictEqual(app.signingKeyPasswordsPending, false);
  });

  check('the default clear delay is two minutes', () => {
    assert.ok(/signingPasswordClearMs \?\? 120000/.test(moduleSource), 'the default timeout must stay two minutes');
  });

  console.log(`\n✅ Signing key modal UX: ${checks} checks passed`);
})().catch(error => {
  console.error('\n❌ Signing key modal UX failed:', error && error.message ? error.message : error);
  process.exitCode = 1;
});
