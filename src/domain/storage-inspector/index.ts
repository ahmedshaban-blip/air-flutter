import { execFile } from 'child_process';
import {
  SharedPrefItem,
  SharedPrefsParseError,
  SharedPrefType,
  applyPrefEdit,
  buildSharedPrefsXml,
  parseSharedPrefsXml
} from './sharedPrefsXml';

export type StorageInspectorMode = 'auto' | 'presets';

export interface StoragePreset {
  id: string;
  name: string;
  description: string;
  defaultPaths: string[];
  type: 'shared_prefs' | 'sqlite' | 'hive_isar' | 'generic';
}

export const KNOWN_STORAGE_PRESETS: readonly StoragePreset[] = [
  {
    id: 'shared_preferences',
    name: 'SharedPreferences',
    description: 'Flutter default key-value store (shared_prefs/*.xml)',
    defaultPaths: ['shared_prefs'],
    type: 'shared_prefs'
  },
  {
    id: 'sqflite',
    name: 'sqflite / Drift / Room',
    description: 'SQLite relational databases (databases/*.db, *.sqlite)',
    defaultPaths: ['databases'],
    type: 'sqlite'
  },
  {
    id: 'hive_isar',
    name: 'Hive / Isar / ObjectBox',
    description: 'NoSQL binary box stores (app_flutter/*.hive, *.isar)',
    defaultPaths: ['app_flutter', 'files'],
    type: 'hive_isar'
  }
];

export interface StorageFileEntry {
  name: string;
  relativePath: string;
  category: 'shared_prefs' | 'sqlite' | 'hive_isar' | 'other';
  sizeBytes: number;
}

export type { SharedPrefItem, SharedPrefType };

export interface SqliteQueryResult {
  columns: string[];
  rows: Record<string, string>[];
  totalCount: number;
  rawOutput?: string;
}

export interface StorageInspectionResult {
  mode: StorageInspectorMode;
  packageId: string;
  files: StorageFileEntry[];
  selectedPresets?: string[];
  /** True when the listing hit the entry or size cap and was cut short. */
  truncated?: boolean;
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  errorMessage?: string;
  code?: number | null;
}

export type ProcessRunner = (
  executable: string,
  args: string[],
  timeout?: number,
  stdin?: string
) => Promise<ProcessResult>;

/** A package id, as Android accepts it: dot-separated Java-ish identifiers. */
const PACKAGE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$/;

/** A SharedPreferences file name, with no path separators and no shell metacharacters. */
const PREFS_FILE_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.xml$/;

/** A SQLite database file name. */
const DATABASE_FILE_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

export const MAX_LISTED_ENTRIES = 2000;
export const MAX_LISTING_BYTES = 4 * 1024 * 1024;
const MAX_PROCESS_OUTPUT_BYTES = 8 * 1024 * 1024;

/** Messages adb prints when `run-as` itself failed, rather than the command it wrapped. */
const RUN_AS_FAILURE_PATTERN =
  /(^|\n)\s*run-as:|is not debuggable|Unknown package|package .* (?:does not exist|not found)|Permission denied|Operation not permitted|No such file or directory/i;

export class StorageInspectorService {
  constructor(
    private readonly getADBExecutable: () => Promise<string>,
    private readonly runProcess: ProcessRunner = StorageInspectorService.executeProcess
  ) {}

  public static async executeProcess(
    executable: string,
    args: string[],
    timeout = 15000,
    stdin?: string
  ): Promise<ProcessResult> {
    return new Promise(resolve => {
      const child = execFile(
        executable,
        args,
        { timeout, windowsHide: true, maxBuffer: MAX_PROCESS_OUTPUT_BYTES },
        (error, stdout, stderr) => {
          resolve({
            stdout: stdout || '',
            stderr: stderr || '',
            errorMessage: error ? error.message : undefined,
            code: typeof (error as any)?.code === 'number' ? (error as any).code : error ? null : 0
          });
        }
      );
      if (stdin !== undefined && child.stdin) {
        child.stdin.on('error', () => {
          /* the exit status carries the failure; a closed stdin is not a new one */
        });
        child.stdin.end(stdin);
      }
    });
  }

  public static validatePackageId(packageId: string): string {
    const clean = String(packageId ?? '').trim();
    if (!clean) {
      throw new Error('A package id is required, for example com.example.app.');
    }
    if (clean.length > 200 || !PACKAGE_ID_PATTERN.test(clean)) {
      throw new Error(`"${clean}" is not a valid Android package id.`);
    }
    return clean;
  }

  public static validatePrefsFileName(fileName: string): string {
    const clean = String(fileName ?? '').trim();
    if (!PREFS_FILE_PATTERN.test(clean)) {
      throw new Error(`"${clean}" is not a valid SharedPreferences file name.`);
    }
    return clean;
  }

  public static validateDatabaseFileName(dbName: string): string {
    const clean = String(dbName ?? '').trim();
    if (!DATABASE_FILE_PATTERN.test(clean)) {
      throw new Error(`"${clean}" is not a valid database file name.`);
    }
    return clean;
  }

  /**
   * `adb shell` exits 0 even when the command inside it failed, so a run-as
   * failure has to be read off stderr. Treating it as success is what made the
   * inspector show an empty, healthy-looking tree for a non-debuggable app.
   */
  public static assertRunAsSucceeded(res: ProcessResult, action: string): void {
    const stderr = (res.stderr || '').trim();
    const deviceMessage = stderr || (res.errorMessage || '').trim();
    if (res.errorMessage) {
      throw new Error(`${action} failed: ${deviceMessage || res.errorMessage}`);
    }
    if (typeof res.code === 'number' && res.code !== 0) {
      throw new Error(`${action} failed: ${deviceMessage || `exit code ${res.code}`}`);
    }
    if (stderr && RUN_AS_FAILURE_PATTERN.test(stderr)) {
      throw new Error(`${action} failed: ${stderr.split(/\r?\n/).filter(Boolean).join(' ')}`);
    }
  }

  /**
   * Run one command as the app's user on the device.
   *
   * The command is a single string handed to the device's own `sh -c`, which is
   * how `run-as` is invoked; every value inside it is either a validated package
   * id, a validated file name, or a path built from those, and each is quoted.
   * Nothing from the caller reaches this string unquoted.
   */
  private async runAs(
    serial: string,
    packageId: string,
    command: string,
    timeout: number,
    stdin?: string
  ): Promise<ProcessResult> {
    const adb = await this.getADBExecutable();
    return this.runProcess(adb, ['-s', serial, 'shell', 'run-as', packageId, 'sh', '-c', command], timeout, stdin);
  }

  private static quote(value: string): string {
    return `"${value.replace(/(["\\$`])/g, '\\$1')}"`;
  }

  public async listStorageFiles(
    serial: string,
    packageId: string,
    mode: StorageInspectorMode = 'auto',
    selectedPresetIds: string[] = []
  ): Promise<StorageInspectionResult> {
    const cleanPkg = StorageInspectorService.validatePackageId(packageId);
    const root = `/data/data/${cleanPkg}`;

    const res = await this.runAs(serial, cleanPkg, `ls -laR ${StorageInspectorService.quote(root)}`, 15000);
    StorageInspectorService.assertRunAsSucceeded(res, `Listing ${root}`);

    const raw = res.stdout || '';
    if (raw.length > MAX_LISTING_BYTES) {
      throw new Error(
        `${root} listed more than ${Math.round(MAX_LISTING_BYTES / (1024 * 1024))} MB of entries; narrow the inspection with a preset.`
      );
    }

    const parsed = StorageInspectorService.parseLsOutputDetailed(raw, root, MAX_LISTED_ENTRIES);
    const files = parsed.files;

    let filteredFiles = files;
    if (mode === 'presets' && selectedPresetIds.length > 0) {
      const allowedCategories = new Set<string>();
      for (const presetId of selectedPresetIds) {
        const found = KNOWN_STORAGE_PRESETS.find(p => p.id === presetId);
        if (found) allowedCategories.add(found.type);
      }
      filteredFiles = files.filter(f => allowedCategories.has(f.category));
    }

    return {
      mode,
      packageId: cleanPkg,
      files: filteredFiles,
      selectedPresets: selectedPresetIds,
      truncated: parsed.truncated
    };
  }

  /** Parse `ls -laR` output into file entries. */
  public static parseLsOutput(raw: string, rootPath?: string, maxEntries = MAX_LISTED_ENTRIES): StorageFileEntry[] {
    return StorageInspectorService.parseLsOutputDetailed(raw, rootPath, maxEntries).files;
  }

  /**
   * Parse `ls -laR` output, bounded: the walk stops at `maxEntries` instead of
   * looping over whatever the device printed.
   */
  public static parseLsOutputDetailed(
    raw: string,
    rootPath?: string,
    maxEntries = MAX_LISTED_ENTRIES
  ): { files: StorageFileEntry[]; truncated: boolean } {
    const lines = raw.split(/\r?\n/);
    const results: StorageFileEntry[] = [];
    let currentDir = '';
    let truncated = false;

    for (const line of lines) {
      if (results.length >= maxEntries) {
        truncated = true;
        break;
      }
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('total ')) continue;

      if (trimmed.endsWith(':')) {
        currentDir = trimmed.slice(0, -1).replace(/^\.\/?/, '');
        if (rootPath) {
          const normalizedRoot = rootPath.replace(/\/+$/, '');
          if (currentDir === normalizedRoot) currentDir = '';
          else if (currentDir.startsWith(`${normalizedRoot}/`)) currentDir = currentDir.slice(normalizedRoot.length + 1);
        }
        continue;
      }

      const tokens = trimmed.split(/\s+/);
      if (tokens.length >= 7 && /^[dlrwx-]{10}/.test(tokens[0])) {
        const isDirectory = tokens[0].startsWith('d');
        let sizeIndex = 4;
        let nameIndex = 7;
        if (tokens.length === 7 || isNaN(Number(tokens[4]))) {
          sizeIndex = 3;
          nameIndex = 6;
        }

        const sizeBytes = parseInt(tokens[sizeIndex], 10) || 0;
        const filename = tokens.slice(nameIndex).join(' ');

        if (isDirectory || !filename || filename === '.' || filename === '..') {
          continue;
        }

        const relativePath = currentDir ? `${currentDir}/${filename}` : filename;
        const category = StorageInspectorService.detectCategory(relativePath);

        results.push({
          name: filename,
          relativePath,
          category,
          sizeBytes
        });
      }
    }

    return { files: results, truncated };
  }

  public static detectCategory(relativePath: string): 'shared_prefs' | 'sqlite' | 'hive_isar' | 'other' {
    const lower = relativePath.toLowerCase();
    if (lower.includes('shared_prefs') && lower.endsWith('.xml')) {
      return 'shared_prefs';
    }
    if (lower.includes('databases') || lower.endsWith('.db') || lower.endsWith('.sqlite')) {
      return 'sqlite';
    }
    if (lower.endsWith('.hive') || lower.endsWith('.isar') || lower.includes('objectbox')) {
      return 'hive_isar';
    }
    return 'other';
  }

  private prefsPath(packageId: string, fileName: string): string {
    return `/data/data/${packageId}/shared_prefs/${fileName}`;
  }

  private async readFile(serial: string, packageId: string, filePath: string, timeout = 10000): Promise<string> {
    const res = await this.runAs(serial, packageId, `cat ${StorageInspectorService.quote(filePath)}`, timeout);
    StorageInspectorService.assertRunAsSucceeded(res, `Reading ${filePath}`);
    return res.stdout || '';
  }

  public async readSharedPreferences(
    serial: string,
    packageId: string,
    fileName: string
  ): Promise<SharedPrefItem[]> {
    const cleanPkg = StorageInspectorService.validatePackageId(packageId);
    const cleanFile = StorageInspectorService.validatePrefsFileName(fileName);
    const xml = await this.readFile(serial, cleanPkg, this.prefsPath(cleanPkg, cleanFile));
    return StorageInspectorService.parseSharedPrefsXml(xml);
  }

  public static parseSharedPrefsXml(xml: string): SharedPrefItem[] {
    return parseSharedPrefsXml(xml);
  }

  public static buildSharedPrefsXml(items: SharedPrefItem[]): string {
    return buildSharedPrefsXml(items);
  }

  /**
   * Copy the file on the device before touching it. The copy is the only undo a
   * user has for an edit made from the inspector, so a failure to make one
   * stops the edit instead of proceeding without it.
   */
  private async backupPrefsFile(serial: string, packageId: string, fileName: string): Promise<string> {
    const source = this.prefsPath(packageId, fileName);
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19);
    const backup = `${source}.airflutter-backup-${stamp}`;
    const res = await this.runAs(
      serial,
      packageId,
      `cp ${StorageInspectorService.quote(source)} ${StorageInspectorService.quote(backup)}`,
      10000
    );
    StorageInspectorService.assertRunAsSucceeded(res, `Backing up ${fileName}`);
    if ((res.stderr || '').trim()) {
      throw new Error(`Backing up ${fileName} failed: ${(res.stderr || '').trim()}`);
    }
    return backup;
  }

  /**
   * Write through a temporary file and verify it before replacing the original,
   * so a transport that swallows stdin can never truncate a real prefs file.
   */
  private async writePrefsFile(serial: string, packageId: string, fileName: string, xml: string): Promise<void> {
    const target = this.prefsPath(packageId, fileName);
    const temp = `${target}.airflutter-new`;
    // A quoted heredoc: the delimiter is random and the body is written
    // literally, so nothing in the document is expanded or interpreted.
    const delimiter = `AIRFLUTTER_EOF_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const command = `cat <<'${delimiter}' > ${StorageInspectorService.quote(temp)}\n${xml}\n${delimiter}`;
    const write = await this.runAs(serial, packageId, command, 15000);
    StorageInspectorService.assertRunAsSucceeded(write, `Writing ${fileName}`);
    if ((write.stderr || '').trim()) {
      throw new Error(`Writing ${fileName} failed: ${(write.stderr || '').trim()}`);
    }

    const written = await this.readFile(serial, packageId, temp, 10000);
    if (written !== xml) {
      throw new Error(
        `Writing ${fileName} did not land intact (${written.length} of ${xml.length} bytes); the original file was left untouched.`
      );
    }

    const move = await this.runAs(
      serial,
      packageId,
      `mv ${StorageInspectorService.quote(temp)} ${StorageInspectorService.quote(target)}`,
      10000
    );
    StorageInspectorService.assertRunAsSucceeded(move, `Replacing ${fileName}`);
    if ((move.stderr || '').trim()) {
      throw new Error(`Replacing ${fileName} failed: ${(move.stderr || '').trim()}`);
    }
  }

  /**
   * Read, edit one element, write back. Every key the parser did not model,
   * including `<set>` keys, is carried through byte for byte.
   */
  private async editPrefsFile(
    serial: string,
    packageId: string,
    fileName: string,
    edit: { key: string; value?: string; type?: SharedPrefType; delete?: boolean }
  ): Promise<{ backupPath: string }> {
    const cleanPkg = StorageInspectorService.validatePackageId(packageId);
    const cleanFile = StorageInspectorService.validatePrefsFileName(fileName);
    const xml = await this.readFile(serial, cleanPkg, this.prefsPath(cleanPkg, cleanFile));
    if (!xml.trim()) {
      throw new SharedPrefsParseError(
        `${cleanFile} is empty or unreadable, so nothing was written.`
      );
    }

    const next = applyPrefEdit(xml, edit);
    const backupPath = await this.backupPrefsFile(serial, cleanPkg, cleanFile);
    await this.writePrefsFile(serial, cleanPkg, cleanFile, next);
    return { backupPath };
  }

  public async setSharedPreference(
    serial: string,
    packageId: string,
    fileName: string,
    key: string,
    value: string,
    type: SharedPrefType
  ): Promise<{ backupPath: string }> {
    return this.editPrefsFile(serial, packageId, fileName, { key, value, type });
  }

  public async deleteSharedPreference(
    serial: string,
    packageId: string,
    fileName: string,
    key: string
  ): Promise<{ backupPath: string }> {
    return this.editPrefsFile(serial, packageId, fileName, { key, delete: true });
  }

  public async listSqliteTables(serial: string, packageId: string, dbName: string): Promise<string[]> {
    const cleanPkg = StorageInspectorService.validatePackageId(packageId);
    const cleanDb = StorageInspectorService.validateDatabaseFileName(dbName);
    const dbPath = `/data/data/${cleanPkg}/databases/${cleanDb}`;

    const res = await this.runAs(serial, cleanPkg, `sqlite3 ${StorageInspectorService.quote(dbPath)} ".tables"`, 10000);
    StorageInspectorService.assertRunAsSucceeded(res, `Listing tables in ${cleanDb}`);
    const tables = (res.stdout || '').split(/\s+/).map(t => t.trim()).filter(Boolean);
    return tables.filter(t => !t.startsWith('android_metadata') && !t.startsWith('sqlite_sequence'));
  }

  public async querySqliteTable(
    serial: string,
    packageId: string,
    dbName: string,
    query: string
  ): Promise<SqliteQueryResult> {
    const cleanPkg = StorageInspectorService.validatePackageId(packageId);
    const cleanDb = StorageInspectorService.validateDatabaseFileName(dbName);
    const dbPath = `/data/data/${cleanPkg}/databases/${cleanDb}`;
    const sanitizedQuery = String(query ?? '').trim().replace(/;+$/, '');
    if (!sanitizedQuery) {
      throw new Error('A SQL query is required.');
    }
    if (sanitizedQuery.includes(';')) {
      throw new Error('Only one statement can be run from the inspector.');
    }

    // Single-quoted for the device shell, so nothing in the query can be
    // interpreted by it, and a second statement is refused above.
    const quotedQuery = `'${sanitizedQuery.replace(/'/g, `'\\''`)};'`;
    const res = await this.runAs(
      serial,
      cleanPkg,
      `sqlite3 -header -line ${StorageInspectorService.quote(dbPath)} ${quotedQuery}`,
      15000
    );
    StorageInspectorService.assertRunAsSucceeded(res, `Querying ${cleanDb}`);
    return StorageInspectorService.parseSqliteLineOutput(res.stdout);
  }

  public static parseSqliteLineOutput(raw: string): SqliteQueryResult {
    const rows: Record<string, string>[] = [];
    const columnsSet = new Set<string>();

    const blocks = raw.split(/\n\s*\n/);
    for (const block of blocks) {
      const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) continue;

      const row: Record<string, string> = {};
      for (const line of lines) {
        const eqIdx = line.indexOf('=');
        if (eqIdx > 0) {
          const col = line.slice(0, eqIdx).trim();
          const val = line.slice(eqIdx + 1).trim();
          columnsSet.add(col);
          row[col] = val;
        }
      }
      if (Object.keys(row).length > 0) {
        rows.push(row);
      }
    }

    return {
      columns: Array.from(columnsSet),
      rows,
      totalCount: rows.length,
      rawOutput: raw
    };
  }
}

export { SharedPrefsParseError, applyPrefEdit, buildSharedPrefsXml, parseSharedPrefsXml };
