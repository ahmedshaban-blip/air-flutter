import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { AppIdentityStudio, ApplyIdentityRequest, IdentityPlatform } from '../../../domain/app-identity-studio';
import { WorkflowGenerator } from '../../../domain/workflow-generator';
import { buildWindowsInstaller, InstallerStep } from '../../../domain/windows-installer';
import { whereFlutterOnPath } from '../../../domain/pub-health/flutterExecutable';
import { PanelHandlerContext } from './panelCompatHandler';

/**
 * Owns the App Identity modal: reading the current application id / display
 * name across platforms, previewing a rename, and applying it. All disk work
 * happens here in the extension host; the webview only sends intent.
 */
export class PanelAppIdentityHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  public async openModal(projectPath?: string): Promise<void> {
    await this.ctx.openFlutterPanel();
    const initialPath = projectPath || this.ctx.getInitialProjectPath();
    const panel = this.ctx.getPanel();
    if (panel) {
      panel.webview.postMessage({ command: 'openAppIdentityModal', projectPath: initialPath });
    }
    if (initialPath) {
      await this.handleDetect(initialPath);
    }
  }

  public async selectProject(): Promise<void> {
    const folders = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select Flutter Project Folder'
    });
    if (!folders || !folders[0]) {
      return;
    }
    const selectedPath = folders[0].fsPath;
    const validation = WorkflowGenerator.validateProject(selectedPath);
    if (!validation.valid) {
      this.ctx.showErrorMessage(validation.error || 'Invalid Flutter project folder.');
      return;
    }
    this.ctx.getPanel()?.webview.postMessage({ command: 'openAppIdentityModal', projectPath: selectedPath });
    await this.handleDetect(selectedPath);
  }

  /** Reads the identity snapshot and sends it to the modal. */
  public async handleDetect(projectPath?: string): Promise<void> {
    const targetPath = projectPath || this.ctx.getInitialProjectPath() || '';
    try {
      const snapshot = AppIdentityStudio.read(targetPath);
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityDetected', snapshot });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityDetected', snapshot: { projectPath: targetPath, error: message } });
      this.ctx.postStatus(`⚠️ App identity detection warning: ${message}`, 'warning');
    }
  }

  /** Plans (without writing) so the modal can preview the exact changes. */
  public async handlePlan(request: ApplyIdentityRequest): Promise<void> {
    try {
      const edits = AppIdentityStudio.plan({ ...request, projectPath: request.projectPath || this.ctx.getInitialProjectPath() || '' });
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityPlanned', edits });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityEditsError', message });
    }
  }

  public async handleApply(request: ApplyIdentityRequest): Promise<void> {
    const projectPath = request.projectPath || this.ctx.getInitialProjectPath() || '';
    if (!AppIdentityStudio.isFlutterProject(projectPath)) {
      this.ctx.showErrorMessage('Select a Flutter project folder first.');
      return;
    }
    try {
      this.ctx.postStatus('🪪 Updating app identity…', 'info');
      const result = await AppIdentityStudio.apply({ ...request, projectPath });
      if (result.errors.length) {
        this.ctx.showErrorMessage(`App identity update failed: ${result.errors[0]}`);
        this.ctx.postStatus(`❌ ${result.errors[0]}`, 'error');
      } else {
        const renamed = result.applied.length;
        this.ctx.postStatus(`✅ Updated ${renamed} file${renamed === 1 ? '' : 's'} across ${this.platformCount(request.platforms)} platform${this.platformCount(request.platforms) === 1 ? '' : 's'}.`, 'success');
        const parts: string[] = [];
        if (request.appId) parts.push(`app id → ${request.appId}`);
        if (request.displayName) parts.push(`name → ${request.displayName}`);
        vscode.window.showInformationMessage(`✅ App identity updated (${parts.join(', ')}). Rebuild to apply.`);
        if (result.renamedPaths.length) {
          this.ctx.postStatus(`↪️ Moved ${result.renamedPaths.length} source folder(s).`, 'info');
        }
        // A changed id invalidates Firebase config files, which pin the package
        // name / bundle id. Warn so the user regenerates them before building.
        if (request.appId) {
          const firebaseFiles = this.detectFirebaseConfigs(projectPath);
          if (firebaseFiles.length) {
            this.ctx.postStatus(`⚠️ App id changed — regenerate ${firebaseFiles.join(', ')} from Firebase (the package name is immutable there).`, 'warning');
          }
        }
      }
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityApplied', result });
      await this.handleDetect(projectPath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`App identity update failed: ${message}`);
      this.ctx.postStatus(`❌ App identity update failed: ${message}`, 'error');
      this.ctx.getPanel()?.webview.postMessage({ command: 'appIdentityEditsError', message });
    }
  }

  /**
   * Builds the Windows release and wraps it in a setup.exe.
   *
   * Nothing runs until the button is clicked, every step is reported as it
   * happens, and a failure names the piece that failed instead of a stack.
   */
  public async handleBuildInstaller(message: { projectPath?: string; displayName?: string }): Promise<void> {
    const projectPath = message.projectPath || this.ctx.getInitialProjectPath() || '';
    const panel = this.ctx.getPanel();
    const post = (step: InstallerStep) => panel?.webview.postMessage({ command: 'installerProgress', step });
    try {
      this.ctx.postStatus('🪟 Building the Windows installer…', 'info');
      const result = await buildWindowsInstaller({
        projectPath,
        displayName: message.displayName,
        iscc: { configuredPath: this.setting('airFlutter', 'isccPath') },
        flutter: {
          configuredPath: this.setting('airFlutter', 'flutterPath'),
          dartSdkPath: this.setting('dart', 'flutterSdkPath'),
          workspacePath: projectPath,
          whereFlutter: whereFlutterOnPath
        },
        onProgress: post
      });
      panel?.webview.postMessage({ command: 'installerResult', result });
      if (result.ok && result.installerPath) {
        this.ctx.postStatus(`✅ Installer built: ${result.installerPath}`, 'success');
      } else {
        this.ctx.postStatus(`❌ ${result.errors[0] || 'The installer was not built.'}`, 'error');
      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      panel?.webview.postMessage({ command: 'installerResult', result: { ok: false, steps: [], errors: [messageText] } });
      this.ctx.postStatus(`❌ ${messageText}`, 'error');
    }
  }

  /** Opens the folder that holds the built installer. */
  public async openInstallerFolder(target?: string): Promise<void> {
    if (!target) return;
    const folder = path.dirname(target);
    if (!fs.existsSync(folder)) {
      this.ctx.showErrorMessage(`That folder no longer exists: ${folder}`);
      return;
    }
    await vscode.env.openExternal(vscode.Uri.file(folder));
  }

  /** A string setting, trimmed, or undefined when empty. */
  private setting(section: string, key: string): string | undefined {
    const value = vscode.workspace.getConfiguration(section).get<string>(key);
    return value && value.trim().length > 0 ? value.trim() : undefined;
  }

  private platformCount(platforms?: IdentityPlatform[]): number {
    return platforms ? platforms.length : 0;
  }

  /** Firebase config files that pin the package name / bundle id. */
  private detectFirebaseConfigs(projectPath: string): string[] {
    const candidates = [
      ['android/app/google-services.json', () => fs.existsSync(path.join(projectPath, 'android', 'app', 'google-services.json'))],
      ['ios/Runner/GoogleService-Info.plist', () => fs.existsSync(path.join(projectPath, 'ios', 'Runner', 'GoogleService-Info.plist'))],
      ['macos/Runner/GoogleService-Info.plist', () => fs.existsSync(path.join(projectPath, 'macos', 'Runner', 'GoogleService-Info.plist'))]
    ] as Array<[string, () => boolean]>;
    return candidates.filter(([, present]) => present()).map(([rel]) => rel);
  }
}
