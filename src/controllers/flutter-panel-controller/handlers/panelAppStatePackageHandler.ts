/**
 * App state panel handler - resolving which app package a wipe applies to.
 *
 * Auto-detects the package from gradle, offers the installed picker, accepts a manual id, and
 * remembers the confirmed package per device. Extracted verbatim from
 * ./panelAppStateHandler.ts; the handler extends this class, so the methods the controller
 * calls keep their names and signatures.
 */

import * as vscode from 'vscode';
import { AppStateWiper, InstalledPackage } from '../../../domain/app-state-wiper';
import { PanelAppStateContext } from './panelAppStateHandler';

export abstract class PanelAppStatePackageHandler {
  /** Remembers the confirmed package per device within a session. */
  protected readonly lastPackageBySerial = new Map<string, string>();

  constructor(
    protected readonly ctx: PanelAppStateContext,
    protected readonly wiper: AppStateWiper
  ) {}

  /// Resolves the package id: remembered selection, gradle auto-detect, then a
  /// picker that also offers installed packages and manual entry.
  public async resolvePackageId(serial: string): Promise<string | undefined> {
    const remembered = this.lastPackageBySerial.get(serial);
    if (remembered) {
      return remembered;
    }

    const projectPath =
      this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const detected = projectPath ? AppStateWiper.readApplicationId(projectPath) : undefined;

    if (detected && !AppStateWiper.isLikelySystemPackage(detected)) {
      return detected;
    }

    return this.pickPackageId(serial, detected);
  }

  /// Shows a QuickPick of detected + installed packages, with manual input.
  public async pickPackageId(
    serial: string,
    detected?: string
  ): Promise<string | undefined> {
    const detectedValue =
      detected ??
      (() => {
        const projectPath =
          this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        return projectPath ? AppStateWiper.readApplicationId(projectPath) : undefined;
      })();

    const items: Array<vscode.QuickPickItem & { value?: string; action?: string }> = [];

    if (detectedValue) {
      items.push({
        label: `$(rocket) ${detectedValue}`,
        description: 'detected from android/app/build.gradle',
        value: detectedValue
      });
    }

    items.push({
      label: '$(list-unordered) Choose from installed packages…',
      description: 'pm list packages -3',
      action: 'list-installed'
    });
    items.push({
      label: '$(pencil) Enter package manually…',
      description: 'type an applicationId',
      action: 'manual'
    });

    const choice = await vscode.window.showQuickPick(items, {
      title: 'Select the app package to reset',
      placeHolder: detectedValue
        ? `Detected: ${detectedValue}`
        : 'Pick a package for the Wiper',
      ignoreFocusOut: true
    });
    if (!choice) {
      return undefined;
    }
    if (choice.value) {
      return choice.value;
    }

    if (choice.action === 'manual') {
      return this.promptManualPackage(detectedValue);
    }

    // List installed packages on the device.
    let installed: InstalledPackage[] = [];
    try {
      this.postState({ busy: true, phase: 'listing' });
      installed = await this.wiper.listInstalledPackages(serial, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Could not list installed packages: ${message}`);
      this.postState({ busy: false });
      return undefined;
    }
    this.postState({ busy: false });

    if (installed.length === 0) {
      vscode.window.showWarningMessage('No third-party packages were found on the device.');
      return this.promptManualPackage(detectedValue);
    }

    const picked = await vscode.window.showQuickPick(
      installed.map(pkg => ({
        label: `$(package) ${pkg.id}`,
        description: pkg.shortName,
        value: pkg.id
      })),
      {
        title: 'Installed packages on the device',
        placeHolder: 'Select the app to reset',
        ignoreFocusOut: true,
        matchOnDescription: true
      }
    );
    if (!picked) {
      return undefined;
    }

    this.lastPackageBySerial.set(serial, picked.value);
    return picked.value;
  }

  protected async promptManualPackage(detected?: string): Promise<string | undefined> {
    const input = await vscode.window.showInputBox({
      title: 'Enter the applicationId to reset',
      prompt: 'For example com.example.myapp',
      value: detected || '',
      ignoreFocusOut: true,
      validateInput: value => {
        if (!AppStateWiper.isValidPackageId(value.trim())) {
          return 'Enter a valid Android package id (letters, digits, dots).';
        }
        if (AppStateWiper.isLikelySystemPackage(value.trim())) {
          return 'That looks like a system package and cannot be reset.';
        }
        return undefined;
      }
    });
    const trimmed = input?.trim();
    return trimmed ? trimmed : undefined;
  }

  protected postState(payload: Record<string, unknown>): void {
    this.ctx.getPanel()?.webview.postMessage({
      command: 'appStateStatus',
      ...payload
    });
  }
}
