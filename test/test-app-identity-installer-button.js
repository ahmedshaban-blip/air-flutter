/**
 * The "Build Windows installer" button exists only while Windows is selected.
 *
 * Not disabled, not hidden behind a tooltip: when Windows is not part of the
 * selection the button is not in the document at all, and toggling the platform
 * brings it back without reopening the panel.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`  PASS  ${name}`);
};

const repoRoot = path.join(__dirname, '..');
const { getAppIdentityModalHtml } = require('../out/controllers/flutter-panel-controller/views/modals/appIdentityModalHtml');

const snapshot = (windowsAvailable = true) => ({
  projectPath: '/tmp/app',
  appIds: ['com.example.app'],
  displayNames: ['Truck World'],
  platforms: [
    { platform: 'android', available: true, files: [], currentAppId: 'com.example.app', currentDisplayName: 'Truck World' },
    { platform: 'windows', available: windowsAvailable, files: [], currentDisplayName: 'Truck World' },
    { platform: 'web', available: true, files: [] }
  ]
});

function makeDom() {
  const dom = new JSDOM(
    `<!doctype html><html><body>${getAppIdentityModalHtml()}</body></html>`,
    { runScripts: 'outside-only' }
  );
  const { window } = dom;
  window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'appIdentityModule.js'), 'utf8'));
  const module = new window.AirFlutterAppIdentityModule();
  module.sendMessage = () => undefined;
  module.escapeHtml = text => String(text || '');
  window.document.getElementById('appIdentityModal').hidden = false;
  module.initAppIdentityModal();
  return { window, module };
}

const installerButton = window => window.document.getElementById('buildWindowsInstallerBtn');

check('Windows selected: the installer button is present', () => {
  const { window, module } = makeDom();
  module.renderSnapshot(snapshot(true));
  assert.ok(installerButton(window), 'the button must exist while Windows is selected');
  assert.strictEqual(installerButton(window).disabled, false, 'and it must be clickable');
});

check('Windows unselected by the user: the button is gone from the document', () => {
  const { window, module } = makeDom();
  module.renderSnapshot(snapshot(true));
  const chip = window.document.querySelector('.app-identity-chip[data-platform="windows"]');
  assert.ok(chip, 'the Windows chip must be rendered');
  chip.click();
  assert.strictEqual(installerButton(window), null, 'the button must not exist after unselecting Windows');
  assert.strictEqual(window.document.getElementById('appIdentityInstaller'), null, 'nor the block around it');
});

check('selecting Windows again brings the button back, with no reopen', () => {
  const { window, module } = makeDom();
  module.renderSnapshot(snapshot(true));
  const chip = window.document.querySelector('.app-identity-chip[data-platform="windows"]');
  chip.click();
  assert.strictEqual(installerButton(window), null);
  chip.click();
  assert.ok(installerButton(window), 'the button must come back when Windows is selected again');
});

check('a project without a Windows platform never offers the button', () => {
  const { window, module } = makeDom();
  module.renderSnapshot(snapshot(false));
  assert.strictEqual(installerButton(window), null, 'no Windows platform, no button');
});

console.log(`\n✅ ${checks}/${checks} installer button visibility checks passed.`);
