import * as vscode from 'vscode';
import { BuildRunnerService, BuildRunnerStatus, assertShellSafeBuildFilter } from '../../../domain/build-runner';
import { PanelHandlerContext } from './panelCompatHandler';
import { runVisibleTask } from '../../../infra/vscode/run-visible-task';

/** How much of a run's output is kept so a reopened panel can show what happened. */
const MAX_REPLAY_CHUNKS = 400;
const MAX_REPLAY_CHARS = 64 * 1024;

export class PanelBuildRunnerHandler {
  private readonly service: BuildRunnerService;
  private disposeLogListener?: () => void;
  private disposeStatusListener?: () => void;
  private readonly logHistory: { chunk: string; isError: boolean }[] = [];
  private logHistoryChars = 0;

  /**
   * The one service every panel shares.
   *
   * A panel is created and destroyed as the user opens and closes it, but the
   * build_runner it started keeps running. One service for the whole extension
   * is what lets the next panel see that build: a service owned by the handler
   * would die with the panel that created it.
   */
  private static sharedService: BuildRunnerService | undefined;

  private static getSharedService(): BuildRunnerService {
    if (!PanelBuildRunnerHandler.sharedService) {
      PanelBuildRunnerHandler.sharedService = new BuildRunnerService();
    }
    return PanelBuildRunnerHandler.sharedService;
  }

  constructor(
    private readonly ctx: PanelHandlerContext,
    service?: BuildRunnerService
  ) {
    this.service = service ?? PanelBuildRunnerHandler.getSharedService();
    this.subscribe();
  }

  private subscribe(): void {
    if (this.disposeLogListener || this.disposeStatusListener) return;
    this.disposeLogListener = this.service.onLog((chunk, isError) => {
      this.remember(chunk, isError);
      this.postLog(chunk, isError);
    });
    this.disposeStatusListener = this.service.onStatus(status => {
      this.postStatus(status);
    });
  }

  private unsubscribe(): void {
    this.disposeLogListener?.();
    this.disposeStatusListener?.();
    this.disposeLogListener = undefined;
    this.disposeStatusListener = undefined;
  }

  /**
   * Starts forwarding the service to the panel.
   *
   * Called every time a panel is created. The service itself outlives the panel:
   * a build that was running when the panel closed keeps running, so the next
   * panel must be able to see it, which is why this is idempotent and why the
   * current status and the buffered output are sent on attach.
   */
  public attach(): void {
    const alreadySubscribed = Boolean(this.disposeLogListener || this.disposeStatusListener);
    this.subscribe();
    if (!alreadySubscribed) {
      for (const entry of this.logHistory) {
        this.postLog(entry.chunk, entry.isError);
      }
    }
    this.postStatus(this.service.getStatus());
  }

  /**
   * Stops forwarding to the panel without touching the process.
   *
   * This is what a panel close does: the build_runner keeps running and the
   * panel says so, rather than killing work the user started.
   */
  /**
   * Stops forwarding, and nothing else. This is what a panel close does: the
   * build the user started keeps running, and the next panel attaches to it.
   */
  public dispose(): void {
    this.unsubscribe();
  }

  /** An alias kept for the controller's panel-close path. */
  public detach(): void {
    this.dispose();
  }

  /** Stop listening and stop the process. Only for extension deactivation. */
  public shutdown(): void {
    this.unsubscribe();
    this.service.stop();
  }

  public isRunning(): boolean {
    return this.service.isRunning();
  }

  public getStatus(): BuildRunnerStatus {
    return this.service.getStatus();
  }

  public async startBuildRunner(options: {
    watch?: boolean;
    deleteConflictingOutputs?: boolean;
    buildFilter?: string;
  }): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    try {
      await this.service.start({
        cwd,
        watch: options.watch,
        deleteConflictingOutputs: options.deleteConflictingOutputs,
        buildFilter: options.buildFilter
      });
      const mode = options.watch ? 'Watching' : 'Building';
      this.ctx.postStatus(`Build Runner: ${mode} started...`, 'info');
    } catch (err: any) {
      this.ctx.showErrorMessage(`Build Runner error: ${err.message}`);
    }
  }

  public stopBuildRunner(): void {
    const stopped = this.service.stop();
    if (stopped) {
      this.ctx.postStatus('Build Runner stopped.', 'info');
    } else {
      this.ctx.postStatus('Build Runner is not running.', 'info');
    }
  }

  public clearBuildRunnerCache(): void {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const res = this.service.clearCache(cwd);
    if (res.ok) {
      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');
      this.postLog(`\n[Cache Cleanup] ${res.message}\n`, false);
    } else {
      this.ctx.showErrorMessage(res.message);
      this.ctx.postStatus(res.message, 'error');
      this.postLog(`\n[Cache Cleanup] ${res.message}\n`, true);
    }
  }

  /**
   * Runs build_runner in a dedicated terminal.
   *
   * The terminal is a shell, so the filter is held to the characters a glob is
   * made of before it becomes part of the command line, and both options the
   * cockpit shows (watch mode and --delete-conflicting-outputs) are honoured.
   */
  public async openInTerminal(watch: boolean, filter?: string, deleteConflictingOutputs?: boolean): Promise<void> {
    const cwd = this.ctx.getInitialProjectPath();
    if (!cwd) {
      this.ctx.showErrorMessage('No Flutter project workspace is open.');
      return;
    }

    const command = watch ? 'watch' : 'build';
    let cmd = `dart run build_runner ${command}`;
    if (deleteConflictingOutputs !== false) {
      cmd += ' --delete-conflicting-outputs';
    }
    if (filter && filter.trim().length > 0) {
      let safeFilter: string;
      try {
        safeFilter = assertShellSafeBuildFilter(filter);
      } catch (err: any) {
        this.ctx.showErrorMessage(err.message);
        return;
      }
      cmd += ` --build-filter="${safeFilter}"`;
    }

    try {
      await runVisibleTask(`Build Runner (${command})`, cmd, cwd);
    } catch (err: any) {
      this.ctx.showErrorMessage(err.message);
    }
  }

  private remember(chunk: string, isError: boolean): void {
    this.logHistory.push({ chunk, isError });
    this.logHistoryChars += chunk.length;
    while (this.logHistory.length > MAX_REPLAY_CHUNKS || this.logHistoryChars > MAX_REPLAY_CHARS) {
      const dropped = this.logHistory.shift();
      if (!dropped) break;
      this.logHistoryChars -= dropped.chunk.length;
    }
  }

  private postLog(chunk: string, isError: boolean): void {
    this.ctx.getPanel()?.webview.postMessage({
      command: 'buildRunnerLog',
      chunk,
      isError
    });
  }

  private postStatus(status: BuildRunnerStatus): void {
    this.ctx.getPanel()?.webview.postMessage({
      command: 'buildRunnerStatus',
      status
    });
  }
}
