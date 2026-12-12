/**
 * Icon & splash studio backups - the manifest, the backup directory, the restore path and
 * the pruning that keeps the backup folder bounded.
 *
 * Extracted verbatim from ./index.ts. IconSplashStudioService extends this class, so every
 * method keeps its name, its signature and its place in the public surface.
 */

import * as fs from 'fs';
import * as path from 'path';

import { IconSplashStudioNative } from './native-writers';
import { IconSplashStudioBase } from './discovery';

interface BackupManifestEntry {
  relativePath: string;
  existed: boolean;
}
interface BackupManifest {
  createdAt: string;
  entries: BackupManifestEntry[];
  directories?: BackupManifestEntry[];
}

export abstract class IconSplashStudioBackups extends IconSplashStudioNative {
  public restoreLatestBackup(projectRoot: string): { ok: boolean; message: string; backupPath?: string } {
    const latest = this.listBackups(projectRoot)[0];
    if (!latest) return { ok: false, message: 'No App Icon Studio backup is available.' };
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(latest, 'manifest.json'), 'utf8')) as BackupManifest;
      this.restoreManifest(projectRoot, latest, manifest);
      return { ok: true, message: `Restored generated assets from ${path.basename(latest)}.`, backupPath: latest };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error), backupPath: latest };
    }
  }

  public restoreBackup(projectRoot: string, backupPath: string): { ok: boolean; message: string } {
    const backupRoot = path.resolve(projectRoot, '.air-flutter', 'backups', 'icons');
    const resolved = path.resolve(backupPath);
    if (!resolved.startsWith(`${backupRoot}${path.sep}`)) {
      return { ok: false, message: 'Backup path is outside this project.' };
    }
    const backups = this.listBackups(projectRoot);
    if (!backups.includes(resolved)) return { ok: false, message: 'Backup does not exist.' };
    const latestName = path.basename(resolved);
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(resolved, 'manifest.json'), 'utf8')) as BackupManifest;
      this.restoreManifest(projectRoot, resolved, manifest);
      return { ok: true, message: `Restored generated assets from ${latestName}.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  protected restoreManifest(projectRoot: string, backupPath: string, manifest: BackupManifest): void {
    for (const entry of manifest.directories || []) {
      const safe = IconSplashStudioBase.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      fs.rmSync(destination, { recursive: true, force: true });
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(path.join(backupPath, 'directories', ...safe.split('/')), destination, { recursive: true });
      }
    }
    for (const entry of manifest.entries) {
      const safe = IconSplashStudioBase.normalizeRelativePath(entry.relativePath);
      const destination = path.join(projectRoot, ...safe.split('/'));
      if (entry.existed) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(path.join(backupPath, 'files', ...safe.split('/')), destination);
      } else if (fs.existsSync(destination)) {
        fs.rmSync(destination, { recursive: true, force: true });
      }
    }
  }

  protected createBackup(projectRoot: string, relativePaths: string[], directoryPaths: string[] = []): string {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupRoot = path.join(projectRoot, '.air-flutter', 'backups', 'icons');
    let backupPath = path.join(backupRoot, stamp);
    let suffix = 1;
    while (fs.existsSync(backupPath)) {
      backupPath = path.join(backupRoot, `${stamp}-${suffix++}`);
    }
    const entries: BackupManifestEntry[] = [];
    const directories: BackupManifestEntry[] = [];
    for (const rawPath of relativePaths) {
      const relativePath = IconSplashStudioBase.normalizeRelativePath(rawPath);
      const source = path.join(projectRoot, ...relativePath.split('/'));
      const existed = fs.existsSync(source) && fs.statSync(source).isFile();
      entries.push({ relativePath, existed });
      if (existed) {
        const destination = path.join(backupPath, 'files', ...relativePath.split('/'));
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(source, destination);
      }
    }
    for (const rawPath of directoryPaths) {
      const relativePath = IconSplashStudioBase.normalizeRelativePath(rawPath);
      const source = path.join(projectRoot, ...relativePath.split('/'));
      const existed = fs.existsSync(source) && fs.statSync(source).isDirectory();
      directories.push({ relativePath, existed });
      if (existed) {
        const destination = path.join(backupPath, 'directories', ...relativePath.split('/'));
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(source, destination, { recursive: true });
      }
    }
    fs.mkdirSync(backupPath, { recursive: true });
    const manifest: BackupManifest = { createdAt: new Date().toISOString(), entries, directories };
    fs.writeFileSync(path.join(backupPath, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return backupPath;
  }

  protected ensureBackupIgnored(projectRoot: string): void {
    const gitignorePath = path.join(projectRoot, '.gitignore');
    const rule = '.air-flutter/backups/';
    const content = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const lines = content.split(/\r?\n/).map(line => line.trim());
    if (!lines.includes(rule)) {
      fs.writeFileSync(gitignorePath, `${content.trimEnd()}${content.trim() ? '\n' : ''}${rule}\n`, 'utf8');
    }
  }

  protected pruneBackups(projectRoot: string, keep: number): void {
    for (const backup of this.listBackups(projectRoot).slice(keep)) {
      fs.rmSync(backup, { recursive: true, force: true });
    }
  }
}
