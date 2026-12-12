/**
 * Storage inspector panel handler - the file listing and shared preferences half.
 *
 * Lists the app's private files and reads, writes and deletes shared preference values.
 * Extracted verbatim from ./panelStorageInspectorHandler.ts; the handler extends this class, so
 * the methods the controller calls keep their names and signatures.
 */

import * as vscode from 'vscode';
import { StorageInspectorMode, StorageInspectorService } from '../../../domain/storage-inspector';
import type { PanelDeviceContext } from './panelNetworkHandler';

export abstract class PanelStorageInspectorPrefsHandler {
  protected readonly service: StorageInspectorService;

  constructor(protected readonly ctx: PanelDeviceContext) {
    this.service = new StorageInspectorService(() => this.ctx.getADBExecutable());
  }

  protected resolveSerial(serial?: string): string {
    return (serial && serial.trim().length > 0) ? serial.trim() : (this.ctx.getActiveDeviceSerial() || '');
  }

  public async listFiles(
    serial: string,
    packageId: string,
    mode: StorageInspectorMode = 'auto',
    selectedPresets: string[] = []
  ): Promise<void> {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      panel.webview.postMessage({
        command: 'storageInspectorState',
        status: 'error',
        error: 'No active device selected. Please connect or select an Android device.'
      });
      return;
    }

    try {
      panel.webview.postMessage({
        command: 'storageInspectorState',
        status: 'loading',
        message: 'Reading storage directory via run-as…'
      });

      const result = await this.service.listStorageFiles(targetSerial, packageId, mode, selectedPresets);

      panel.webview.postMessage({
        command: 'storageInspectorState',
        status: 'success',
        result
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel.webview.postMessage({
        command: 'storageInspectorState',
        status: 'error',
        error: msg
      });
    }
  }

  public async readSharedPreferences(serial: string, packageId: string, fileName: string): Promise<void> {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        fileName,
        error: 'No active device selected.'
      });
      return;
    }

    try {
      panel.webview.postMessage({
        command: 'storageInspectorDetailLoading',
        fileName
      });

      const items = await this.service.readSharedPreferences(targetSerial, packageId, fileName);

      panel.webview.postMessage({
        command: 'storageInspectorSharedPrefsLoaded',
        fileName,
        items
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        fileName,
        error: msg
      });
    }
  }

  public async saveSharedPreference(
    serial: string,
    packageId: string,
    fileName: string,
    key: string,
    value: string,
    type: 'string' | 'int' | 'long' | 'float' | 'boolean'
  ): Promise<void> {
    const panel = this.ctx.getPanel();
    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      this.ctx.showErrorMessage('No active device selected.');
      return;
    }

    try {
      await this.service.setSharedPreference(targetSerial, packageId, fileName, key, value, type);
      this.ctx.showSuccessMessage(`Saved "${key}" in ${fileName}`);
      await this.readSharedPreferences(targetSerial, packageId, fileName);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to save preference: ${msg}`);
      panel?.webview.postMessage({
        command: 'storageInspectorDetailError',
        fileName,
        error: msg
      });
    }
  }

  public async deleteSharedPreference(
    serial: string,
    packageId: string,
    fileName: string,
    key: string
  ): Promise<void> {
    const panel = this.ctx.getPanel();
    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      this.ctx.showErrorMessage('No active device selected.');
      return;
    }

    try {
      await this.service.deleteSharedPreference(targetSerial, packageId, fileName, key);
      this.ctx.showSuccessMessage(`Deleted "${key}" from ${fileName}`);
      await this.readSharedPreferences(targetSerial, packageId, fileName);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to delete preference: ${msg}`);
      panel?.webview.postMessage({
        command: 'storageInspectorDetailError',
        fileName,
        error: msg
      });
    }
  }
}
