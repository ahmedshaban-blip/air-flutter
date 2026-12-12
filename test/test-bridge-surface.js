/**
 * Bridge surface - pins what `media/air-flutter.js` dispatches.
 *
 * Wave 0 splits the bridge: the 346-line `handleMessage` switch moves into
 * per-feature delegates and the bridge keeps the core. The host->webview
 * contract is the command names and the method each one reaches, so this test
 * freezes that map, plus the bridge class's own method list.
 *
 * It loads the real panel document with every module script inlined, so the
 * mixed-in feature methods are present exactly as they are in the webview.
 *
 * If a check fails, render the map at the previous commit and diff:
 *   git stash && npm run compile && node test/test-bridge-surface.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { JSDOM } = require('jsdom');

const repoRoot = process.cwd();
const outDir = path.join(repoRoot, 'out');

// The bridge class's own methods (feature modules add their own on top).
const BRIDGE_METHODS = [
  'addStatusMessage', 'armDestructiveAction', 'armDisconnect', 'bindDeviceActions',
  'clearStatusMessages', 'disarmDisconnect', 'escapeHtml', 'executeFlutterCommand',
  'handleMessage', 'initializeEventListeners', 'initializeToasts', 'isDisconnectArmed',
  'operationLabel', 'refreshDevices', 'resetOperationControl', 'sendMessage',
  'setOperationLoading', 'setPanelInitialLoading',
  'showToast', 'showTroubleshootingGuide', 'stopMirroring', 'updateDevicesList',
  'updateMirroringState', 'updateNetworkDevicesList', 'updateUsbDevicesList'
].sort();

// command -> the instance method(s) `handleMessage` must reach.
const EXPECTED_DISPATCH = {
  "addStatusMessage": ["addStatusMessage"],
  "agentScaffoldGenerated": ["showToast"],
  "agentScaffoldProjectPath": [],
  "apkSizeState": ["handleApkSizeState"],
  "appIdentityApplied": ["renderApplied"],
  "appIdentityDetected": ["renderSnapshot"],
  "appIdentityEditsError": ["renderEditsError"],
  "appIdentityPlanned": ["renderPlan"],
  "appStateCancelled": ["setAppStateStatus", "resetWipeButtons"],
  "appStatePackageSelected": ["renderAppStatePackage", "setAppStateStatus"],
  "appStateStatus": ["handleAppStateStatus"],
  "assetAssistantError": ["setAssetAssistantLoading", "showToast"],
  "assetAssistantLoading": ["setAssetAssistantLoading"],
  "assetAssistantReport": ["renderAssetAssistantReport"],
  "assetAssistantUnavailable": ["setAssetAssistantLoading"],
  "assetConstantsGenerated": ["renderAssetAssistantReport", "showToast"],
  "buildRunnerLog": ["handleBuildRunnerLog"],
  "buildRunnerStatus": ["handleBuildRunnerStatus"],
  "codeCleanupError": ["setCodeCleanupLoading", "showToast"],
  "codeCleanupLoading": ["setCodeCleanupLoading"],
  "codeCleanupReport": ["renderCodeCleanupReport"],
  "compatDoctorLoading": ["setCompatDoctorLoading"],
  "compatDoctorReport": ["renderCompatReport"],
  "compatProjectSelected": [],
  "debugOverlaysState": ["handleDebugOverlaysState"],
  "deepLinkDispatchError": ["handleDeepLinkDispatchError"],
  "deepLinkDispatchResult": ["handleDeepLinkDispatchResult"],
  "deepLinkPresetsUpdated": ["renderDeepLinkPresets"],
  "deepLinkStudioState": ["renderDeepLinkStudio"],
  "deviceEnvironmentState": ["handleDeviceEnvironmentState"],
  "flavorsDetected": ["renderFlavors"],
  "iconAssetValidated": ["handleIconAssetValidated"],
  "iconSplashDeleteCancelled": ["handleIconSplashDeleteCancelled"],
  "iconSplashDeleted": ["handleIconSplashDeleted"],
  "iconStudioApplied": ["handleIconStudioApplied"],
  "iconStudioApplyCancelled": ["handleIconStudioApplyCancelled"],
  "iconStudioProjectInfo": ["handleIconStudioProjectInfo"],
  "iconStudioRestoreResult": ["handleIconStudioRestoreResult"],
  "localToolchainDetected": ["applyLocalToolchain"],
  "localhostBridgeState": ["renderLocalhostBridgeState"],
  "localizationAiPrompt": ["handleLocalizationAiPrompt"],
  "localizationMatrix": ["handleLocalizationMatrix"],
  "mcpCompanionDone": ["onCompanionDone"],
  "mcpCompanionStatus": ["onCompanionStatus"],
  "mcpHubData": ["setData"],
  "mcpPrereqResult": ["showPrerequisiteResult"],
  "mcpShowCompanionGuide": ["openCompanionGuide"],
  "mcpWriteDone": ["onWriteDone"],
  "mirroringState": ["updateMirroringState"],
  "mockGpsState": ["handleMockGpsState"],
  "networkState": ["renderNetworkState"],
  "openAgentScaffoldModal": ["openAgentScaffoldModal"],
  "openApkSizeModal": ["openApkSizeModal"],
  "openAppIdentityModal": ["openAppIdentityModal"],
  "openCompatDoctorModal": ["openCompatDoctorModal"],
  "openDebugOverlaysModal": ["openDebugOverlaysModal"],
  "openFlavorsModal": ["openFlavorsModal"],
  "openMcpHubModal": ["openMcpHub"],
  "openMockGpsModal": ["openMockGpsModal"],
  "openProxyModal": ["openProxyModal"],
  "openPubHealthModal": ["openPubHealthModal"],
  "openSigningKeyModal": ["openSigningKeyModal"],
  "openStorageInspectorModal": ["openStorageInspectorModal"],
  "openWorkflowModal": ["openWorkflowModal"],
  "operationLoading": ["setOperationLoading"],
  "permissionCatalogError": ["setPermissionLoading", "showToast"],
  "permissionCatalogLoaded": ["renderPermissionCatalog"],
  "permissionCatalogUnavailable": ["setPermissionLoading"],
  "permissionsAdded": ["handlePermissionsAdded"],
  "permissionsRemoved": ["handlePermissionsRemoved"],
  "permissionsUnchanged": ["handlePermissionsUnchanged"],
  "pubHealthProjectPath": ["handlePubHealthProjectPath"],
  "pubHealthState": ["handlePubHealthState"],
  "recordingState": ["updateRecordingState"],
  "runtimePermissionsState": ["renderRuntimePermissionsState"],
  "selectTab": ["selectPanelTab"],
  "showToast": ["showToast"],
  "signingKeyCreated": ["handleSigningKeyCreated"],
  "signingKeyFailed": ["handleSigningKeyFailed"],
  "signingKeyProjectPath": [],
  "splashStudioApplied": ["handleSplashStudioApplied"],
  "splashStudioApplyCancelled": ["handleSplashStudioApplyCancelled"],
  "sslDoctorStatus": ["handleSslDoctorStatus"],
  "storageInspectorQueryLoaded": ["handleStorageQueryLoaded"],
  "storageInspectorSharedPrefsLoaded": ["handleStorageSharedPrefsLoaded"],
  "storageInspectorState": ["handleStorageInspectorState"],
  "storageInspectorTablesLoaded": ["handleStorageTablesLoaded"],
  "updateDevices": ["updateDevicesList"],
  "updateNetworkDevices": ["updateNetworkDevicesList"],
  "updateUsbDevices": ["updateUsbDevicesList"],
  "workflowGenerated": ["showToast"],
  "workflowProjectPath": ["requestWorkflowImport"],
  "workflowSettingsImported": ["applyWorkflowImport"],
};

// `vscode` is only imported by the panel builder; the harness stubs what it uses.
const Module = require('module');
const stub = path.join(os.tmpdir(), '__bridge_surface_vscode_stub.js');
fs.writeFileSync(stub, 'module.exports = { Uri: { file: (p) => ({ fsPath: p, toString: () => "x" }) }, workspace: { getConfiguration: () => ({ get: (k, d) => d }) } };');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stub;
  return origResolve.call(this, request, ...rest);
};

const { getPanelWebviewContent } = require(path.join(outDir, 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.js'));
const panel = { webview: { cspSource: 'x', asWebviewUri: uri => ({ toString: () => 'file:///' + uri.fsPath.replace(/\\/g, '/') }), postMessage: () => {} } };

let html = getPanelWebviewContent({ extensionPath: repoRoot }, panel, '3.6.2');
html = html.replace(/<script\s+src="file:\/\/\/([^"]+)"[^>]*><\/script>/g, (match, filePath) => {
  const abs = decodeURIComponent(filePath);
  if (!fs.existsSync(abs)) return '';
  return `<script>${fs.readFileSync(abs, 'utf8').replace(/<\/script>/g, '<\\/script>')}</script>`;
});
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');
html = html.replace('<script>', '<script>window.acquireVsCodeApi = function () { return { postMessage: function () {}, getState: function () { return {}; }, setState: function () {} }; };</script><script>');

const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://localhost/' });
const app = dom.window.airFlutterApp;
assert.ok(app, 'the bridge instance must exist on window.airFlutterApp');

// 1. The bridge core's own methods. Feature modules mix into the same prototype,
//    so this is a presence check, not an exact list.
const prototypeNames = new Set(Object.getOwnPropertyNames(Object.getPrototypeOf(app)));
for (const method of BRIDGE_METHODS) {
  assert.ok(prototypeNames.has(method), `the bridge lost its "${method}" method`);
}

// 2. The dispatch map.
// handleMessage delegates the switch to dispatchHostMessage, so neither may be stubbed.
const keep = new Set(['handleMessage', 'dispatchHostMessage', 'initializeEventListeners', 'initializeToasts']);
const everyMethod = new Set();
for (let proto = app; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
  Object.getOwnPropertyNames(proto).forEach(name => { if (typeof app[name] === 'function') everyMethod.add(name); });
}

const actual = {};
for (const command of Object.keys(EXPECTED_DISPATCH)) {
  const fired = [];
  const saved = {};
  for (const name of everyMethod) {
    if (keep.has(name)) continue;
    saved[name] = app[name];
    app[name] = function () { fired.push(name); };
  }
  try { app.handleMessage({ command }); } catch (error) { fired.push('THREW'); }
  for (const name of Object.keys(saved)) app[name] = saved[name];
  actual[command] = [...new Set(fired)];
}

for (const command of Object.keys(EXPECTED_DISPATCH)) {
  assert.deepStrictEqual(
    actual[command],
    EXPECTED_DISPATCH[command],
    `command "${command}" no longer reaches the same handler(s)`
  );
}
console.log(`✅ bridge surface pinned: ${BRIDGE_METHODS.length} core methods present, ${Object.keys(EXPECTED_DISPATCH).length} dispatched commands`);
