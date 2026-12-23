import * as vscode from 'vscode';
import * as path from 'path';
import { AgentScaffolder, AgentScaffoldOptions } from '../../../domain/agent-scaffolder';
import { PanelHandlerContext } from './panelCompatHandler';

export class PanelAgentHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  public async openAgentScaffoldModal(targetPath?: string): Promise<void> {
    await this.ctx.openFlutterPanel();
    const initialPath = targetPath || this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();
    if (panel) {
      panel.webview.postMessage({
        command: 'openAgentScaffoldModal',
        projectPath: initialPath
      });
    }
  }

  public async selectAgentScaffoldProject(): Promise<void> {
    const folders = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select Project Directory for Agents'
    });

    if (folders && folders[0]) {
      const selectedPath = folders[0].fsPath;
      this.ctx.getPanel()?.webview.postMessage({
        command: 'agentScaffoldProjectPath',
        path: selectedPath
      });
    }
  }

  public async handleGenerateAgentScaffold(options: AgentScaffoldOptions): Promise<void> {
    try {
      this.ctx.postStatus('🤖 Scaffolding AI Agent specifications…', 'info');
      const workspaceRoot = this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      // Ask before replacing anything the user already has. The scaffold still
      // backs every replaced file up, but the user gets the choice first.
      const result = await AgentScaffolder.scaffold(options, workspaceRoot, {
        onExistingFiles: async ({ targetDir, existingFiles }) => {
          const choice = await vscode.window.showWarningMessage(
            `${existingFiles.length} file(s) already exist in ${path.basename(targetDir)}.`,
            {
              modal: true,
              detail:
                `${existingFiles.join(', ')}\n\n` +
                'Replace them and keep a timestamped backup of each one? Files you keep are left exactly as they are.'
            },
            'Replace and keep a backup',
            'Keep existing files',
            'Cancel'
          );
          if (choice === 'Replace and keep a backup') return 'replace';
          if (choice === 'Keep existing files') return 'skip';
          return 'cancel';
        }
      });

      if (result.cancelled) {
        this.ctx.postStatus(result.summary, 'info');
        this.ctx.getPanel()?.webview.postMessage({
          command: 'agentScaffoldGenerated',
          message: result.summary
        });
        return;
      }

      this.ctx.getPanel()?.webview.postMessage({
        command: 'agentScaffoldGenerated',
        message: `Scaffolded ${result.createdFiles.length} file(s) into: ${path.basename(result.targetDir)}`
      });

      this.ctx.postStatus(`✅ ${result.summary}`, 'success');
      vscode.window.showInformationMessage(`✅ ${result.summary}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Agent scaffolding failed: ${msg}`);
      this.ctx.postStatus(`❌ Agent scaffolding failed: ${msg}`, 'error');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'addStatusMessage',
        message: `❌ Agent scaffolding failed: ${msg}`,
        type: 'error'
      });
    }
  }
}

