/**
 * Signing key modal — DOM test.
 *
 * The generator now writes android/key.properties, but the passwords only exist
 * in the form and in that file: the panel used to clear the inputs the moment
 * the result view opened, so a user who had not saved them lost them for good.
 * This drives the real module in a DOM: the passwords must stay visible until
 * the user says they are saved, and closing must not quietly discard them.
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

const html = `<!DOCTYPE html><html><body>
  <div id="toast" class="toast"></div>
  ${modalMatch[1]}
</body></html>`;

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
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

window.eval(fs.readFileSync(path.join(mediaDir, 'modules', 'signingKeyModule.js'), 'utf8'));
window.eval(`
  window.vscode = acquireVsCodeApi();
  window.__toasts = [];
  window.AirFlutterWebview = class AirFlutterWebview {
    showToast(message, type) { window.__toasts.push({ message, type }); }
    sendMessage(command, data) {
      window.vscode.postMessage(Object.assign({ command }, data || {}));
    }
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
const value = id => doc.getElementById(id).value;
const setValue = (id, text) => { doc.getElementById(id).value = text; };
const visible = id => !doc.getElementById(id).hidden;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks++;
  console.log(`  ok ${label}`);
};

console.log('Signing key modal DOM test\n');

// ---- Fill the form and submit ---------------------------------------------
app.openSigningKeyModal('/tmp/demo-app');
setValue('signingKeyProjectPath', '/tmp/demo-app');
setValue('signingKeyFileName', 'upload-keystore.jks');
setValue('signingKeyAlias', 'upload');
setValue('signingKeyFullName', 'Ahmed Shaban');
setValue('signingStorePassword', 'storepass1');
setValue('signingStorePasswordConfirm', 'storepass1');
doc.getElementById('createSigningKeyBtn').click();

check('submitting posts the full key request to the extension', () => {
  const posted = hostInbox.find(message => message.command === 'createSigningKey');
  assert.ok(posted, 'createSigningKey was not posted');
  assert.strictEqual(posted.alias, 'upload');
  assert.strictEqual(posted.storePassword, 'storepass1');
  assert.strictEqual(posted.keyPassword, 'storepass1');
});

// ---- The extension answers with the created key ---------------------------
app.handleSigningKeyCreated({
  keyPath: '/tmp/demo-app/android/app/upload-keystore.jks',
  relativeKeyPath: 'android/app/upload-keystore.jks',
  fileName: 'upload-keystore.jks',
  alias: 'upload',
  keyPropertiesPath: '/tmp/demo-app/android/key.properties',
  keyPropertiesRelativePath: 'android/key.properties',
  keyPropertiesWritten: true,
  keyPropertiesExisted: false,
  gitignorePath: '/tmp/demo-app/.gitignore',
  gitignoreUpdated: true,
  warnings: []
});

check('the result view replaces the form', () => {
  assert.strictEqual(visible('signingKeyFormView'), false);
  assert.strictEqual(visible('signingKeyResultView'), true);
});

check('both passwords stay in the form and are shown in the result', () => {
  assert.strictEqual(value('signingStorePassword'), 'storepass1');
  assert.strictEqual(value('signingAliasPassword'), '');
  assert.strictEqual(visible('signingKeyPasswordRecall'), true);
  assert.strictEqual(doc.getElementById('signingKeyStorePasswordEcho').textContent, 'storepass1');
  assert.strictEqual(doc.getElementById('signingKeyAliasPasswordEcho').textContent, 'storepass1');
});

check('the summary says what was written for the user', () => {
  const summary = doc.getElementById('signingKeySetupSummary').textContent;
  assert.ok(/key\.properties written/.test(summary), summary);
  assert.ok(/\.gitignore updated/.test(summary), summary);
});

check('the steps say key.properties was written, not left to the user', () => {
  const steps = doc.getElementById('signingKeyResultSteps').textContent;
  assert.ok(/Written next to the keystore/.test(steps), steps);
  assert.ok(/PowerShell/.test(steps) && /macOS/.test(steps), steps);
});

// ---- Closing while the passwords are unsaved ------------------------------
window.__toasts.length = 0;
doc.getElementById('closeSigningKeyModalBtn').click();

check('closing is refused while the passwords are unsaved', () => {
  assert.strictEqual(visible('signingKeyModal'), true);
  assert.strictEqual(value('signingStorePassword'), 'storepass1');
  assert.ok(window.__toasts.some(toast => /Save both passwords/.test(toast.message)));
});

window.__toasts.length = 0;
doc.getElementById('cancelSigningKeyBtn').click();

check('cancel is refused too', () => {
  assert.strictEqual(visible('signingKeyModal'), true);
  assert.ok(window.__toasts.some(toast => /Save both passwords/.test(toast.message)));
});

// ---- Nothing copyable carries the passwords ------------------------------
doc.getElementById('copySigningGuideBtn').click();

setTimeout(() => {
  check('the copied guide never carries the passwords', () => {
    const guide = copied.find(entry => entry.startsWith('ANDROID SIGNING KEY'));
    assert.ok(guide, 'the guide was not copied');
    assert.ok(!guide.includes('storepass1'), guide);
    assert.ok(guide.includes('storeFile=upload-keystore.jks'));
  });

  check('the steps shown on screen never carry the passwords either', () => {
    const steps = doc.getElementById('signingKeyResultSteps').textContent;
    assert.ok(!steps.includes('storepass1'), steps);
  });

  check('no copy control ships for the real properties body', () => {
    assert.strictEqual(doc.getElementById('copySigningKeyPropertiesBtn'), null);
  });

  // ---- Confirm the passwords are saved -----------------------------------
  doc.getElementById('clearSigningPasswordsBtn').click();

  check('confirming clears the passwords and hides the recall block', () => {
    assert.strictEqual(value('signingStorePassword'), '');
    assert.strictEqual(visible('signingKeyPasswordRecall'), false);
  });

  doc.getElementById('closeSigningKeyModalBtn').click();

  check('closing works once the user has confirmed', () => {
    assert.strictEqual(visible('signingKeyModal'), false);
  });

  // ---- A second key, where key.properties already existed -----------------
  app.openSigningKeyModal('/tmp/demo-app');
  setValue('signingKeyProjectPath', '/tmp/demo-app');
  setValue('signingKeyFileName', 'other.jks');
  setValue('signingKeyAlias', 'other');
  setValue('signingKeyFullName', 'Ahmed Shaban');
  setValue('signingStorePassword', 'storepass2');
  setValue('signingStorePasswordConfirm', 'storepass2');
  doc.getElementById('createSigningKeyBtn').click();

  app.handleSigningKeyCreated({
    keyPath: '/tmp/demo-app/android/app/other.jks',
    relativeKeyPath: 'android/app/other.jks',
    fileName: 'other.jks',
    alias: 'other',
    keyPropertiesPath: '/tmp/demo-app/android/key.properties',
    keyPropertiesWritten: false,
    keyPropertiesExisted: true,
    gitignoreUpdated: false,
    warnings: ['android/key.properties already existed, so it was left untouched.']
  });

  check('an untouched key.properties is reported, not hidden', () => {
    const summary = doc.getElementById('signingKeySetupSummary').textContent;
    assert.ok(/already existed/.test(summary), summary);
    assert.ok(/left untouched/.test(summary), summary);
    const steps = doc.getElementById('signingKeyResultSteps').textContent;
    assert.ok(/left untouched/.test(steps), steps);
  });

  // Leave the modal clean: the recall block arms its own auto-clear timer.
  app.resetSigningKeyResult();

  console.log(`\n${checks} checks passed.`);
}, 0);
