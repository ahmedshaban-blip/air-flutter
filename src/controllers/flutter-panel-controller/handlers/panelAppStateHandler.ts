import * as vscode from 'vscode';
import { WipeOperation } from '../../../domain/app-state-wiper';
import { PanelHandlerContext } from './panelCompatHandler';
import { PanelAppStatePackageHandler } from './panelAppStatePackageHandler';

export interface PanelAppStateContext extends PanelHandlerContext {
  getActiveDeviceSerial(): string | undefined;
  getADBExecutable(): Promise<string>;
}

interface ResolvedPackage {
  packageId: string;
  serial: string;
  source: 'gradle' | 'installed' | 'manual';
}

const OPERATION_LABELS: Record<WipeOperation, string> = {
  cache: 'Clear cache',
  databases: 'Reset databases',
  factory: 'Factory reset',
  'all-data': 'Clear all data'
};

/**
 * Panel + sidebar handler for the Deep Storage & Cache Wiper.
 *
 * Resolves the app package (gradle auto-detect, installed picker, or manual),
 * runs the requested wipe on one explicit device, and reports progress back to
 * whichever webview asked for it.
 */
export class PanelAppStateHandler extends PanelAppStatePackageHandler {

  /// Entry point invoked from a webview button. `serial` is optional; when it is
  /// absent the active device is resolved the same way other panel tools do.
  public async handleWipeRequest(
    operation: WipeOperation,
    requestedSerial?: string,
    requestedPackage?: string
  ): Promise<void> {
    try {
      const serial = requestedSerial || this.ctx.getActiveDeviceSerial();
      if (!serial) {
        this.fail('No online device connected.', operation);
        return;
      }

      const packageId = requestedPackage
        ? requestedPackage
        : await this.resolvePackageId(serial);
      if (!packageId) {
        // The user cancelled the picker; nothing to report as an error.
        return;
      }

      // Destructive actions always confirm, naming exactly what will happen.
      const confirmed = await this.confirm(operation, packageId, serial);
      if (!confirmed) {
        this.ctx.getPanel()?.webview.postMessage({
          command: 'appStateCancelled',
          operation
        });
        return;
      }

      this.postState({ busy: true, operation, packageId });

      const result =
        operation === 'factory' || operation === 'all-data'
          ? await this.wiper.clearAllData(serial, packageId, { restart: true })
          : operation === 'cache'
            ? await this.wiper.clearCache(serial, packageId, { restart: true })
            : await this.wiper.clearDatabases(serial, packageId, { restart: true });

      this.lastPackageBySerial.set(serial, packageId);

      const detail = result.warnings.length > 0
        ? `${result.message} ${result.warnings.join(' ')}`
        : result.message;

      this.ctx.postStatus(`✅ ${detail}`, result.warnings.length > 0 ? 'warning' : 'success');
      this.ctx.showSuccessMessage(detail);
      this.postState({ busy: false, operation, packageId, result });
      this.ctx.getPanel()?.webview.postMessage({
        command: 'showToast',
        message: detail,
        type: result.warnings.length > 0 ? 'error' : 'success'
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.fail(message, operation);
    }
  }

  /// Quick actions exposed from the command palette.
  public async openWipeQuickPick(serialFallback?: string): Promise<void> {
    const serial = serialFallback || this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }
    const packageId = await this.resolvePackageId(serial);
    if (!packageId) {
      return;
    }
    const choice = await vscode.window.showQuickPick(
      (['cache', 'databases', 'factory'] as WipeOperation[]).map(op => ({
        label:
          op === 'cache'
            ? '$(trash) Clear cache only'
            : op === 'databases'
              ? '$(database) Reset databases only'
              : '$(warning) Factory reset (pm clear)',
        description: op === 'factory' ? 'erases everything' : 'run-as targeted',
        value: op
      })),
      { title: `Reset ${packageId}`, ignoreFocusOut: true }
    );
    if (choice) {
      await this.handleWipeRequest(choice.value, serial, packageId);
    }
  }

  private async confirm(
    operation: WipeOperation,
    packageId: string,
    serial: string
  ): Promise<boolean> {
    const label = OPERATION_LABELS[operation];
    const destructive = operation === 'factory' || operation === 'all-data';
    const detail = destructive
      ? `This erases ALL app data for ${packageId} on ${serial} (like a fresh install) and cannot be undone.`
      : operation === 'cache'
        ? `Removes cached files under cache/ for ${packageId} on ${serial}. Preferences and databases are kept when the build is debuggable.`
        : `Removes local databases for ${packageId} on ${serial}. Preferences are kept when the build is debuggable.`;

    const picked = await vscode.window.showWarningMessage(
      `${label} — ${packageId}?`,
      { modal: true, detail },
      destructive ? 'Erase everything' : 'Continue'
    );
    return picked === (destructive ? 'Erase everything' : 'Continue');
  }

  private fail(message: string, operation: WipeOperation): void {
    const trimmed = message.trim() || 'Wipe failed.';
    this.ctx.showErrorMessage(trimmed);
    this.ctx.postStatus(`❌ ${trimmed}`, 'error');
    this.postState({ busy: false, operation, error: trimmed });
    this.ctx.getPanel()?.webview.postMessage({
      command: 'showToast',
      message: trimmed,
      type: 'error'
    });
  }
}
