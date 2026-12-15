import type * as vscode from 'vscode';
import type { PanelApkSizeHandler } from './handlers/panelApkSizeHandler';
import type { PanelAssetHandler } from './handlers/panelAssetHandler';
import type { PanelBuildRunnerHandler } from './handlers/panelBuildRunnerHandler';
import type { PanelCodeCleanupHandler } from './handlers/panelCodeCleanupHandler';
import type { PanelDebugOverlaysHandler } from './handlers/panelDebugOverlaysHandler';
import type { PanelDeepLinkHandler } from './handlers/panelDeepLinkHandler';
import type { PanelDeviceEnvironmentHandler } from './handlers/panelDeviceEnvironmentHandler';
import type { PanelIconSplashHandler } from './handlers/panelIconSplashHandler';
import type { PanelLocalizationHandler } from './handlers/panelLocalizationHandler';
import type { PanelMcpHandler } from './handlers/panelMcpHandler';
import type { PanelMockGpsHandler } from './handlers/panelMockGpsHandler';
import type { PanelNetworkHandler } from './handlers/panelNetworkHandler';
import type { PanelPermissionHandler } from './handlers/panelPermissionHandler';
import type { PanelPubHealthHandler } from './handlers/panelPubHealthHandler';
import type { PanelSslDoctorHandler } from './handlers/panelSslDoctorHandler';
import type { PanelStorageInspectorHandler } from './handlers/panelStorageInspectorHandler';
import type { NetworkDevice } from '../../domain/android-device-manager';
import type { WorkflowOptions } from '../../domain/workflow-generator';
import type { SigningKeyOptions } from '../../domain/signing-key-generator';
import type { AgentScaffoldOptions } from '../../domain/agent-scaffolder';
import { CompatibilityModule } from '../../features/compatibility';

/**
 * What the grouped panel dispatchers need from the controller.
 *
 * The handlers are the same instances the controller builds. The controller's own methods arrive
 * already bound, and the two mutable fields arrive as getters, so a dispatch body still calls
 * `this.mcpHandler.handleX(...)` and `this.handleWipe(...)` exactly as it did inside the
 * controller. That is what keeps the dispatch pin honest: the label-to-handler table it reads
 * is the same text after the move.
 */
export interface PanelDispatchHost {
  mcpHandler: PanelMcpHandler;
  networkHandler: PanelNetworkHandler;
  assetHandler: PanelAssetHandler;
  codeCleanupHandler: PanelCodeCleanupHandler;
  permissionHandler: PanelPermissionHandler;
  deepLinkHandler: PanelDeepLinkHandler;
  storageInspectorHandler: PanelStorageInspectorHandler;
  debugOverlaysHandler: PanelDebugOverlaysHandler;
  mockGpsHandler: PanelMockGpsHandler;
  apkSizeHandler: PanelApkSizeHandler;
  pubHealthHandler: PanelPubHealthHandler;
  buildRunnerHandler: PanelBuildRunnerHandler;
  iconSplashHandler: PanelIconSplashHandler;
  deviceEnvironmentHandler: PanelDeviceEnvironmentHandler;
  localizationHandler: PanelLocalizationHandler;
  sslDoctorHandler: PanelSslDoctorHandler;
  currentPanel: () => vscode.WebviewPanel | undefined;
  networkDevices: () => NetworkDevice[];
  getInitialProjectPath: (...args: any[]) => any;
  openWorkflowModal: (...args: any[]) => any;
  selectWorkflowProject: (...args: any[]) => any;
  importWorkflowSettings: (...args: any[]) => any;
  detectLocalToolchain: (...args: any[]) => any;
  handleGenerateWorkflow: (...args: any[]) => any;
  handleConnectDevice: (...args: any[]) => any;
  handleFlutterCommand: (...args: any[]) => any;
  refreshConnectedDevices: (...args: any[]) => any;
  postStatus: (...args: any[]) => any;
  handleConnectUSBDevice: (...args: any[]) => any;
  handleConnectNetworkDevice: (...args: any[]) => any;
  handlePairDevice: (...args: any[]) => any;
  handleSetActiveDevice: (...args: any[]) => any;
  handleForgetDevice: (...args: any[]) => any;
  handleRenameDevice: (...args: any[]) => any;
  setScrcpyPath: (...args: any[]) => any;
  handleDisconnectDevice: (...args: any[]) => any;
  handleMirrorDevice: (...args: any[]) => any;
  wakeDeviceScreen: (...args: any[]) => any;
  toggleMirroredDisplay: (...args: any[]) => any;
  stopMirroring: (...args: any[]) => any;
  openProxyModal: (...args: any[]) => any;
  handleGetNetworkState: (...args: any[]) => any;
  handleSetProxy: (...args: any[]) => any;
  handleClearProxy: (...args: any[]) => any;
  handleSetPrivateDns: (...args: any[]) => any;
  handleClearPrivateDns: (...args: any[]) => any;
  handleWipe: (...args: any[]) => any;
  pickAppPackage: (...args: any[]) => any;
  openSigningKeyModal: (...args: any[]) => any;
  selectSigningKeyProject: (...args: any[]) => any;
  createSigningKey: (...args: any[]) => any;
  openFlavorsModal: (...args: any[]) => any;
  selectFlavorsProject: (...args: any[]) => any;
  handleDetectFlavors: (...args: any[]) => any;
  handleSetupFlavors: (...args: any[]) => any;
  handleRunFlavor: (...args: any[]) => any;
  handleBuildFlavorApk: (...args: any[]) => any;
  handleBuildAllFlavors: (...args: any[]) => any;
  openAppIdentityModal: (...args: any[]) => any;
  selectAppIdentityProject: (...args: any[]) => any;
  handleDetectAppIdentity: (...args: any[]) => any;
  handlePlanAppIdentity: (...args: any[]) => any;
  handleApplyAppIdentity: (...args: any[]) => any;
  openAgentScaffoldModal: (...args: any[]) => any;
  selectAgentScaffoldProject: (...args: any[]) => any;
  handleGenerateAgentScaffold: (...args: any[]) => any;
  openMcpHubModal: (...args: any[]) => any;
  openCompatDoctorModal: (...args: any[]) => any;
  selectCompatProject: (...args: any[]) => any;
  handleRunCompatDoctorScan: (...args: any[]) => any;
  handleApplyCompatUpgrades: (...args: any[]) => any;
  handleApplyCustomStack: (...args: any[]) => any;
}

/** The panel message dispatchers, grouped by feature. */
export class FlutterPanelControllerDispatch {
  private readonly host: PanelDispatchHost;
  private readonly mcpHandler: PanelMcpHandler;
  private readonly networkHandler: PanelNetworkHandler;
  private readonly assetHandler: PanelAssetHandler;
  private readonly codeCleanupHandler: PanelCodeCleanupHandler;
  private readonly permissionHandler: PanelPermissionHandler;
  private readonly deepLinkHandler: PanelDeepLinkHandler;
  private readonly storageInspectorHandler: PanelStorageInspectorHandler;
  private readonly debugOverlaysHandler: PanelDebugOverlaysHandler;
  private readonly mockGpsHandler: PanelMockGpsHandler;
  private readonly apkSizeHandler: PanelApkSizeHandler;
  private readonly pubHealthHandler: PanelPubHealthHandler;
  private readonly buildRunnerHandler: PanelBuildRunnerHandler;
  private readonly iconSplashHandler: PanelIconSplashHandler;
  private readonly deviceEnvironmentHandler: PanelDeviceEnvironmentHandler;
  private readonly localizationHandler: PanelLocalizationHandler;
  private readonly sslDoctorHandler: PanelSslDoctorHandler;
  private readonly getInitialProjectPath: (...args: any[]) => any;
  private readonly openWorkflowModal: (...args: any[]) => any;
  private readonly selectWorkflowProject: (...args: any[]) => any;
  private readonly importWorkflowSettings: (...args: any[]) => any;
  private readonly detectLocalToolchain: (...args: any[]) => any;
  private readonly handleGenerateWorkflow: (...args: any[]) => any;
  private readonly handleConnectDevice: (...args: any[]) => any;
  private readonly handleFlutterCommand: (...args: any[]) => any;
  private readonly refreshConnectedDevices: (...args: any[]) => any;
  private readonly postStatus: (...args: any[]) => any;
  private readonly handleConnectUSBDevice: (...args: any[]) => any;
  private readonly handleConnectNetworkDevice: (...args: any[]) => any;
  private readonly handlePairDevice: (...args: any[]) => any;
  private readonly handleSetActiveDevice: (...args: any[]) => any;
  private readonly handleForgetDevice: (...args: any[]) => any;
  private readonly handleRenameDevice: (...args: any[]) => any;
  private readonly setScrcpyPath: (...args: any[]) => any;
  private readonly handleDisconnectDevice: (...args: any[]) => any;
  private readonly handleMirrorDevice: (...args: any[]) => any;
  private readonly wakeDeviceScreen: (...args: any[]) => any;
  private readonly toggleMirroredDisplay: (...args: any[]) => any;
  private readonly stopMirroring: (...args: any[]) => any;
  private readonly openProxyModal: (...args: any[]) => any;
  private readonly handleGetNetworkState: (...args: any[]) => any;
  private readonly handleSetProxy: (...args: any[]) => any;
  private readonly handleClearProxy: (...args: any[]) => any;
  private readonly handleSetPrivateDns: (...args: any[]) => any;
  private readonly handleClearPrivateDns: (...args: any[]) => any;
  private readonly handleWipe: (...args: any[]) => any;
  private readonly pickAppPackage: (...args: any[]) => any;
  private readonly openSigningKeyModal: (...args: any[]) => any;
  private readonly selectSigningKeyProject: (...args: any[]) => any;
  private readonly createSigningKey: (...args: any[]) => any;
  private readonly openFlavorsModal: (...args: any[]) => any;
  private readonly selectFlavorsProject: (...args: any[]) => any;
  private readonly handleDetectFlavors: (...args: any[]) => any;
  private readonly handleSetupFlavors: (...args: any[]) => any;
  private readonly handleRunFlavor: (...args: any[]) => any;
  private readonly handleBuildFlavorApk: (...args: any[]) => any;
  private readonly handleBuildAllFlavors: (...args: any[]) => any;
  private readonly openAppIdentityModal: (...args: any[]) => any;
  private readonly selectAppIdentityProject: (...args: any[]) => any;
  private readonly handleDetectAppIdentity: (...args: any[]) => any;
  private readonly handlePlanAppIdentity: (...args: any[]) => any;
  private readonly handleApplyAppIdentity: (...args: any[]) => any;
  private readonly openAgentScaffoldModal: (...args: any[]) => any;
  private readonly selectAgentScaffoldProject: (...args: any[]) => any;
  private readonly handleGenerateAgentScaffold: (...args: any[]) => any;
  private readonly openMcpHubModal: (...args: any[]) => any;
  private readonly openCompatDoctorModal: (...args: any[]) => any;
  private readonly selectCompatProject: (...args: any[]) => any;
  private readonly handleRunCompatDoctorScan: (...args: any[]) => any;
  private readonly handleApplyCompatUpgrades: (...args: any[]) => any;
  private readonly handleApplyCustomStack: (...args: any[]) => any;

  constructor(host: PanelDispatchHost) {
    this.host = host;
    this.mcpHandler = host.mcpHandler;
    this.networkHandler = host.networkHandler;
    this.assetHandler = host.assetHandler;
    this.codeCleanupHandler = host.codeCleanupHandler;
    this.permissionHandler = host.permissionHandler;
    this.deepLinkHandler = host.deepLinkHandler;
    this.storageInspectorHandler = host.storageInspectorHandler;
    this.debugOverlaysHandler = host.debugOverlaysHandler;
    this.mockGpsHandler = host.mockGpsHandler;
    this.apkSizeHandler = host.apkSizeHandler;
    this.pubHealthHandler = host.pubHealthHandler;
    this.buildRunnerHandler = host.buildRunnerHandler;
    this.iconSplashHandler = host.iconSplashHandler;
    this.deviceEnvironmentHandler = host.deviceEnvironmentHandler;
    this.localizationHandler = host.localizationHandler;
    this.sslDoctorHandler = host.sslDoctorHandler;
    this.getInitialProjectPath = host.getInitialProjectPath;
    this.openWorkflowModal = host.openWorkflowModal;
    this.selectWorkflowProject = host.selectWorkflowProject;
    this.importWorkflowSettings = host.importWorkflowSettings;
    this.detectLocalToolchain = host.detectLocalToolchain;
    this.handleGenerateWorkflow = host.handleGenerateWorkflow;
    this.handleConnectDevice = host.handleConnectDevice;
    this.handleFlutterCommand = host.handleFlutterCommand;
    this.refreshConnectedDevices = host.refreshConnectedDevices;
    this.postStatus = host.postStatus;
    this.handleConnectUSBDevice = host.handleConnectUSBDevice;
    this.handleConnectNetworkDevice = host.handleConnectNetworkDevice;
    this.handlePairDevice = host.handlePairDevice;
    this.handleSetActiveDevice = host.handleSetActiveDevice;
    this.handleForgetDevice = host.handleForgetDevice;
    this.handleRenameDevice = host.handleRenameDevice;
    this.setScrcpyPath = host.setScrcpyPath;
    this.handleDisconnectDevice = host.handleDisconnectDevice;
    this.handleMirrorDevice = host.handleMirrorDevice;
    this.wakeDeviceScreen = host.wakeDeviceScreen;
    this.toggleMirroredDisplay = host.toggleMirroredDisplay;
    this.stopMirroring = host.stopMirroring;
    this.openProxyModal = host.openProxyModal;
    this.handleGetNetworkState = host.handleGetNetworkState;
    this.handleSetProxy = host.handleSetProxy;
    this.handleClearProxy = host.handleClearProxy;
    this.handleSetPrivateDns = host.handleSetPrivateDns;
    this.handleClearPrivateDns = host.handleClearPrivateDns;
    this.handleWipe = host.handleWipe;
    this.pickAppPackage = host.pickAppPackage;
    this.openSigningKeyModal = host.openSigningKeyModal;
    this.selectSigningKeyProject = host.selectSigningKeyProject;
    this.createSigningKey = host.createSigningKey;
    this.openFlavorsModal = host.openFlavorsModal;
    this.selectFlavorsProject = host.selectFlavorsProject;
    this.handleDetectFlavors = host.handleDetectFlavors;
    this.handleSetupFlavors = host.handleSetupFlavors;
    this.handleRunFlavor = host.handleRunFlavor;
    this.handleBuildFlavorApk = host.handleBuildFlavorApk;
    this.handleBuildAllFlavors = host.handleBuildAllFlavors;
    this.openAppIdentityModal = host.openAppIdentityModal;
    this.selectAppIdentityProject = host.selectAppIdentityProject;
    this.handleDetectAppIdentity = host.handleDetectAppIdentity;
    this.handlePlanAppIdentity = host.handlePlanAppIdentity;
    this.handleApplyAppIdentity = host.handleApplyAppIdentity;
    this.openAgentScaffoldModal = host.openAgentScaffoldModal;
    this.selectAgentScaffoldProject = host.selectAgentScaffoldProject;
    this.handleGenerateAgentScaffold = host.handleGenerateAgentScaffold;
    this.openMcpHubModal = host.openMcpHubModal;
    this.openCompatDoctorModal = host.openCompatDoctorModal;
    this.selectCompatProject = host.selectCompatProject;
    this.handleRunCompatDoctorScan = host.handleRunCompatDoctorScan;
    this.handleApplyCompatUpgrades = host.handleApplyCompatUpgrades;
    this.handleApplyCustomStack = host.handleApplyCustomStack;
  }

  private get currentPanel(): vscode.WebviewPanel | undefined {
    return this.host.currentPanel();
  }

  private get networkDevices(): NetworkDevice[] {
    return this.host.networkDevices();
  }

  /**
   * The MCP Hub commands. Returns true when the message was one of them, so the main
   * dispatch does not have to know them.
   */
  async dispatchMcpCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'mcpRequestData':
              // The modal opens immediately in the webview and asks for the
              // catalog; reply with data only, so no open/request loop occurs.
              this.mcpHandler.pushCatalogData(
                typeof message.workspaceRoot === 'string' && message.workspaceRoot.length > 0
                  ? message.workspaceRoot
                  : this.getInitialProjectPath()
              );
        return true;
      case 'mcpCheckPrerequisites':
              await this.mcpHandler.handleMcpCheckPrerequisites(
                Array.isArray(message.serverIds) ? message.serverIds : []
              );
        return true;
      case 'mcpWrite':
              await this.mcpHandler.handleMcpWrite({
                agentIds: Array.isArray(message.agentIds) ? message.agentIds : [],
                scope: message.scope === 'global' ? 'global' : 'workspace',
                serverIds: Array.isArray(message.serverIds) ? message.serverIds : [],
                parameters: message.parameters && typeof message.parameters === 'object'
                  ? message.parameters
                  : {},
                instructions: message.instructions && typeof message.instructions === 'object'
                  ? message.instructions
                  : {},
                workspaceRoot: typeof message.workspaceRoot === 'string' ? message.workspaceRoot : undefined
              });
        return true;
      case 'mcpCompanionStatus':
              await this.mcpHandler.handleCompanionStatus(
                message.serverId,
                typeof message.workspaceRoot === 'string' ? message.workspaceRoot : undefined
              );
        return true;
      case 'mcpCompanionInstall':
              await this.mcpHandler.handleCompanionInstall(
                message.serverId,
                typeof message.workspaceRoot === 'string' ? message.workspaceRoot : undefined
              );
        return true;
      case 'mcpCompanionGuideFile':
              await this.mcpHandler.handleCompanionGuideFile(
                message.serverId,
                typeof message.workspaceRoot === 'string' ? message.workspaceRoot : undefined
              );
        return true;
      default:
        return false;
    }
  }

  /** The Workflow panel commands. Returns true when it handled the message. */
  async dispatchWorkflowCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openWorkflowModal':
              await this.openWorkflowModal();
        return true;
      case 'getWorkflowInitialPath':
              this.currentPanel?.webview.postMessage({
                command: 'workflowProjectPath',
                path: this.getInitialProjectPath()
              });
        return true;
      case 'selectWorkflowProject':
              await this.selectWorkflowProject();
        return true;
      case 'importWorkflowSettings':
              await this.importWorkflowSettings(message.projectPath, message.fileName, message.buildTarget, message.platform);
        return true;
      case 'detectLocalToolchain':
              await this.detectLocalToolchain(message.projectPath, message.force);
        return true;
      case 'generateWorkflow':
              await this.handleGenerateWorkflow(message as unknown as WorkflowOptions);
        return true;
      default:
        return false;
    }
  }

  /** The Device panel commands. Returns true when it handled the message. */
  async dispatchDeviceCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'connectDevice':
              console.log('🔗 FlutterPanelController: Connecting device...')
              await this.handleConnectDevice(message.ip, message.port);
        return true;
      case 'runFlutterCommand':
              console.log('⚡ FlutterPanelController: Running Flutter command:', message.commandId)
              await this.handleFlutterCommand(message.commandId);
        return true;
      case 'refreshDevices':
              console.log('🔄 FlutterPanelController: Refreshing devices...')
              await this.refreshConnectedDevices();
              this.postStatus(
                this.networkDevices.length > 0
                  ? `🔎 Found ${this.networkDevices.length} reachable wireless device(s).`
                  : '🔎 Scan finished. No phone answered on port 5555. Wireless debugging does not need a cable: turn it on under Developer options, then pair with the dialog values above, or scan again once the phone advertises itself.',
                this.networkDevices.length > 0 ? 'success' : 'warning'
              );
        return true;
      case 'connectUsbDevice':
              await this.handleConnectUSBDevice(message.deviceId);
        return true;
      case 'connectNetworkDevice':
              await this.handleConnectNetworkDevice(message.endpoint);
        return true;
      case 'setActiveDevice':
              await this.handleSetActiveDevice(message.id, message.force === true);
        return true;
      case 'pairDevice':
              await this.handlePairDevice(message.host, message.port, message.code, message.connectPort);
        return true;
      case 'renameDevice':
              await this.handleRenameDevice(message.identity, message.alias);
        return true;
      case 'forgetDevice':
              await this.handleForgetDevice(message.deviceId);
        return true;
      case 'setScrcpyPath':
              await this.setScrcpyPath();
        return true;
      case 'disconnectDevice':
              console.log('❌ FlutterPanelController: Disconnecting device...')
              await this.handleDisconnectDevice(message.deviceId);
        return true;
      default:
        return false;
    }
  }

  /** The Mirror panel commands. Returns true when it handled the message. */
  async dispatchMirrorCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'mirrorDevice':
              await this.handleMirrorDevice(message.deviceId, {
                displayOff: message.mode === 'screen-off' || message.mode === 'keyboard',
                hardwareKeyboard: message.mode === 'keyboard',
                wirelessDisplay: message.mode === 'virtual-display',
                audioRoute: message.audioRoute,
                performanceProfile: message.performanceProfile
              });
        return true;
      case 'wakeDevice':
              await this.wakeDeviceScreen(message.deviceId);
        return true;
      case 'toggleMirrorDisplay':
              await this.toggleMirroredDisplay(message.deviceId);
        return true;
      case 'stopMirroring':
              await this.stopMirroring();
        return true;
      default:
        return false;
    }
  }

  /** The Network panel commands. Returns true when it handled the message. */
  async dispatchNetworkCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openProxyModal':
              await this.openProxyModal();
        return true;
      case 'getNetworkState':
              await this.handleGetNetworkState();
        return true;
      case 'setProxy':
              await this.handleSetProxy(message.host, message.port);
        return true;
      case 'clearProxy':
              await this.handleClearProxy();
        return true;
      case 'setPrivateDns':
              await this.handleSetPrivateDns(message.host);
        return true;
      case 'clearPrivateDns':
              await this.handleClearPrivateDns();
        return true;
      case 'toggleOfflineMode':
              await this.networkHandler.handleToggleOffline(message.modePreference);
        return true;
      case 'generateFlutterOverrides':
              await this.networkHandler.handleGenerateFlutterOverrides();
        return true;
      case 'setNetworkThrottle':
              await this.networkHandler.handleSetNetworkThrottle(message.preset);
        return true;
      case 'simulateNetworkError':
              await this.networkHandler.handleSimulateError(message.errorType);
        return true;
      case 'resetNetworkSimulation':
              await this.networkHandler.handleResetNetworkSimulation();
        return true;
      default:
        return false;
    }
  }

  /** The AppState panel commands. Returns true when it handled the message. */
  async dispatchAppStateCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'clearAppCache':
              await this.handleWipe('cache', message.deviceId, message.packageId);
        return true;
      case 'resetAppDatabases':
              await this.handleWipe('databases', message.deviceId, message.packageId);
        return true;
      case 'factoryResetApp':
              await this.handleWipe('factory', message.deviceId, message.packageId);
        return true;
      case 'clearAllAppData':
              await this.handleWipe('all-data', message.deviceId, message.packageId);
        return true;
      case 'pickAppPackage':
              await this.pickAppPackage(message.deviceId);
        return true;
      default:
        return false;
    }
  }

  /** The Asset panel commands. Returns true when it handled the message. */
  async dispatchAssetCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'scanAssets':
              await this.assetHandler.handleScanAssets();
        return true;
      case 'scanAndSyncAssets':
              await this.assetHandler.handleScanAndSyncAssets();
        return true;
      case 'generateAssetConstants':
              await this.assetHandler.handleGenerateAssetConstants();
        return true;
      case 'deleteUnusedAsset':
              await this.assetHandler.deleteUnusedAsset(message.file);
        return true;
      case 'deleteAssetsBatch':
              await this.assetHandler.deleteAssetsBatch(message.files);
        return true;
      case 'openAssetInEditor':
              await this.assetHandler.openAssetInEditor(message.file);
        return true;
      case 'importAssets':
              await this.assetHandler.importAssets(message.files);
        return true;
      case 'addAssetsToPubspec':
              await this.assetHandler.addAssetsToPubspec(message.files);
        return true;
      case 'saveOptimizedAsset':
              await this.assetHandler.saveOptimizedAsset(message.originalPath, message.newPath, message.base64);
        return true;
      default:
        return false;
    }
  }

  /** The SigningKey panel commands. Returns true when it handled the message. */
  async dispatchSigningKeyCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openSigningKeyModal':
              await this.openSigningKeyModal();
        return true;
      case 'selectSigningKeyProject':
              await this.selectSigningKeyProject();
        return true;
      case 'createSigningKey':
              await this.createSigningKey(message as unknown as SigningKeyOptions);
        return true;
      default:
        return false;
    }
  }

  /** The Flavors panel commands. Returns true when it handled the message. */
  async dispatchFlavorsCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openFlavorsModal':
              await this.openFlavorsModal();
        return true;
      case 'selectFlavorsProject':
              await this.selectFlavorsProject();
        return true;
      case 'detectFlavors':
              await this.handleDetectFlavors(message.projectPath);
        return true;
      case 'setupFlavors':
              await this.handleSetupFlavors(message.projectPath, message.flavors);
        return true;
      case 'runFlavor':
              await this.handleRunFlavor(message.projectPath, message.flavor, message.target);
        return true;
      case 'buildFlavorApk':
              await this.handleBuildFlavorApk(message.projectPath, message.flavor, message.target);
        return true;
      case 'buildAllFlavors':
              await this.handleBuildAllFlavors(message.projectPath, message.flavors);
        return true;
      default:
        return false;
    }
  }

  /** The AppIdentity panel commands. Returns true when it handled the message. */
  async dispatchAppIdentityCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openAppIdentityModal':
              await this.openAppIdentityModal();
        return true;
      case 'selectAppIdentityProject':
              await this.selectAppIdentityProject();
        return true;
      case 'detectAppIdentity':
              await this.handleDetectAppIdentity(message.projectPath);
        return true;
      case 'planAppIdentity':
              await this.handlePlanAppIdentity(message);
        return true;
      case 'applyAppIdentity':
              await this.handleApplyAppIdentity(message);
        return true;
      default:
        return false;
    }
  }

  /** The AgentScaffold panel commands. Returns true when it handled the message. */
  async dispatchAgentScaffoldCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openAgentScaffoldModal':
              await this.openAgentScaffoldModal();
        return true;
      case 'selectAgentScaffoldProject':
              await this.selectAgentScaffoldProject();
        return true;
      case 'generateAgentScaffold':
              await this.handleGenerateAgentScaffold(message as unknown as AgentScaffoldOptions);
        return true;
      case 'openMcpHubModal':
              await this.openMcpHubModal();
        return true;
      default:
        return false;
    }
  }

  /** The CompatDoctor panel commands. Returns true when it handled the message. */
  async dispatchCompatDoctorCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openCompatDoctorModal':
              await this.openCompatDoctorModal();
        return true;
      case 'selectCompatProject':
              await this.selectCompatProject();
        return true;
      case 'runCompatDoctorScan':
              await this.handleRunCompatDoctorScan(message.projectPath);
        return true;
      case 'showCompatDoctorOutput':
              CompatibilityModule.showOutput();
        return true;
      case 'applyCompatUpgrades':
              await this.handleApplyCompatUpgrades(message.projectPath);
        return true;
      case 'applyCustomStack':
              await this.handleApplyCustomStack(message.projectPath, message.diffs);
        return true;
      default:
        return false;
    }
  }

  /** The CodeCleanup panel commands. Returns true when it handled the message. */
  async dispatchCodeCleanupCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'runCodeCleanupScan':
              await this.codeCleanupHandler.scan();
        return true;
      case 'openCodeCleanupTarget':
              await this.codeCleanupHandler.openTarget(message.file, message.line, message.column, message.endLine);
        return true;
      case 'removeCommentedCodeBlock':
              await this.codeCleanupHandler.removeCommentedBlock(message.file, message.line, message.endLine);
        return true;
      case 'uncommentCodeBlock':
              await this.codeCleanupHandler.uncommentBlock(message.file, message.line, message.endLine);
        return true;
      case 'removeAllCommentedCode':
              await this.codeCleanupHandler.removeAllCommentedCode();
        return true;
      case 'deleteUnusedDartFile':
              await this.codeCleanupHandler.deleteUnusedDartFile(message.file);
        return true;
      case 'deleteAllUnusedDartFiles':
              await this.codeCleanupHandler.deleteAllUnusedDartFiles();
        return true;
      default:
        return false;
    }
  }

  /** The Permission panel commands. Returns true when it handled the message. */
  async dispatchPermissionCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'loadAndroidPermissions':
              await this.permissionHandler.handleLoadPermissions('android');
        return true;
      case 'loadPermissions':
              await this.permissionHandler.handleLoadPermissions(message.platform || 'android');
        return true;
      case 'addAndroidPermissions':
              await this.permissionHandler.handleAddPermissions(message.selectedPermissions, 'android');
        return true;
      case 'addPermissions':
              await this.permissionHandler.handleAddPermissions(
                message.selectedPermissions,
                message.platform || 'android',
                message.permissionsMap
              );
        return true;
      case 'removePermission':
              await this.permissionHandler.handleRemovePermission(
                message.permission,
                message.platform || 'android'
              );
        return true;
      default:
        return false;
    }
  }

  /** The RuntimePermission panel commands. Returns true when it handled the message. */
  async dispatchRuntimePermissionCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'loadRuntimePermissions':
              await this.permissionHandler.handleLoadRuntimePermissions(message.packageId);
        return true;
      case 'grantRuntimePermission':
              await this.permissionHandler.handleGrantPermission(message.packageId, message.permission);
        return true;
      case 'revokeRuntimePermission':
              await this.permissionHandler.handleRevokePermission(message.packageId, message.permission);
        return true;
      case 'grantAllRuntimePermissions':
              await this.permissionHandler.handleGrantAllPermissions(message.packageId, message.permissions);
        return true;
      case 'revokeAllRuntimePermissions':
              await this.permissionHandler.handleRevokeAllPermissions(message.packageId, message.permissions);
        return true;
      default:
        return false;
    }
  }

  /** The DeepLink panel commands. Returns true when it handled the message. */
  async dispatchDeepLinkCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'loadDeepLinkStudio':
              this.deepLinkHandler.load();
        return true;
      case 'dispatchDeepLink':
              await this.deepLinkHandler.dispatch(message.uri, message.deviceId, message.packageName);
        return true;
      case 'saveDeepLinkPreset':
              await this.deepLinkHandler.savePreset(message.name, message.uri, message.packageName);
        return true;
      case 'deleteDeepLinkPreset':
              await this.deepLinkHandler.deletePreset(message.name);
        return true;
      case 'dispatchPushNotification':
              await this.deepLinkHandler.dispatchPush(message.payload, message.packageName, message.deviceId);
        return true;
      default:
        return false;
    }
  }

  /** The StorageInspector panel commands. Returns true when it handled the message. */
  async dispatchStorageInspectorCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openStorageInspectorModal':
              await this.storageInspectorHandler.openModal(message.packageId);
        return true;
      case 'storageInspectorListFiles':
              await this.storageInspectorHandler.listFiles(message.serial, message.packageId, message.mode, message.selectedPresets);
        return true;
      case 'storageInspectorReadPrefs':
              await this.storageInspectorHandler.readSharedPreferences(message.serial, message.packageId, message.fileName);
        return true;
      case 'storageInspectorSavePref':
              await this.storageInspectorHandler.saveSharedPreference(message.serial, message.packageId, message.fileName, message.key, message.value, message.type);
        return true;
      case 'storageInspectorDeletePref':
              await this.storageInspectorHandler.deleteSharedPreference(message.serial, message.packageId, message.fileName, message.key);
        return true;
      case 'storageInspectorListTables':
              await this.storageInspectorHandler.listSqliteTables(message.serial, message.packageId, message.dbName);
        return true;
      case 'storageInspectorQueryTable':
              await this.storageInspectorHandler.querySqliteTable(message.serial, message.packageId, message.dbName, message.query);
        return true;
      default:
        return false;
    }
  }

  /** The DebugOverlays panel commands. Returns true when it handled the message. */
  async dispatchDebugOverlaysCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openDebugOverlaysModal':
              await this.debugOverlaysHandler.openModal();
        return true;
      case 'getDebugOverlaysState':
              this.debugOverlaysHandler.postState();
        return true;
      case 'toggleDebugOverlay':
              await this.debugOverlaysHandler.toggleOverlay(message.overlay);
        return true;
      case 'resetDebugOverlays':
              this.debugOverlaysHandler.resetAll();
        return true;
      default:
        return false;
    }
  }

  /** The MockGps panel commands. Returns true when it handled the message. */
  async dispatchMockGpsCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openMockGpsModal':
              await this.mockGpsHandler.openModal();
        return true;
      case 'setMockGpsLocation':
              await this.mockGpsHandler.setLocation(
                Number(message.lat),
                Number(message.lon),
                Number(message.altitude || 0),
                message.serial
              );
        return true;
      case 'resetMockGps':
              await this.mockGpsHandler.resetLocation(message.serial);
        return true;
      default:
        return false;
    }
  }

  /** The ApkSize panel commands. Returns true when it handled the message. */
  async dispatchApkSizeCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openApkSizeModal':
              await this.apkSizeHandler.openModal();
        return true;
      case 'analyzeApkSize':
              this.apkSizeHandler.analyze(message.apkPath);
        return true;
      case 'pickAndAnalyzeApk':
              await this.apkSizeHandler.pickAndAnalyze();
        return true;
      default:
        return false;
    }
  }

  /** The PubHealth panel commands. Returns true when it handled the message. */
  async dispatchPubHealthCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'openPubHealthModal':
              await this.pubHealthHandler.openModal();
        return true;
      case 'checkPubHealth':
              await this.pubHealthHandler.checkHealth(message.projectPath);
        return true;
      case 'pubHealthSelectProject':
              await this.pubHealthHandler.selectProject();
        return true;
      case 'runPubUpgrade':
              await this.pubHealthHandler.runPubUpgrade();
        return true;
      case 'openPubspecAtLine':
              await this.pubHealthHandler.openPubspecAtLine(message.filePath, message.line, message.column);
        return true;
      case 'updatePubPackages':
              await this.pubHealthHandler.updatePackages(message.packages);
        return true;
      case 'upgradeTransitivePubPackage':
              await this.pubHealthHandler.upgradeTransitivePackage(message.packageName);
        return true;
      default:
        return false;
    }
  }

  /** The BuildRunner panel commands. Returns true when it handled the message. */
  async dispatchBuildRunnerCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'startBuildRunner':
              await this.buildRunnerHandler.startBuildRunner(message);
        return true;
      case 'stopBuildRunner':
              this.buildRunnerHandler.stopBuildRunner();
        return true;
      case 'clearBuildRunnerCache':
              this.buildRunnerHandler.clearBuildRunnerCache();
        return true;
      case 'openBuildRunnerTerminal':
              await this.buildRunnerHandler.openInTerminal(Boolean(message.watch), message.buildFilter);
        return true;
      default:
        return false;
    }
  }

  /** The IconSplash panel commands. Returns true when it handled the message. */
  async dispatchIconSplashCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'saveNativeAppIcons':
              await this.iconSplashHandler.saveNativeIcons(message);
        return true;
      case 'getIconStudioProjectInfo':
              this.iconSplashHandler.sendProjectInfo();
        return true;
      case 'validateIconAsset':
              this.iconSplashHandler.validateIconAsset(message);
        return true;
      case 'applyIconStudio':
              await this.iconSplashHandler.applyIconStudio(message);
        return true;
      case 'restoreLatestIcons':
              this.iconSplashHandler.restoreLatestIcons();
        return true;
      case 'deleteIconSplashAsset':
              await this.iconSplashHandler.deleteAsset(message);
        return true;
      case 'configureLauncherIconsYaml':
              await this.iconSplashHandler.configureLauncherIconsYaml(message);
        return true;
      case 'runLauncherIconsCli':
              await this.iconSplashHandler.runLauncherIconsCli();
        return true;
      case 'configureNativeSplashYaml':
              await this.iconSplashHandler.configureNativeSplashYaml(message);
        return true;
      case 'runNativeSplashCli':
              await this.iconSplashHandler.runNativeSplashCli();
        return true;
      case 'applySplashStudio':
              await this.iconSplashHandler.applySplashStudio(message);
        return true;
      default:
        return false;
    }
  }

  /** The DeviceEnvironment panel commands. Returns true when it handled the message. */
  async dispatchDeviceEnvironmentCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'getDeviceEnvironmentState':
              await this.deviceEnvironmentHandler.fetchState();
        return true;
      case 'setDeviceFontScale':
              await this.deviceEnvironmentHandler.setFontScale(Number(message.scale));
        return true;
      case 'setDeviceDarkMode':
              await this.deviceEnvironmentHandler.setDarkMode(Boolean(message.enabled));
        return true;
      case 'setDeviceBatteryLevel':
              await this.deviceEnvironmentHandler.setBatteryLevel(Number(message.level), Boolean(message.charging));
        return true;
      case 'resetDeviceBattery':
              await this.deviceEnvironmentHandler.resetBattery();
        return true;
      case 'setDeviceLocale':
              await this.deviceEnvironmentHandler.setLocale(String(message.localeTag));
        return true;
      case 'setDeviceDensity':
              await this.deviceEnvironmentHandler.setDensity(message.dpi === 'reset' ? 'reset' : Number(message.dpi));
        return true;
      case 'setDeviceRotation':
              await this.deviceEnvironmentHandler.setRotation(message.rotation);
        return true;
      default:
        return false;
    }
  }

  /** The Localization panel commands. Returns true when it handled the message. */
  async dispatchLocalizationCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'loadLocalizationMatrix':
              await this.localizationHandler.fetchMatrix();
        return true;
      case 'saveLocalizationEntry':
              await this.localizationHandler.saveKey(message);
        return true;
      case 'localizationFillMissing':
              await this.localizationHandler.fillMissingFromTemplate();
        return true;
      case 'initLocalizationWorkspace':
              await this.localizationHandler.initWorkspace();
        return true;
      case 'runGenL10n':
              await this.localizationHandler.runGenL10n();
        return true;
      case 'generateAiTranslatePrompt':
              this.localizationHandler.generateAiPrompt(String(message.targetLocale));
        return true;
      default:
        return false;
    }
  }

  /** The SslDoctor panel commands. Returns true when it handled the message. */
  async dispatchSslDoctorCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'checkNetworkSecurityStatus':
              await this.sslDoctorHandler.fetchStatus();
        return true;
      case 'applyNetworkSecurityConfig':
              await this.sslDoctorHandler.applyNetworkSecurityConfig();
        return true;
      case 'generateDevHttpOverridesFile':
              await this.sslDoctorHandler.generateDevHttpOverrides();
        return true;
      default:
        return false;
    }
  }
}
