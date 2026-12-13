/**
 * Panel controller paths - resolving the Flutter project the panel should open against.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. Sits in the inheritance chain above the
 * app-state operations, so every existing this.getInitialProjectPath() call keeps working.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FlutterPanelControllerAppStateOps } from './FlutterPanelControllerAppStateOps';

export abstract class FlutterPanelControllerPaths extends FlutterPanelControllerAppStateOps {
  protected getInitialProjectPath(): string {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (workspaceFolders && workspaceFolders.length > 0) {
      for (const folder of workspaceFolders) {
        if (fs.existsSync(path.join(folder.uri.fsPath, 'pubspec.yaml'))) {
          return folder.uri.fsPath;
        }
      }
      for (const folder of workspaceFolders) {
        const nested = this.findNestedFlutterProject(folder.uri.fsPath, 3);
        if (nested) {
          return nested;
        }
      }
      return workspaceFolders[0].uri.fsPath;
    }
    return '';
  }

  private findNestedFlutterProject(dir: string, depth = 3): string | null {
    if (depth < 0 || !fs.existsSync(dir)) return null;
    if (fs.existsSync(path.join(dir, 'pubspec.yaml'))) return dir;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && !['.git', 'node_modules', 'build', '.dart_tool', '.vscode', 'ios', 'android', 'windows', 'linux', 'macos', 'web'].includes(e.name)) {
          const sub = this.findNestedFlutterProject(path.join(dir, e.name), depth - 1);
          if (sub) return sub;
        }
      }
    } catch {
      return null;
    }
    return null;
  }
}
