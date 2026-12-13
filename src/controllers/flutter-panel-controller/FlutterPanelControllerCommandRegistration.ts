/**
 * Panel controller command registration - the airFlutter.* command palette chain, as one
 * registration function that takes the controller it registers against.
 *
 * Extracted verbatim from onInit in ./FlutterPanelController.ts. The class sits at the top of the
 * inheritance chain, so the controller it registers is `this` and every handler the chain wraps
 * is reached under its existing name. onInit still owns the two log lines and awaits this.
 */

import { FlutterPanelControllerUtilities } from './FlutterPanelControllerUtilities';
import { MirrorLaunchPreferences } from '../../domain/mirror-profile';

export abstract class FlutterPanelControllerCommandRegistration extends FlutterPanelControllerUtilities {
  protected async registerFlutterPanelCommands(): Promise<void> {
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
    
  }
}
