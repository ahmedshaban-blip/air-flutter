import * as vscode from 'vscode'
import { AppStateWiper, WipeOperation } from '../../domain/app-state-wiper'
import { DeviceToolsService } from '../../domain/device-tools'

/**
 * What the wipe tools need from the controller: the services it already built, its bound
 * helpers, and accessors for the two strings it caches between runs.
 */
export interface SidebarWipeHost {
  deviceTools: DeviceToolsService;
  wiper: AppStateWiper;
  post(message: Record<string, unknown>): void;
  pollDeviceInfo(force?: boolean): Promise<void>;
  getLastInfoJson(): string;
  setLastInfoJson(value: string): void;
  getLastWipePackage(): string | undefined;
  setLastWipePackage(value: string | undefined): void;
}

/** The wipe flows: cache, databases, factory reset and app data, plus package resolution. */
export class SidebarWipeTools {
  private readonly host: SidebarWipeHost;
  private readonly deviceTools: DeviceToolsService;
  private readonly wiper: AppStateWiper;
  private readonly post: (message: Record<string, unknown>) => void;
  private readonly pollDeviceInfo: (force?: boolean) => Promise<void>;

  constructor(host: SidebarWipeHost) {
    this.host = host;
    this.deviceTools = host.deviceTools;
    this.wiper = host.wiper;
    this.post = host.post;
    this.pollDeviceInfo = host.pollDeviceInfo;
  }

  private get lastInfoJson(): string {
    return this.host.getLastInfoJson();
  }

  private set lastInfoJson(value: string) {
    this.host.setLastInfoJson(value);
  }

  private get lastWipePackage(): string | undefined {
    return this.host.getLastWipePackage();
  }

  private set lastWipePackage(value: string | undefined) {
    this.host.setLastWipePackage(value);
  }

  /**
   * Resolves the package to wipe, then runs the requested operation on the
   * watched device. The package comes from the webview when the user picked
   * one; otherwise it is auto-detected from android/app/build.gradle.
   */
  async runWipe(operation: WipeOperation, packageId?: string): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }

    let target = packageId || this.lastWipePackage
    if (!target) {
      target = await this.resolveWipePackage(serial)
      if (!target) {
        return
      }
    }

    const confirmed = await this.confirmWipe(operation, target, serial)
    if (!confirmed) {
      this.post({ command: 'toolResult', ok: true, message: 'Reset cancelled.' })
      return
    }

    this.post({ command: 'toolBusy', tool: 'wipe', busy: true })
    this.post({ command: 'toolProgress', message: `Resetting ${target} (${operation})…` })

    try {
      const result =
        operation === 'factory' || operation === 'all-data'
          ? await this.wiper.clearAllData(serial, target, { restart: true })
          : operation === 'cache'
            ? await this.wiper.clearCache(serial, target, { restart: true })
            : await this.wiper.clearDatabases(serial, target, { restart: true })

      this.lastWipePackage = target
      const detail = result.warnings.length > 0
        ? `${result.message} ${result.warnings.join(' ')}`
        : result.message

      this.post({
        command: 'toolResult',
        ok: result.warnings.length === 0,
        message: detail
      })
      this.post({ command: 'wipeState', packageId: target })
      this.lastInfoJson = ''
      await this.pollDeviceInfo(true)
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Reset failed: ${error instanceof Error ? error.message : String(error)}`
      })
    } finally {
      this.post({ command: 'toolBusy', tool: 'wipe', busy: false })
    }
  }

  async runPickWipePackage(): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({ command: 'toolResult', ok: false, message: 'No online phone found.' })
      return
    }
    const picked = await this.resolveWipePackage(serial)
    if (picked) {
      this.lastWipePackage = picked
      this.post({ command: 'wipeState', packageId: picked })
      this.post({ command: 'toolResult', ok: true, message: `Target package set to ${picked}.` })
    }
  }

  /**
   * Auto-detects the applicationId from the workspace, falling back to a picker
   * that lists installed third-party packages and a manual entry option.
   */
  private async resolveWipePackage(serial: string): Promise<string | undefined> {
    const projectPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
    const detected = projectPath ? AppStateWiper.readApplicationId(projectPath) : undefined

    const items: Array<vscode.QuickPickItem & { value?: string; action?: string }> = []
    if (detected && !AppStateWiper.isLikelySystemPackage(detected)) {
      items.push({
        label: `$(rocket) ${detected}`,
        description: 'detected from android/app/build.gradle',
        value: detected
      })
    }
    items.push({
      label: '$(list-unordered) Choose from installed packages…',
      description: 'pm list packages -3',
      action: 'list'
    })
    items.push({
      label: '$(pencil) Enter package manually…',
      description: 'type an applicationId',
      action: 'manual'
    })

    const choice = await vscode.window.showQuickPick(items, {
      title: 'Select the app package to reset',
      placeHolder: detected ? `Detected: ${detected}` : 'Pick a package for the Wiper',
      ignoreFocusOut: true
    })
    if (!choice) {
      return undefined
    }
    if (choice.value) {
      return choice.value
    }
    if (choice.action === 'manual') {
      return this.promptManualPackage(detected)
    }

    try {
      const installed = await this.wiper.listInstalledPackages(serial, true)
      if (installed.length === 0) {
        return this.promptManualPackage(detected)
      }
      const picked = await vscode.window.showQuickPick(
        installed.map(pkg => ({ label: `$(package) ${pkg.id}`, description: pkg.shortName, value: pkg.id })),
        { title: 'Installed packages on the device', ignoreFocusOut: true, matchOnDescription: true }
      )
      return picked?.value
    } catch (error) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: `Could not list packages: ${error instanceof Error ? error.message : String(error)}`
      })
      return undefined
    }
  }

  private async promptManualPackage(detected?: string): Promise<string | undefined> {
    const input = await vscode.window.showInputBox({
      title: 'Enter the applicationId to reset',
      prompt: 'For example com.example.myapp',
      value: detected || '',
      ignoreFocusOut: true,
      validateInput: value => {
        if (!AppStateWiper.isValidPackageId(value.trim())) {
          return 'Enter a valid Android package id (letters, digits, dots).'
        }
        if (AppStateWiper.isLikelySystemPackage(value.trim())) {
          return 'That looks like a system package and cannot be reset.'
        }
        return undefined
      }
    })
    const trimmed = input?.trim()
    return trimmed ? trimmed : undefined
  }

  private async confirmWipe(
    operation: WipeOperation,
    packageId: string,
    serial: string
  ): Promise<boolean> {
    const destructive = operation === 'factory' || operation === 'all-data'
    const label = destructive
      ? 'Factory reset (pm clear)'
      : operation === 'cache'
        ? 'Clear cache only'
        : 'Reset databases only'
    const detail = destructive
      ? `Erases ALL app data for ${packageId} on ${serial}, like a fresh install. This cannot be undone.`
      : `Targets ${operation === 'cache' ? 'cache/' : 'databases/'} for ${packageId} on ${serial}. Falls back to a full pm clear when the build is not debuggable.`

    const picked = await vscode.window.showWarningMessage(
      `${label} — ${packageId}?`,
      { modal: true, detail },
      destructive ? 'Erase everything' : 'Continue'
    )
    return picked === (destructive ? 'Erase everything' : 'Continue')
  }
}
