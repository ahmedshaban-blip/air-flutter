/**
 * Sidebar controller - the shared state, the device poll and the message post.
 *
 * Holds the sidebar's services and cached state, polls the connected device, and pushes state
 * to the webview. Extracted verbatim from ./index.ts; SidebarController extends this class, so
 * the methods the extension calls keep their names and signatures.
 */

import { getSidebarWebviewHtml } from './sidebarHtml'
import * as vscode from 'vscode'
import { AndroidDeviceManager } from '../../domain/android-device-manager'
import { DeviceToolsService } from '../../domain/device-tools'
import { LogcatService } from '../../domain/logcat'
import { AppStateWiper } from '../../domain/app-state-wiper'
import { LocalhostBridge } from '../../domain/localhost-bridge'
import { NetworkManager } from '../../domain/network-manager'
import { MirroringState } from '../../domain/mirror-profile'

export abstract class SidebarControllerBase {
  /** Refresh the localhost bridge after a poll. Implemented by the controller. */
  protected abstract refreshLocalhostBridge(): Promise<void>;

  protected view?: vscode.WebviewView
  protected readonly deviceManager: AndroidDeviceManager
  protected readonly deviceTools: DeviceToolsService
  protected readonly logcat: LogcatService
  protected readonly wiper: AppStateWiper
  protected readonly localhostBridge: LocalhostBridge

  protected infoTimer?: NodeJS.Timeout
  protected infoInFlight = false
  protected watchedSerial?: string
  protected lastInfoJson = ''
  protected lastRecordingState: { isRecording: boolean; duration: number } = { isRecording: false, duration: 0 }
  protected lastMirroringState: MirroringState = { isMirroring: false, displayOff: false }
  /** Last package the user confirmed for the watched device, shown in the UI. */
  protected lastWipePackage?: string
  protected lastOfflineState = false
  protected lastSimStateJson = ''

  constructor(
    protected readonly context: vscode.ExtensionContext,
    deviceManager = new AndroidDeviceManager(context.globalState),
    localhostBridge = new LocalhostBridge(context.globalState, deviceManager)
  ) {
    this.deviceManager = deviceManager
    this.localhostBridge = localhostBridge
    this.deviceTools = new DeviceToolsService(context.globalState, this.deviceManager)
    this.logcat = new LogcatService(context.globalState)
    this.wiper = new AppStateWiper(context.globalState, this.deviceManager)
    context.subscriptions.push(
      this.localhostBridge.onDidChange(() => this.pushLocalhostBridgeState())
    )
  }

  public updateRecordingState(isRecording: boolean, duration: number): void {
    this.lastRecordingState = { isRecording, duration }
    this.view?.webview.postMessage({
      command: 'recordingState',
      isRecording,
      duration
    })
  }

  public updateMirroringState(state: MirroringState): void {
    this.lastMirroringState = state
    this.view?.webview.postMessage({ command: 'mirroringState', ...state })
  }

  public updateOfflineState(isOffline: boolean): void {
    this.lastOfflineState = isOffline
    this.post({
      command: 'offlineState',
      isOffline
    })
  }

  protected async pollDeviceInfo(force = false): Promise<void> {
    if (!this.view || this.infoInFlight) {
      return
    }

    this.infoInFlight = true
    try {
      const serial = await this.deviceTools.listConnectedSerial()

      if (!serial) {
        if (force || this.watchedSerial) {
          const disconnectedSerial = this.watchedSerial
          this.watchedSerial = undefined
          this.lastInfoJson = ''
          this.lastSimStateJson = ''
          this.lastWipePackage = undefined
          this.post({ command: 'deviceInfo', info: null })
          this.pushWipeState()
          if (disconnectedSerial) {
            await this.localhostBridge.cleanupDevice(disconnectedSerial)
          }
          this.pushLocalhostBridgeState()
          if (this.lastOfflineState) {
            this.updateOfflineState(false)
          }
        }
        return
      }

      if (this.watchedSerial !== serial) {
        this.watchedSerial = serial
        this.lastInfoJson = ''
        // A different phone is now active; its remembered package no longer applies.
        this.lastWipePackage = undefined
        this.pushWipeState()
        await this.refreshLocalhostBridge()
      }

      const info = await this.deviceTools.getDeviceInfo(serial)
      const json = JSON.stringify(info)
      if (json !== this.lastInfoJson) {
        this.lastInfoJson = json
        this.post({ command: 'deviceInfo', info })
      }
      void this.checkDeviceOfflineState(serial)
    } catch {
      // Device disappeared mid-read; the next tick will report it as absent.
      this.post({ command: 'deviceInfo', info: null })
    } finally {
      this.infoInFlight = false
    }
  }

  protected async checkDeviceOfflineState(serial: string): Promise<void> {
    try {
      const adb = await this.deviceManager.getADBExecutable()
      if (!adb) return
      const netState = await NetworkManager.getNetworkState(adb, serial)
      if (netState.isOffline !== this.lastOfflineState) {
        this.updateOfflineState(netState.isOffline)
      }

      // Tell the sidebar how many temporary network modes are live, so the
      // Restore-network tool can present itself as idle vs active with a count.
      const summary = NetworkManager.summarizeSimulation(netState)
      const json = JSON.stringify(summary)
      if (json !== this.lastSimStateJson) {
        this.lastSimStateJson = json
        this.post({
          command: 'networkSimState',
          data: { isOffline: netState.isOffline, summary }
        })
      }
    } catch {
      // Background check failure ignored
    }
  }

  protected stopInfoPolling(): void {
    this.infoTimer = undefined
  }

  protected pushLogState(): void {
    this.post({
      command: 'logStatus',
      running: this.logcat.isRunning,
      serial: this.logcat.getSerial(),
      file: this.logcat.logFilePath,
      priority: this.logcat.getPriority(),
      lines: this.logcat.buffer.slice(-400)
    })
  }

  protected pushWipeState(): void {
    let packageId = this.lastWipePackage
    if (!packageId) {
      const projectPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
      const detected = projectPath ? AppStateWiper.readApplicationId(projectPath) : undefined
      if (detected && !AppStateWiper.isLikelySystemPackage(detected)) {
        packageId = detected
      }
    }
    this.post({ command: 'wipeState', packageId: packageId || '' })
  }

  protected pushLocalhostBridgeState(): void {
    this.post({
      command: 'localhostBridgeState',
      deviceId: this.watchedSerial || '',
      rules: this.watchedSerial
        ? this.localhostBridge.getRules().filter(rule => rule.deviceId === this.watchedSerial)
        : []
    })
  }

  protected post(message: Record<string, unknown>): void {
    void this.view?.webview.postMessage(message)
  }

  protected html(webview: vscode.Webview, styleUri: vscode.Uri, scriptUri: vscode.Uri): string {
    const version = this.context.extension.packageJSON.version as string;
    return getSidebarWebviewHtml(webview, styleUri, scriptUri, version, this.context.extensionPath);
  }
}
