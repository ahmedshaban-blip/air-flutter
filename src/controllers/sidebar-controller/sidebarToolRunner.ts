import * as vscode from 'vscode'
import * as path from 'path'
import { NetworkManager } from '../../domain/network-manager'
import { isEmulatorSerial } from '../../domain/device-kind'
import { AndroidDeviceManager } from '../../domain/android-device-manager'
import { DeviceToolsService } from '../../domain/device-tools'
import {
  isMirrorAudioRoute,
  isMirrorPerformanceProfile,
  normalizeMirrorPerformanceProfile,
  MirroringState
} from '../../domain/mirror-profile'

/**
 * What the sidebar tool runner needs from the controller. Handlers and services are the same
 * instances; the controller's own methods arrive already bound; the two cached-info strings
 * arrive as accessors so a write here is a write on the controller.
 */
export interface SidebarToolHost {
  deviceManager: AndroidDeviceManager;
  deviceTools: DeviceToolsService;
  post(message: Record<string, unknown>): void;
  pollDeviceInfo(force?: boolean): Promise<void>;
  checkDeviceOfflineState(serial: string): Promise<void>;
  updateMirroringState(state: MirroringState): void;
  getLastInfoJson(): string;
  setLastInfoJson(value: string): void;
  getLastSimStateJson(): string;
  setLastSimStateJson(value: string): void;
}

/** The sidebar one-shot tools: screenshot, screen power, mirror, apk, text, wifi, network. */
export class SidebarToolRunner {
  private readonly host: SidebarToolHost;
  private readonly deviceManager: AndroidDeviceManager;
  private readonly deviceTools: DeviceToolsService;
  private readonly post: (message: Record<string, unknown>) => void;
  private readonly pollDeviceInfo: (force?: boolean) => Promise<void>;
  private readonly checkDeviceOfflineState: (serial: string) => Promise<void>;
  private readonly updateMirroringState: (state: MirroringState) => void;

  constructor(host: SidebarToolHost) {
    this.host = host;
    this.deviceManager = host.deviceManager;
    this.deviceTools = host.deviceTools;
    this.post = host.post;
    this.pollDeviceInfo = host.pollDeviceInfo;
    this.checkDeviceOfflineState = host.checkDeviceOfflineState;
    this.updateMirroringState = host.updateMirroringState;
  }

  private get lastInfoJson(): string {
    return this.host.getLastInfoJson();
  }

  private set lastInfoJson(value: string) {
    this.host.setLastInfoJson(value);
  }

  private get lastSimStateJson(): string {
    return this.host.getLastSimStateJson();
  }

  private set lastSimStateJson(value: string) {
    this.host.setLastSimStateJson(value);
  }

  async runScreenshot(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
    if (!workspaceRoot) {
      this.post({ command: 'toolResult', ok: false, message: 'Open a folder to save the image.' })
      return
    }

    this.post({ command: 'toolBusy', tool: 'screenshot', busy: true })
    try {
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .slice(0, 19)
      const safeSerial = serial.replace(/[^A-Za-z0-9]/g, '-')
      const destination = path.join(
        workspaceRoot,
        '.air-flutter',
        'screenshots',
        `${safeSerial}_${stamp}.png`
      )

      await this.deviceTools.captureScreenshot(serial, destination)
      this.post({
        command: 'toolResult',
        ok: true,
        message: 'Screenshot saved.',
        path: destination
      })

      const relative = path.relative(workspaceRoot, destination)
      const selection = await vscode.window.showInformationMessage(
        `Screenshot saved to ${relative}`,
        'Open',
        'Reveal'
      )
      if (selection === 'Open') {
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(destination))
      } else if (selection === 'Reveal') {
        await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(destination))
      }
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Screenshot failed: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'screenshot', busy: false })
    }
  }

  async runWakeScreen(): Promise<void> {
    this.post({ command: 'toolBusy', tool: 'wake', busy: true })
    try {
      const serial = await vscode.commands.executeCommand<string>('airFlutter.wakeScreen')
      this.post({
        command: 'toolResult',
        ok: true,
        message: `Screen woken for ${serial}.`
      })
      this.lastInfoJson = ''
      await this.pollDeviceInfo(true)
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Could not wake the screen: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'wake', busy: false })
    }
  }

  async runToggleScreenPower(): Promise<void> {
    this.post({ command: 'toolBusy', tool: 'wake', busy: true })
    try {
      const state = await vscode.commands.executeCommand<MirroringState>('airFlutter.toggleScreenPower')
      this.updateMirroringState(state)
      this.lastInfoJson = ''
      await this.pollDeviceInfo(true)
      this.post({
        command: 'toolResult',
        ok: true,
        message: state.displayOff ? 'Phone display turned off.' : 'Phone display woken.'
      })
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Could not change display power: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'wake', busy: false })
    }
  }

  async runMirror(
    mode?: string,
    audioRoute?: string,
    performanceProfile?: string
  ): Promise<void> {
    if (!isMirrorAudioRoute(audioRoute) || !isMirrorPerformanceProfile(performanceProfile)) {
      throw new Error('Choose a valid audio route and mirroring profile.')
    }
    let command: string
    if (mode === 'keyboard') {
      command = 'airFlutter.mirrorWithKeyboard'
    } else if (mode === 'standard') {
      command = 'airFlutter.startScreenMirroring'
    } else {
      throw new Error('Unknown mirroring mode.')
    }
    await vscode.commands.executeCommand(command, {
      audioRoute,
      performanceProfile: normalizeMirrorPerformanceProfile(performanceProfile)
    })
    this.post({ command: 'toolResult', ok: true, message: 'Mirroring session launched.' })
  }

  async runStopMirror(): Promise<void> {
    this.post({ command: 'toolBusy', tool: 'stopMirror', busy: true })
    try {
      await vscode.commands.executeCommand('airFlutter.stopScreenMirroring')
      this.post({ command: 'toolResult', ok: true, message: 'Screen mirroring stopped.' })
      this.lastInfoJson = ''
      await this.pollDeviceInfo(true)
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Could not stop mirror: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'stopMirror', busy: false })
    }
  }

  async runInstallApk(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    const files = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      openLabel: 'Install APK to device',
      filters: { 'Android Package': ['apk'] }
    })

    if (!files || !files[0]) {
      return
    }

    const apkPath = files[0].fsPath
    const apkName = path.basename(apkPath)

    this.post({ command: 'toolBusy', tool: 'installApk', busy: true })
    this.post({ command: 'toolResult', ok: true, message: `Installing ${apkName}…` })

    try {
      await this.deviceTools.installApk(serial, apkPath)
      this.post({ command: 'toolResult', ok: true, message: `Installed ${apkName} successfully!` })
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Install failed: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'installApk', busy: false })
    }
  }

  async runSendText(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    const clipboardText = await vscode.env.clipboard.readText()
    const input = await vscode.window.showInputBox({
      prompt: 'Enter text to send to active field on phone (or press Enter to send clipboard)',
      value: clipboardText || '',
      placeHolder: 'Text to send to phone'
    })

    if (input === undefined) {
      return
    }

    const textToSend = input || clipboardText
    if (!textToSend) {
      this.post({ command: 'toolResult', ok: false, message: 'No text provided.' })
      return
    }

    this.post({ command: 'toolBusy', tool: 'sendText', busy: true })
    try {
      await this.deviceTools.sendText(serial, textToSend)
      this.post({ command: 'toolResult', ok: true, message: 'Text sent to phone input.' })
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Failed to send text: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'sendText', busy: false })
    }
  }

  async runFixWifi(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    if (isEmulatorSerial(serial)) {
      // Restoring wireless ADB is meaningless on an AVD; the tool is hidden for
      // emulators, so this is defence in depth for a stale/duplicated click.
      this.post({
        command: 'toolResult',
        ok: false,
        message: 'Fix Wi-Fi restores wireless ADB and does not apply to an emulator.'
      })
      return
    }

    const confirm = await vscode.window.showWarningMessage(
      `Re-heal wireless access on ${serial}? The phone reboots and drops off the network for about a minute.`,
      { modal: true },
      'Reboot and re-heal'
    )
    if (confirm !== 'Reboot and re-heal') {
      return
    }

    this.post({ command: 'toolBusy', tool: 'wifi', busy: true })
    try {
      const endpoint = await this.deviceTools.healWifi(serial, message =>
        this.post({ command: 'toolProgress', tool: 'wifi', message })
      )
      this.post({
        command: 'toolResult',
        ok: true,
        message: `Wireless access restored on ${endpoint}.`,
        path: endpoint
      })
      await vscode.commands.executeCommand('airFlutter.openFlutterPanel')
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Wi-Fi heal failed: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'wifi', busy: false })
    }
  }

  /**
   * Restore the device's network to its own defaults from the sidebar. Uses the
   * same shared implementation as the Network & Screen State Lab so both surfaces
   * can never drift. Targets the active serial, phone or emulator.
   */
  async runResetNetworkDefaults(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    this.post({ command: 'toolBusy', tool: 'restoreNetwork', busy: true })
    try {
      const adb = await this.deviceManager.getADBExecutable()
      const { failedSteps } = await NetworkManager.restoreDefaults(adb, serial)

      // Re-read immediately so the sidebar reflects the restored state.
      this.lastSimStateJson = ''
      await this.checkDeviceOfflineState(serial)

      if (failedSteps.length === 0) {
        this.post({ command: 'toolResult', ok: true, message: 'Network restored to defaults.' })
      } else {
        const detail = Array.from(new Set(failedSteps)).join(', ')
        this.post({
          command: 'toolResult',
          ok: false,
          message: `Partly restored — check: ${detail}`
        })
      }
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Restore failed: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'restoreNetwork', busy: false })
    }
  }
}
