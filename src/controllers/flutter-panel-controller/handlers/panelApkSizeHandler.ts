import * as vscode from 'vscode';
import { ApkSizeAnalyzerService, ApkSizeDeltaService } from '../../../domain/apk-size-analyzer';
import { ApkSizeBaselineStore } from '../../../domain/apk-size-analyzer/baseline';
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
      this.analyze(defaultApks[0]);
    }
  }

  public analyze(apkPath: string): void {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    try {
      panel.webview.postMessage({
        command: 'apkSizeState',
        status: 'loading',
        message: 'Analyzing APK/AAB package structure…'
      });

      const report = this.service.analyzeApkFile(apkPath);

      // Compare against the last report for this project so the panel can say
      // what grew, then remember this one for next time.
      const projectPath = this.ctx.getInitialProjectPath() || '';
      const baseline = projectPath ? ApkSizeBaselineStore.get(projectPath, report.fileName) : undefined;
      const delta = baseline ? ApkSizeDeltaService.compare(baseline, report) : undefined;
      if (projectPath) ApkSizeBaselineStore.put(projectPath, report);

      panel.webview.postMessage({
        command: 'apkSizeState',
        status: 'success',
        report,
        delta,
        deltaText: delta ? ApkSizeDeltaService.describe(delta) : undefined
      });
      this.ctx.postStatus(`Analyzed APK: ${report.fileName} (${(report.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`, 'success');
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
      this.analyze(uris[0].fsPath);
    }
  }
}

