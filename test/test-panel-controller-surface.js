/**
 * Panel controller surface - pins the controller's members and its dispatch commands.
 *
 * Wave 2 splits src/controllers/flutter-panel-controller/FlutterPanelController.ts (2361
 * lines). The split may move a method into another file, but no member and no
 * `case '<command>'` label may disappear: the webview sends these command strings and the
 * panel handlers answer them.
 *
 * The test reads the sources rather than the compiled output, so it keeps passing as the
 * file is divided, and only fails when a name is actually lost.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = process.cwd();
const controllerDir = path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller');

const EXPECTED_MEMBERS = [
  'notifyOfflineState', 'isRecording', 'getRecordingDuration', 'onInit',
  'getLocalResourceRoots', 'openFlutterPanel', 'pushAppStatePackage', 'getWebviewContent',
  'handleConnectDevice', 'handleFlutterCommand', 'shouldTrackOperation', 'postOperationLoading',
  'handleDisconnectDevice', 'refreshConnectedDevices', 'getDiscoverableNetworkDevices', 'handleConnectUSBDevice',
  'handleConnectNetworkDevice', 'handleMirrorDevice', 'selectDeviceToMirror', 'setScrcpyPath',
  'notifyMirroringState', 'publishMirroringState', 'stopMirroring', 'wakeDeviceScreen',
  'toggleMirroredDisplay', 'turnDisplayOffForSession', 'installApkToDevice', 'sendTextToDevice',
  'getInitialProjectPath', 'findNestedFlutterProject', 'openWorkflowModal', 'selectWorkflowProject',
  'importWorkflowSettings', 'detectLocalToolchain', 'handleGenerateWorkflow', 'openSigningKeyModal',
  'selectSigningKeyProject', 'createSigningKey', 'openAgentScaffoldModal', 'selectAgentScaffoldProject',
  'handleGenerateAgentScaffold', 'openStorageInspectorModal', 'openDebugOverlaysModal', 'openMockGpsModal',
  'openApkSizeModal', 'openPubHealthModal', 'openMcpHubModal', 'openCompatDoctorModal',
  'selectCompatProject', 'handleRunCompatDoctorScan', 'handleApplyCompatUpgrades', 'handleApplyCustomStack',
  'openFlavorsModal', 'selectFlavorsProject', 'handleDetectFlavors', 'handleSetupFlavors',
  'handleRunFlavor', 'handleBuildFlavorApk', 'handleBuildAllFlavors', 'openAppIdentityModal',
  'selectAppIdentityProject', 'handleDetectAppIdentity', 'handlePlanAppIdentity', 'handleApplyAppIdentity',
  'openProxyModal', 'handleGetNetworkState', 'handleSetProxy', 'handleClearProxy',
  'handleSetPrivateDns', 'handleClearPrivateDns', 'handleWipe', 'openAppStateQuickPick',
  'pickAppPackage', 'getActiveDeviceSerial', 'getBridgeDevices', 'pushLocalhostBridgeState',
  'refreshLocalhostBridge', 'applyLocalhostBridge', 'removeLocalhostBridge', 'removeAllLocalhostBridges',
  'requireBridgeDevice', 'reportLocalhostBridgeError', 'notifyRecordingState', 'toggleScreenRecording',
  'toPanelDevice', 'postStatus', 'connectWirelessDevice', 'showConnectedDevices',
  'runFlutterApp', 'runFlutterAppDirect', 'cleanProject', 'cleanProjectDirect',
  'flutterDoctor', 'flutterDoctorDirect', 'getPackages', 'getPackagesDirect',
  'upgradePackages', 'upgradePackagesDirect', 'buildAPK', 'buildAPKDirect',
  'buildAAB', 'buildAABDirect', 'showSuccessMessage', 'showErrorMessage',
  'showTroubleshootingGuide', 'getTroubleshootingContent', 'isFlutterProject',
];

const EXPECTED_COMMANDS = [
  'addAndroidPermissions', 'addAssetsToPubspec', 'addPermissions', 'analyzeApkSize',
  'applyAppIdentity', 'applyCompatUpgrades', 'applyCustomStack', 'applyIconStudio',
  'applyLocalhostBridge', 'applyNetworkSecurityConfig', 'applySplashStudio', 'backToPanel',
  'buildAAB', 'buildAPK', 'buildAllFlavors', 'buildFlavorApk',
  'checkNetworkSecurityStatus', 'checkPubHealth', 'cleanProject', 'clearAllAppData',
  'clearAppCache', 'clearBuildRunnerCache', 'clearPrivateDns', 'clearProxy',
  'configureLauncherIconsYaml', 'configureNativeSplashYaml', 'connectDevice', 'connectNetworkDevice',
  'connectUsbDevice', 'createSigningKey', 'deleteAllUnusedDartFiles', 'deleteAssetsBatch',
  'deleteDeepLinkPreset', 'deleteIconSplashAsset', 'deleteUnusedAsset', 'deleteUnusedDartFile',
  'detectAppIdentity', 'detectFlavors', 'detectLocalToolchain', 'disconnectDevice',
  'dispatchDeepLink', 'dispatchPushNotification', 'factoryResetApp', 'generateAgentScaffold',
  'generateAiTranslatePrompt', 'generateAssetConstants', 'generateDevHttpOverridesFile', 'generateFlutterOverrides',
  'generateWorkflow', 'getDebugOverlaysState', 'getDeviceEnvironmentState', 'getIconStudioProjectInfo',
  'getNetworkState', 'getPackages', 'getWorkflowInitialPath', 'grantAllRuntimePermissions',
  'grantRuntimePermission', 'importAssets', 'importWorkflowSettings', 'initLocalizationWorkspace',
  'installApk', 'loadAndroidPermissions', 'loadDeepLinkStudio', 'loadLocalizationMatrix',
  'loadPermissions', 'loadRuntimePermissions', 'mcpCheckPrerequisites', 'mcpCompanionGuideFile',
  'mcpCompanionInstall', 'mcpCompanionStatus', 'mcpRequestData', 'mcpWrite',
  'mirrorDevice', 'openAgentScaffoldModal', 'openApkSizeModal', 'openAppIdentityModal',
  'openAssetInEditor', 'openBuildRunnerTerminal', 'openCodeCleanupTarget', 'openCompatDoctorModal',
  'openDebugOverlaysModal', 'openFlavorsModal', 'openMcpHubModal', 'openMockGpsModal',
  'openProxyModal', 'openPubHealthModal', 'openPubspecAtLine', 'openSigningKeyModal',
  'openStorageInspectorModal', 'openWorkflowModal', 'panelReady', 'pickAndAnalyzeApk',
  'pickAppPackage', 'planAppIdentity', 'pubHealthSelectProject', 'refreshDevices',
  'refreshLocalhostBridge', 'removeAllCommentedCode', 'removeAllLocalhostBridges', 'removeCommentedCodeBlock',
  'removeLocalhostBridge', 'removePermission', 'resetAppDatabases', 'resetDebugOverlays',
  'resetDeviceBattery', 'resetMockGps', 'resetNetworkSimulation', 'restoreLatestIcons',
  'revokeAllRuntimePermissions', 'revokeRuntimePermission', 'runApp', 'runCodeCleanupScan',
  'runCompatDoctorScan', 'runFlavor', 'runFlutterCommand', 'runFlutterDoctor',
  'runGenL10n', 'runLauncherIconsCli', 'runNativeSplashCli', 'runPubUpgrade',
  'saveDeepLinkPreset', 'saveLocalizationEntry', 'saveNativeAppIcons', 'saveOptimizedAsset',
  'scanAndSyncAssets', 'scanAssets', 'selectAgentScaffoldProject', 'selectAppIdentityProject',
  'selectCompatProject', 'selectFlavorsProject', 'selectSigningKeyProject', 'selectTab',
  'selectWorkflowProject', 'sendText', 'setDeviceBatteryLevel', 'setDeviceDarkMode',
  'setDeviceDensity', 'setDeviceFontScale', 'setDeviceLocale', 'setDeviceRotation',
  'setMockGpsLocation', 'setNetworkThrottle', 'setPrivateDns', 'setProxy',
  'setScrcpyPath', 'setupFlavors', 'showCompatDoctorOutput', 'showTroubleshootingGuide',
  'simulateNetworkError', 'startBuildRunner', 'stopBuildRunner', 'stopMirroring',
  'storageInspectorDeletePref', 'storageInspectorListFiles', 'storageInspectorListTables', 'storageInspectorQueryTable',
  'storageInspectorReadPrefs', 'storageInspectorSavePref', 'testConnection', 'toggleDebugOverlay',
  'toggleMirrorDisplay', 'toggleOfflineMode', 'toggleScreenRecording', 'uncommentCodeBlock',
  'updatePubPackages', 'upgradePackages', 'upgradeTransitivePubPackage', 'validateIconAsset',
  'wakeDevice',
];

function controllerFiles() {
  const files = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.ts')) files.push(full);
    }
  };
  walk(controllerDir);
  return files.sort();
}

console.log('🧪 Testing the panel controller surface...');

const files = controllerFiles();
const members = new Set();
const commands = new Set();
const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'else', 'do', 'try', 'function', 'constructor']);

for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/^  (?:public\s+|private\s+|protected\s+)?(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) {
    if (!keywords.has(match[1])) members.add(match[1]);
  }
  for (const match of source.matchAll(/case '([^']+)'/g)) commands.add(match[1]);
}

const missingMembers = EXPECTED_MEMBERS.filter((name) => !members.has(name));
const missingCommands = EXPECTED_COMMANDS.filter((name) => !commands.has(name));

if (missingMembers.length || missingCommands.length) {
  console.error('❌ Names disappeared from the panel controller');
  if (missingMembers.length) console.error('  missing members:', missingMembers.join(', '));
  if (missingCommands.length) console.error('  missing commands:', missingCommands.join(', '));
  process.exit(1);
}

console.log(`  ✓ ${EXPECTED_MEMBERS.length} controller members and ${EXPECTED_COMMANDS.length} dispatch commands still resolve`);
console.log(`  ✓ collected from ${files.length} file(s) under src/controllers/flutter-panel-controller/`);
console.log('✅ Panel controller surface pinned');
