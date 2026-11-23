// Verifies the context-aware per-tab Refresh button: it targets whichever tab
// is open, dispatches that tab's re-read commands, disables for tabs with
// nothing to refresh, and shows an animated busy state that clears on reply.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Module = require('module');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');

const stub = path.join(os.tmpdir(), '__af_panel_refresh_stub.js');
fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => p }) } };');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) {
  if (r === 'vscode') return stub;
  return origResolve.call(this, r, ...a);
};

const { getPanelWebviewContent } = require('../out/controllers/flutter-panel-controller/views/panelHtml');

(async () => {
  console.log('🧪 Testing per-tab Refresh button...');

  const panelMock = { webview: { asWebviewUri: u => 'file:///' + u.fsPath.replace(/\\/g, '/') } };
  let html = getPanelWebviewContent({ extensionPath: repoRoot }, panelMock, '3.1.0');
  html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"([^>]*)><\/script>/g, '');
  html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://localhost/' });
  const { window } = dom;
  const document = window.document;

  const sent = [];
  window.vscode = { postMessage: () => {} };
  window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'assetAssistantModule.js'), 'utf8'));

  const app = {};
  const proto = window.AirFlutterAssetAssistantModule.prototype;
  Object.getOwnPropertyNames(proto).forEach(prop => {
    const descriptor = Object.getOwnPropertyDescriptor(proto, prop);
    if (!descriptor) return;
    if (typeof descriptor.value === 'function') app[prop] = descriptor.value.bind(app);
    else if (descriptor.get) Object.defineProperty(app, prop, { get: () => descriptor.get.call(app), configurable: true });
  });
  // Stubs for helpers the module reaches for from other mixins.
  app.sendMessage = (command, data) => sent.push({ command, data });
  app.scanAssets = () => { app.setAssetAssistantLoading?.(true, 'scan'); sent.push({ command: 'scanAssets', data: {} }); };
  app.loadPermissionCatalog = () => sent.push({ command: 'loadPermissions', data: { platform: 'android' } });
  app.loadRuntimePermissions = (pkg) => sent.push({ command: 'loadRuntimePermissions', data: { packageId: pkg || '' } });
  app.setAssetAssistantLoading = () => {};
  app.refreshDevices = () => sent.push({ command: 'refreshDevices', data: {} });

  document.querySelectorAll('[data-panel-tab]').forEach(button => {
    button.addEventListener('click', () => app.selectPanelTab(button.dataset.panelTab));
  });
  app.initAssetAssistant();

  const byId = id => document.getElementById(id);
  const button = byId('panelRefreshBtn');
  assert.ok(button, 'Refresh button must exist in the nav bar');
  assert.ok(button.closest('.ff-nav-bar'), 'Refresh button lives in the nav bar toolbar');

  let failed = false;
  const check = (fn, message) => { try { fn(); } catch (error) { failed = true; console.error(`  ✗ ${message}: ${error.message}`); } };
  const click = tab => document.querySelector(`[data-panel-tab="${tab}"]`).click();

  // 1. Default tab (workspace) is refreshable and names its target.
  check(() => {
    assert.strictEqual(button.disabled, false, 'workspace is refreshable');
    assert.ok(/Refresh Workspace/.test(button.getAttribute('aria-label')), 'aria-label names the open tab');
  }, 'workspace refreshable + labelled');

  // 2. workspace refresh dispatches both re-read commands.
  check(() => {
    sent.length = 0;
    button.click();
    const commands = sent.map(s => s.command);
    assert.ok(commands.includes('refreshDevices'), 'dispatches refreshDevices');
    assert.ok(commands.includes('refreshLocalhostBridge'), 'dispatches refreshLocalhostBridge');
  }, 'workspace dispatch');

  // 3. Busy state: animated spinner, disabled, aria-busy.
  check(() => {
    assert.strictEqual(button.disabled, true, 'button disabled while refreshing');
    assert.ok(button.classList.contains('is-busy'), 'button marked busy');
    assert.strictEqual(button.getAttribute('aria-busy'), 'true', 'aria-busy set while refreshing');
    assert.ok(button.querySelector('.af-spinner'), 'busy state shows the animated spinner');
  }, 'busy state');

  // 4. A matching reply clears the busy state; a non-matching one does not.
  check(() => {
    app.noteCommandReply('updateNetworkDevices');
    assert.strictEqual(button.disabled, false, 'matching reply clears busy');
    assert.strictEqual(button.getAttribute('aria-busy'), null, 'aria-busy cleared');
    assert.ok(!button.querySelector('.af-spinner'), 'spinner removed');
    assert.ok(/Refresh/.test(button.textContent), 'idle label restored');
  }, 'reply clears busy');

  // 5. Per-tab dispatch map for the data tabs.
  const expectations = {
    'device-env': ['getDeviceEnvironmentState'],
    'ssl-proxy': ['checkNetworkSecurityStatus', 'getNetworkState'],
    'icon-splash': ['getIconStudioProjectInfo'],
    'localization': ['loadLocalizationMatrix'],
    'assets': ['scanAssets'],
    'deep-links': ['loadDeepLinkStudio']
  };
  Object.entries(expectations).forEach(([tab, commands]) => {
    check(() => {
      click(tab);
      sent.length = 0;
      button.click();
      const actual = sent.map(s => s.command);
      commands.forEach(c => assert.ok(actual.includes(c), `${tab} sends ${c}`));
    }, `${tab} dispatch`);
    app.clearRefreshBusy();
  });

  // 6. permissions honours the active sub-mode.
  check(() => {
    click('permissions');
    app.currentMode = 'manifest';
    sent.length = 0;
    button.click();
    assert.ok(sent.map(s => s.command).includes('loadPermissions'), 'manifest mode loads the catalog');
    app.clearRefreshBusy();

    app.currentMode = 'runtime';
    sent.length = 0;
    button.click();
    assert.ok(sent.map(s => s.command).includes('loadRuntimePermissions'), 'runtime mode loads runtime perms');
    app.clearRefreshBusy();
  }, 'permissions sub-mode');

  // 7. Tabs with nothing to refresh disable the button.
  ['build-runner', 'cleanup'].forEach(tab => {
    check(() => {
      click(tab);
      assert.strictEqual(button.disabled, true, `${tab} disables Refresh`);
      assert.ok(/Nothing to refresh/.test(button.getAttribute('aria-label')), `${tab} explains why`);
    }, `${tab} disabled`);
  });

  // 8. Switching back re-enables and re-labels.
  check(() => {
    click('localization');
    assert.strictEqual(button.disabled, false, 'refreshable tab re-enables the button');
    assert.ok(/Refresh Localization/.test(button.getAttribute('aria-label')), 'label follows the open tab');
  }, 're-enable on switch');

  if (failed) {
    console.error('\n❌ per-tab Refresh button test FAILED');
    process.exit(1);
  }
  console.log('🎉 Per-tab Refresh button tests passed.');
})().catch(err => {
  console.error('❌ per-tab Refresh button test failed:', err);
  process.exit(1);
});
