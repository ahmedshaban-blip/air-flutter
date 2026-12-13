import * as vscode from 'vscode'
import { LocalhostBridge } from '../../domain/localhost-bridge'
import { DeviceToolsService } from '../../domain/device-tools'

/**
 * What the localhost bridge tools need from the controller: the bridge it already built, its
 * bound helpers, and accessors for the serial it is watching.
 */
export interface SidebarLocalhostBridgeHost {
  localhostBridge: LocalhostBridge;
  deviceTools: DeviceToolsService;
  post(message: Record<string, unknown>): void;
  pushLocalhostBridgeState(): void;
  getWatchedSerial(): string | undefined;
  setWatchedSerial(value: string | undefined): void;
}

/** The localhost bridge commands: inspect, apply, refresh, remove, remove all. */
export class SidebarLocalhostBridgeTools {
  private readonly host: SidebarLocalhostBridgeHost;
  private readonly localhostBridge: LocalhostBridge;
  private readonly deviceTools: DeviceToolsService;
  private readonly post: (message: Record<string, unknown>) => void;
  private readonly pushLocalhostBridgeState: () => void;

  constructor(host: SidebarLocalhostBridgeHost) {
    this.host = host;
    this.localhostBridge = host.localhostBridge;
    this.deviceTools = host.deviceTools;
    this.post = host.post;
    this.pushLocalhostBridgeState = host.pushLocalhostBridgeState;
  }

  private get watchedSerial(): string | undefined {
    return this.host.getWatchedSerial();
  }

  private set watchedSerial(value: string | undefined) {
    this.host.setWatchedSerial(value);
  }

  async refreshLocalhostBridge(): Promise<void> {
    if (!this.watchedSerial) {
      this.pushLocalhostBridgeState()
      return
    }
    try {
      await this.localhostBridge.refreshDevice(this.watchedSerial)
      this.pushLocalhostBridgeState()
    } catch (error) {
      this.reportLocalhostBridgeError('Could not inspect reverse ports', error)
    }
  }

  async runLocalhostBridge(
    action: 'apply' | 'remove' | 'removeAll',
    port?: number
  ): Promise<void> {
    const serial = this.watchedSerial || await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.reportLocalhostBridgeError('Localhost Bridge', new Error('No online phone found.'))
      return
    }

    this.post({ command: 'toolBusy', tool: 'localhostBridge', busy: true })
    try {
      if (action === 'apply') {
        await this.localhostBridge.apply(serial, Number(port))
      } else if (action === 'remove') {
        await this.localhostBridge.remove(serial, Number(port))
      } else {
        await this.localhostBridge.removeAll(serial)
      }
      const message = action === 'apply'
        ? `Localhost tcp:${port} linked to ${serial}.`
        : action === 'remove'
          ? `Unlinked tcp:${port} from ${serial}.`
          : `Removed all reverse ports from ${serial}.`
      this.post({ command: 'toolResult', ok: true, message })
      vscode.window.showInformationMessage(message)
    } catch (error) {
      this.reportLocalhostBridgeError('Localhost Bridge failed', error)
    } finally {
      this.post({ command: 'toolBusy', tool: 'localhostBridge', busy: false })
    }
  }

  private reportLocalhostBridgeError(prefix: string, error: unknown): void {
    const detail = error instanceof Error ? error.message : String(error)
    const message = `${prefix}: ${detail}`
    this.post({ command: 'toolResult', ok: false, message })
    vscode.window.showErrorMessage(message)
  }
}
