/**
 * Permission panel handler - the Android runtime permission half.
 *
 * Grants and revokes runtime permissions on the connected device through the ADB-backed
 * runtime service. Extracted verbatim from ./panelPermissionHandler.ts; the handler extends
 * this class, so the methods the controller calls keep their names and signatures.
 */

import * as vscode from 'vscode';
import { AndroidRuntimePermissionService } from '../../../domain/android-permission-manager';
import { AppStateWiper } from '../../../domain/app-state-wiper';
import { PanelDeviceContext } from './panelNetworkHandler';

export abstract class PanelPermissionRuntimeHandler {
  protected readonly runtimeService: AndroidRuntimePermissionService;

  constructor(protected readonly ctx: PanelDeviceContext) {
    this.runtimeService = new AndroidRuntimePermissionService(() => this.ctx.getADBExecutable());
  }

  public async handleLoadRuntimePermissions(packageId?: string): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    const panel = this.ctx.getPanel();

    let effectivePackageId = packageId?.trim();
    if (!effectivePackageId) {
      const projectPath = this.ctx.getInitialProjectPath();
      if (projectPath) {
        effectivePackageId = AppStateWiper.readApplicationId(projectPath) || '';
      }
    }

    if (!serial) {
      panel?.webview.postMessage({
        command: 'runtimePermissionsState',
        status: 'error',
        error: 'No active device connected to query runtime permissions.',
        packageId: effectivePackageId || ''
      });
      return;
    }

    if (!effectivePackageId) {
      panel?.webview.postMessage({
        command: 'runtimePermissionsState',
        status: 'error',
        error: 'Unable to detect application ID. Please run the app or specify package ID.',
        packageId: ''
      });
      return;
    }

    try {
      panel?.webview.postMessage({
        command: 'runtimePermissionsState',
        status: 'loading',
        message: `Querying runtime permissions for ${effectivePackageId}…`,
        packageId: effectivePackageId
      });

      const permissions = await this.runtimeService.getPermissions(serial, effectivePackageId);

      panel?.webview.postMessage({
        command: 'runtimePermissionsState',
        status: 'success',
        permissions,
        packageId: effectivePackageId,
        serial
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel?.webview.postMessage({
        command: 'runtimePermissionsState',
        status: 'error',
        error: msg,
        packageId: effectivePackageId
      });
    }
  }

  public async handleGrantPermission(packageId: string, permission: string): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) return;
    try {
      const ok = await this.runtimeService.grantPermission(serial, packageId, permission);
      if (ok) {
        this.ctx.showSuccessMessage(`Granted ${permission}`);
        await this.handleLoadRuntimePermissions(packageId);
      } else {
        this.ctx.showErrorMessage(`Failed to grant ${permission}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Error granting permission: ${msg}`);
    }
  }

  public async handleRevokePermission(packageId: string, permission: string): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) return;
    try {
      const ok = await this.runtimeService.revokePermission(serial, packageId, permission);
      if (ok) {
        this.ctx.showSuccessMessage(`Revoked ${permission}`);
        await this.handleLoadRuntimePermissions(packageId);
      } else {
        this.ctx.showErrorMessage(`Failed to revoke ${permission}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Error revoking permission: ${msg}`);
    }
  }

  public async handleGrantAllPermissions(packageId: string, permissions: string[]): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial || !packageId || !permissions.length) return;
    try {
      await this.runtimeService.grantAllPermissions(serial, packageId, permissions);
      this.ctx.showSuccessMessage(`Granted ${permissions.length} permission(s)`);
      await this.handleLoadRuntimePermissions(packageId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Error granting permissions: ${msg}`);
    }
  }

  public async handleRevokeAllPermissions(packageId: string, permissions: string[]): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial || !packageId || !permissions.length) return;
    try {
      await this.runtimeService.revokeAllPermissions(serial, packageId, permissions);
      this.ctx.showSuccessMessage(`Revoked ${permissions.length} permission(s)`);
      await this.handleLoadRuntimePermissions(packageId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Error revoking permissions: ${msg}`);
    }
  }
}
