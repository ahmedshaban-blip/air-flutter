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
          if (await this.dispatchMcpCommand(message)) return;
          if (await this.dispatchWorkflowCommand(message)) return;
          if (await this.dispatchDeviceCommand(message)) return;
          if (await this.dispatchMirrorCommand(message)) return;
          if (await this.dispatchNetworkCommand(message)) return;
          if (await this.dispatchAppStateCommand(message)) return;
          if (await this.dispatchAssetCommand(message)) return;
          if (await this.dispatchSigningKeyCommand(message)) return;
          if (await this.dispatchFlavorsCommand(message)) return;
          if (await this.dispatchAppIdentityCommand(message)) return;
          if (await this.dispatchAgentScaffoldCommand(message)) return;
          if (await this.dispatchCompatDoctorCommand(message)) return;
          if (await this.dispatchCodeCleanupCommand(message)) return;
          if (await this.dispatchPermissionCommand(message)) return;
          if (await this.dispatchRuntimePermissionCommand(message)) return;
          if (await this.dispatchDeepLinkCommand(message)) return;
          if (await this.dispatchStorageInspectorCommand(message)) return;
          if (await this.dispatchDebugOverlaysCommand(message)) return;
          if (await this.dispatchMockGpsCommand(message)) return;
          if (await this.dispatchApkSizeCommand(message)) return;
          if (await this.dispatchPubHealthCommand(message)) return;
          if (await this.dispatchBuildRunnerCommand(message)) return;
          if (await this.dispatchIconSplashCommand(message)) return;
          if (await this.dispatchDeviceEnvironmentCommand(message)) return;
          if (await this.dispatchLocalizationCommand(message)) return;
          if (await this.dispatchSslDoctorCommand(message)) return;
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

  

  

  

  

  

  

  


  /**
   * The MCP Hub commands. Returns true when the message was one of them, so the main
   * dispatch does not have to know them.
   */
  private async dispatchMcpCommand(message: any): Promise<boolean> {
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
  private async dispatchWorkflowCommand(message: any): Promise<boolean> {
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
  private async dispatchDeviceCommand(message: any): Promise<boolean> {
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
                  : '🔎 Scan finished. No phone answered on port 5555 — plug the phone in via USB once and press "Connect wirelessly" to enable wireless ADB.',
                this.networkDevices.length > 0 ? 'success' : 'warning'
              );
        return true;
      case 'connectUsbDevice':
              await this.handleConnectUSBDevice(message.deviceId);
        return true;
      case 'connectNetworkDevice':
              await this.handleConnectNetworkDevice(message.endpoint);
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
  private async dispatchMirrorCommand(message: any): Promise<boolean> {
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
  private async dispatchNetworkCommand(message: any): Promise<boolean> {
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
  private async dispatchAppStateCommand(message: any): Promise<boolean> {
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
  private async dispatchAssetCommand(message: any): Promise<boolean> {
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
  private async dispatchSigningKeyCommand(message: any): Promise<boolean> {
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
  private async dispatchFlavorsCommand(message: any): Promise<boolean> {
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
  private async dispatchAppIdentityCommand(message: any): Promise<boolean> {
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
  private async dispatchAgentScaffoldCommand(message: any): Promise<boolean> {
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
  private async dispatchCompatDoctorCommand(message: any): Promise<boolean> {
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
  private async dispatchCodeCleanupCommand(message: any): Promise<boolean> {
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
  private async dispatchPermissionCommand(message: any): Promise<boolean> {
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
  private async dispatchRuntimePermissionCommand(message: any): Promise<boolean> {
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
  private async dispatchDeepLinkCommand(message: any): Promise<boolean> {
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
  private async dispatchStorageInspectorCommand(message: any): Promise<boolean> {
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
  private async dispatchDebugOverlaysCommand(message: any): Promise<boolean> {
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
  private async dispatchMockGpsCommand(message: any): Promise<boolean> {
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
  private async dispatchApkSizeCommand(message: any): Promise<boolean> {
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
  private async dispatchPubHealthCommand(message: any): Promise<boolean> {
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
  private async dispatchBuildRunnerCommand(message: any): Promise<boolean> {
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
  private async dispatchIconSplashCommand(message: any): Promise<boolean> {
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
  private async dispatchDeviceEnvironmentCommand(message: any): Promise<boolean> {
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
  private async dispatchLocalizationCommand(message: any): Promise<boolean> {
    switch (message.command) {
      case 'loadLocalizationMatrix':
              await this.localizationHandler.fetchMatrix();
        return true;
      case 'saveLocalizationEntry':
              await this.localizationHandler.saveKey(message);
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
  private async dispatchSslDoctorCommand(message: any): Promise<boolean> {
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
