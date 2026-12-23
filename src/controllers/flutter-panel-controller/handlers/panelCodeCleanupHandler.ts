import * as path from 'path';
import * as vscode from 'vscode';
import {
  CodeCleanupAssistant,
  CodeCleanupReport,
  CommentedCodeBlockDetector,
  DetectedCommentedCodeBlock
} from '../../../domain/code-cleanup-assistant';
import { PanelHandlerContext } from './panelCompatHandler';
import { SerialQueue } from '../../../infra/serial-queue';

/**
 * How long a removal waits before the report is rebuilt. The analyzer is the
 * slow half of a scan, so a burst of removals pays for it once.
 */
const REFRESH_AFTER_EDIT_MS = 600;
const SCAN_LANE = 'code-cleanup-scan';

export class PanelCodeCleanupHandler {
  private readonly scans = new SerialQueue();
  private pendingRefresh?: ReturnType<typeof setTimeout>;

  constructor(private readonly ctx: PanelHandlerContext) {}

  public async scan(): Promise<void> {
    // A manual scan supersedes a scheduled refresh: one run, not two.
    this.cancelPendingRefresh();
    if (this.scans.isBusy(SCAN_LANE)) {
      // Repeated clicks used to start a second `dart analyze` whose report could
      // land before the first one, leaving the older result on screen.
      this.ctx.postStatus('A code cleanup scan is already running. Its results appear when it finishes.', 'info');
      return;
    }
    try {
      const projectPath = this.requireProjectPath();
      this.postCleanupLoading(true);
      const report = await this.runScan(projectPath);
      this.ctx.getPanel()?.webview.postMessage({ command: 'codeCleanupReport', report });
      this.ctx.postStatus(`Code cleanup scan found ${this.totalFindings(report)} item(s) to review.`, 'info');
    } catch (error) {
      this.reportError('Code cleanup scan failed', error);
    }
  }

  /**
   * The one place a scan starts. Every run goes through the same lane, so a
   * delete's fresh safety scan waits for a scan already running instead of
   * competing with it.
   */
  private runScan(projectPath: string): Promise<CodeCleanupReport> {
    return this.scans.run(SCAN_LANE, () =>
      CodeCleanupAssistant.scan(projectPath, this.openDocumentOverrides(projectPath))
    );
  }

  private scheduleRefreshAfterEdit(): void {
    this.cancelPendingRefresh();
    const timer = setTimeout(() => {
      this.pendingRefresh = undefined;
      void this.scan();
    }, REFRESH_AFTER_EDIT_MS);
    // Do not hold the extension host open for a refresh.
    if (typeof timer.unref === 'function') timer.unref();
    this.pendingRefresh = timer;
  }

  private cancelPendingRefresh(): void {
    if (!this.pendingRefresh) return;
    clearTimeout(this.pendingRefresh);
    this.pendingRefresh = undefined;
  }

  public async openTarget(
    relativeFile: string,
    line = 1,
    column = 1,
    endLine?: number
  ): Promise<void> {
    try {
      const absoluteFile = this.safeProjectFile(relativeFile);
      const document = await vscode.workspace.openTextDocument(absoluteFile);
      const editor = await vscode.window.showTextDocument(document);
      const startPos = new vscode.Position(Math.max(0, line - 1), Math.max(0, column - 1));
      const targetEndLine = endLine && endLine >= line ? Math.min(document.lineCount - 1, endLine - 1) : startPos.line;
      const endPos =
        endLine && endLine >= line
          ? document.lineAt(targetEndLine).range.end
          : startPos;
      editor.selection = new vscode.Selection(startPos, endPos);
      editor.revealRange(new vscode.Range(startPos, endPos), vscode.TextEditorRevealType.InCenter);
    } catch (error) {
      this.reportError('Could not open target', error);
    }
  }

  public async removeCommentedBlock(
    relativeFile: string,
    startLine: number,
    endLine = startLine
  ): Promise<void> {
    try {
      const absoluteFile = this.safeProjectFile(relativeFile);
      const document = await vscode.workspace.openTextDocument(absoluteFile);
      const block = this.findMatchingBlockInDocument(document, relativeFile, startLine, endLine);
      if (!block) {
        throw new Error('The commented-out code block has changed or was already modified. Re-scan first.');
      }

      const edit = new vscode.WorkspaceEdit();
      edit.delete(document.uri, this.fullLineDeleteRange(document, block.startLine, block.endLine));
      const applied = await vscode.workspace.applyEdit(edit);
      if (!applied) {
        throw new Error('VS Code could not apply the workspace edit.');
      }

      await vscode.window.showTextDocument(document, { preserveFocus: true, preview: false });
      const msg = `Removed commented-out code block (${block.lineCount} line${block.lineCount === 1 ? '' : 's'}) in ${relativeFile}. Press Ctrl+Z to undo.`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
      this.scheduleRefreshAfterEdit();
    } catch (error) {
      this.reportError('Could not remove commented-out code block', error);
    }
  }

  public async uncommentBlock(
    relativeFile: string,
    startLine: number,
    endLine = startLine
  ): Promise<void> {
    try {
      const absoluteFile = this.safeProjectFile(relativeFile);
      const document = await vscode.workspace.openTextDocument(absoluteFile);
      const block = this.findMatchingBlockInDocument(document, relativeFile, startLine, endLine);
      if (!block) {
        throw new Error('The commented-out code block has changed or was already modified. Re-scan first.');
      }

      const startZero = Math.max(0, block.startLine - 1);
      const endZero = Math.min(document.lineCount - 1, block.endLine - 1);
      const replaceRange = new vscode.Range(
        new vscode.Position(startZero, 0),
        document.lineAt(endZero).range.end
      );

      const edit = new vscode.WorkspaceEdit();
      edit.replace(document.uri, replaceRange, block.restoredCodeText);
      const applied = await vscode.workspace.applyEdit(edit);
      if (!applied) {
        throw new Error('VS Code could not apply the uncomment edit.');
      }

      const editor = await vscode.window.showTextDocument(document, { preserveFocus: false, preview: false });
      const newEndZero = Math.min(document.lineCount - 1, startZero + block.lineCount - 1);
      const selectionRange = new vscode.Range(
        new vscode.Position(startZero, 0),
        document.lineAt(newEndZero).range.end
      );
      editor.selection = new vscode.Selection(selectionRange.start, selectionRange.end);
      editor.revealRange(selectionRange, vscode.TextEditorRevealType.InCenter);

      const msg = `Uncommented ${block.lineCount} line${block.lineCount === 1 ? '' : 's'} in ${relativeFile}. Press Ctrl+Z to undo.`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
      this.scheduleRefreshAfterEdit();
    } catch (error) {
      this.reportError('Could not uncomment code block', error);
    }
  }

  public async removeAllCommentedCode(): Promise<void> {
    try {
      const projectPath = this.requireProjectPath();
      const blocks = await CodeCleanupAssistant.scanCommentedCodeBlocks(
        projectPath,
        this.openDocumentOverrides(projectPath)
      );
      if (blocks.length === 0) {
        this.ctx.postStatus('No commented-out code blocks found to remove.', 'info');
        return;
      }

      const totalLines = blocks.reduce((sum, b) => sum + b.lineCount, 0);
      const fileCount = new Set(blocks.map(b => b.file)).size;
      const choice = await vscode.window.showWarningMessage(
        `Remove ${blocks.length} commented-out code block(s) (${totalLines} lines across ${fileCount} file(s))? You can undo with Ctrl+Z.`,
        { modal: true },
        'Remove All Blocks'
      );
      if (choice !== 'Remove All Blocks') return;

      const byFile = new Map<string, DetectedCommentedCodeBlock[]>();
      for (const block of blocks) {
        const list = byFile.get(block.file) ?? [];
        list.push(block);
        byFile.set(block.file, list);
      }

      // The scan may be minutes old. Re-detect every block against the live
      // document before touching anything: one shifted block would otherwise
      // delete the wrong lines of code. Any mismatch aborts the whole edit.
      const edit = new vscode.WorkspaceEdit();
      for (const [relativeFile, fileBlocks] of byFile.entries()) {
        const absoluteFile = this.safeProjectFile(relativeFile);
        const document = await vscode.workspace.openTextDocument(absoluteFile);
        const liveBlocks = CommentedCodeBlockDetector.detectInSource(document.getText(), relativeFile);
        const validated: DetectedCommentedCodeBlock[] = [];
        for (const block of fileBlocks) {
          const live = this.matchDetectedBlock(liveBlocks, block.startLine, block.endLine);
          if (!live || live.rawText !== block.rawText) {
            throw new Error(
              `${relativeFile}:${block.startLine}-${block.endLine} changed since the scan, so nothing was removed. Re-scan and review the blocks again.`
            );
          }
          validated.push(live);
        }
        // Sort bottom-to-top so line deletions remain valid within the same document
        const sorted = [...validated].sort((a, b) => b.startLine - a.startLine);
        for (const block of sorted) {
          edit.delete(document.uri, this.fullLineDeleteRange(document, block.startLine, block.endLine));
        }
      }

      const applied = await vscode.workspace.applyEdit(edit);
      if (!applied) {
        throw new Error('VS Code could not apply the bulk workspace edit.');
      }

      const msg = `Removed ${blocks.length} commented-out code block(s) (${totalLines} lines cleaned across ${fileCount} file(s)).`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
      this.scheduleRefreshAfterEdit();
    } catch (error) {
      this.reportError('Bulk commented-code cleanup failed', error);
    }
  }

  public async runInteractiveCleanupQuickPick(): Promise<void> {
    try {
      const projectPath = this.requireProjectPath();
      const blocks = await CodeCleanupAssistant.scanCommentedCodeBlocks(
        projectPath,
        this.openDocumentOverrides(projectPath)
      );
      if (blocks.length === 0) {
        vscode.window.showInformationMessage('Air Flutter: Zero commented-out Dart code blocks detected.');
        return;
      }

      const totalLines = blocks.reduce((sum, b) => sum + b.lineCount, 0);
      interface CleanupQuickPickItem extends vscode.QuickPickItem {
        action: 'bulk-remove' | 'inspect-block';
        block?: DetectedCommentedCodeBlock;
      }

      const items: CleanupQuickPickItem[] = [
        {
          label: `$(trash) Remove All Commented-Out Code Blocks (${blocks.length} blocks · ${totalLines} lines)`,
          description: 'Atomic WorkspaceEdit (Undoable)',
          detail: 'Deletes all detected commented-out code blocks while preserving /// docs, // ignore:, and // TODOs.',
          action: 'bulk-remove'
        },
        ...blocks.map<CleanupQuickPickItem>(block => ({
          label: `$(code) ${block.file}:${block.startLine}${block.endLine > block.startLine ? `-${block.endLine}` : ''}`,
          description: `${block.lineCount} line${block.lineCount === 1 ? '' : 's'} · ${Math.round(block.confidenceScore * 100)}% confidence`,
          detail: block.uncommentedText.replace(/\s+/g, ' ').slice(0, 120),
          action: 'inspect-block',
          block
        }))
      ];

      const selected = await vscode.window.showQuickPick(items, {
        title: 'Air Flutter: Commented-Out Code Cleanup',
        placeHolder: 'Select a commented-out code block to Remove, Uncomment, or Preview'
      });
      if (!selected) return;

      if (selected.action === 'bulk-remove') {
        await this.removeAllCommentedCode();
        return;
      }

      const targetBlock = selected.block!;
      await this.openTarget(targetBlock.file, targetBlock.startLine, targetBlock.startColumn, targetBlock.endLine);

      const blockAction = await vscode.window.showQuickPick(
        [
          {
            label: '$(trash) Remove Commented Block',
            description: `Delete lines ${targetBlock.startLine}-${targetBlock.endLine}`,
            id: 'remove' as const
          },
          {
            label: '$(edit) Uncomment Block',
            description: `Restore active Dart code at lines ${targetBlock.startLine}-${targetBlock.endLine}`,
            id: 'uncomment' as const
          },
          {
            label: '$(eye) Keep & Preview Only',
            description: 'Leave block unchanged in editor',
            id: 'preview' as const
          }
        ],
        {
          title: `${targetBlock.file}:${targetBlock.startLine}-${targetBlock.endLine}`,
          placeHolder: 'Choose an action for this commented-out code block'
        }
      );

      if (blockAction?.id === 'remove') {
        await this.removeCommentedBlock(targetBlock.file, targetBlock.startLine, targetBlock.endLine);
      } else if (blockAction?.id === 'uncomment') {
        await this.uncommentBlock(targetBlock.file, targetBlock.startLine, targetBlock.endLine);
      }
    } catch (error) {
      this.reportError('Commented-code cleanup failed', error);
    }
  }

  public async deleteUnusedDartFile(relativeFile: string): Promise<void> {
    try {
      // Fail fast on obviously invalid input so the confirmation dialog appears immediately.
      if (!relativeFile.startsWith('lib/') || !relativeFile.endsWith('.dart')) {
        throw new Error('Only scanned unused Dart files under lib/ can be deleted.');
      }
      const absoluteFile = this.safeProjectFile(relativeFile);

      const choice = await vscode.window.showWarningMessage(
        `Move the unused Dart file ${relativeFile} to the trash?`,
        { modal: true },
        'Delete file'
      );
      if (choice !== 'Delete file') return;

      // Re-scan only after the user approves, so the (potentially slow) analyzer run
      // does not delay the confirmation dialog. Keeps the reachability safety gate.
      this.postCleanupLoading(true);
      const projectPath = this.requireProjectPath();
      const freshReport = await this.runScan(projectPath);
      const approved = freshReport.unusedFiles.some(file => file.file === relativeFile && file.safeToDelete);
      if (!approved) throw new Error('This file is now reachable or no longer qualifies for safe deletion.');

      await this.deleteToTrash(absoluteFile);
      this.ctx.postStatus(`Moved unused Dart file to the trash: ${relativeFile}`, 'success');
      this.scheduleRefreshAfterEdit();
    } catch (error) {
      this.postCleanupLoading(false);
      this.reportError('Could not delete Dart file', error);
    }
  }

  public async deleteAllUnusedDartFiles(): Promise<void> {
    try {
      const projectPath = this.requireProjectPath();
      const targets = this.pruneUnusedDartFilePaths(
        await this.freshDeletableDartFiles(projectPath)
      );
      if (targets.length === 0) {
        this.ctx.postStatus('No safely deletable unused Dart files found.', 'info');
        return;
      }

      const choice = await vscode.window.showWarningMessage(
        `Move ${targets.length} unused Dart file(s) to the trash? They stay restorable from the OS trash.`,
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
        this.postCleanupLoading(false);
        this.ctx.postStatus('No safely deletable unused Dart files remain. Nothing deleted.', 'info');
        return;
      }

      const deleted: string[] = [];
      const failed: string[] = [];
      for (const target of deletable) {
        try {
          await this.deleteToTrash(target.absolute);
          deleted.push(target.relative);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          failed.push(`${target.relative} (${reason})`);
        }
      }

      if (deleted.length === 0) {
        const message = `No file was deleted. Failed ${failed.length}: ${failed.join('; ')}`;
        this.postCleanupLoading(false);
        this.ctx.postStatus(message, 'error');
        this.ctx.showErrorMessage(`Air Flutter: ${message}`);
        return;
      }

      const message = failed.length === 0
        ? `Moved ${deleted.length} unused Dart file(s) to the trash (restorable from the OS): ${deleted.join(', ')}`
        : `Moved ${deleted.length} of ${deletable.length} unused Dart file(s) to the trash: ${deleted.join(', ')}. Failed ${failed.length}: ${failed.join('; ')}`;
      this.ctx.postStatus(message, failed.length === 0 ? 'success' : 'warning');
      this.ctx.showSuccessMessage(message);
      this.scheduleRefreshAfterEdit();
    } catch (error) {
      this.postCleanupLoading(false);
      this.reportError('Could not delete unused Dart files', error);
    }
  }

  private async deleteToTrash(absoluteFile: string): Promise<void> {
    await vscode.workspace.fs.delete(vscode.Uri.file(absoluteFile), { useTrash: true, recursive: false });
  }

  private async freshDeletableDartFiles(projectPath: string): Promise<string[]> {
    const report = await this.runScan(projectPath);
    return report.unusedFiles.filter(file => file.safeToDelete).map(file => file.file);
  }

  private pruneUnusedDartFilePaths(relativeFiles: string[]): Array<{ relative: string; absolute: string }> {
    return relativeFiles
      .filter(file => file.startsWith('lib/') && file.endsWith('.dart'))
      .map(file => ({ relative: file, absolute: this.safeProjectFile(file) }));
  }

  private postCleanupLoading(loading: boolean): void {
    this.ctx.getPanel()?.webview.postMessage({ command: 'codeCleanupLoading', loading });
  }

  private findMatchingBlockInDocument(
    document: vscode.TextDocument,
    relativeFile: string,
    startLine: number,
    endLine: number
  ): DetectedCommentedCodeBlock | undefined {
    const detected = CommentedCodeBlockDetector.detectInSource(document.getText(), relativeFile);
    return this.matchDetectedBlock(detected, startLine, endLine);
  }

  /** The one lookup both the single-block and the bulk path use. */
  private matchDetectedBlock(
    detected: DetectedCommentedCodeBlock[],
    startLine: number,
    endLine: number
  ): DetectedCommentedCodeBlock | undefined {
    return detected.find(block => block.startLine === startLine && block.endLine === endLine);
  }

  private fullLineDeleteRange(
    document: vscode.TextDocument,
    startLineOneBased: number,
    endLineOneBased: number
  ): vscode.Range {
    const startZero = Math.max(0, startLineOneBased - 1);
    const endZero = Math.min(document.lineCount - 1, endLineOneBased - 1);
    if (endZero + 1 < document.lineCount) {
      return new vscode.Range(new vscode.Position(startZero, 0), new vscode.Position(endZero + 1, 0));
    }
    if (startZero > 0) {
      const prevLineEnd = document.lineAt(startZero - 1).range.end;
      return new vscode.Range(prevLineEnd, document.lineAt(endZero).range.end);
    }
    return new vscode.Range(new vscode.Position(0, 0), document.lineAt(endZero).range.end);
  }

  private openDocumentOverrides(projectPath: string): Map<string, string> {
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

  private safeProjectFile(relativeFile: string): string {
    const root = path.resolve(this.requireProjectPath());
    const absoluteFile = path.resolve(root, relativeFile);
    const relative = path.relative(root, absoluteFile);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('The requested file is outside the Flutter project.');
    }
    return absoluteFile;
  }

  private requireProjectPath(): string {
    const projectPath = this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!projectPath) throw new Error('Open a Flutter project workspace first.');
    return projectPath;
  }

  private totalFindings(report: CodeCleanupReport): number {
    return report.findings.length + report.unusedFiles.length + report.unusedPackages.length;
  }

  private reportError(prefix: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.ctx.showErrorMessage(`${prefix}: ${message}`);
    this.ctx.postStatus(`${prefix}: ${message}`, 'error');
    this.ctx.getPanel()?.webview.postMessage({ command: 'codeCleanupError', message });
  }
}
