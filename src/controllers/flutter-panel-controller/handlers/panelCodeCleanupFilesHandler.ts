/**
 * Code cleanup panel handler - the unused Dart file half.
 *
 * Finds the Dart files the scan reports as unused, deletes one or all of them, and the path
 * helpers both paths share. Extracted verbatim from ./panelCodeCleanupHandler.ts; the handler
 * extends this class, so the methods the controller calls keep their names and signatures.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { CodeCleanupAssistant } from '../../../domain/code-cleanup-assistant';
import { PanelHandlerContext } from './panelCompatHandler';

export abstract class PanelCodeCleanupFilesHandler {
  constructor(protected readonly ctx: PanelHandlerContext) {}

  /** Rescan the project so the panel shows the state after a delete. Implemented by the handler. */
  protected abstract scan(): Promise<void>;

  /** Report a failure to the panel. Implemented by the handler. */
  protected abstract reportError(prefix: string, error: unknown): void;

  public async deleteUnusedDartFile(relativeFile: string): Promise<void> {
    try {
      // Fail fast on obviously invalid input so the confirmation dialog appears immediately.
      if (!relativeFile.startsWith('lib/') || !relativeFile.endsWith('.dart')) {
        throw new Error('Only scanned unused Dart files under lib/ can be deleted.');
      }
      const absoluteFile = this.safeProjectFile(relativeFile);

      const choice = await vscode.window.showWarningMessage(
        `Delete the unused Dart file ${relativeFile}? This cannot be undone by Air Flutter.`,
        { modal: true },
        'Delete file'
      );
      if (choice !== 'Delete file') return;

      // Re-scan only after the user approves, so the (potentially slow) analyzer run
      // does not delay the confirmation dialog. Keeps the reachability safety gate.
      this.postCleanupLoading(true);
      const projectPath = this.requireProjectPath();
      const freshReport = await CodeCleanupAssistant.scan(projectPath, this.openDocumentOverrides(projectPath));
      const approved = freshReport.unusedFiles.some(file => file.file === relativeFile && file.safeToDelete);
      if (!approved) throw new Error('This file is now reachable or no longer qualifies for safe deletion.');

      await fs.promises.unlink(absoluteFile);
      this.ctx.postStatus(`Deleted unused Dart file: ${relativeFile}`, 'success');
      await this.scan();
    } catch (error) {
      this.postCleanupLoading(false);
      this.reportError('Could not delete Dart file', error);
    }
  }

  public async deleteAllUnusedDartFiles(): Promise<void> {
    try {
      const projectPath = this.requireProjectPath();
      const absoluteFiles = this.pruneUnusedDartFilePaths(
        await this.freshDeletableDartFiles(projectPath)
      );
      if (absoluteFiles.length === 0) {
        this.ctx.postStatus('No safely deletable unused Dart files found.', 'info');
        return;
      }

      const choice = await vscode.window.showWarningMessage(
        `Delete ${absoluteFiles.length} unused Dart file(s)? This cannot be undone by Air Flutter.`,
        { modal: true },
        'Delete all files'
      );
      if (choice !== 'Delete all files') return;

      // Re-scan only after approval; the fresh report is the final safety gate.
      this.postCleanupLoading(true);
      const deletable = this.pruneUnusedDartFilePaths(
        await this.freshDeletableDartFiles(projectPath)
      );
      if (deletable.length === 0) {
        this.ctx.postStatus('No safely deletable unused Dart files remain. Nothing deleted.', 'info');
        return;
      }

      let deleted = 0;
      for (const absoluteFile of deletable) {
        await fs.promises.unlink(absoluteFile);
        deleted++;
      }

      const msg = `Deleted ${deleted} unused Dart file(s).`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
      await this.scan();
    } catch (error) {
      this.postCleanupLoading(false);
      this.reportError('Could not delete unused Dart files', error);
    }
  }

  protected async freshDeletableDartFiles(projectPath: string): Promise<string[]> {
    const report = await CodeCleanupAssistant.scan(projectPath, this.openDocumentOverrides(projectPath));
    return report.unusedFiles.filter(file => file.safeToDelete).map(file => file.file);
  }

  protected pruneUnusedDartFilePaths(relativeFiles: string[]): string[] {
    const valid = relativeFiles.filter(file => file.startsWith('lib/') && file.endsWith('.dart'));
    return valid.map(file => this.safeProjectFile(file));
  }

  protected postCleanupLoading(loading: boolean): void {
    this.ctx.getPanel()?.webview.postMessage({ command: 'codeCleanupLoading', loading });
  }

  protected openDocumentOverrides(projectPath: string): Map<string, string> {
    const root = path.resolve(projectPath);
    const overrides = new Map<string, string>();
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme !== 'file' || !doc.fileName.endsWith('.dart')) continue;
      const abs = path.resolve(doc.uri.fsPath);
      const rel = path.relative(root, abs).replace(/\\/g, '/');
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        overrides.set(rel, doc.getText());
        overrides.set(abs, doc.getText());
      }
    }
    return overrides;
  }

  protected safeProjectFile(relativeFile: string): string {
    const root = path.resolve(this.requireProjectPath());
    const absoluteFile = path.resolve(root, relativeFile);
    const relative = path.relative(root, absoluteFile);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('The requested file is outside the Flutter project.');
    }
    return absoluteFile;
  }

  protected requireProjectPath(): string {
    const projectPath = this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!projectPath) throw new Error('Open a Flutter project workspace first.');
    return projectPath;
  }
}
