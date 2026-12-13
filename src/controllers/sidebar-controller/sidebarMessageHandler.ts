import * as vscode from 'vscode'
import { LogPriority, LogcatService, DEFAULT_LOG_PRIORITY } from '../../domain/logcat'
import { WipeOperation } from '../../domain/app-state-wiper'
import { MirroringState } from '../../domain/mirror-profile'
import { SidebarToolRunner } from './sidebarToolRunner'
import { SidebarWipeTools } from './sidebarWipeTools'
import { SidebarLocalhostBridgeTools } from './sidebarLocalhostBridgeTools'
import { SidebarLogcatTools } from './sidebarLogcatTools'

export interface SidebarMessage {
  command?: string
  id?: string
  url?: string
  serial?: string
  filter?: string
  query?: string
  text?: string
  priority?: LogPriority
  operation?: WipeOperation
  packageId?: string
  port?: number
  mode?: string
  audioRoute?: string
  performanceProfile?: string
}

/**
 * What the message handler needs from the controller: its bound helpers, the runner objects it
 * already built, and accessors for every cached field the switch reads or writes. The bodies are
 * moved verbatim, so this file is the sidebar's 50-command switch and nothing else.
 */
export interface SidebarMessageHost {
  post(message: Record<string, unknown>): void;
  pollDeviceInfo(force?: boolean): Promise<void>;
  pushLogState(): void;
  pushLocalhostBridgeState(): void;
  pushWipeState(): void;
  updateMirroringState(state: MirroringState): void;
  updateOfflineState(isOffline: boolean): void;
  refreshLocalhostBridge(): Promise<void>;
  openCompatDoctorInPanel(): Promise<void>;
  getTools(): SidebarToolRunner;
  getWipeTools(): SidebarWipeTools;
  getLogcatTools(): SidebarLogcatTools;
  getBridgeTools(): SidebarLocalhostBridgeTools;
  logcat: LogcatService;
  getView(): vscode.WebviewView | undefined;
  getLastInfoJson(): string;
  setLastInfoJson(value: string): void;
  getLastMirroringState(): MirroringState;
  setLastMirroringState(value: MirroringState): void;
  getLastOfflineState(): boolean;
  setLastOfflineState(value: boolean): void;
  getLastRecordingState(): { isRecording: boolean; duration: number };
  setLastRecordingState(value: { isRecording: boolean; duration: number }): void;
  getLastWipePackage(): string | undefined;
  setLastWipePackage(value: string | undefined): void;
  getPriority(): LogPriority;
  setPriority(value: LogPriority): void;
}

/** The sidebar webview message switch, one arm per command. */
export class SidebarMessageHandler {
  private readonly host: SidebarMessageHost;
  readonly logcat: LogcatService;

  constructor(host: SidebarMessageHost) {
    this.host = host;
    this.logcat = host.logcat;
  }

  private get tools(): SidebarToolRunner {
    return this.host.getTools();
  }

  private get wipeTools(): SidebarWipeTools {
    return this.host.getWipeTools();
  }

  private get logcatTools(): SidebarLogcatTools {
    return this.host.getLogcatTools();
  }

  private get bridgeTools(): SidebarLocalhostBridgeTools {
    return this.host.getBridgeTools();
  }

  private get view(): vscode.WebviewView | undefined {
    return this.host.getView();
  }

  private get lastInfoJson(): string {
    return this.host.getLastInfoJson();
  }

  private set lastInfoJson(value: string) {
    this.host.setLastInfoJson(value);
  }

  private get lastMirroringState(): MirroringState {
    return this.host.getLastMirroringState();
  }

  private set lastMirroringState(value: MirroringState) {
    this.host.setLastMirroringState(value);
  }

  private get lastOfflineState(): boolean {
    return this.host.getLastOfflineState();
  }

  private set lastOfflineState(value: boolean) {
    this.host.setLastOfflineState(value);
  }

  private get lastRecordingState(): { isRecording: boolean; duration: number } {
    return this.host.getLastRecordingState();
  }

  private set lastRecordingState(value: { isRecording: boolean; duration: number }) {
    this.host.setLastRecordingState(value);
  }

  private get lastWipePackage(): string | undefined {
    return this.host.getLastWipePackage();
  }

  private set lastWipePackage(value: string | undefined) {
    this.host.setLastWipePackage(value);
  }

  private get priority(): LogPriority {
    return this.host.getPriority();
  }

  private set priority(value: LogPriority) {
    this.host.setPriority(value);
  }

  private post(message: Record<string, unknown>): void {
    this.host.post(message)
  }
  private async pollDeviceInfo(force?: boolean): Promise<void> {
    await this.host.pollDeviceInfo(force)
  }
  private pushLogState(): void {
    this.host.pushLogState()
  }
  private pushLocalhostBridgeState(): void {
    this.host.pushLocalhostBridgeState()
  }
  private pushWipeState(): void {
    this.host.pushWipeState()
  }
  private updateMirroringState(state: MirroringState): void {
    this.host.updateMirroringState(state)
  }
  private updateOfflineState(isOffline: boolean): void {
    this.host.updateOfflineState(isOffline)
  }
  private async refreshLocalhostBridge(): Promise<void> {
    await this.host.refreshLocalhostBridge()
  }
  private async openCompatDoctorInPanel(): Promise<void> {
    await this.host.openCompatDoctorInPanel()
  }

  async handleMessage(message: SidebarMessage): Promise<void> {
    switch (message.command) {
      case 'run':
        if (message.id) {
          await vscode.commands.executeCommand(message.id)
        }
        break
      case 'open':
        if (message.url) {
          await vscode.env.openExternal(vscode.Uri.parse(message.url))
        }
        break
      case 'ready':
        await this.pollDeviceInfo(true)
        this.pushLogState()
        this.pushWipeState()
        this.pushLocalhostBridgeState()
        this.view?.webview.postMessage({
          command: 'recordingState',
          isRecording: this.lastRecordingState.isRecording,
          duration: this.lastRecordingState.duration
        })
        this.updateMirroringState(this.lastMirroringState)
        this.updateOfflineState(this.lastOfflineState)
        break
      case 'refreshInfo':
        this.lastInfoJson = ''
        await this.pollDeviceInfo(true)
        break
      case 'startLogcat':
        await this.logcatTools.startLogcat(message.priority)
        break
      case 'stopLogcat':
        this.logcat.stop()
        this.pushLogState()
        break
      case 'setPriority':
        // Restart in place so the new priority takes effect immediately.
        if (this.logcat.isRunning) {
          await this.logcatTools.startLogcat(message.priority)
        } else {
          this.priority = message.priority === 'verbose' ? 'verbose' : DEFAULT_LOG_PRIORITY
          this.pushLogState()
        }
        break
      case 'applyFilter':
      case 'clearLog':
        // Filtering and clearing are view concerns; the host just acknowledges.
        break
      case 'copyLog':
        await vscode.env.clipboard.writeText(message.text ?? '')
        this.post({ command: 'toolResult', ok: true, message: 'Log copied to clipboard.' })
        break
      case 'openLogFile':
        if (this.logcat.logFilePath) {
          const document = await vscode.workspace.openTextDocument(this.logcat.logFilePath)
          await vscode.window.showTextDocument(document, { preview: false })
        }
        break
      case 'screenshot':
        await this.tools.runScreenshot()
        break
      case 'wakeScreen':
        await this.tools.runWakeScreen()
        break
      case 'toggleScreenPower':
        await this.tools.runToggleScreenPower()
        break
      case 'startMirror':
        await this.tools.runMirror(message.mode, message.audioRoute, message.performanceProfile)
        break
      case 'fixWifi':
        await this.tools.runFixWifi()
        break
      case 'resetNetworkDefaults':
        await this.tools.runResetNetworkDefaults()
        break
      case 'mirror':
        await vscode.commands.executeCommand('airFlutter.startScreenMirroring')
        break
      case 'mirrorOff':
        await vscode.commands.executeCommand('airFlutter.mirrorWithScreenOff')
        break
      case 'mirrorKeys':
        await vscode.commands.executeCommand('airFlutter.mirrorWithKeyboard')
        break
      case 'mirrorVirtual':
        await vscode.commands.executeCommand('airFlutter.mirrorWirelessDisplay')
        break
      case 'stopMirror':
        await this.tools.runStopMirror()
        break
      case 'installApk':
        await this.tools.runInstallApk()
        break
      case 'sendText':
        await this.tools.runSendText()
        break
      case 'workflow':
        await vscode.commands.executeCommand('airFlutter.generateWorkflow')
        break
      case 'signingKey':
        await vscode.commands.executeCommand('airFlutter.openSigningKeyModal')
        break
      case 'record':
        await vscode.commands.executeCommand('airFlutter.toggleScreenRecording')
        break
      case 'flavors':
        await vscode.commands.executeCommand('airFlutter.openFlavorsModal')
        break
      case 'proxy':
        await vscode.commands.executeCommand('airFlutter.openProxyModal')
        break
      case 'toggleOffline':
        await vscode.commands.executeCommand('airFlutter.toggleOfflineMode')
        break
      case 'toggleSlowNetwork':
        await vscode.commands.executeCommand('airFlutter.toggleSlowNetwork')
        break
      case 'agentEngine':
        await vscode.commands.executeCommand('airFlutter.openAgentScaffoldingModal')
        break
      case 'mcpHub':
        await vscode.commands.executeCommand('airFlutter.openMcpHub')
        break
      case 'compatDoctor':
        await this.openCompatDoctorInPanel()
        break
      case 'mockGps':
        await vscode.commands.executeCommand('airFlutter.openMockGpsModal')
        break
      case 'toggleDebugPaint':
        await vscode.commands.executeCommand('airFlutter.toggleDebugPaint')
        break
      case 'togglePerfOverlay':
        await vscode.commands.executeCommand('airFlutter.togglePerformanceOverlay')
        break
      case 'toggleSlowMotion':
        await vscode.commands.executeCommand('airFlutter.toggleSlowAnimations')
        break
      case 'toggleRepaintRainbow':
        await vscode.commands.executeCommand('airFlutter.toggleRepaintRainbow')
        break
      case 'debugOverlaysModal':
        await vscode.commands.executeCommand('airFlutter.openDebugOverlaysModal')
        break
      case 'inspectStorage':
        await vscode.commands.executeCommand('airFlutter.openStorageInspectorModal', this.lastWipePackage)
        break
      case 'apkSize':
        await vscode.commands.executeCommand('airFlutter.openApkSizeModal')
        break
      case 'pubHealth':
        await vscode.commands.executeCommand('airFlutter.openPubHealthModal')
        break
      case 'pushTester':
        await vscode.commands.executeCommand('airFlutter.openFlutterPanel')
        break
      case 'wipeApp':
        await this.wipeTools.runWipe(
          (message.operation as WipeOperation) || 'cache',
          message.packageId
        )
        break
      case 'pickWipePackage':
        await this.wipeTools.runPickWipePackage()
        break
      case 'applyLocalhostBridge':
        await this.bridgeTools.runLocalhostBridge('apply', message.port)
        break
      case 'refreshLocalhostBridge':
        await this.refreshLocalhostBridge()
        break
      case 'removeLocalhostBridge':
        await this.bridgeTools.runLocalhostBridge('remove', message.port)
        break
      case 'removeAllLocalhostBridges':
        await this.bridgeTools.runLocalhostBridge('removeAll')
        break
      default:
        break
    }
  }
}
