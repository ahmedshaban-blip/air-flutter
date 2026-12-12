/**
 * Asset panel handler - the project helpers and the asset write paths.
 *
 * Resolves the Flutter project, keeps the panel's local resource roots in step, and writes
 * imported or optimised assets into the project. Extracted verbatim from
 * ./panelAssetHandler.ts; the handler extends this class, so the methods the controller calls
 * keep their names and signatures.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { AssetAssistant, AssetScanResult } from '../../../domain/asset-assistant';
import { PanelHandlerContext } from './panelCompatHandler';

export abstract class PanelAssetWorkspaceHandler {
  constructor(protected readonly ctx: PanelHandlerContext) {}

  public async importAssets(files: Array<{ name: string; targetDir: string; base64: string }>): Promise<void> {
    try {
      const projectPath = this.getFlutterProjectPath();
      if (!projectPath) return this.postUnavailable();
      if (!files || files.length === 0) return;

      const savedPaths: string[] = [];
      for (const item of files) {
        const cleanName = AssetAssistant.toSnakeCase(item.name);
        const targetDir = item.targetDir && item.targetDir.startsWith('assets')
          ? item.targetDir
          : path.join('assets', item.targetDir || 'images').replace(/\\/g, '/');
        const absDir = path.resolve(projectPath, targetDir);
        await fs.promises.mkdir(absDir, { recursive: true });
        const absFile = path.join(absDir, cleanName);
        const buffer = Buffer.from(item.base64, 'base64');
        await fs.promises.writeFile(absFile, buffer);
        savedPaths.push(path.relative(projectPath, absFile).replace(/\\/g, '/'));
      }

      const pubspecPath = path.join(projectPath, 'pubspec.yaml');
      if (fs.existsSync(pubspecPath)) {
        const pubspec = await fs.promises.readFile(pubspecPath, 'utf8');
        const { updated } = AssetAssistant.addSelectedToPubspec(pubspec, savedPaths);
        if (updated !== pubspec) {
          await fs.promises.writeFile(pubspecPath, updated, 'utf8');
        }
      }

      const syncResult = await AssetAssistant.scan(projectPath);
      this.enrichReport(syncResult, projectPath);
      const constantsPath = path.join(projectPath, 'lib', 'core', 'constants', 'app_assets.dart');
      if (fs.existsSync(constantsPath)) {
        await AssetAssistant.generateConstants(projectPath, syncResult.files);
      }

      this.ctx.getPanel()?.webview.postMessage({ command: 'assetAssistantReport', report: syncResult });
      const msg = `Imported ${savedPaths.length} asset(s) and synced with pubspec.yaml.`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
    } catch (error) {
      this.reportError('Asset import failed', error);
    }
  }

  public async addAssetsToPubspec(assetPaths: string[]): Promise<void> {
    try {
      const projectPath = this.getFlutterProjectPath();
      if (!projectPath) return this.postUnavailable();
      if (!assetPaths || assetPaths.length === 0) return;

      const pubspecPath = path.join(projectPath, 'pubspec.yaml');
      if (!fs.existsSync(pubspecPath)) {
        throw new Error('pubspec.yaml was not found in project');
      }

      const pubspec = await fs.promises.readFile(pubspecPath, 'utf8');
      const { updated, addedImages, addedFonts } = AssetAssistant.addSelectedToPubspec(pubspec, assetPaths);

      if (updated !== pubspec) {
        await fs.promises.writeFile(pubspecPath, updated, 'utf8');
      }

      const freshReport = await AssetAssistant.scan(projectPath);
      this.enrichReport(freshReport, projectPath);

      const constantsPath = path.join(projectPath, 'lib', 'core', 'constants', 'app_assets.dart');
      if (fs.existsSync(constantsPath)) {
        await AssetAssistant.generateConstants(projectPath, freshReport.files);
      }

      this.ctx.getPanel()?.webview.postMessage({ command: 'assetAssistantReport', report: freshReport });
      const counts: string[] = [];
      if (addedImages.length > 0) counts.push(`${addedImages.length} asset(s)`);
      if (addedFonts.length > 0) counts.push(`${addedFonts.length} font(s)`);
      const msg = `Added ${counts.join(' and ') || '0 assets'} to pubspec.yaml.`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
    } catch (error) {
      this.reportError('Failed to add assets to pubspec.yaml', error);
    }
  }

  public async saveOptimizedAsset(originalPath: string, newPath: string, base64: string): Promise<void> {
    try {
      const projectPath = this.getFlutterProjectPath();
      if (!projectPath) return this.postUnavailable();

      const absOriginal = path.resolve(projectPath, originalPath);
      const absNew = path.resolve(projectPath, newPath);
      const buffer = Buffer.from(base64, 'base64');

      await fs.promises.writeFile(absNew, buffer);

      if (absOriginal !== absNew && fs.existsSync(absOriginal)) {
        await fs.promises.unlink(absOriginal);
        const pubspecPath = path.join(projectPath, 'pubspec.yaml');
        if (fs.existsSync(pubspecPath)) {
          const pubspec = await fs.promises.readFile(pubspecPath, 'utf8');
          const updated = AssetAssistant.replaceAssetDeclaration(pubspec, originalPath, newPath);
          if (updated !== pubspec) {
            await fs.promises.writeFile(pubspecPath, updated, 'utf8');
          }
        }
      }

      const report = await AssetAssistant.scan(projectPath);
      this.enrichReport(report, projectPath);
      const constantsPath = path.join(projectPath, 'lib', 'core', 'constants', 'app_assets.dart');
      if (fs.existsSync(constantsPath)) {
        await AssetAssistant.generateConstants(projectPath, report.files);
      }

      this.ctx.getPanel()?.webview.postMessage({ command: 'assetAssistantReport', report });
      const msg = `Optimized ${originalPath} -> ${newPath}`;
      this.ctx.postStatus(msg, 'success');
      this.ctx.showSuccessMessage(msg);
    } catch (error) {
      this.reportError('Failed to save optimized asset', error);
    }
  }

  public enrichReport(report: AssetScanResult, projectPath: string): AssetScanResult {
    const panel = this.ctx.getPanel();
    if (!panel) return report;
    this.ensureProjectInLocalResourceRoots(panel, projectPath);
    for (const file of report.files) {
      const abs = path.resolve(projectPath, file.path);
      file.previewUri = panel.webview.asWebviewUri(vscode.Uri.file(abs)).toString();
      if (file.variants) {
        for (const v of file.variants) {
          v.previewUri = panel.webview.asWebviewUri(vscode.Uri.file(path.resolve(projectPath, v.path))).toString();
        }
      }
    }
    return report;
  }

  protected ensureProjectInLocalResourceRoots(panel: vscode.WebviewPanel, projectPath: string): void {
    try {
      const projectUri = vscode.Uri.file(projectPath);
      const currentRoots = panel.webview.options.localResourceRoots || [];
      const normalizedProjectPath = path.resolve(projectPath).toLowerCase();

      const alreadyIncluded = currentRoots.some(root => {
        const rootPath = path.resolve(root.fsPath).toLowerCase();
        return normalizedProjectPath === rootPath || normalizedProjectPath.startsWith(rootPath + path.sep);
      });

      if (!alreadyIncluded) {
        panel.webview.options = {
          ...panel.webview.options,
          localResourceRoots: [...currentRoots, projectUri]
        };
      }
    } catch {
      // Ignore errors if mock or environment does not support updating options
    }
  }

  protected getFlutterProjectPath(): string | undefined {
    const projectPath = this.ctx.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    return projectPath && fs.existsSync(path.join(projectPath, 'pubspec.yaml')) ? projectPath : undefined;
  }

  protected postUnavailable(): void {
    this.ctx.getPanel()?.webview.postMessage({
      command: 'assetAssistantUnavailable',
      message: 'Open a Flutter project containing pubspec.yaml to scan assets.'
    });
  }

  protected reportError(prefix: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.ctx.showErrorMessage(`${prefix}: ${message}`);
    this.ctx.postStatus(`${prefix}: ${message}`, 'error');
    this.ctx.getPanel()?.webview.postMessage({
      command: 'assetAssistantError',
      message
    });
  }
}
