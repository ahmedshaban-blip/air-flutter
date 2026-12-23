/**
 * App Identity modal — webview wiring under a real load order.
 *
 * Compiles the panel HTML, inlines the module scripts, runs them under JSDOM,
 * and asserts the contract the extension host depends on: bridge method,
 * element ids, module mixin, platform chips, and the live plan renderer.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { JSDOM } = require('jsdom');
const STUB_SCRIPT = '<script>window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (window.__post) window.__post(m); }, getState: function(){return {};}, setState: function(){} }; };</script>';

const repoRoot = process.cwd();
const outDir = path.join(repoRoot, 'out');

const Module = require('module');
const stub = path.join(os.tmpdir(), '__app_identity_vscode_stub.js');
fs.writeFileSync(stub, `module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => 'x' }) }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };`);
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, ...a) { if (r === 'vscode') return stub; return orig.call(this, r, ...a); };

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const panel = { webview: { cspSource: 'x', asWebviewUri: (u) => ({ toString: () => 'file:///' + u.fsPath.replace(/\\/g, '/') }), postMessage: () => {} } };
let html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.5.0');

html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"[^>]*><\/script>/g, (m, fp) => {
  const abs = decodeURIComponent(fp);
  if (!fs.existsSync(abs)) return '';
  return `<script>${fs.readFileSync(abs, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');

let posted = [];
const postedFn = (m) => posted.push(m);
// acquireVsCodeApi must exist before the inline script runs (as in VS Code).
// The panel's inline scripts are nonced now, so the stub goes in before the
// first script of the document rather than into a literal '<script>' string.
html = html.replace('<head>', '<head>' + STUB_SCRIPT);
html = html.replace('</head>', '<script>window.__postLog = [];</script></head>');

const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
const w = dom.window;
w.__post = postedFn;
w.__errors = [];
w.addEventListener('error', (event) => { w.__errors.push(event.message); event.preventDefault(); });

let pass = 0, fail = 0;
function ok(label, cond, detail) {
  if (cond) { pass += 1; console.log('  ✅ ' + label); }
  else { fail += 1; console.error('  ❌ ' + label + (detail ? ' — ' + detail : '')); }
}

setTimeout(() => {
  console.log('🧪 App Identity modal wiring\n');

  const d = w.document;
  ok('bridge exposes openAppIdentityModal', w.airFlutter && typeof w.airFlutter.openAppIdentityModal === 'function');
  ok('real instance has the module mixed in', w.airFlutterApp && typeof w.airFlutterApp.openAppIdentityModal === 'function');
  ok('init method exists on the instance', typeof w.airFlutterApp.initAppIdentityModal === 'function');

  ok('modal element exists', Boolean(d.getElementById('appIdentityModal')));
  ['appIdentityProjectPathInput', 'browseAppIdentityProjectBtn', 'appIdentityAppIdInput', 'appIdentityNameInput',
    'appIdentityPlatformList', 'appIdentityPlanList', 'appIdentityPlanCount', 'appIdentityPlanSummary',
    'appIdentityRenameSource', 'applyAppIdentityBtn', 'cancelAppIdentityModalBtn', 'closeAppIdentityModalBtn',
    'appIdentityRibbonId', 'appIdentityRibbonName', 'appIdentityValidation'].forEach(id => {
    ok(`id present: ${id}`, Boolean(d.getElementById(id)));
  });

  ok('modal starts hidden', d.getElementById('appIdentityModal').hidden === true);

  // Bridge call opens the modal (delegates to the real instance).
  w.airFlutter.openAppIdentityModal();
  ok('bridge opens the modal', d.getElementById('appIdentityModal').hidden === false);
  const detect = posted.find(m => m.command === 'detectAppIdentity');
  ok('opening requests a snapshot from the host', Boolean(detect));

  // Snapshot render → platform chips.
  posted = [];
  w.airFlutterApp.renderSnapshot({
    projectPath: 'C:/proj',
    appIds: ['com.example.a'],
    displayNames: ['My App'],
    platforms: [
      { platform: 'android', available: true, files: [], currentAppId: 'com.example.a', currentDisplayName: 'My App' },
      { platform: 'ios', available: true, files: [], currentAppId: 'com.example.a', currentDisplayName: 'My App' },
      { platform: 'web', available: false, files: [], notes: 'no id' }
    ]
  });
  ok('renders one chip per platform', d.querySelectorAll('.app-identity-chip').length === 3);
  ok('ribbon shows the current app id', d.getElementById('appIdentityRibbonId').textContent.includes('com.example.a'));
  ok('unavailable platform chip is disabled', d.querySelector('.app-identity-chip[data-platform="web"]').disabled === true);
  ok('available chips are selected by default', d.querySelector('.app-identity-chip[data-platform="android"]').classList.contains('is-selected'));

  // Typing a value triggers a plan request.
  posted = [];
  const idInput = d.getElementById('appIdentityAppIdInput');
  idInput.value = 'dev.new.id';
  idInput.dispatchEvent(new w.Event('input', { bubbles: true }));
  const planMsg = posted.find(m => m.command === 'planAppIdentity');
  ok('typing posts planAppIdentity', Boolean(planMsg));
  ok('plan carries the new id', planMsg && planMsg.appId === 'dev.new.id');
  ok('plan carries the selected platforms', planMsg && planMsg.platforms.includes('android'));

  // Invalid id disables Apply and shows a hint.
  idInput.value = 'bad id!';
  idInput.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('invalid id disables Apply', d.getElementById('applyAppIdentityBtn').disabled === true);
  ok('invalid id shows a hint', d.getElementById('appIdentityValidation').hidden === false);

  // Platform-aware: an underscore id is fine for Android alone but not with iOS.
  // iOS is selected by default, so deselect it first.
  const iosChip = d.querySelector('.app-identity-chip[data-platform="ios"]');
  if (iosChip.classList.contains('is-selected')) iosChip.click();
  idInput.value = 'com.example.my_app';
  idInput.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok('underscore id allowed for Android only', d.getElementById('applyAppIdentityBtn').disabled === false);
  // Select iOS too, then re-check.
  iosChip.click();
  ok('underscore id rejected once iOS is selected', d.getElementById('applyAppIdentityBtn').disabled === true);
  ok('hint explains the Apple rule', d.getElementById('appIdentityValidation').textContent.includes('iOS'));

  // Plan renderer shows before → after rows.
  w.airFlutterApp.renderPlan([
    { platform: 'android', relativePath: 'android/app/build.gradle', kind: 'appId', before: 'com.example.a', after: 'dev.new.id', noop: false },
    { platform: 'ios', relativePath: 'ios/Runner.xcodeproj/project.pbxproj', kind: 'appId', before: 'com.example.a', after: 'dev.new.id', noop: false },
    { platform: 'web', relativePath: 'web/manifest.json', kind: 'displayName', before: 'My App', after: 'My App', noop: true }
  ]);
  ok('renders only changed edits', d.querySelectorAll('.app-identity-edit').length === 2);
  ok('plan count reflects changes', d.getElementById('appIdentityPlanCount').textContent === '2');
  ok('plan summary reports platforms', d.getElementById('appIdentityPlanSummary').textContent.includes('platform'));

  // Apply posts the request.
  idInput.value = 'dev.new.id';
  idInput.dispatchEvent(new w.Event('input', { bubbles: true }));
  posted = [];
  d.getElementById('applyAppIdentityBtn').click();
  const applyMsg = posted.find(m => m.command === 'applyAppIdentity');
  ok('Apply posts applyAppIdentity', Boolean(applyMsg));
  ok('Apply carries renameAndroidSource', applyMsg && applyMsg.renameAndroidSource === true);

  const realErrors = w.__errors.filter(e => !/Not implemented|Could not parse CSS/.test(e));
  ok('no runtime errors during interaction', realErrors.length === 0, realErrors.join(' | '));

  console.log(`\n${fail === 0 ? '✅' : '❌'} App Identity modal: ${pass} passed, ${fail} failed`);
  process.exitCode = fail === 0 ? 0 : 1;
}, 600);
