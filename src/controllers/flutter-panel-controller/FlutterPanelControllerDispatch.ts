import * as vscode from 'vscode';
import { AndroidDeviceManager } from '../../domain/android-device-manager';
import { DiscoveredDevice } from '../../domain/device-discovery';
import { RememberedDevice, autoReconnectCandidates, findDeviceForSighting } from '../../domain/remembered-devices';
import { DeviceMonitor } from '../../domain/device-monitor';
import { FlutterDevice, FlutterDeviceService } from '../../domain/flutter-device-service';
import { FlutterRunManager } from '../../domain/flutter-run-manager';
import { ScrcpyManager } from '../../domain/scrcpy-manager';
import { getSettings } from '../../infrastructure/settings';
import type { FlutterPanelController } from './FlutterPanelController';
import { FlutterPanelControllerHelpers } from './FlutterPanelControllerHelpers';
import { FlutterPanelControllerPaths } from './FlutterPanelControllerPaths';

export class FlutterPanelControllerDispatch {
  private readonly helpers: FlutterPanelControllerHelpers;
  private readonly paths: FlutterPanelControllerPaths;

  constructor(private readonly host: FlutterPanelController) {
    this.helpers = new FlutterPanelControllerHelpers(host);
    this.paths = new FlutterPanelControllerPaths(host);
  }

  private get context() {
    return this.host['context'];
  }

  private get resolver() {
    return this.host['resolver'];
  }

  private get deviceManager() {
    return this.host['deviceManager'];
  }

  private get deviceMonitor() {
    return this.host['deviceMonitor'];
  }

  private get flutterDeviceService() {
    return this.host['flutterDeviceService'];
  }

  private get runManager() {
    return this.host['runManager'];
  }

  private get scrcpyManager() {
    return this.host['scrcpyManager'];
  }

  private get discovery() {
    return this.host['discovery'];
  }

  private get appIdentityService() {
    return this.host['appIdentityService'];
  }

  private get appStateService() {
    return this.host['appStateService'];
  }

  private get assetService() {
    return this.host['assetService'];
  }

  private get buildRunnerService() {
    return this.host['buildRunnerService'];
  }

  private get codeCleanupService() {
    return this.host['codeCleanupService'];
  }

  private get deepLinkService() {
    return this.host['deepLinkService'];
  }

  private get deviceEnvironmentService() {
    return this.host['deviceEnvironmentService'];
  }

  private get flavorService() {
    return this.host['flavorService'];
  }

  private get localizationService() {
    return this.host['localizationService'];
  }

  private get networkProxyService() {
    return this.host['networkProxyService'];
  }

  private get permissionService() {
    return this.host['permissionService'];
  }

  private get pubHealthService() {
    return this.host['pubHealthService'];
  }

  private get storageInspectorService() {
    return this.host['storageInspectorService'];
  }

  private get workflowService() {
    return this.host['workflowService'];
  }

  private get activeProject() {
    return this.host['activeProject'];
  }

  private set activeProject(value: FlutterPanelController['activeProject']) {
    this.host['activeProject'] = value;
  }

  private get selectedDeviceId() {
    return this.host['selectedDeviceId'];
  }

  private set selectedDeviceId(value: string | undefined) {
    this.host['selectedDeviceId'] = value;
  }

  private get selectedRunMode() {
    return this.host['selectedRunMode'];
  }

  private set selectedRunMode(value: 'debug' | 'profile' | 'release') {
    this.host['selectedRunMode'] = value;
  }

  private get selectedFlavor() {
    return this.host['selectedFlavor'];
  }

  private set selectedFlavor(value: string | undefined) {
    this.host['selectedFlavor'] = value;
  }

  private get devices() {
    return this.host['devices'];
  }

  private set devices(value: FlutterDevice[]) {
    this.host['devices'] = value;
  }

  private get adbDevices() {
    return this.host['adbDevices'];
  }

  private set adbDevices(value: FlutterPanelController['adbDevices']) {
    this.host['adbDevices'] = value;
  }

  private get discoveredDevices() {
    return this.host['discoveredDevices'];
  }

  private set discoveredDevices(value: DiscoveredDevice[]) {
    this.host['discoveredDevices'] = value;
  }

  private get lastManualIp() {
    return this.host['lastManualIp'];
  }

  private set lastManualIp(value: string | undefined) {
    this.host['lastManualIp'] = value;
  }

  private get lastManualPort() {
    return this.host['lastManualPort'];
  }

  private set lastManualPort(value: number | undefined) {
    this.host['lastManualPort'] = value;
  }

  private get isPairing() {
    return this.host['isPairing'];
  }

  private set isPairing(value: boolean) {
    this.host['isPairing'] = value;
  }

  private get isConnecting() {
    return this.host['isConnecting'];
  }

  private set isConnecting(value: boolean) {
    this.host['isConnecting'] = value;
  }

  private get isAutoReconnecting() {
    return this.host['isAutoReconnecting'];
  }

  private set isAutoReconnecting(value: boolean) {
    this.host['isAutoReconnecting'] = value;
  }

  private get reconnectAttempts() {
    return this.host['reconnectAttempts'];
  }

  private set reconnectAttempts(value: number) {
    this.host['reconnectAttempts'] = value;
  }

  private get autoReconnectTimer() {
    return this.host['autoReconnectTimer'];
  }

  private set autoReconnectTimer(value: NodeJS.Timeout | undefined) {
    this.host['autoReconnectTimer'] = value;
  }

  private get adbPollTimer() {
    return this.host['adbPollTimer'];
  }

  private set adbPollTimer(value: NodeJS.Timeout | undefined) {
    this.host['adbPollTimer'] = value;
  }

  private get statusBar() {
    return this.host['statusBar'];
  }

  private get output() {
    return this.host['output'];
  }

  private get view() {
    return this.host['view'];
  }

  private get panel() {
    return this.host['panel'];
  }

  private get activeEditorFile() {
    return this.host['activeEditorFile'];
  }

  private get onDidChangeTreeDataEmitter() {
    return this.host['onDidChangeTreeDataEmitter'];
  }

  private get disposables() {
    return this.host['disposables'];
  }

  private get isDiscovering() {
    return this.host['isDiscovering'];
  }

  private set isDiscovering(value: boolean) {
    this.host['isDiscovering'] = value;
  }

  private get cachedToolchainStatus() {
    return this.host['cachedToolchainStatus'];
  }

  private set cachedToolchainStatus(value: FlutterPanelController['cachedToolchainStatus']) {
    this.host['cachedToolchainStatus'] = value;
  }

  private get cachedAppIdentity() {
    return this.host['cachedAppIdentity'];
  }

  private set cachedAppIdentity(value: FlutterPanelController['cachedAppIdentity']) {
    this.host['cachedAppIdentity'] = value;
  }

  private get cachedFlavors() {
    return this.host['cachedFlavors'];
  }

  private set cachedFlavors(value: string[]) {
    this.host['cachedFlavors'] = value;
  }

  private get cachedFlutterConfig() {
    return this.host['cachedFlutterConfig'];
  }

  private set cachedFlutterConfig(value: FlutterPanelController['cachedFlutterConfig']) {
    this.host['cachedFlutterConfig'] = value;
  }

  private get cachedAssets() {
    return this.host['cachedAssets'];
  }

  private set cachedAssets(value: FlutterPanelController['cachedAssets']) {
    this.host['cachedAssets'] = value;
  }

  private get cachedLocalization() {
    return this.host['cachedLocalization'];
  }

  private set cachedLocalization(value: FlutterPanelController['cachedLocalization']) {
    this.host['cachedLocalization'] = value;
  }

  private get cachedPubHealth() {
    return this.host['cachedPubHealth'];
  }

  private set cachedPubHealth(value: FlutterPanelController['cachedPubHealth']) {
    this.host['cachedPubHealth'] = value;
  }

  private get cachedPermissions() {
    return this.host['cachedPermissions'];
  }

  private set cachedPermissions(value: FlutterPanelController['cachedPermissions']) {
    this.host['cachedPermissions'] = value;
  }

  private get cachedRuntimePermissions() {
    return this.host['cachedRuntimePermissions'];
  }

  private set cachedRuntimePermissions(value: FlutterPanelController['cachedRuntimePermissions']) {
    this.host['cachedRuntimePermissions'] = value;
  }

  private get cachedCodeCleanup() {
    return this.host['cachedCodeCleanup'];
  }

  private set cachedCodeCleanup(value: FlutterPanelController['cachedCodeCleanup']) {
    this.host['cachedCodeCleanup'] = value;
  }

  private get cachedApkAnalysis() {
    return this.host['cachedApkAnalysis'];
  }

  private set cachedApkAnalysis(value: FlutterPanelController['cachedApkAnalysis']) {
    this.host['cachedApkAnalysis'] = value;
  }

  private get cachedStorageData() {
    return this.host['cachedStorageData'];
  }

  private set cachedStorageData(value: FlutterPanelController['cachedStorageData']) {
    this.host['cachedStorageData'] = value;
  }

  private get cachedDeviceEnv() {
    return this.host['cachedDeviceEnv'];
  }

  private set cachedDeviceEnv(value: FlutterPanelController['cachedDeviceEnv']) {
    this.host['cachedDeviceEnv'] = value;
  }

  private get cachedProxyState() {
    return this.host['cachedProxyState'];
  }

  private set cachedProxyState(value: FlutterPanelController['cachedProxyState']) {
    this.host['cachedProxyState'] = value;
  }

  private get cachedDeepLinks() {
    return this.host['cachedDeepLinks'];
  }

  private set cachedDeepLinks(value: FlutterPanelController['cachedDeepLinks']) {
    this.host['cachedDeepLinks'] = value;
  }

  private get cachedScreenPower() {
    return this.host['cachedScreenPower'];
  }

  private set cachedScreenPower(value: FlutterPanelController['cachedScreenPower']) {
    this.host['cachedScreenPower'] = value;
  }

  private get cachedWorkflows() {
    return this.host['cachedWorkflows'];
  }

  private set cachedWorkflows(value: FlutterPanelController['cachedWorkflows']) {
    this.host['cachedWorkflows'] = value;
  }

  private get cachedMcpStatus() {
    return this.host['cachedMcpStatus'];
  }

  private set cachedMcpStatus(value: FlutterPanelController['cachedMcpStatus']) {
    this.host['cachedMcpStatus'] = value;
  }

  private get cachedDebugOverlays() {
    return this.host['cachedDebugOverlays'];
  }

  private set cachedDebugOverlays(value: FlutterPanelController['cachedDebugOverlays']) {
    this.host['cachedDebugOverlays'] = value;
  }

  private get cachedMockGpsLocation() {
    return this.host['cachedMockGpsLocation'];
  }

  private set cachedMockGpsLocation(value: FlutterPanelController['cachedMockGpsLocation']) {
    this.host['cachedMockGpsLocation'] = value;
  }

  private get cachedRecentGpsLocations() {
    return this.host['cachedRecentGpsLocations'];
  }

  private set cachedRecentGpsLocations(value: FlutterPanelController['cachedRecentGpsLocations']) {
    this.host['cachedRecentGpsLocations'] = value;
  }

  private get cachedMirrorProfile() {
    return this.host['cachedMirrorProfile'];
  }

  private set cachedMirrorProfile(value: FlutterPanelController['cachedMirrorProfile']) {
    this.host['cachedMirrorProfile'] = value;
  }

  private get cachedCompatReport() {
    return this.host['cachedCompatReport'];
  }

  private set cachedCompatReport(value: FlutterPanelController['cachedCompatReport']) {
    this.host['cachedCompatReport'] = value;
  }

  private postState(state: Record<string, unknown>) {
    return this.helpers.postState(state);
  }

  private pushAllState() {
    return this.helpers.pushAllState();
  }

  private updateStatusBar() {
    return this.helpers.updateStatusBar();
  }

  private log(msg: string) {
    return this.helpers.log(msg);
  }

  private parseEndpoint(endpoint: string) {
    return this.paths.parseEndpoint(endpoint);
  }

  private isWirelessEndpoint(id: string) {
    return this.paths.isWirelessEndpoint(id);
  }

  private isMdnsDeviceId(id: string) {
    return this.paths.isMdnsDeviceId(id);
  }

  private isUsbDeviceId(id: string) {
    return this.paths.isUsbDeviceId(id);
  }

  private isEmulatorDeviceId(id: string) {
    return this.paths.isEmulatorDeviceId(id);
  }

  private extractBaseName(id: string) {
    return this.paths.extractBaseName(id);
  }

  private getProjectName() {
    return this.paths.getProjectName();
  }

  private normalizeDevicePlatform(targetPlatform: string | undefined) {
    return this.paths.normalizeDevicePlatform(targetPlatform);
  }

  private normalizeRunMode(mode: unknown) {
    return this.paths.normalizeRunMode(mode);
  }

  private rememberedDeviceStore() {
    return this.host['rememberedDeviceStore']();
  }

  private findDiscoveredForEndpoint(ip: string, port: number) {
    return this.host['findDiscoveredForEndpoint'](ip, port);
  }

  private getPreferredDeviceId() {
    return this.host['getPreferredDeviceId']();
  }

  private getDeviceForMirroring() {
    return this.host['getDeviceForMirroring']();
  }

  private get messageHandlers(): Record<string, (msg: Record<string, unknown>) => Promise<void> | void> {
    return {
      ready: async () => {
        this.pushAllState();
        this.host.scanNetwork();
      },
      refresh: async () => {
        await this.host.detectProject();
        await this.host.refreshDevices();
        this.host.scanNetwork();
        this.pushAllState();
      },
      scanNetwork: async () => {
        await this.host.scanNetwork();
      },
      connectNetworkDevice: async (msg) => {
        const ip = String(msg.ip || '').trim();
        const port = Number(msg.port || 5555);
        if (!ip || !port) return;
        await this.host.connectEndpoint(ip, port);
        this.host.postNetworkDevices();
      },
      forgetRememberedDevice: async (msg) => {
        const identity = String(msg.identity || '').trim();
        if (!identity) return;
        await this.rememberedDeviceStore().forget(identity);
        this.host.postNetworkDevices();
      },
      renameDevice: async (msg) => {
        const identity = String(msg.identity || '').trim();
        if (!identity) return;
        const alias = typeof msg.alias === 'string' ? msg.alias : '';
        await this.rememberedDeviceStore().rename(identity, alias);
        this.host.postConnectedDevices();
        this.host.postNetworkDevices();
      },
      toggleAutoReconnectDevice: async (msg) => {
        const identity = String(msg.identity || '').trim();
        if (!identity) return;
        await this.rememberedDeviceStore().setAutoReconnect(identity, Boolean(msg.autoReconnect));
        this.host.postNetworkDevices();
      },
      disconnectDevice: async (msg) => {
        await this.host.disconnectEndpoint(msg.endpoint ? String(msg.endpoint) : undefined);
        this.host.postNetworkDevices();
      },
      pairAndConnect: async (msg) => {
        const ip = String(msg.ip || '').trim();
        const pairingPort = Number(msg.pairingPort || 0);
        const pairingCode = String(msg.pairingCode || '').trim();
        const connectPort = Number(msg.connectPort || 0);
        if (!ip || !pairingPort || !pairingCode) {
          this.postState({ error: 'Enter IP, pairing port, and 6-digit pairing code.' });
          return;
        }
        this.isPairing = true;
        this.postState({ isPairing: true, error: null });
        this.log(`Pairing with ${ip}:${pairingPort}...`);
        try {
          const pairMsg = await this.deviceManager.pair(ip, pairingPort, pairingCode);
          this.log(pairMsg);
          if (connectPort > 0) {
            await this.host.connectEndpoint(ip, connectPort);
          } else {
            await new Promise((r) => setTimeout(r, 1200));
            await this.host.scanNetwork();
            const matched = this.discoveredDevices.find((d) => d.ip === ip);
            if (matched) {
              this.log(`Found wireless debugging service at ${matched.endpoint}`);
              await this.host.connectEndpoint(matched.ip, matched.port);
            } else {
              vscode.window.showInformationMessage(
                `Air Flutter: Paired with ${ip}. Enter the Wireless Debugging IP & Port below and click Connect.`,
              );
            }
          }
          this.host.postNetworkDevices();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.log(`Pair error: ${message}`);
          this.postState({ error: message });
          vscode.window.showErrorMessage(`Air Flutter: ${message}`);
        } finally {
          this.isPairing = false;
          this.postState({ isPairing: false });
        }
      },
      connect: async (msg) => {
        const ip = String(msg.ip || '').trim();
        const port = Number(msg.port || getSettings().defaultPort || 5555);
        if (!ip) {
          this.postState({ error: 'Enter the phone IP address.' });
          return;
        }
        await this.host.connectEndpoint(ip, port);
        this.host.postNetworkDevices();
      },
      connectUsb: async () => {
        await this.host.connectViaUsb();
        this.host.postNetworkDevices();
      },
      disconnect: async () => {
        await this.host.disconnectEndpoint();
        this.host.postNetworkDevices();
      },
      selectDevice: (msg) => {
        this.selectedDeviceId = String(msg.deviceId || '');
        this.updateStatusBar();
        this.host.postConnectedDevices();
        this.host.refreshFlavors();
        this.host.refreshFlutterConfig();
      },
      selectRunMode: (msg) => {
        this.selectedRunMode = this.normalizeRunMode(msg.mode);
        this.postState({ selectedRunMode: this.selectedRunMode });
      },
      selectFlavor: (msg) => {
        const flavor = String(msg.flavor || '').trim();
        this.selectedFlavor = flavor || undefined;
        this.postState({ selectedFlavor: this.selectedFlavor || null });
      },
      refreshFlavors: async () => {
        await this.host.refreshFlavors();
      },
      refreshFlutterConfig: async () => {
        await this.host.refreshFlutterConfig();
      },
      launchUrlOnDevice: async (msg) => {
        const url = String(msg.url || '').trim();
        const deviceId = this.getPreferredDeviceId();
        if (!url) {
          this.postState({ error: 'Enter a URL to launch on the device.' });
          return;
        }
        if (!deviceId) {
          this.postState({ error: 'Connect or select an Android device first.' });
          return;
        }
        try {
          await this.deepLinkService.launchUrl(deviceId, url);
          vscode.window.setStatusBarMessage(`Air Flutter: Opened ${url}`, 3000);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.postState({ error: message });
          vscode.window.showErrorMessage(`Air Flutter: ${message}`);
        }
      },
      refreshDeepLinks: async () => {
        await this.host.refreshDeepLinks();
      },
      copyDeepLink: async (msg) => {
        const link = String(msg.link || '').trim();
        if (!link) return;
        await vscode.env.clipboard.writeText(link);
        vscode.window.setStatusBarMessage(`Air Flutter: Copied ${link}`, 2500);
      },
      toggleScreenPower: async () => {
        const deviceId = this.getPreferredDeviceId();
        if (!deviceId) {
          this.postState({ error: 'Connect or select an Android device first.' });
          return;
        }
        try {
          await this.deviceManager.togglePower(deviceId);
          await this.host.refreshScreenPower();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.postState({ error: message });
        }
      },
      wakeDeviceScreen: async () => {
        const deviceId = this.getPreferredDeviceId();
        if (!deviceId) {
          this.postState({ error: 'Connect or select an Android device first.' });
          return;
        }
        try {
          await this.deviceManager.wakeScreen(deviceId);
          await this.host.refreshScreenPower();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.postState({ error: message });
        }
      },
      sleepDeviceScreen: async () => {
        const deviceId = this.getPreferredDeviceId();
        if (!deviceId) {
          this.postState({ error: 'Connect or select an Android device first.' });
          return;
        }
        try {
          await this.deviceManager.sleepScreen(deviceId);
          await this.host.refreshScreenPower();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.postState({ error: message });
        }
      },
      setStayAwakeWhileCharging: async (msg) => {
        const deviceId = this.getPreferredDeviceId();
        if (!deviceId) {
          this.postState({ error: 'Connect or select an Android device first.' });
          return;
        }
        try {
          await this.deviceManager.setStayAwakeWhileCharging(deviceId, Boolean(msg.enabled));
          await this.host.refreshScreenPower();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.postState({ error: message });
        }
      },
      refreshScreenPower: async () => {
        await this.host.refreshScreenPower();
      },
      refreshWorkflows: async () => {
        await this.host.refreshWorkflows();
      },
      generateWorkflow: async (msg) => {
        await this.host.handleGenerateWorkflow(msg);
      },
      validateWorkflow: async (msg) => {
        await this.host.handleValidateWorkflow(msg);
      },
      openWorkflowFile: async (msg) => {
        const filePath = String(msg.filePath || '').trim();
        if (!filePath) return;
        const doc = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(doc);
      },
      importWorkflowFile: async () => {
        await this.host.handleImportWorkflowFile();
      },
      exportWorkflowYaml: async (msg) => {
        const yaml = String(msg.yaml || '');
        if (!yaml) return;
        await vscode.env.clipboard.writeText(yaml);
        vscode.window.setStatusBarMessage('Air Flutter: Workflow YAML copied to clipboard', 3000);
      },
      runApp: async () => {
        await this.host.runFlutterApp();
      },
      stopApp: () => {
        this.host.stopFlutterApp();
      },
      hotReload: () => {
        this.host.hotReload();
      },
      hotRestart: () => {
        this.host.hotRestart();
      },
      toggleMirror: async () => {
        await this.host.toggleScreenMirror();
      },
      startMirror: async () => {
        await this.host.startScreenMirror();
      },
      stopMirror: () => {
        this.host.stopScreenMirror();
      },
      takeScreenshot: async () => {
        await this.host.takeScreenshot();
      },
      toggleRecording: async () => {
        await this.host.toggleRecording();
      },
      toggleWirelessDebug: async (msg) => {
        const deviceId = String(msg.deviceId || this.getDeviceForMirroring() || '');
        if (!deviceId) {
          this.postState({ error: 'No connected device to enable Wireless Debugging on.' });
          return;
        }
        try {
          this.log(`Enabling Wireless Debugging on ${deviceId}...`);
          const ok = await this.deviceManager.enableWirelessDebugging(deviceId);
          if (!ok) {
            throw new Error('Could not enable Wireless Debugging (requires Android 11+ / API 30+).');
          }
          const port = await this.deviceManager.getWirelessDebuggingPort(deviceId);
          const ip = await this.deviceManager.getDeviceIp(deviceId);
          if (ip && port) {
            this.log(`Wireless Debugging active at ${ip}:${port}. Connecting...`);
            await this.host.connectEndpoint(ip, port);
            this.host.postNetworkDevices();
            vscode.window.showInformationMessage(
              `Air Flutter: Wireless Debugging enabled & connected to ${ip}:${port}`,
            );
          } else {
            await this.host.scanNetwork();
            vscode.window.showInformationMessage(
              'Air Flutter: Wireless Debugging enabled on phone. Scanning network...',
            );
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.log(`Wireless Debug toggle error: ${message}`);
          this.postState({ error: message });
          vscode.window.showErrorMessage(`Air Flutter: ${message}`);
        }
      },
      refreshToolchain: async () => {
        await this.host.refreshToolchainStatus(true);
      },
      installTool: async (msg) => {
        const toolId = String(msg.toolId || '');
        await this.host.installMissingTool(toolId);
      },
      openUrl: (msg) => {
        const url = String(msg.url || '');
        if (url) {
          vscode.env.openExternal(vscode.Uri.parse(url));
        }
      },
      openSettings: () => {
        vscode.commands.executeCommand('workbench.action.openSettings', 'airFlutter');
      },
      openFullPanel: () => {
        vscode.commands.executeCommand('airFlutter.openPanel');
      },
      openTroubleshoot: () => {
        vscode.commands.executeCommand('airFlutter.troubleshoot');
      },
      clearLog: () => {
        this.postState({ clearLogs: true });
      },
      selectProject: async (msg) => {
        const projectPath = String(msg.path || '');
        if (projectPath) {
          await this.host.selectProjectByPath(projectPath);
        }
      },
      refreshAppIdentity: async () => {
        await this.host.refreshAppIdentity();
      },
      updateAppIdentity: async (msg) => {
        await this.host.handleUpdateAppIdentity(msg);
      },
      pickAppIcon: async () => {
        await this.host.handlePickAppIcon();
      },
      previewIconSplash: async (msg) => {
        await this.host.handlePreviewIconSplash(msg);
      },
      applyIconSplash: async (msg) => {
        await this.host.handleApplyIconSplash(msg);
      },
      pickSplashImage: async () => {
        await this.host.handlePickSplashImage();
      },
      exportIconSplashZip: async (msg) => {
        await this.host.handleExportIconSplashZip(msg);
      },
      openIconSplashFile: async (msg) => {
        await this.host.handleOpenIconSplashFile(msg);
      },
      convertIconSplashImage: async (msg) => {
        await this.host.handleConvertIconSplashImage(msg);
      },
      refreshAssets: async () => {
        await this.host.refreshAssets();
      },
      addAssetFiles: async () => {
        await this.host.handleAddAssetFiles();
      },
      addAssetFolder: async () => {
        await this.host.handleAddAssetFolder();
      },
      declareAssetInPubspec: async (msg) => {
        await this.host.handleDeclareAssetInPubspec(String(msg.relativePath || ''));
      },
      declareAllAssets: async () => {
        await this.host.handleDeclareAllAssets();
      },
      removeUnusedAsset: async (msg) => {
        await this.host.handleRemoveUnusedAsset(String(msg.relativePath || ''), Boolean(msg.deleteFile));
      },
      cleanAllUnusedAssets: async () => {
        await this.host.handleCleanAllUnusedAssets();
      },
      copyAssetCode: async (msg) => {
        const snippet = String(msg.snippet || '');
        if (snippet) {
          await vscode.env.clipboard.writeText(snippet);
          vscode.window.setStatusBarMessage(`Copied: ${snippet}`, 2500);
        }
      },
      openAssetFile: async (msg) => {
        await this.host.handleOpenAssetFile(String(msg.relativePath || ''));
      },
      previewAssetFile: async (msg) => {
        await this.host.handlePreviewAssetFile(String(msg.relativePath || ''));
      },
      refreshLocalization: async () => {
        await this.host.refreshLocalization();
      },
      setLocalizationKey: async (msg) => {
        await this.host.handleSetLocalizationKey(msg);
      },
      deleteLocalizationKey: async (msg) => {
        await this.host.handleDeleteLocalizationKey(String(msg.key || ''));
      },
      addLocale: async (msg) => {
        await this.host.handleAddLocale(String(msg.locale || ''), String(msg.copyFrom || ''));
      },
      autoFillLocale: async (msg) => {
        await this.host.handleAutoFillLocale(String(msg.locale || ''), String(msg.sourceLocale || ''));
      },
      generateLocalization: async () => {
        await this.host.handleGenerateLocalization();
      },
      copyLocalizationSnippet: async (msg) => {
        const snippet = String(msg.snippet || '');
        if (snippet) {
          await vscode.env.clipboard.writeText(snippet);
          vscode.window.setStatusBarMessage(`Copied: ${snippet}`, 2500);
        }
      },
      openArbFile: async (msg) => {
        await this.host.handleOpenArbFile(String(msg.locale || ''));
      },
      refreshPubHealth: async () => {
        await this.host.refreshPubHealth();
      },
      pubGet: async () => {
        await this.host.handlePubGet();
      },
      pubUpgrade: async () => {
        await this.host.handlePubUpgrade();
      },
      pubUpgradeMajor: async () => {
        await this.host.handlePubUpgradeMajor();
      },
      pubOutdated: async () => {
        await this.host.handlePubOutdated();
      },
      pubCacheRepair: async () => {
        await this.host.handlePubCacheRepair();
      },
      pubCleanGet: async () => {
        await this.host.handlePubCleanGet();
      },
      upgradeSinglePackage: async (msg) => {
        await this.host.handleUpgradeSinglePackage(String(msg.name || ''), String(msg.targetVersion || ''));
      },
      addPackage: async (msg) => {
        await this.host.handleAddPackage(String(msg.name || ''), Boolean(msg.isDev));
      },
      removePackage: async (msg) => {
        await this.host.handleRemovePackage(String(msg.name || ''));
      },
      refreshPermissions: async () => {
        await this.host.refreshPermissions();
      },
      addPermission: async (msg) => {
        await this.host.handleAddPermission(String(msg.platform || 'android'), String(msg.key || ''), String(msg.description || ''));
      },
      removePermission: async (msg) => {
        await this.host.handleRemovePermission(String(msg.platform || 'android'), String(msg.key || ''));
      },
      updateIosPermissionDesc: async (msg) => {
        await this.host.handleUpdateIosPermissionDesc(String(msg.key || ''), String(msg.description || ''));
      },
      applyPermissionPreset: async (msg) => {
        await this.host.handleApplyPermissionPreset(String(msg.presetId || ''));
      },
      refreshRuntimePermissions: async () => {
        await this.host.refreshRuntimePermissions();
      },
      grantRuntimePermission: async (msg) => {
        await this.host.handleGrantRuntimePermission(String(msg.permission || ''));
      },
      revokeRuntimePermission: async (msg) => {
        await this.host.handleRevokeRuntimePermission(String(msg.permission || ''));
      },
      grantAllRuntimePermissions: async () => {
        await this.host.handleGrantAllRuntimePermissions();
      },
      openAppSettingsOnDevice: async () => {
        await this.host.handleOpenAppSettingsOnDevice();
      },
      runBuildRunner: async (msg) => {
        await this.host.handleRunBuildRunner(String(msg.mode || 'build'));
      },
      stopBuildRunner: () => {
        this.buildRunnerService.stop();
        this.postState({ buildRunnerRunning: false });
      },
      scanCodeCleanup: async () => {
        await this.host.refreshCodeCleanup();
      },
      cleanDartFixes: async () => {
        await this.host.handleCleanDartFixes();
      },
      cleanUnusedAssetsInCode: async () => {
        await this.host.handleCleanAllUnusedAssets();
      },
      removeUnusedPackage: async (msg) => {
        await this.host.handleRemoveUnusedPackage(String(msg.name || ''));
      },
      removeAllUnusedPackages: async () => {
        await this.host.handleRemoveAllUnusedPackages();
      },
      openFileAtLine: async (msg) => {
        await this.host.handleOpenFileAtLine(String(msg.relativePath || ''), Number(msg.line || 1));
      },
      cleanSingleCommentBlock: async (msg) => {
        await this.host.handleCleanSingleCommentBlock(
          String(msg.relativePath || ''),
          Number(msg.startLine || 1),
          Number(msg.endLine || 1),
        );
      },
      cleanCommentBlocksInFile: async (msg) => {
        await this.host.handleCleanCommentBlocksInFile(String(msg.relativePath || ''));
      },
      cleanAllCommentedCode: async () => {
        await this.host.handleCleanAllCommentedCode();
      },
      deleteDuplicateFiles: async (msg) => {
        await this.host.handleDeleteDuplicateFiles(Array.isArray(msg.paths) ? msg.paths.map(String) : []);
      },
      cleanAllCodeIssues: async () => {
        await this.host.handleCleanAllCodeIssues();
      },
      runGradleClean: async () => {
        await this.host.handleRunGradleClean();
      },
      runFlutterClean: async () => {
        await this.host.handleRunFlutterClean();
      },
      analyzeApkSize: async (msg) => {
        await this.host.handleAnalyzeApkSize(Boolean(msg.buildFirst));
      },
      refreshStorageInspector: async () => {
        await this.host.refreshStorageInspector();
      },
      setStoragePrefEntry: async (msg) => {
        await this.host.handleSetStoragePrefEntry(msg);
      },
      deleteStoragePrefEntry: async (msg) => {
        await this.host.handleDeleteStoragePrefEntry(msg);
      },
      clearStoragePrefFile: async (msg) => {
        await this.host.handleClearStoragePrefFile(String(msg.fileName || ''));
      },
      exportStorageJson: async () => {
        await this.host.handleExportStorageJson();
      },
      clearAppCache: async () => {
        await this.host.handleClearAppCache();
      },
      clearAppData: async () => {
        await this.host.handleClearAppData();
      },
      forceStopApp: async () => {
        await this.host.handleForceStopApp();
      },
      restartAppOnDevice: async () => {
        await this.host.handleRestartAppOnDevice();
      },
      uninstallApp: async () => {
        await this.host.handleUninstallApp();
      },
      refreshDeviceEnv: async () => {
        await this.host.refreshDeviceEnv();
      },
      setDeviceTheme: async (msg) => {
        await this.host.handleSetDeviceTheme(String(msg.mode || 'dark') === 'light' ? 'light' : 'dark');
      },
      setDeviceFontScale: async (msg) => {
        await this.host.handleSetDeviceFontScale(Number(msg.scale || 1));
      },
      setDeviceLocale: async (msg) => {
        await this.host.handleSetDeviceLocale(String(msg.locale || 'en-US'));
      },
      setDeviceDemoMode: async (msg) => {
        await this.host.handleSetDeviceDemoMode(Boolean(msg.enabled));
      },
      setDeviceAnimationScale: async (msg) => {
        await this.host.handleSetDeviceAnimationScale(Number(msg.scale ?? 1));
      },
      setDeviceTalkBack: async (msg) => {
        await this.host.handleSetDeviceTalkBack(Boolean(msg.enabled));
      },
      setDeviceLayoutBounds: async (msg) => {
        await this.host.handleSetDeviceLayoutBounds(Boolean(msg.enabled));
      },
      resetDeviceEnv: async () => {
        await this.host.handleResetDeviceEnv();
      },
      refreshNetworkProxy: async () => {
        await this.host.refreshNetworkProxy();
      },
      applyNetworkProxy: async (msg) => {
        await this.host.handleApplyNetworkProxy(msg);
      },
      clearNetworkProxy: async () => {
        await this.host.handleClearNetworkProxy();
      },
      setAirplaneMode: async (msg) => {
        await this.host.handleSetAirplaneMode(Boolean(msg.enabled));
      },
      setWifiEnabled: async (msg) => {
        await this.host.handleSetWifiEnabled(Boolean(msg.enabled));
      },
      setMobileDataEnabled: async (msg) => {
        await this.host.handleSetMobileDataEnabled(Boolean(msg.enabled));
      },
      applyNetworkThrottle: async (msg) => {
        await this.host.handleApplyNetworkThrottle(String(msg.profile || 'none'));
      },
      resetNetworkAll: async () => {
        await this.host.handleResetNetworkAll();
      },
      refreshMcpStatus: async () => {
        await this.host.refreshMcpStatus();
      },
      installMcpConfig: async (msg) => {
        await this.host.handleInstallMcpConfig(String(msg.clientId || ''));
      },
      uninstallMcpConfig: async (msg) => {
        await this.host.handleUninstallMcpConfig(String(msg.clientId || ''));
      },
      copyMcpConfigSnippet: async (msg) => {
        await this.host.handleCopyMcpConfigSnippet(String(msg.clientId || ''));
      },
      installMcpBridge: async () => {
        await this.host.handleInstallMcpBridge();
      },
      checkMcpCompanionHealth: async () => {
        await this.host.handleCheckMcpCompanionHealth();
      },
      inspectMcpWidgets: async (msg) => {
        await this.host.handleInspectMcpWidgets(msg);
      },
      getMcpErrors: async () => {
        await this.host.handleGetMcpErrors();
      },
      openMcpAgentScaffoldModal: async () => {
        await this.host.handleOpenMcpAgentScaffoldModal();
      },
      previewMcpAgentScaffold: async (msg) => {
        await this.host.handlePreviewMcpAgentScaffold(msg);
      },
      applyMcpAgentScaffold: async (msg) => {
        await this.host.handleApplyMcpAgentScaffold(msg);
      },
      openGeneratedFile: async (msg) => {
        await this.host.handleOpenGeneratedFile(String(msg.path || ''));
      },
      openMcpClientDocs: async (msg) => {
        await this.host.handleOpenMcpClientDocs(String(msg.clientId || ''));
      },
      refreshDebugOverlays: async () => {
        await this.host.refreshDebugOverlays();
      },
      toggleDebugOverlay: async (msg) => {
        await this.host.handleToggleDebugOverlay(String(msg.key || ''), Boolean(msg.enabled));
      },
      resetDebugOverlays: async () => {
        await this.host.handleResetDebugOverlays();
      },
      refreshMockGps: async () => {
        await this.host.refreshMockGps();
      },
      setMockGpsLocation: async (msg) => {
        await this.host.handleSetMockGpsLocation(msg);
      },
      clearMockGpsLocation: async () => {
        await this.host.handleClearMockGpsLocation();
      },
      refreshMirrorProfile: () => {
        this.host.refreshMirrorProfile();
      },
      setMirrorProfile: async (msg) => {
        await this.host.handleSetMirrorProfile(String(msg.profileId || 'balanced'));
      },
      refreshCompatReport: async () => {
        await this.host.refreshCompatReport();
      },
      copyCompatReport: async () => {
        await this.host.handleCopyCompatReport();
      },
      generateSigningKey: async (msg) => {
        await this.host.handleGenerateSigningKey(msg);
      },
      runSslDoctor: async (msg) => {
        await this.host.handleRunSslDoctor(msg);
      },
      sendTestNotification: async (msg) => {
        await this.host.handleSendTestNotification(msg);
      },
    };
  }

  public async handleMessage(msg: Record<string, unknown>): Promise<void> {
    const command = String(msg.command || '');
    const handler = this.messageHandlers[command];
    if (handler) {
      await handler(msg);
    }
  }
}
