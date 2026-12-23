import * as vscode from 'vscode';
import { ApkSizeAnalyzerService } from '../../../domain/apk-size-analyzer';
import { PanelDeviceContext } from './panelNetworkHandler';

export class PanelApkSizeHandler {
  private readonly service = new ApkSizeAnalyzerService();

  constructor(private readonly ctx: PanelDeviceContext) {}

  public async openModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const projectPath = this.ctx.getInitialProjectPath();
    let defaultApks = projectPath ? ApkSizeAnalyzerService.findDefaultApks(projectPath) : [];

    if (defaultApks.length === 0 && vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        if (folder.uri.fsPath !== projectPath) {
          const found = ApkSizeAnalyzerService.findDefaultApks(folder.uri.fsPath);
          if (found.length > 0) {
            defaultApks = found;
            break;
          }
        }
      }
    }

    panel.webview.postMessage({
      command: 'openApkSizeModal',
      data: {
        defaultApks,
        projectPath: projectPath || ''
      }
    });

    if (defaultApks.length > 0) {
      await this.analyze(defaultApks[0]);
    }
  }

  /**
   * Analysis runs off the extension host's turn: the analyzer yields between
   * chunks so a large package no longer freezes the editor while it walks.
   */
  public async analyze(apkPath: string): Promise<void> {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    try {
      panel.webview.postMessage({
        command: 'apkSizeState',
        status: 'loading',
        message: 'Analyzing APK/AAB package structure…'
      });

      const report = await this.service.analyzeApkFileAsync(apkPath);

      panel.webview.postMessage({
        command: 'apkSizeState',
        status: 'success',
        report
      });
      const kind = report.layout === 'aab' ? 'App Bundle' : 'APK';
      this.ctx.postStatus(`Analyzed ${kind}: ${report.fileName} (${(report.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel.webview.postMessage({
        command: 'apkSizeState',
        status: 'error',
        error: msg
      });
      this.ctx.showErrorMessage(`APK size analysis failed: ${msg}`);
    }
  }

  public async pickAndAnalyze(): Promise<void> {
    const uris = await vscode.window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: {
        'Android Packages': ['apk', 'aab'],
        'All Files': ['*']
      },
      openLabel: 'Analyze Package'
    });

    if (uris && uris.length > 0) {
      await this.analyze(uris[0].fsPath);
    }
  }
}

