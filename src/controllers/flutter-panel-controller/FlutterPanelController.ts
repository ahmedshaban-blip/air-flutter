import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';
import { ADBBaseController } from '../adb-controller/ADBBaseController';
import { FlutterPanelControllerDeviceOps } from './FlutterPanelControllerDeviceOps';
import { ADBConnection } from '../../domain/adb-wrapper';
import * as appStateKeys from '../../config/global-state-keys';
import { ConsoleInterface } from '../../domain/console/console-interface';
import { NetHelpers } from '../../domain/net-helpers';
import {
  AndroidDevice,
  AndroidDeviceManager,
  NetworkDevice
} from '../../domain/android-device-manager';
import { DeviceToolsService } from '../../domain/device-tools';
import { MirrorOptions, ScreenMirrorManager } from '../../domain/screen-mirror';
import { ScreenPowerService } from '../../domain/screen-power';
import { MirrorLaunchPreferences, MirroringState } from '../../domain/mirror-profile';
import { WorkflowGenerator, WorkflowOptions } from '../../domain/workflow-generator';
import { WorkflowBuildTarget, WorkflowPlatform } from '../../domain/workflow-generator/workflowImporter';
import { FlavorManager } from '../../domain/flavor-manager';
import { IdentityPlatform } from '../../domain/app-identity-studio';
import { ScreenRecorder } from '../../domain/screen-recorder';
import { NetworkManager } from '../../domain/network-manager';
import { AgentScaffolder, AgentScaffoldOptions } from '../../domain/agent-scaffolder';
import { CompatibilityModule } from '../../features/compatibility';
import { CompatibilityEngine } from '../../features/compatibility/services/compatibilityEngine';
import { StackDiffItem } from '../../features/compatibility/models/types';
import { getPanelWebviewContent } from './views/panelHtml';
import { getTroubleshootingContent } from './views/troubleshootingHtml';
import { PanelCompatHandler, PanelHandlerContext } from './handlers/panelCompatHandler';
import { PanelFlavorHandler } from './handlers/panelFlavorHandler';
import { PanelAppIdentityHandler } from './handlers/panelAppIdentityHandler';
import { PanelNetworkHandler, PanelDeviceContext } from './handlers/panelNetworkHandler';
import { PanelWorkflowHandler } from './handlers/panelWorkflowHandler';
import { PanelAgentHandler } from './handlers/panelAgentHandler';
import { PanelMcpHandler } from './handlers/panelMcpHandler';
import { PanelSigningKeyHandler } from './handlers/panelSigningKeyHandler';
import { PanelAssetHandler } from './handlers/panelAssetHandler';
import { PanelCodeCleanupHandler } from './handlers/panelCodeCleanupHandler';
import { PanelPermissionHandler } from './handlers/panelPermissionHandler';
import { PanelAppStateHandler } from './handlers/panelAppStateHandler';
import { PanelDeepLinkHandler } from './handlers/panelDeepLinkHandler';
import { PanelStorageInspectorHandler } from './handlers/panelStorageInspectorHandler';
import { PanelDebugOverlaysHandler } from './handlers/panelDebugOverlaysHandler';
import { PanelMockGpsHandler } from './handlers/panelMockGpsHandler';
import { PanelApkSizeHandler } from './handlers/panelApkSizeHandler';
import { PanelPubHealthHandler } from './handlers/panelPubHealthHandler';
import { PanelBuildRunnerHandler } from './handlers/panelBuildRunnerHandler';
import { PanelIconSplashHandler } from './handlers/panelIconSplashHandler';
import { PanelDeviceEnvironmentHandler } from './handlers/panelDeviceEnvironmentHandler';
import { PanelLocalizationHandler } from './handlers/panelLocalizationHandler';
import { PanelSslDoctorHandler } from './handlers/panelSslDoctorHandler';
import { FlutterPanelControllerDispatch } from './FlutterPanelControllerDispatch';
import { SigningKeyOptions } from '../../domain/signing-key-generator';
import { AppStateWiper, WipeOperation } from '../../domain/app-state-wiper';
import { DeepLinkIntentStudio } from '../../domain/deep-link-intent-studio';
import { LocalhostBridge } from '../../domain/localhost-bridge';
import { runVisibleTask } from '../../infra/vscode/run-visible-task';

interface Device {
  id: string;
  name: string;
  status: 'online' | 'offline' | 'unauthorized';
  type: 'device' | 'emulator';
  transport: 'usb' | 'wireless' | 'emulator';
}

// FlutterCommand interface removed - using direct command mapping

export class FlutterPanelController extends FlutterPanelControllerDeviceOps {
  protected screenRecorder = new ScreenRecorder();
  protected recordingTimer?: NodeJS.Timeout;
  protected readonly _onRecordingStateChanged = new vscode.EventEmitter<{ isRecording: boolean; duration: number }>();
  public readonly onRecordingStateChanged = this._onRecordingStateChanged.event;
  protected readonly _onMirroringStateChanged = new vscode.EventEmitter<MirroringState>();
  public readonly onMirroringStateChanged = this._onMirroringStateChanged.event;
  private readonly _onOfflineStateChanged = new vscode.EventEmitter<boolean>();
  public readonly onOfflineStateChanged = this._onOfflineStateChanged.event;

  public notifyOfflineState(isOffline: boolean): void {
    this._onOfflineStateChanged.fire(isOffline);
  }

  public isRecording(): boolean {
    return this.screenRecorder.isRecording();
  }

  public getRecordingDuration(): number {
    return this.screenRecorder.getDurationSeconds();
  }
  private readonly extensionVersion: string;
  protected readonly compatHandler: PanelCompatHandler;
  protected readonly flavorHandler: PanelFlavorHandler;
  protected readonly appIdentityHandler: PanelAppIdentityHandler;
  protected readonly networkHandler: PanelNetworkHandler;
  protected readonly workflowHandler: PanelWorkflowHandler;
  protected readonly agentHandler: PanelAgentHandler;
  protected readonly mcpHandler: PanelMcpHandler;
  protected readonly signingKeyHandler: PanelSigningKeyHandler;
  protected readonly assetHandler: PanelAssetHandler;
  protected readonly codeCleanupHandler: PanelCodeCleanupHandler;
  protected readonly permissionHandler: PanelPermissionHandler;
  protected readonly appStateHandler: PanelAppStateHandler;
  protected readonly deepLinkHandler: PanelDeepLinkHandler;
  protected readonly storageInspectorHandler: PanelStorageInspectorHandler;
  protected readonly debugOverlaysHandler: PanelDebugOverlaysHandler;
  protected readonly mockGpsHandler: PanelMockGpsHandler;
  protected readonly apkSizeHandler: PanelApkSizeHandler;
  protected readonly pubHealthHandler: PanelPubHealthHandler;
  protected readonly buildRunnerHandler: PanelBuildRunnerHandler;
  protected readonly iconSplashHandler: PanelIconSplashHandler;
  protected readonly deviceEnvironmentHandler: PanelDeviceEnvironmentHandler;
  protected readonly localizationHandler: PanelLocalizationHandler;
  protected readonly sslDoctorHandler: PanelSslDoctorHandler;
  private readonly commands: FlutterPanelControllerDispatch;
  private operationSequence = 0;
  private initialLoadPending = false;

  constructor(
    context: vscode.ExtensionContext,
    deviceManager = new AndroidDeviceManager(context.globalState),
    localhostBridge = new LocalhostBridge(context.globalState, deviceManager)
  ) {
    super(context);
    
    // Initialize ADB connection
    const consoleInterface = new ConsoleInterface();
    const netHelper = new NetHelpers();
    this.adbConnection = new ADBConnection(consoleInterface, context.globalState, netHelper);
    this.deviceManager = deviceManager;
    this.deviceTools = new DeviceToolsService(context.globalState, this.deviceManager);
    this.localhostBridge = localhostBridge;
    context.subscriptions.push(
      this.localhostBridge.onDidChange(() => this.pushLocalhostBridgeState())
    );
    this.screenMirrorManager = new ScreenMirrorManager(context);
    this.screenMirrorManager.onMirroringStateChanged(event => {
      this.publishMirroringState(event.serial);
    });
    this.extensionVersion = (context.extension.packageJSON.version as string) || 'unknown';

    const handlerCtx: PanelDeviceContext = {
      getPanel: () => this.currentPanel,
      getInitialProjectPath: () => this.getInitialProjectPath(),
      postStatus: (msg, type) => this.postStatus(msg, type),
      showErrorMessage: msg => this.showErrorMessage(msg),
      showSuccessMessage: msg => this.showSuccessMessage(msg),
      openFlutterPanel: () => this.openFlutterPanel(),
      getActiveDeviceSerial: () => this.getActiveDeviceSerial(),
      getADBExecutable: () => this.deviceManager.getADBExecutable(),
      notifyOfflineState: isOffline => this.notifyOfflineState(isOffline)
    };

    this.compatHandler = new PanelCompatHandler(handlerCtx);
    this.flavorHandler = new PanelFlavorHandler(handlerCtx);
    this.appIdentityHandler = new PanelAppIdentityHandler(handlerCtx);
    this.networkHandler = new PanelNetworkHandler(handlerCtx);
    this.workflowHandler = new PanelWorkflowHandler(handlerCtx);
    this.agentHandler = new PanelAgentHandler(handlerCtx);
    this.mcpHandler = new PanelMcpHandler(handlerCtx);
    this.signingKeyHandler = new PanelSigningKeyHandler(handlerCtx);
    this.assetHandler = new PanelAssetHandler(handlerCtx);
    this.codeCleanupHandler = new PanelCodeCleanupHandler(handlerCtx);
    this.permissionHandler = new PanelPermissionHandler(handlerCtx);
    this.appStateHandler = new PanelAppStateHandler(handlerCtx, new AppStateWiper(context.globalState, this.deviceManager));
    this.deepLinkHandler = new PanelDeepLinkHandler(
      handlerCtx,
      context.workspaceState,
      context.globalState,
      new DeepLinkIntentStudio(() => this.deviceManager.getADBExecutable())
    );
    this.storageInspectorHandler = new PanelStorageInspectorHandler(handlerCtx);
    this.debugOverlaysHandler = new PanelDebugOverlaysHandler(handlerCtx);
    this.mockGpsHandler = new PanelMockGpsHandler(handlerCtx);
    this.apkSizeHandler = new PanelApkSizeHandler(handlerCtx);
    this.pubHealthHandler = new PanelPubHealthHandler(handlerCtx);
    this.buildRunnerHandler = new PanelBuildRunnerHandler(handlerCtx);
    this.iconSplashHandler = new PanelIconSplashHandler(handlerCtx);
    this.deviceEnvironmentHandler = new PanelDeviceEnvironmentHandler(handlerCtx);
    this.localizationHandler = new PanelLocalizationHandler(handlerCtx);
    this.sslDoctorHandler = new PanelSslDoctorHandler(handlerCtx);
    this.commands = new FlutterPanelControllerDispatch({
      mcpHandler: this.mcpHandler,
      networkHandler: this.networkHandler,
      assetHandler: this.assetHandler,
      codeCleanupHandler: this.codeCleanupHandler,
      permissionHandler: this.permissionHandler,
      deepLinkHandler: this.deepLinkHandler,
      storageInspectorHandler: this.storageInspectorHandler,
      debugOverlaysHandler: this.debugOverlaysHandler,
      mockGpsHandler: this.mockGpsHandler,
      apkSizeHandler: this.apkSizeHandler,
      pubHealthHandler: this.pubHealthHandler,
      buildRunnerHandler: this.buildRunnerHandler,
      iconSplashHandler: this.iconSplashHandler,
      deviceEnvironmentHandler: this.deviceEnvironmentHandler,
      localizationHandler: this.localizationHandler,
      sslDoctorHandler: this.sslDoctorHandler,
      currentPanel: () => this.currentPanel,
      networkDevices: () => this.networkDevices,
      getInitialProjectPath: this.getInitialProjectPath.bind(this),
      openWorkflowModal: this.openWorkflowModal.bind(this),
      selectWorkflowProject: this.selectWorkflowProject.bind(this),
      importWorkflowSettings: this.importWorkflowSettings.bind(this),
      detectLocalToolchain: this.detectLocalToolchain.bind(this),
      handleGenerateWorkflow: this.handleGenerateWorkflow.bind(this),
      handleConnectDevice: this.handleConnectDevice.bind(this),
      handleFlutterCommand: this.handleFlutterCommand.bind(this),
      refreshConnectedDevices: this.refreshConnectedDevices.bind(this),
      postStatus: this.postStatus.bind(this),
      handleConnectUSBDevice: this.handleConnectUSBDevice.bind(this),
      handleConnectNetworkDevice: this.handleConnectNetworkDevice.bind(this),
      setScrcpyPath: this.setScrcpyPath.bind(this),
      handleDisconnectDevice: this.handleDisconnectDevice.bind(this),
      handleMirrorDevice: this.handleMirrorDevice.bind(this),
      wakeDeviceScreen: this.wakeDeviceScreen.bind(this),
      toggleMirroredDisplay: this.toggleMirroredDisplay.bind(this),
      stopMirroring: this.stopMirroring.bind(this),
      openProxyModal: this.openProxyModal.bind(this),
      handleGetNetworkState: this.handleGetNetworkState.bind(this),
      handleSetProxy: this.handleSetProxy.bind(this),
      handleClearProxy: this.handleClearProxy.bind(this),
      handleSetPrivateDns: this.handleSetPrivateDns.bind(this),
      handleClearPrivateDns: this.handleClearPrivateDns.bind(this),
      handleWipe: this.handleWipe.bind(this),
      pickAppPackage: this.pickAppPackage.bind(this),
      openSigningKeyModal: this.openSigningKeyModal.bind(this),
      selectSigningKeyProject: this.selectSigningKeyProject.bind(this),
      createSigningKey: this.createSigningKey.bind(this),
      openFlavorsModal: this.openFlavorsModal.bind(this),
      selectFlavorsProject: this.selectFlavorsProject.bind(this),
      handleDetectFlavors: this.handleDetectFlavors.bind(this),
      handleSetupFlavors: this.handleSetupFlavors.bind(this),
      handleRunFlavor: this.handleRunFlavor.bind(this),
      handleBuildFlavorApk: this.handleBuildFlavorApk.bind(this),
      handleBuildAllFlavors: this.handleBuildAllFlavors.bind(this),
      openAppIdentityModal: this.openAppIdentityModal.bind(this),
      selectAppIdentityProject: this.selectAppIdentityProject.bind(this),
      handleDetectAppIdentity: this.handleDetectAppIdentity.bind(this),
      handlePlanAppIdentity: this.handlePlanAppIdentity.bind(this),
      handleApplyAppIdentity: this.handleApplyAppIdentity.bind(this),
      openAgentScaffoldModal: this.openAgentScaffoldModal.bind(this),
      selectAgentScaffoldProject: this.selectAgentScaffoldProject.bind(this),
      handleGenerateAgentScaffold: this.handleGenerateAgentScaffold.bind(this),
      openMcpHubModal: this.openMcpHubModal.bind(this),
      openCompatDoctorModal: this.openCompatDoctorModal.bind(this),
      selectCompatProject: this.selectCompatProject.bind(this),
      handleRunCompatDoctorScan: this.handleRunCompatDoctorScan.bind(this),
      handleApplyCompatUpgrades: this.handleApplyCompatUpgrades.bind(this),
      handleApplyCustomStack: this.handleApplyCustomStack.bind(this),
    });
  }

  async onInit() {
    console.log('🚀 FlutterPanelController: Initializing commands...')
    
    // Only register essential commands - remove all others
    this.registerCommand('airFlutter.openFlutterPanel', () => this.openFlutterPanel())
      .registerCommand('airFlutter.connectWirelessDevice', () => this.withNativeProgress('Connecting wireless device…', () => this.connectWirelessDevice()))
      .registerCommand('airFlutter.showConnectedDevices', () => this.withNativeProgress('Refreshing connected devices…', () => this.showConnectedDevices()))
      .registerCommand('airFlutter.showTroubleshootingGuide', () => this.showTroubleshootingGuide())
      .registerCommand('airFlutter.runFlutterDoctor', () => this.withNativeProgress('Running Flutter Doctor…', () => this.flutterDoctor()))
      .registerCommand('airFlutter.getPackages', () => this.withNativeProgress('Getting Flutter packages…', () => this.getPackages()))
      .registerCommand('airFlutter.upgradePackages', () => this.withNativeProgress('Upgrading Flutter packages…', () => this.upgradePackages()))
      .registerCommand('airFlutter.cleanProject', () => this.withNativeProgress('Cleaning Flutter project…', () => this.cleanProject()))
      .registerCommand('airFlutter.runFlutterApp', () => this.withNativeProgress('Running Flutter app…', () => this.runFlutterApp()))
      .registerCommand('airFlutter.buildAPK', () => this.withNativeProgress('Building APK…', () => this.buildAPK()))
      .registerCommand('airFlutter.buildAppBundle', () => this.withNativeProgress('Building App Bundle…', () => this.buildAAB()))
      .registerCommand('airFlutter.startScreenMirroring', (preferences?: MirrorLaunchPreferences) => this.withNativeProgress('Starting screen mirroring…', () => this.selectDeviceToMirror(preferences)))
      .registerCommand('airFlutter.mirrorWithScreenOff', (preferences?: MirrorLaunchPreferences) => this.withNativeProgress('Starting screen mirroring…', () => this.selectDeviceToMirror({ ...preferences, displayOff: true })))
      .registerCommand('airFlutter.mirrorWithKeyboard', (preferences?: MirrorLaunchPreferences) => this.withNativeProgress('Starting keyboard mirroring…', () => this.selectDeviceToMirror({ ...preferences, displayOff: true, hardwareKeyboard: true })))
      .registerCommand('airFlutter.mirrorWirelessDisplay', () => this.withNativeProgress('Starting virtual display…', () => this.selectDeviceToMirror({ wirelessDisplay: true })))
      .registerCommand('airFlutter.stopScreenMirroring', () => this.withNativeProgress('Stopping screen mirroring…', () => this.stopMirroring()))
      .registerCommand('airFlutter.wakeScreen', (deviceId?: string) => this.withNativeProgress('Waking phone display…', () => this.wakeDeviceScreen(deviceId)))
      .registerCommand('airFlutter.toggleScreenPower', () => this.withNativeProgress('Updating phone display…', () => this.toggleMirroredDisplay()))
      .registerCommand('airFlutter.installApk', () => this.withNativeProgress('Installing APK…', () => this.installApkToDevice()))
      .registerCommand('airFlutter.sendTextToDevice', () => this.withNativeProgress('Sending text to phone…', () => this.sendTextToDevice()))
      .registerCommand('airFlutter.setScrcpyPath', () => this.withNativeProgress('Checking scrcpy…', () => this.setScrcpyPath()))
      .registerCommand('airFlutter.generateWorkflow', () => this.openWorkflowModal())
      .registerCommand('airFlutter.openSigningKeyModal', () => this.openSigningKeyModal())
      .registerCommand('airFlutter.openFlavorsModal', () => this.withNativeProgress('Detecting Flutter flavors…', () => this.openFlavorsModal()))
      .registerCommand('airFlutter.openAppIdentityModal', () => this.withNativeProgress('Reading app identity…', () => this.openAppIdentityModal()))
      .registerCommand('airFlutter.openProxyModal', () => this.withNativeProgress('Reading network settings…', () => this.openProxyModal()))
      .registerCommand('airFlutter.toggleOfflineMode', () => this.withNativeProgress('Toggling offline mode…', () => this.networkHandler.handleToggleOffline()))
      .registerCommand('airFlutter.toggleSlowNetwork', () => this.withNativeProgress('Toggling network throttle…', () => this.networkHandler.handleSetNetworkThrottle('delay3s')))
      .registerCommand('airFlutter.toggleScreenRecording', () => this.withNativeProgress('Updating screen recording…', () => this.toggleScreenRecording()))
      .registerCommand('airFlutter.openAgentScaffoldingModal', () => this.openAgentScaffoldModal())
      .registerCommand('airFlutter.openCompatDoctorModal', () => this.withNativeProgress('Scanning Flutter compatibility…', () => this.openCompatDoctorModal()))
      .registerCommand('airFlutter.openMcpHub', () => this.openMcpHubModal())
      .registerCommand('airFlutter.resetAppState', () => this.withNativeProgress('Loading app state tools…', () => this.openAppStateQuickPick()))
      .registerCommand('airFlutter.clearAppCache', () => this.withNativeProgress('Clearing app cache…', () => this.handleWipe('cache')))
      .registerCommand('airFlutter.resetAppDatabases', () => this.withNativeProgress('Resetting app databases…', () => this.handleWipe('databases')))
      .registerCommand('airFlutter.factoryResetApp', () => this.withNativeProgress('Resetting app data…', () => this.handleWipe('factory')))
      .registerCommand('airFlutter.openStorageInspectorModal', (packageId?: string) => this.storageInspectorHandler.openModal(packageId))
      .registerCommand('airFlutter.openDebugOverlaysModal', () => this.debugOverlaysHandler.openModal())
      .registerCommand('airFlutter.toggleDebugPaint', () => this.debugOverlaysHandler.toggleOverlay('debugPaint'))
      .registerCommand('airFlutter.togglePerformanceOverlay', () => this.debugOverlaysHandler.toggleOverlay('performanceOverlay'))
      .registerCommand('airFlutter.toggleSlowAnimations', () => this.debugOverlaysHandler.toggleOverlay('slowAnimations'))
      .registerCommand('airFlutter.toggleRepaintRainbow', () => this.debugOverlaysHandler.toggleOverlay('repaintRainbow'))
      .registerCommand('airFlutter.openMockGpsModal', () => this.mockGpsHandler.openModal())
      .registerCommand('airFlutter.openApkSizeModal', () => this.apkSizeHandler.openModal())
      .registerCommand('airFlutter.openPubHealthModal', () => this.pubHealthHandler.openModal())
      .registerCommand('airFlutter.cleanCommentedCode', () => this.withNativeProgress('Scanning for commented-out Dart code…', () => this.codeCleanupHandler.runInteractiveCleanupQuickPick()))
      .registerCommand('airFlutter.openBuildRunner', async () => {
        await this.openFlutterPanel();
        this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: 'build-runner' });
      })
      .registerCommand('airFlutter.openIconSplashStudio', async () => {
        await this.openFlutterPanel();
        this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: 'icon-splash' });
      })
      .registerCommand('airFlutter.openDeviceEnvironment', async () => {
        await this.openFlutterPanel();
        this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: 'device-env' });
      })
      .registerCommand('airFlutter.openLocalizationStudio', async () => {
        await this.openFlutterPanel();
        this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: 'localization' });
      })
      .registerCommand('airFlutter.openSslDoctor', async () => {
        await this.openFlutterPanel();
        this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: 'ssl-proxy' });
      })
    
    console.log('✅ FlutterPanelController: Essential commands registered successfully')
  }

  private withNativeProgress<T>(title: string, task: () => Promise<T>): Thenable<T> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title,
        cancellable: false
      },
      task
    );
  }

  private getLocalResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      vscode.Uri.joinPath(this.context.extensionUri, 'src', 'webview'),
      vscode.Uri.file(path.join(this.context.extensionPath, 'media'))
    ];

    if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri);
      }
    }

    const initialProject = this.getInitialProjectPath();
    if (initialProject) {
      roots.push(vscode.Uri.file(initialProject));
    }

    return roots;
  }

  protected async openFlutterPanel() {
    console.log('🚀 FlutterPanelController: Opening Air Flutter Panel')
    
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (this.currentPanel) {
      console.log('📱 FlutterPanelController: Panel already exists, revealing...')
      this.currentPanel.reveal(column);
      return;
    }

    console.log('🆕 FlutterPanelController: Creating new webview panel...')
    this.currentPanel = vscode.window.createWebviewPanel(
      'airFlutterPanel',
      '🚀 Air Flutter - Wireless Debug & Run',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        enableCommandUris: true,
        localResourceRoots: this.getLocalResourceRoots(),
        enableForms: true,
        enableFindWidget: true
      }
    );

    // Announce the running extension version so a stale install is obvious
    setTimeout(() => {
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `Air Flutter v${this.extensionVersion} loaded`,
          type: 'info'
        });
      }
    }, 1000);

    this.currentPanel.webview.onDidReceiveMessage(
      async (message) => {
        console.log('📨 FlutterPanelController: Received command:', message?.command)
        const operationId = `panel-${++this.operationSequence}`;
        const trackOperation = this.shouldTrackOperation(message?.command);
        if (trackOperation) {
          this.postOperationLoading(operationId, message, true);
        }
        
        try {
          if (await this.commands.dispatchMcpCommand(message)) return;
          if (await this.commands.dispatchWorkflowCommand(message)) return;
          if (await this.commands.dispatchDeviceCommand(message)) return;
          if (await this.commands.dispatchMirrorCommand(message)) return;
          if (await this.commands.dispatchNetworkCommand(message)) return;
          if (await this.commands.dispatchAppStateCommand(message)) return;
          if (await this.commands.dispatchAssetCommand(message)) return;
          if (await this.commands.dispatchSigningKeyCommand(message)) return;
          if (await this.commands.dispatchFlavorsCommand(message)) return;
          if (await this.commands.dispatchAppIdentityCommand(message)) return;
          if (await this.commands.dispatchAgentScaffoldCommand(message)) return;
          if (await this.commands.dispatchCompatDoctorCommand(message)) return;
          if (await this.commands.dispatchCodeCleanupCommand(message)) return;
          if (await this.commands.dispatchPermissionCommand(message)) return;
          if (await this.commands.dispatchRuntimePermissionCommand(message)) return;
          if (await this.commands.dispatchDeepLinkCommand(message)) return;
          if (await this.commands.dispatchStorageInspectorCommand(message)) return;
          if (await this.commands.dispatchDebugOverlaysCommand(message)) return;
          if (await this.commands.dispatchMockGpsCommand(message)) return;
          if (await this.commands.dispatchApkSizeCommand(message)) return;
          if (await this.commands.dispatchPubHealthCommand(message)) return;
          if (await this.commands.dispatchBuildRunnerCommand(message)) return;
          if (await this.commands.dispatchIconSplashCommand(message)) return;
          if (await this.commands.dispatchDeviceEnvironmentCommand(message)) return;
          if (await this.commands.dispatchLocalizationCommand(message)) return;
          if (await this.commands.dispatchSslDoctorCommand(message)) return;
          switch (message.command) {
            case 'panelReady':
              this.currentPanel?.webview.postMessage({
                command: 'operationLoading',
                operationId: 'panel-initial-load',
                operation: 'initialLoad',
                loading: this.initialLoadPending
              });
              break;
            case 'selectTab':
              if (message.tab) {
                this.currentPanel?.webview.postMessage({ command: 'selectTab', tab: message.tab });
              }
              break;
            case 'installApk':
              await this.installApkToDevice();
              break;
            case 'sendText':
              await this.sendTextToDevice();
              break;
            case 'toggleScreenRecording':
              await this.toggleScreenRecording();
              break;
            case 'applyLocalhostBridge':
              await this.applyLocalhostBridge(message.deviceId, Number(message.port));
              break;
            case 'refreshLocalhostBridge':
              await this.refreshLocalhostBridge();
              break;
            case 'removeLocalhostBridge':
              await this.removeLocalhostBridge(message.deviceId, Number(message.port));
              break;
            case 'removeAllLocalhostBridges':
              await this.removeAllLocalhostBridges(message.deviceId);
              break;
            case 'showTroubleshootingGuide':
              console.log('🔧 FlutterPanelController: Showing troubleshooting guide...')
              await this.showTroubleshootingGuide();
              break;
            default:
              console.warn('⚠️ FlutterPanelController: Unknown message command:', message.command)
              break;
          }
        } catch (error) {
          console.error('❌ FlutterPanelController: Error handling message:', error)
          const errorMessage = error instanceof Error ? error.message : String(error)
          this.showErrorMessage(`Error handling message: ${errorMessage}`);
          
          // Send error to webview
          if (this.currentPanel) {
            this.currentPanel.webview.postMessage({
              command: 'addStatusMessage',
              message: `❌ Error: ${errorMessage}`,
              type: 'error'
            });
          }
        } finally {
          if (trackOperation) {
            this.postOperationLoading(operationId, message, false);
          }
        }
      }
    );

    this.initialLoadPending = true;
    // Register the host bridge first: webview modules send hydration requests as soon as their HTML executes.
    console.log('📝 FlutterPanelController: Setting webview HTML content...')
    this.currentPanel.webview.html = this.getWebviewContent(this.currentPanel);

    this.currentPanel.onDidDispose(() => {
      console.log('🗑️ FlutterPanelController: Panel disposed')
      this.mockGpsHandler.dispose();
      this.buildRunnerHandler.dispose();
      this.currentPanel = undefined;
    });

    // Initial state hydration uses the indicator already rendered in the HTML.
    // Network discovery can be slow (mDNS plus a LAN port scan), so the
    // overlay is cleared on a timeout as well: a slow scan must never leave the
    // panel stuck on its loading screen. Device lists keep streaming in as
    // their messages arrive once discovery finishes.
    console.log('🔄 FlutterPanelController: Performing initial device refresh...')
    const initialOperationId = 'panel-initial-load';
    const INITIAL_HYDRATION_TIMEOUT_MS = 8000;
    let hydrationSettled = false;
    const clearInitialLoading = () => {
      if (hydrationSettled) {
        return;
      }
      hydrationSettled = true;
      this.initialLoadPending = false;
      this.currentPanel?.webview.postMessage({
        command: 'operationLoading',
        operationId: initialOperationId,
        operation: 'initialLoad',
        loading: false
      });
    };
    const hydrationTimeout = setTimeout(clearInitialLoading, INITIAL_HYDRATION_TIMEOUT_MS);
    try {
      await this.refreshConnectedDevices();
      this.pushLocalhostBridgeState();
      this.publishMirroringState();
      await this.pushAppStatePackage();
      this.deepLinkHandler.load();
    } catch (error) {
      console.error('❌ FlutterPanelController: Initial hydration failed:', error);
    } finally {
      clearTimeout(hydrationTimeout);
      clearInitialLoading();
    }
    
    console.log('✅ FlutterPanelController: Panel opened successfully')
  }

  private getWebviewContent(panel: vscode.WebviewPanel): string {
    return getPanelWebviewContent(this.context, panel, this.extensionVersion);
  }

  protected async handleFlutterCommand(commandId: string) {
    console.log(`⚡ FlutterPanelController: handleFlutterCommand called for command ID: ${commandId}`)
    
    try {
      let commandToExecute = '';
      let commandName = '';
      
      // Map command IDs to actual commands
      switch (commandId) {
        case 'runFlutterDoctor':
          commandToExecute = 'flutter doctor';
          commandName = 'Flutter Doctor';
          break;
        case 'getPackages':
          commandToExecute = 'flutter pub get';
          commandName = 'Get Packages';
          break;
        case 'upgradePackages':
          commandToExecute = 'flutter pub upgrade';
          commandName = 'Upgrade Packages';
          break;
        case 'cleanProject':
          commandToExecute = 'flutter clean';
          commandName = 'Clean Project';
          break;
        case 'runApp':
          commandToExecute = 'flutter run';
          commandName = 'Run Flutter App';
          break;
        case 'buildAPK':
          commandToExecute = 'flutter build apk';
          commandName = 'Build APK';
          break;
        case 'buildAAB':
          commandToExecute = 'flutter build appbundle';
          commandName = 'Build AAB';
          break;
        case 'installApk':
          await this.installApkToDevice();
          return;
        case 'sendText':
          await this.sendTextToDevice();
          return;
        default:
          console.log(`❌ FlutterPanelController: Unknown command ID: ${commandId}`)
          this.showErrorMessage(`Unknown command: ${commandId}`);
          return;
      }

      console.log(`🚀 FlutterPanelController: Executing command: ${commandName} (${commandToExecute})`)
      
      // First send a message to the webview that we're processing the command
      if (this.currentPanel) {
        console.log(`📤 FlutterPanelController: Sending processing message to webview`);
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `⏳ Processing command: ${commandName}`,
          type: 'info'
        });
      }
      
      // Run as a VS Code task so completion reflects the real process exit,
      // rather than merely confirming that text was sent to a terminal.
      try {
        await runVisibleTask(commandName, commandToExecute, this.getInitialProjectPath() || undefined);
        console.log(`✅ FlutterPanelController: Command completed: ${commandToExecute}`);
        this.showSuccessMessage(`Completed: ${commandName}`);
        
        // Update webview with success message
        if (this.currentPanel) {
          console.log(`📤 FlutterPanelController: Sending success message to webview`);
          this.currentPanel.webview.postMessage({
            command: 'addStatusMessage',
            message: `✅ Successfully completed: ${commandName}`,
            type: 'success'
          });
        }
      } catch (terminalError) {
        console.error(`❌ FlutterPanelController: Terminal error:`, terminalError);
        const errorMessage = terminalError instanceof Error ? terminalError.message : String(terminalError)
        throw new Error(`Failed to create terminal: ${errorMessage}`);
      }
    } catch (error) {
      console.error(`❌ FlutterPanelController: Failed to execute command ${commandId}:`, error)
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.showErrorMessage(`Failed to execute command: ${errorMessage}`);
      
      // Update webview with error message
      if (this.currentPanel) {
        console.log(`📤 FlutterPanelController: Sending error message to webview`);
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `❌ Failed to execute: ${errorMessage}`,
          type: 'error'
        });
      }
    }
  }

  private shouldTrackOperation(command: unknown): command is string {
    return typeof command === 'string' && ![
      'panelReady',
      'loadDeepLinkStudio',
      'getWorkflowInitialPath'
    ].includes(command);
  }

  private postOperationLoading(
    operationId: string,
    message: Record<string, unknown>,
    loading: boolean
  ): void {
    this.currentPanel?.webview.postMessage({
      command: 'operationLoading',
      operationId,
      operation: message.command,
      target: message.commandId,
      loading
    });
  }

  protected getInitialProjectPath(): string {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (workspaceFolders && workspaceFolders.length > 0) {
      for (const folder of workspaceFolders) {
        if (fs.existsSync(path.join(folder.uri.fsPath, 'pubspec.yaml'))) {
          return folder.uri.fsPath;
        }
      }
      for (const folder of workspaceFolders) {
        const nested = this.findNestedFlutterProject(folder.uri.fsPath, 3);
        if (nested) {
          return nested;
        }
      }
      return workspaceFolders[0].uri.fsPath;
    }
    return '';
  }

  private findNestedFlutterProject(dir: string, depth = 3): string | null {
    if (depth < 0 || !fs.existsSync(dir)) return null;
    if (fs.existsSync(path.join(dir, 'pubspec.yaml'))) return dir;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && !['.git', 'node_modules', 'build', '.dart_tool', '.vscode', 'ios', 'android', 'windows', 'linux', 'macos', 'web'].includes(e.name)) {
          const sub = this.findNestedFlutterProject(path.join(dir, e.name), depth - 1);
          if (sub) return sub;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  private async handlePlanAppIdentity(message: {
    projectPath?: string;
    platforms?: IdentityPlatform[];
    appId?: string;
    displayName?: string;
    renameAndroidSource?: boolean;
  }) {
    return this.appIdentityHandler.handlePlan({
      projectPath: message.projectPath || this.getInitialProjectPath(),
      platforms: message.platforms || [],
      appId: message.appId,
      displayName: message.displayName,
      renameAndroidSource: message.renameAndroidSource
    });
  }

  private async handleApplyAppIdentity(message: {
    projectPath?: string;
    platforms?: IdentityPlatform[];
    appId?: string;
    displayName?: string;
    renameAndroidSource?: boolean;
  }) {
    return this.appIdentityHandler.handleApply({
      projectPath: message.projectPath || this.getInitialProjectPath(),
      platforms: message.platforms || [],
      appId: message.appId,
      displayName: message.displayName,
      renameAndroidSource: message.renameAndroidSource
    });
  }

  // --- App State Wiper Handler Delegations ---
  private async handleWipe(
    operation: WipeOperation,
    deviceId?: string,
    packageId?: string
  ) {
    return this.appStateHandler.handleWipeRequest(operation, deviceId, packageId);
  }

  private async openAppStateQuickPick(deviceId?: string) {
    await this.openFlutterPanel();
    return this.appStateHandler.openWipeQuickPick(deviceId);
  }

  private async pickAppPackage(deviceId?: string) {
    const serial = deviceId || this.getActiveDeviceSerial();
    if (!serial) {
      this.showErrorMessage('No online device connected.');
      return;
    }
    const packageId = await this.appStateHandler.pickPackageId(serial);
    if (packageId) {
      this.currentPanel?.webview.postMessage({
        command: 'appStatePackageSelected',
        deviceId: serial,
        packageId
      });
    } else {
      this.currentPanel?.webview.postMessage({
        command: 'appStateCancelled'
      });
    }
  }

  

  

  

  

  

  

  



























}
