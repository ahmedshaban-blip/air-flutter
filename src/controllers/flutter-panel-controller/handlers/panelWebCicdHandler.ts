import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { PanelHandlerContext } from './panelCompatHandler';
import { detectWebProject } from '../../../domain/web-cicd/detectProject';
import { BuildEnvVar, WebCicdOptions, WebCicdPlatformId, WEB_CICD_PLATFORMS } from '../../../domain/web-cicd';
import {
  generateWebCicdFiles,
  getWebCicdWorkflowsDir,
  isAirFlutterGenerated,
  writeWebCicdFiles
} from '../../../domain/web-cicd/write';
import { buildInstructions } from '../../../domain/web-cicd/instructions';
import { validateOptions } from '../../../domain/web-cicd/validate';

/** "owner/repo" from the project's git remote, or null when it has none. */
function readRepoSlug(projectPath: string): string | null {
  try {
    const config = fs.readFileSync(path.join(projectPath, '.git', 'config'), 'utf8');
    const match = config.match(/url\s*=\s*.*github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\s*$/m);
    return match ? `${match[1]}/${match[2]}` : null;
  } catch {
    return null;
  }
}

/** The pane sends one {name, secret} per line; incomplete pairs are dropped here. */
function readBuildEnv(raw: unknown): BuildEnvVar[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(entry => entry && typeof entry === 'object')
    .map(entry => entry as Record<string, unknown>)
    .map(entry => ({ name: String(entry.name || '').trim(), secret: String(entry.secret || '').trim() }))
    .filter(entry => entry.name.length > 0 && entry.secret.length > 0);
}

export class PanelWebCicdHandler {
  constructor(private readonly ctx: PanelHandlerContext) {}

  /** Accepts a Flutter, Next.js, npm or plain HTML folder, and reports which. */
  public async selectProject(): Promise<void> {
    const folders = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: false,
      canSelectFolders: true,
      openLabel: 'Select the web project folder'
    });
    if (!folders || !folders[0]) return;
    const selected = folders[0].fsPath;
    const detection = detectWebProject(selected);
    if (!detection) {
      this.ctx.showErrorMessage('That folder has no pubspec.yaml, package.json or index.html, so there is nothing to deploy.');
      return;
    }
    this.ctx.getPanel()?.webview.postMessage({
      command: 'webCicdProject',
      path: selected,
      label: `${detection.label} · ${detection.buildCommand || 'no build step'} · ${detection.outputDir}`,
      buildCommand: detection.buildCommand,
      outputDir: detection.outputDir,
      warnings: detection.warnings
    });
  }

  public async generate(raw: Record<string, unknown>): Promise<void> {
    const known = new Set(WEB_CICD_PLATFORMS.map(platform => platform.id));
    const rawPlatforms = Array.isArray(raw.platforms) ? raw.platforms.map(String) : [];
    const rawTriggers = Array.isArray(raw.triggers) ? raw.triggers.map(String) : [];
    const allowed = ['push', 'pull_request', 'workflow_dispatch'];
    const options: WebCicdOptions = {
      projectPath: String(raw.projectPath || '').trim(),
      branch: String(raw.branch || '').trim(),
      triggers: rawTriggers.filter(trigger => allowed.includes(trigger)) as WebCicdOptions['triggers'],
      platforms: rawPlatforms.filter(id => known.has(id as WebCicdPlatformId)) as WebCicdPlatformId[],
      layout: raw.layout === 'separate' ? 'separate' : 'single',
      buildCommand: typeof raw.buildCommand === 'string' ? raw.buildCommand : '',
      outputDir: typeof raw.outputDir === 'string' ? raw.outputDir : '',
      siteUrl: typeof raw.siteUrl === 'string' ? raw.siteUrl.trim() : '',
      siteMarker: typeof raw.siteMarker === 'string' ? raw.siteMarker.trim() : '',
      buildEnv: readBuildEnv(raw.buildEnv),
      generatedAt: new Date().toISOString().slice(0, 10)
    };

    const problem = validateOptions(options);
    if (problem) {
      this.ctx.showErrorMessage(problem);
      this.postError(problem);
      return;
    }

    try {
      const files = generateWebCicdFiles(options);
      const confirmed = await this.confirmOverwrite(options.projectPath, files.map(file => file.fileName));
      if (!confirmed) {
        this.ctx.postStatus('Web CI/CD generation cancelled.', 'info');
        return;
      }
      const paths = writeWebCicdFiles(options.projectPath, files);
      const instructions = buildInstructions({
        options,
        repoSlug: readRepoSlug(options.projectPath),
        fileNames: files.map(file => file.fileName)
      });
      this.ctx.getPanel()?.webview.postMessage({
        command: 'webCicdGenerated',
        paths,
        fileNames: files.map(file => file.fileName),
        instructions
      });
      this.ctx.postStatus(`Generated ${files.length} workflow${files.length === 1 ? '' : 's'}.`, 'success');
      for (const [index, filePath] of paths.entries()) {
        const document = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(document, {
          preview: false,
          viewColumn: index === 0 ? vscode.ViewColumn.Active : vscode.ViewColumn.Beside
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Web CI/CD generation failed: ${message}`);
      this.postError(message);
    }
  }

  /** Asks before replacing anything, and says whether the file is ours or hand-written. */
  private async confirmOverwrite(projectPath: string, fileNames: string[]): Promise<boolean> {
    const dir = getWebCicdWorkflowsDir(projectPath);
    const generated: string[] = [];
    const handwritten: string[] = [];
    fileNames.forEach(name => {
      const target = path.join(dir, name);
      if (!fs.existsSync(target)) return;
      const content = fs.readFileSync(target, 'utf8');
      (isAirFlutterGenerated(content) ? generated : handwritten).push(name);
    });
    if (generated.length === 0 && handwritten.length === 0) return true;

    const lines: string[] = [];
    if (generated.length) lines.push(`Replace ${generated.join(', ')} (generated by Air Flutter earlier).`);
    if (handwritten.length) lines.push(`Replace ${handwritten.join(', ')} — these do not carry the Air Flutter marker, so they look hand-written and their custom steps will be lost.`);
    const detail = lines.join('\n\n');
    const choice = await vscode.window.showWarningMessage(
      detail,
      { modal: true },
      handwritten.length ? 'Replace anyway' : 'Replace'
    );
    return choice === 'Replace' || choice === 'Replace anyway';
  }

  private postError(message: string): void {
    this.ctx.getPanel()?.webview.postMessage({ command: 'webCicdError', message });
  }
}
