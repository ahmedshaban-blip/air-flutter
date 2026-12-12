import * as vscode from 'vscode';
import { KNOWN_STORAGE_PRESETS } from '../../../domain/storage-inspector';
import { AppStateWiper } from '../../../domain/app-state-wiper';
import { PanelDeviceContext } from './panelNetworkHandler';
import { PanelStorageInspectorPrefsHandler } from './panelStorageInspectorPrefsHandler';

export class PanelStorageInspectorHandler extends PanelStorageInspectorPrefsHandler {

  public async openModal(packageId?: string): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (!panel) return;

    let effectivePackageId = packageId;
    let isAutoDetected = false;
    if (!effectivePackageId) {
      const projectPath = this.ctx.getInitialProjectPath();
      if (projectPath) {
        effectivePackageId = AppStateWiper.readApplicationId(projectPath);
        if (effectivePackageId) {
          isAutoDetected = true;
        }
      }
    }

    const serial = this.ctx.getActiveDeviceSerial();
    panel.webview.postMessage({
      command: 'openStorageInspectorModal',
      data: {
        serial: serial || '',
        packageId: effectivePackageId || '',
        presets: KNOWN_STORAGE_PRESETS,
        isAutoDetected
      }
    });

    const targetSerial = this.resolveSerial(serial);
    if (targetSerial && effectivePackageId) {
      await this.listFiles(targetSerial, effectivePackageId, 'auto', []);
    }
  }

  public async listSqliteTables(serial: string, packageId: string, dbName: string): Promise<void> {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        dbName,
        error: 'No active device selected.'
      });
      return;
    }

    try {
      panel.webview.postMessage({
        command: 'storageInspectorDetailLoading',
        dbName
      });

      const tables = await this.service.listSqliteTables(targetSerial, packageId, dbName);

      panel.webview.postMessage({
        command: 'storageInspectorTablesLoaded',
        dbName,
        tables
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        dbName,
        error: msg
      });
    }
  }

  public async querySqliteTable(
    serial: string,
    packageId: string,
    dbName: string,
    query: string
  ): Promise<void> {
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const targetSerial = this.resolveSerial(serial);
    if (!targetSerial) {
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        dbName,
        error: 'No active device selected.'
      });
      return;
    }

    try {
      panel.webview.postMessage({
        command: 'storageInspectorDetailLoading',
        dbName
      });

      const queryResult = await this.service.querySqliteTable(targetSerial, packageId, dbName, query);

      panel.webview.postMessage({
        command: 'storageInspectorQueryLoaded',
        dbName,
        queryResult
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      panel.webview.postMessage({
        command: 'storageInspectorDetailError',
        dbName,
        error: msg
      });
    }
  }
}

