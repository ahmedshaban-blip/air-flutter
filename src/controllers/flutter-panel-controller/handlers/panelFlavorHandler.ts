import * as vscode from 'vscode';
import { buildFlavorCommand, FlavorManager, FlavorSetupResult, formatBatchSummary, runBatchFlavors } from '../../../domain/flavor-manager';
import { WorkflowGenerator } from '../../../domain/workflow-generator';
import { PanelHandlerContext } from './panelCompatHandler';
import { runVisibleTask } from '../../../infra/vscode/run-visible-task';

export class PanelFlavorHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  public async openFlavorsModal(projectPath?: string): Promise<void> {
    await this.ctx.openFlutterPanel();
    const initialPath = projectPath || this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();
    if (panel) {
      panel.webview.postMessage({
        command: 'openFlavorsModal',
        projectPath: initialPath
      });
    }
    if (initialPath) {
      await this.handleDetectFlavors(initialPath);
    }
  }

  public async selectFlavorsProject(): Promise<void> {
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
        command: 'openFlavorsModal',
        projectPath: selectedPath
      });
      await this.handleDetectFlavors(selectedPath);
    }
  }

  public async handleDetectFlavors(projectPath?: string): Promise<void> {
    const targetPath = projectPath || this.ctx.getInitialProjectPath() || '';
    try {
      const result = await FlavorManager.detectFlavors(targetPath);
      this.ctx.getPanel()?.webview.postMessage({
        command: 'flavorsDetected',
        data: result
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.postStatus(`⚠️ Flavors detection warning: ${msg}`, 'warning');
      this.ctx.getPanel()?.webview.postMessage({
        command: 'flavorsDetected',
        data: { hasFlavors: false, flavors: [], error: msg }
      });
    }
  }

  public async handleSetupFlavors(projectPath?: string, flavors?: string[]): Promise<void> {
    const targetPath = projectPath || this.ctx.getInitialProjectPath() || '';
    try {
      this.ctx.postStatus('🪄 Setting up Flutter flavors...', 'info');
      const result = await FlavorManager.setupFlavors(targetPath, flavors || ['dev', 'staging', 'prod']);
      const summary = describeSetup(result);
      this.ctx.postStatus(summary.text, summary.type);
      if (summary.type === 'success') {
        vscode.window.showInformationMessage(summary.text);
      } else {
        vscode.window.showWarningMessage(summary.text);
      }
      await this.handleDetectFlavors(targetPath);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Flavors setup failed: ${msg}`);
      this.ctx.postStatus(`❌ Flavors setup failed: ${msg}`, 'error');
    }
  }

  public async handleRunFlavor(projectPath?: string, flavor?: string, target?: string): Promise<void> {
    const targetPath = projectPath || this.ctx.getInitialProjectPath();
    let command: string;
    try {
      command = buildFlavorCommand('run', flavor ?? '', target);
    } catch (error) {
      this.ctx.showErrorMessage(error instanceof Error ? error.message : String(error));
      return;
    }
    this.ctx.postStatus(`▶️ Starting "${command}" in the terminal. The app keeps running until you stop it there.`, 'info');
    // `flutter run` only exits when the app stops, so its completion says
    // nothing about whether the app launched. Report the end, never a launch.
    void runVisibleTask(`Run ${flavor}`, command, targetPath).then(
      () => this.ctx.postStatus(`ℹ️ Flutter run for "${flavor}" ended.`, 'info'),
      error => this.reportTaskError(`Running flavor "${flavor}" failed`, error)
    );
  }

  public async handleBuildFlavorApk(projectPath?: string, flavor?: string, target?: string): Promise<void> {
    const targetPath = projectPath || this.ctx.getInitialProjectPath();
    let command: string;
    try {
      command = buildFlavorCommand('buildApk', flavor ?? '', target);
    } catch (error) {
      this.ctx.showErrorMessage(error instanceof Error ? error.message : String(error));
      return;
    }
    this.ctx.postStatus(`🚀 Building ${command}`, 'info');
    try {
      await runVisibleTask(`Build APK - ${flavor}`, command, targetPath);
      this.ctx.postStatus(`✅ APK build for "${flavor}" completed.`, 'success');
      await this.handleDetectFlavors(targetPath);
    } catch (error) {
      this.reportTaskError(`APK build for "${flavor}" failed`, error);
    }
  }

  public async handleBuildAllFlavors(projectPath?: string, flavors?: string[]): Promise<void> {
    if (!flavors || flavors.length === 0) {
      this.ctx.showErrorMessage('No flavors available to build.');
      return;
    }
    const targetPath = projectPath || this.ctx.getInitialProjectPath();
    const entrypoints = await this.entrypointsByFlavor(targetPath);
    this.ctx.postStatus(`🚀 Batch building ${flavors.length} flavors in terminal...`, 'info');

    const result = await runBatchFlavors(flavors, async flavor => {
      const command = buildFlavorCommand('buildApk', flavor, entrypoints.get(flavor));
      try {
        await runVisibleTask(`Build APK - ${flavor}`, command, targetPath);
        this.ctx.postStatus(`✅ "${flavor}" built.`, 'success');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.ctx.postStatus(`❌ "${flavor}" failed: ${message}`, 'error');
        throw error;
      }
    });

    const summary = formatBatchSummary(flavors.length, result);
    this.ctx.postStatus(result.failed.length > 0 ? `⚠️ ${summary}` : `✅ ${summary}`, result.failed.length > 0 ? 'error' : 'success');
    if (result.failed.length > 0) {
      this.ctx.showErrorMessage(summary);
    } else {
      await this.handleDetectFlavors(targetPath);
    }
  }

  private async entrypointsByFlavor(projectPath: string | undefined): Promise<Map<string, string | undefined>> {
    const entrypoints = new Map<string, string | undefined>();
    try {
      const detected = await FlavorManager.detectFlavors(projectPath || '');
      for (const flavor of detected.flavors) entrypoints.set(flavor.name, flavor.entrypoint);
    } catch {
      // Detection is an optimisation here: without it the builds simply skip -t.
    }
    return entrypoints;
  }

  private reportTaskError(prefix: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.ctx.showErrorMessage(`${prefix}: ${message}`);
    this.ctx.postStatus(`❌ ${prefix}: ${message}`, 'error');
  }
}

function describeSetup(result: FlavorSetupResult): { text: string; type: 'success' | 'warning' } {
  const parts: string[] = [];
  if (result.gradleModified) {
    parts.push(`${result.addedFlavors.join(', ')} added inside the android { } block`);
  } else {
    parts.push('the Gradle file was left untouched');
  }
  if (result.createdFiles.length > 0) {
    parts.push(`entrypoints created: ${result.createdFiles.join(', ')}`);
  }
  if (result.skippedEntrypoints.length > 0) {
    const skipped = result.skippedEntrypoints.map(entry => entry.flavor).join(', ');
    parts.push(`no entrypoint for ${skipped} because ${result.skippedEntrypoints[0].reason}`);
  }
  parts.push(...result.warnings);

  const text = `Flavors setup: ${parts.join('; ')}.`;
  const warning = !result.gradleModified || result.skippedEntrypoints.length > 0 || result.warnings.length > 0;
  return { text, type: warning ? 'warning' : 'success' };
}
