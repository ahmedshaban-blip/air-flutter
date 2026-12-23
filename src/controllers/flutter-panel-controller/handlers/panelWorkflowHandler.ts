import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { WorkflowGenerator, WorkflowOptions } from '../../../domain/workflow-generator';
import { WorkflowImporter, WorkflowBuildTarget, WorkflowPlatform } from '../../../domain/workflow-generator/workflowImporter';
import { LocalToolchainDetector, LocalToolchainResult } from '../../../domain/local-toolchain';
import { PanelHandlerContext } from './panelCompatHandler';

export class PanelWorkflowHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  public async openWorkflowModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const initialPath = this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();
    if (panel) {
      panel.webview.postMessage({
        command: 'openWorkflowModal',
        projectPath: initialPath
      });
    }
  }

  public async selectWorkflowProject(): Promise<void> {
    const folders = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select Flutter Project Folder'
    });

    if (folders && folders[0]) {
      const selectedPath = folders[0].fsPath;
      const validation = WorkflowGenerator.validateProject(selectedPath);
      if (!validation.valid) {
        this.ctx.showErrorMessage(validation.error || 'Invalid Flutter project folder.');
        return;
      }
      this.ctx.getPanel()?.webview.postMessage({
        command: 'workflowProjectPath',
        path: selectedPath
      });
    }
  }

  /**
   * Reports the Flutter and JDK toolchains installed on this machine so the form
   * can offer "use what I have" next to each version field.
   */
  public async detectLocalToolchain(projectPath?: string, force?: boolean): Promise<void> {
    const flutterPath = vscode.workspace.getConfiguration('airFlutter').get<string>('flutterPath');
    let result: LocalToolchainResult;
    try {
      result = await LocalToolchainDetector.detect({
        projectPath,
        flutterPath: flutterPath && flutterPath.trim().length > 0 ? flutterPath.trim() : undefined,
        force
      });
    } catch {
      // A failed probe must never break the modal: report "not found" and move on.
      result = {
        flutter: { version: null, channel: null, source: null },
        java: { version: null, fullVersion: null, source: null }
      };
    }
    this.ctx.getPanel()?.webview.postMessage({
      command: 'localToolchainDetected',
      result
    });
  }

  public async importWorkflowSettings(projectPath: string, fileName?: string, buildTarget?: WorkflowBuildTarget, platform?: WorkflowPlatform): Promise<void> {
    try {
      const result = WorkflowImporter.read(projectPath || '', fileName, buildTarget, platform);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'workflowSettingsImported',
        result
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'workflowSettingsImported',
        result: {
          status: 'invalid',
          files: [],
          matched: false,
          settings: {},
          warnings: [msg]
        }
      });
    }
  }

  public async handleGenerateWorkflow(options: WorkflowOptions): Promise<void> {
    try {
      const targetFileNames = WorkflowGenerator.getWorkflowFileNames(options);
      const workflowsDir = WorkflowImporter.getWorkflowsDir(options.projectPath);
      const existingFiles = targetFileNames.filter(fileName => fs.existsSync(path.join(workflowsDir, fileName)));

      if (existingFiles.length > 0) {
        const label = existingFiles.join(', ');
        const detail = existingFiles.length === 1
          ? `${label} already exists. Generating replaces the file, so custom steps or edits that this form does not represent are lost.`
          : `${label} already exist. Generating replaces both files, so custom steps or edits that this form does not represent are lost.`;
        const choice = await vscode.window.showWarningMessage(detail, { modal: true }, 'Replace');
        if (choice !== 'Replace') {
          this.ctx.postStatus('Workflow generation cancelled.', 'info');
          return;
        }
      }

      this.ctx.postStatus('⚙️ Generating GitHub Actions workflow…', 'info');
      const result = await WorkflowGenerator.writeWorkflowFiles(options);

      this.ctx.getPanel()?.webview.postMessage({
        command: 'workflowGenerated',
        message: result.workflowPaths.length === 1
          ? `GitHub Workflow generated at .github/workflows/${result.workflowPaths[0].split(/[\\/]/).pop()}`
          : 'GitHub Workflows generated: build_apk.yml and build_android.yml'
      });
      this.ctx.postStatus('✅ GitHub Actions workflow generated successfully!', 'success');

      if (result.androidBuildFilePath) {
        const backup = result.androidBuildFileBackupPath
          ? ` The file it replaced is backed up at ${result.androidBuildFileBackupPath}.`
          : '';
        vscode.window.showInformationMessage(
          `CI-only Android NDK configured in ${path.basename(result.androidBuildFilePath)}; local builds keep Flutter's default.${backup}`
        );
      }

      // Open the generated workflow file in editor
      for (const [index, workflowPath] of result.workflowPaths.entries()) {
        const document = await vscode.workspace.openTextDocument(workflowPath);
        await vscode.window.showTextDocument(document, {
          preview: false,
          viewColumn: index === 0 ? vscode.ViewColumn.Active : vscode.ViewColumn.Beside
        });
      }

      if (result.secretsGuidePath) {
        const choice = await vscode.window.showInformationMessage(
          '✅ GitHub Workflow and Secrets Setup Guide generated!',
          'View Secrets Guide'
        );
        if (choice === 'View Secrets Guide') {
          const guideDoc = await vscode.workspace.openTextDocument(result.secretsGuidePath);
          await vscode.window.showTextDocument(guideDoc, { preview: false, viewColumn: vscode.ViewColumn.Beside });
        }
      } else {
        vscode.window.showInformationMessage('✅ GitHub Actions workflow generated successfully!');
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Workflow generation failed: ${msg}`);
      this.ctx.postStatus(`❌ Workflow generation failed: ${msg}`, 'error');
    }
  }
}
