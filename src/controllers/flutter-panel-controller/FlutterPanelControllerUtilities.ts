/**
 * Panel controller utilities - the small shared helpers the panel assembly and the command
 * wrappers both use: the progress wrapper, the webview content and its resource roots, and the
 * recording accessors.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. Sits in the inheritance chain above the
 * path helpers, so every existing call site keeps working.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { getPanelWebviewContent } from './views/panelHtml';
import { FlutterPanelControllerPaths } from './FlutterPanelControllerPaths';

export abstract class FlutterPanelControllerUtilities extends FlutterPanelControllerPaths {
  protected abstract readonly extensionVersion: string;

  public isRecording(): boolean {
    return this.screenRecorder.isRecording();
  }

  public getRecordingDuration(): number {
    return this.screenRecorder.getDurationSeconds();
  }

  protected withNativeProgress<T>(title: string, task: () => Promise<T>): Thenable<T> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title,
        cancellable: false
      },
      task
    );
  }

  protected getLocalResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      vscode.Uri.joinPath(this.context.extensionUri, 'src', 'webview'),
      vscode.Uri.file(path.join(this.context.extensionPath, 'media'))
    ];

    if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri);
      }
    }

    const initialProject = this.getInitialProjectPath();
    if (initialProject) {
      roots.push(vscode.Uri.file(initialProject));
    }

    return roots;
  }

  protected getWebviewContent(panel: vscode.WebviewPanel): string {
    return getPanelWebviewContent(this.context, panel, this.extensionVersion);
  }
}
