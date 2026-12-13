import * as vscode from 'vscode'
import { DeviceToolsService } from '../../domain/device-tools'
import { LogcatService, LogPriority, DEFAULT_LOG_PRIORITY } from '../../domain/logcat'

/**
 * What the logcat tools need from the controller: the services it already built, its bound
 * helpers, and the priority it remembers between runs.
 */
export interface SidebarLogcatHost {
  deviceTools: DeviceToolsService;
  logcat: LogcatService;
  post(message: Record<string, unknown>): void;
  pushLogState(): void;
  getPriority(): LogPriority;
  setPriority(value: LogPriority): void;
}

/** Starting and restoring the logcat stream from the sidebar. */
export class SidebarLogcatTools {
  private readonly host: SidebarLogcatHost;
  private readonly deviceTools: DeviceToolsService;
  private readonly logcat: LogcatService;
  private readonly post: (message: Record<string, unknown>) => void;
  private readonly pushLogState: () => void;

  constructor(host: SidebarLogcatHost) {
    this.host = host;
    this.deviceTools = host.deviceTools;
    this.logcat = host.logcat;
    this.post = host.post;
    this.pushLogState = host.pushLogState;
  }

  private get priority(): LogPriority {
    return this.host.getPriority();
  }

  private set priority(value: LogPriority) {
    this.host.setPriority(value);
  }

  async startLogcat(priority?: LogPriority): Promise<void> {
    const serial = await this.deviceTools.listConnectedSerial()
    if (!serial) {
      this.post({
        command: 'toolResult',
        ok: false,
        message: 'No online phone found. Connect one and try again.'
      })
      return
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
    if (!workspaceRoot) {
      this.post({ command: 'toolResult', ok: false, message: 'Open a folder to save the log.' })
      return
    }

    const resolved: LogPriority = priority === 'verbose' ? 'verbose' : DEFAULT_LOG_PRIORITY
      this.priority = resolved

    this.post({ command: 'toolResult', ok: true, message: '' })
    this.post({ command: 'logStatus', running: true, serial, file: undefined, priority: resolved })

    const file = await this.logcat.start(
      serial,
      workspaceRoot,
      {
        onLine: line => this.post({ command: 'logLines', lines: [line] }),
        onEnd: reason => {
          // An empty reason means the user asked to stop: stay quiet.
          this.post({
            command: 'logStatus',
            running: false,
            serial,
            priority: resolved,
            message: reason || undefined
          })
        }
      },
      resolved
    )

    this.post({ command: 'logStatus', running: true, serial, file, priority: resolved })
  }

  async restoreLogcat(): Promise<void> {
    await this.logcat.loadPersistedTail()
    this.pushLogState()
  }
}
