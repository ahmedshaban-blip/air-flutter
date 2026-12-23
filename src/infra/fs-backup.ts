import * as fs from 'fs';
import * as path from 'path';

/**
 * Where the copy goes.
 *
 * Default is next to the file. A caller that rewrites a tracked file (the App
 * Identity rename does, across a dozen files at once) passes a directory
 * outside the project instead, so a rename never leaves *.airflutter-backup-*
 * files in the repository.
 */
export interface BackupOptions {
  directory?: string;
}

function stamp(): string {
  return new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
}

function backupPathFor(filePath: string, options?: BackupOptions): string {
  const mark = stamp();
  if (!options || !options.directory) {
    return `${filePath}.airflutter-backup-${mark}`;
  }
  const flattened = path
    .resolve(filePath)
    .replace(/^([A-Za-z]):/, '$1')
    .replace(/[\\/:]+/g, '_');
  return path.join(options.directory, `${flattened}.airflutter-backup-${mark}`);
}

/**
 * Copy a user-owned file next to itself before an in-place modification.
 *
 * Returns the backup path, or undefined when the file does not exist (nothing
 * to back up) or when copying fails. Backup failures never block the write —
 * they are best-effort safety nets, not a hard dependency.
 */
export async function backupBeforeWrite(filePath: string, options?: BackupOptions): Promise<string | undefined> {
  try {
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    const backupPath = backupPathFor(filePath, options);
    if (options && options.directory) {
      await fs.promises.mkdir(options.directory, { recursive: true });
    }
    await fs.promises.copyFile(filePath, backupPath);
    return backupPath;
  } catch {
    return undefined;
  }
}

/**
 * Synchronous variant of {@link backupBeforeWrite} for `writeFileSync` call sites.
 */
export function backupBeforeWriteSync(filePath: string, options?: BackupOptions): string | undefined {
  try {
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    const backupPath = backupPathFor(filePath, options);
    if (options && options.directory) {
      fs.mkdirSync(options.directory, { recursive: true });
    }
    fs.copyFileSync(filePath, backupPath);
    return backupPath;
  } catch {
    return undefined;
  }
}
