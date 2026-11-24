import * as fs from 'fs';

/**
 * Copy a user-owned file next to itself before an in-place modification.
 *
 * Returns the backup path, or undefined when the file does not exist (nothing
 * to back up) or when copying fails. Backup failures never block the write —
 * they are best-effort safety nets, not a hard dependency.
 */
export async function backupBeforeWrite(filePath: string): Promise<string | undefined> {
  try {
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19);
    const backupPath = `${filePath}.airflutter-backup-${stamp}`;
    await fs.promises.copyFile(filePath, backupPath);
    return backupPath;
  } catch {
    return undefined;
  }
}

/**
 * Synchronous variant of {@link backupBeforeWrite} for `writeFileSync` call sites.
 */
export function backupBeforeWriteSync(filePath: string): string | undefined {
  try {
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19);
    const backupPath = `${filePath}.airflutter-backup-${stamp}`;
    fs.copyFileSync(filePath, backupPath);
    return backupPath;
  } catch {
    return undefined;
  }
}
