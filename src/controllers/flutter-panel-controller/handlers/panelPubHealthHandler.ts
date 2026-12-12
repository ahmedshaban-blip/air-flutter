import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { PubHealthService, PubspecSyntaxError, PubspecDiagnostics } from '../../../domain/pub-health';
import { PanelDeviceContext } from './panelNetworkHandler';
import { PanelPubHealthProjectHandler } from './panelPubHealthProjectHandler';

export class PanelPubHealthHandler extends PanelPubHealthProjectHandler {

  public async openModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const initial = this.resolveProjectPath();
    this.activeProjectPath = initial;

    panel.webview.postMessage({
      command: 'openPubHealthModal',
      data: {
        projectPath: initial || ''
      }
    });

    if (initial && fs.existsSync(path.join(initial, 'pubspec.yaml'))) {
      await this.checkHealth(initial);
    } else {
      panel.webview.postMessage({
        command: 'pubHealthState',
        status: 'error',
        error: `The current workspace (${initial ? path.basename(initial) : 'none'}) is not a Flutter project (missing pubspec.yaml). Click "Browse" to choose your Flutter app folder.`
      });
    }
  }

  public async checkHealth(targetPath?: string): Promise<void> {
    const panel = this.ctx.getPanel();
    const projectPath = targetPath || this.activeProjectPath || this.resolveProjectPath();

    if (!projectPath || !fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
      panel?.webview.postMessage({
        command: 'pubHealthState',
        status: 'error',
        error: 'No pubspec.yaml found in the current workspace. Click "Browse" to select your Flutter project.'
      });
      return;
    }

    try {
      panel?.webview.postMessage({
        command: 'pubHealthState',
        status: 'loading',
        message: 'Running flutter pub outdated --json…'
      });

      const summary = await this.service.checkHealth(projectPath);

      panel?.webview.postMessage({
        command: 'pubHealthState',
        status: 'success',
        summary,
        projectPath
      });
      this.ctx.postStatus(`Pub health check complete: ${summary.upgradableCount} upgradable, ${summary.majorUpdateCount} major updates`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const diagnostics = error instanceof PubspecSyntaxError
        ? error.diagnostics
        : PubHealthService.parsePubspecError(msg, projectPath);

      panel?.webview.postMessage({
        command: 'pubHealthState',
        status: 'error',
        error: msg,
        diagnostics
      });
      this.ctx.showErrorMessage(`Pub check: ${msg}`);
    }
  }

  public async selectProject(): Promise<void> {
    const uris = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: 'Select Flutter Project'
    });

    if (uris && uris.length > 0) {
      const selected = uris[0].fsPath;
      if (fs.existsSync(path.join(selected, 'pubspec.yaml'))) {
        this.activeProjectPath = selected;
        this.ctx.getPanel()?.webview.postMessage({
          command: 'pubHealthProjectPath',
          projectPath: selected
        });
        await this.checkHealth(selected);
      } else {
        this.ctx.showErrorMessage(`Selected folder "${path.basename(selected)}" does not contain a pubspec.yaml file.`);
      }
    }
  }

}
