import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  MirrorHardwareAction,
  MirrorHardwareController,
} from '../../domain/mirror-controls';
import {
  DeviceSkinId,
  loadDeviceSkins,
  resolveDeviceSkin,
} from '../../domain/mirror-skins';
import { getMirrorStudioHtml } from './mirrorStudioHtml';

export interface OpenMirrorStudioParams {
  deviceSerial: string;
  deviceName: string;
  adbPath: string;
  skinId?: DeviceSkinId;
}

export class MirrorStudioController implements vscode.Disposable {
  private readonly panels = new Map<string, vscode.WebviewPanel>();
  private readonly hardware = new MirrorHardwareController();

  constructor(private readonly context: vscode.ExtensionContext) {}

  public open(params: OpenMirrorStudioParams): vscode.WebviewPanel {
    const existing = this.panels.get(params.deviceSerial);
    if (existing) {
      existing.reveal(vscode.ViewColumn.Beside);
      return existing;
    }

    const mediaRoot = vscode.Uri.file(path.join(this.context.extensionPath, 'media'));
    const panel = vscode.window.createWebviewPanel(
      'airFlutter.mirrorStudio',
      `${params.deviceName} (Mirror)`,
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [mediaRoot],
      }
    );

    const skins = loadDeviceSkins(this.context.extensionPath);
    const activeSkin = resolveDeviceSkin(skins, params.skinId);
    const skinsRoot = path.join(this.context.extensionPath, 'media', 'skins');

    const mappedSkins = skins.map((skin) => ({
      ...skin,
      portraitUri: this.toOptionalWebviewUri(panel.webview, skinsRoot, skin.portraitImage),
      landscapeUri: this.toOptionalWebviewUri(panel.webview, skinsRoot, skin.landscapeImage),
    }));

    const cssUri = panel.webview.asWebviewUri(
      vscode.Uri.file(path.join(this.context.extensionPath, 'media', 'css', 'mirror-studio.css'))
    );
    const scriptUri = panel.webview.asWebviewUri(
      vscode.Uri.file(
        path.join(this.context.extensionPath, 'media', 'modules', 'mirrorStudioModule.js')
      )
    );

    panel.webview.html = getMirrorStudioHtml({
      webview: panel.webview,
      cssUri,
      scriptUri,
      deviceName: params.deviceName,
      deviceSerial: params.deviceSerial,
      skins: mappedSkins,
      initialSkinId: activeSkin?.id ?? 'frameless',
      nonce: crypto.randomBytes(16).toString('hex'),
    });

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === 'popOutWindow') {
        await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
        return;
      }
      if (message?.type === 'hardwareAction' && typeof message.action === 'string') {
        try {
          await this.hardware.sendAction(
            params.adbPath,
            params.deviceSerial,
            message.action as MirrorHardwareAction
          );
        } catch (err) {
          vscode.window.showWarningMessage(
            `Mirror control failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    });

    panel.onDidDispose(() => {
      this.panels.delete(params.deviceSerial);
    });

    this.panels.set(params.deviceSerial, panel);
    return panel;
  }

  private toOptionalWebviewUri(
    webview: vscode.Webview,
    skinsRoot: string,
    relativePath: string | null
  ): string | null {
    if (!relativePath) {
      return null;
    }
    const absolute = path.join(skinsRoot, relativePath);
    if (!fs.existsSync(absolute)) {
      return null;
    }
    return webview.asWebviewUri(vscode.Uri.file(absolute)).toString();
  }

  public dispose(): void {
    for (const panel of this.panels.values()) {
      panel.dispose();
    }
    this.panels.clear();
  }
}
