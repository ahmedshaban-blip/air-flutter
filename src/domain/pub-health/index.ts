import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import {
  FlutterInvocation,
  FlutterSearchOptions,
  buildFlutterInvocation,
  flutterNotFoundMessage,
  resolveFlutter
} from './flutterExecutable';
import {
  applyTextEdits,
  assertValidPackageName,
  findDependencyEntry,
  assertValidVersion,
  parseLockVersions,
  planConstraintUpdates,
  withDependencyOverride
} from './pubspecEditor';

export * from './pubspecEditor';

export interface PubPackageVersion {
  version: string;
}

export interface RawPubPackage {
  package: string;
  kind?: 'direct' | 'dev' | 'transitive';
  current?: PubPackageVersion;
  upgradable?: PubPackageVersion;
  resolvable?: PubPackageVersion;
  latest?: PubPackageVersion;
}

export interface PubHealthItem {
  name: string;
  kind: 'direct' | 'dev' | 'transitive';
  currentVersion: string;
  upgradableVersion: string;
  resolvableVersion: string;
  latestVersion: string;
  status: 'up_to_date' | 'upgradable' | 'major_update';
  parentPackages?: string[];
}

export interface PubHealthSummary {
  total: number;
  upToDateCount: number;
  upgradableCount: number;
  majorUpdateCount: number;
  packages: PubHealthItem[];
  checkedAt: string;
}

export interface PubspecDiagnostics {
  isPubspecError: boolean;
  filePath?: string;
  line?: number;
  column?: number;
  title: string;
  detail: string;
  suggestion: string;
  codeSnippet?: string;
}

export class PubspecSyntaxError extends Error {
  constructor(
    message: string,
    public readonly diagnostics: PubspecDiagnostics
  ) {
    super(message);
    this.name = 'PubspecSyntaxError';
  }
}

export interface PubProcessResult {
  stdout: string;
  stderr: string;
  errorMessage?: string;
  /** The process exit code. 0 means success; anything else means pub failed. */
  exitCode?: number | null;
}

export type PubProcessRunner = (
  executable: string,
  args: string[],
  cwd: string,
  timeout?: number
) => Promise<PubProcessResult>;

export interface PubUpdateRequest {
  name: string;
  version: string;
  isDev?: boolean;
}

export interface PubUpdateResult {
  success: boolean;
  output: string;
  /** Packages whose constraint was rewritten and whose lock entry moved. */
  updated: Array<{ name: string; from: string; to: string; lockedFrom: string; lockedTo: string }>;
  /** Packages whose constraint was rewritten but whose resolved version did not move. */
  unchanged: Array<{ name: string; reason: string }>;
  /** Packages that were not touched, and why. */
  refused: Array<{ name: string; reason: string }>;
}

export interface TransitiveUpgradeOptions {
  /** The version to pin through dependency_overrides. Required to act at all. */
  targetVersion?: string;
  /** The user must have confirmed the override explicitly; nothing happens without it. */
  confirmOverride?: boolean;
}

export interface TransitiveUpgradeResult {
  success: boolean;
  refused: boolean;
  output: string;
  lockedFrom?: string;
  lockedTo?: string;
}

export class PubHealthService {
  constructor(private readonly runProcess: PubProcessRunner = PubHealthService.executeProcess) {}

  /**
   * Runs pub. Arguments are passed as a vector, so nothing a webview sends can
   * become a second command, and only the Windows `.bat` shim goes through
   * cmd.exe, because Windows cannot launch a shim any other way.
   *
   * `search` carries the places a Flutter SDK may live - `airFlutter.flutterPath`,
   * `dart.flutterSdkPath`, the usual install roots, PATH and the shell's own
   * answer - because a bare `flutter` never resolves on Windows and the
   * extension host's PATH is not always the user's.
   */
  public static async executeProcess(
    executable: string,
    args: string[],
    cwd: string,
    timeout = 35000,
    search?: FlutterSearchOptions
  ): Promise<PubProcessResult> {
    const resolved = PubHealthService.flutterInvocation(executable, args, search);
    if (!resolved.invocation) {
      return { stdout: '', stderr: '', errorMessage: resolved.errorMessage, exitCode: 1 };
    }
    const invocation = resolved.invocation;
    return new Promise(resolve => {
      execFile(
        invocation.command,
        invocation.args,
        {
          cwd,
          timeout,
          windowsHide: true,
          maxBuffer: 10 * 1024 * 1024,
          windowsVerbatimArguments: invocation.windowsVerbatimArguments
        },
        (error, stdout, stderr) => {
          const exitCode = error
            ? typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === 'number'
              ? ((error as unknown as { code: number }).code)
              : 1
            : 0;
          resolve({
            stdout: stdout || '',
            stderr: stderr || '',
            errorMessage: error ? error.message : undefined,
            exitCode
          });
        }
      );
    });
  }

  /**
   * What to launch for a given executable name, or the message to show when no
   * Flutter SDK exists anywhere. Any other executable is passed through as it
   * is, so a caller that already resolved a path keeps full control.
   */
  private static flutterInvocation(
    executable: string,
    args: string[],
    search?: FlutterSearchOptions
  ): { invocation?: FlutterInvocation; errorMessage?: string } {
    if (executable !== 'flutter') {
      return { invocation: { command: executable, args: [...args], windowsVerbatimArguments: false } };
    }
    const resolution = resolveFlutter(search);
    if (!resolution.executable) {
      return { errorMessage: flutterNotFoundMessage(resolution) };
    }
    return { invocation: buildFlutterInvocation(resolution.executable, args) };
  }

  /**
   * pub writes failures to stdout as often as to stderr, so the exit code is
   * the only reliable signal. Output alone is never treated as success.
   */
  public static isFailure(res: PubProcessResult): boolean {
    if (res.errorMessage) return true;
    if (typeof res.exitCode === 'number') return res.exitCode !== 0;
    if (res.exitCode === null) return true;
    return false;
  }

  /** pub's own words about a failure, with the shell-level noise dropped. */
  public static describeFailure(res: PubProcessResult): string {
    const fromStreams = [res.stderr, res.stdout]
      .map(stream => (stream || '').trim())
      .filter(Boolean)
      .join('\n')
      .trim();
    if (fromStreams) return fromStreams;
    if (res.errorMessage) return res.errorMessage;
    return `pub exited with code ${String(res.exitCode)} and said nothing.`;
  }

  public async checkHealth(projectPath: string): Promise<PubHealthSummary> {
    if (!projectPath || !fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
      const folderName = projectPath ? path.basename(projectPath) : 'workspace';
      throw new Error(`The folder "${folderName}" is not a Flutter project (missing pubspec.yaml). Please select or open a Flutter project.`);
    }

    const res = await this.runProcess('flutter', ['pub', 'outdated', '--json'], projectPath, 45000);
    if (PubHealthService.isFailure(res)) {
      const fullError = PubHealthService.describeFailure(res);
      const diagnostics = PubHealthService.parsePubspecError(fullError, projectPath);
      if (diagnostics) {
        throw new PubspecSyntaxError(
          `Syntax error in pubspec.yaml: ${diagnostics.detail}`,
          diagnostics
        );
      }
      if (res.errorMessage && res.errorMessage.startsWith('Flutter SDK not found')) {
        throw new Error(res.errorMessage);
      }
      throw new Error(`flutter pub outdated failed: ${fullError}`);
    }

    let parentMap: Map<string, string[]> | undefined;
    try {
      const depsRes = await this.runProcess('flutter', ['pub', 'deps', '--json'], projectPath, 25000);
      if (!PubHealthService.isFailure(depsRes) && depsRes.stdout) {
        parentMap = PubHealthService.parsePubDepsJson(depsRes.stdout);
      }
    } catch {
      // Non-fatal if deps graph resolution fails
    }

    return PubHealthService.parsePubOutdatedJson(res.stdout, parentMap);
  }

  /**
   * Raises the version constraint of the named packages in place.
   *
   * Nothing is added, no path/git/sdk dependency is rewritten into a hosted
   * one, and success is only reported for a package whose pubspec.lock entry
   * actually moved.
   */
  public async updatePackages(
    projectPath: string,
    packagesToUpdate: PubUpdateRequest[]
  ): Promise<PubUpdateResult> {
    if (!projectPath || !fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
      throw new Error('Invalid project path: missing pubspec.yaml');
    }
    if (!packagesToUpdate || packagesToUpdate.length === 0) {
      return { success: false, output: 'No packages selected for update.', updated: [], unchanged: [], refused: [] };
    }

    const pubspecPath = path.join(projectPath, 'pubspec.yaml');
    const lockPath = path.join(projectPath, 'pubspec.lock');
    const original = fs.readFileSync(pubspecPath, 'utf8');
    const lockBefore = fs.existsSync(lockPath)
      ? parseLockVersions(fs.readFileSync(lockPath, 'utf8'))
      : new Map<string, string>();

    const direct = packagesToUpdate.filter(p => !p.isDev);
    const dev = packagesToUpdate.filter(p => p.isDev);
    const refused: Array<{ name: string; reason: string }> = [];
    const updated: PubUpdateResult['updated'] = [];
    const unchanged: Array<{ name: string; reason: string }> = [];
    const outputs: string[] = [];

    const directPlan = planConstraintUpdates(original, direct);
    const devPlan = planConstraintUpdates(original, dev);
    refused.push(...directPlan.refused, ...devPlan.refused);

    const planned = [...directPlan.updated, ...devPlan.updated];
    if (planned.length === 0) {
      return {
        success: false,
        output: refused.map(entry => `${entry.name}: ${entry.reason}`).join('\n'),
        updated: [],
        unchanged: [],
        refused
      };
    }

    let current = original;
    try {
      if (directPlan.edits.length > 0) {
        current = applyTextEdits(original, directPlan.edits);
        fs.writeFileSync(pubspecPath, current, 'utf8');
        outputs.push(await this.resolve(projectPath));
      }
      if (devPlan.edits.length > 0) {
        current = applyTextEdits(current, devPlan.edits);
        fs.writeFileSync(pubspecPath, current, 'utf8');
        outputs.push(await this.resolve(projectPath));
      }
    } catch (error) {
      fs.writeFileSync(pubspecPath, original, 'utf8');
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${reason}\n\npubspec.yaml was restored to its previous contents; no dependency was changed.`
      );
    }

    const lockAfter = fs.existsSync(lockPath)
      ? parseLockVersions(fs.readFileSync(lockPath, 'utf8'))
      : new Map<string, string>();

    // Verify against the file on disk, not against what we meant to write.
    const finalPubspec = fs.readFileSync(pubspecPath, 'utf8');

    for (const change of planned) {
      const lockedFrom = lockBefore.get(change.name) || 'not locked';
      const lockedTo = lockAfter.get(change.name) || 'not locked';

      if (change.to === change.from) {
        unchanged.push({
          name: change.name,
          reason: `pubspec.yaml already reads ${change.name}: ${change.to}, so there was nothing to raise.`
        });
        continue;
      }

      const entry = findDependencyEntry(finalPubspec, change.name);
      const written = entry ? `^${entry.constraint.replace(/^\^/, '')}` : undefined;
      if (written !== change.to) {
        unchanged.push({
          name: change.name,
          reason: `pubspec.yaml does not hold ${change.to} after the write (it reads ${entry ? entry.constraint : 'nothing'}).`
        });
        continue;
      }

      if (lockBefore.size > 0 && lockAfter.size > 0 && lockedFrom === lockedTo) {
        unchanged.push({
          name: change.name,
          reason: `the constraint is now ${change.to}, but pubspec.lock still resolves ${change.name} to ${lockedTo}.`
        });
        continue;
      }
      updated.push({ ...change, lockedFrom, lockedTo });
    }

    return {
      success: updated.length > 0,
      output: outputs.join('\n').trim(),
      updated,
      unchanged,
      refused
    };
  }

  /**
   * Moves a transitive dependency.
   *
   * `flutter pub upgrade <name>` is run first: when pub cannot do it, pub's own
   * message is the answer. When it runs but pubspec.lock does not move, the
   * upgrade is refused with the reason (a transitive package has no constraint
   * here, so the two routes are raising the parent's constraint or pinning a
   * dependency_override). The override is only written when the caller
   * confirmed it explicitly, and it is only reported once pubspec.lock moved.
   */
  public async upgradeTransitivePackage(
    projectPath: string,
    packageName: string,
    options: TransitiveUpgradeOptions = {}
  ): Promise<TransitiveUpgradeResult> {
    if (!projectPath || !fs.existsSync(path.join(projectPath, 'pubspec.yaml'))) {
      throw new Error('Invalid project path: missing pubspec.yaml');
    }
    const name = assertValidPackageName(packageName);

    const pubspecPath = path.join(projectPath, 'pubspec.yaml');
    const lockPath = path.join(projectPath, 'pubspec.lock');
    const lockBefore = fs.existsSync(lockPath)
      ? parseLockVersions(fs.readFileSync(lockPath, 'utf8'))
      : new Map<string, string>();
    const lockedFrom = lockBefore.get(name) || 'not locked';

    if (!options.confirmOverride || !options.targetVersion) {
      const res = await this.runProcess('flutter', ['pub', 'upgrade', name], projectPath, 60000);
      if (PubHealthService.isFailure(res)) {
        throw new Error(`Failed to upgrade ${name}: ${PubHealthService.describeFailure(res)}`);
      }

      const lockAfter = fs.existsSync(lockPath)
        ? parseLockVersions(fs.readFileSync(lockPath, 'utf8'))
        : new Map<string, string>();
      const lockedTo = lockAfter.get(name) || 'not locked';

      if (lockBefore.size > 0 && lockedTo === lockedFrom) {
        return {
          success: false,
          refused: true,
          output:
            `"${name}" is a transitive dependency: pubspec.lock still resolves it to ${lockedTo} after "flutter pub upgrade ${name}". ` +
            `A transitive package has no constraint of its own, so pub cannot move it. Either raise the constraint of the parent package that depends on it, ` +
            `or pin "${name}" with a dependency_overrides entry (the Pin Override action), which needs your confirmation.`,
          lockedFrom,
          lockedTo
        };
      }

      return {
        success: true,
        refused: false,
        output: `flutter pub upgrade ${name}: ${lockedFrom} → ${lockedTo}`,
        lockedFrom,
        lockedTo
      };
    }

    const version = assertValidVersion(options.targetVersion, name);
    const original = fs.readFileSync(pubspecPath, 'utf8');

    let next: string;
    try {
      next = withDependencyOverride(original, name, version);
    } catch (error) {
      return {
        success: false,
        refused: true,
        output: error instanceof Error ? error.message : String(error),
        lockedFrom
      };
    }

    fs.writeFileSync(pubspecPath, next, 'utf8');
    try {
      const resolved = await this.resolve(projectPath);
      const lockAfter = fs.existsSync(lockPath)
        ? parseLockVersions(fs.readFileSync(lockPath, 'utf8'))
        : new Map<string, string>();
      const lockedTo = lockAfter.get(name) || 'not locked';

      if (lockBefore.size > 0 && lockedTo === lockedFrom) {
        fs.writeFileSync(pubspecPath, original, 'utf8');
        return {
          success: false,
          refused: true,
          output:
            `The dependency_override was written, but pubspec.lock still resolves ${name} to ${lockedTo}, so nothing changed. ` +
            `pubspec.yaml was restored.\n\n${resolved}`,
          lockedFrom,
          lockedTo
        };
      }

      return {
        success: true,
        refused: false,
        output: `Pinned ${name} to ^${version} through dependency_overrides (${lockedFrom} → ${lockedTo}).\n\n${resolved}`,
        lockedFrom,
        lockedTo
      };
    } catch (error) {
      fs.writeFileSync(pubspecPath, original, 'utf8');
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`${reason}\n\npubspec.yaml was restored; the dependency_override was removed.`);
    }
  }

  private async resolve(projectPath: string): Promise<string> {
    const res = await this.runProcess('flutter', ['pub', 'get'], projectPath, 90000);
    if (PubHealthService.isFailure(res)) {
      throw new Error(`flutter pub get failed: ${PubHealthService.describeFailure(res)}`);
    }
    return (res.stdout || res.stderr || '').trim();
  }

  public static extractPubspecSnippet(filePath?: string, errorLine?: number): string | undefined {
    if (!filePath || !errorLine || !fs.existsSync(filePath)) return undefined;
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const start = Math.max(0, errorLine - 4);
      const end = Math.min(lines.length, errorLine + 3);
      return lines.slice(start, end).map((l, idx) => {
        const lineNum = start + idx + 1;
        const marker = lineNum === errorLine ? ' > ' : '   ';
        return `${marker}${String(lineNum).padStart(4, ' ')} | ${l}`;
      }).join('\n');
    } catch {
      return undefined;
    }
  }

  public static parsePubspecError(rawError: string, projectPath?: string): PubspecDiagnostics | null {
    if (!rawError) return null;

    const lineColMatch =
      rawError.match(/Error on line (\d+), column (\d+) of pubspec\.yaml:\s*([^\n\r]+)/i) ||
      rawError.match(/pubspec\.yaml:(\d+):(\d+):\s*([^\n\r]+)/i);

    const fullPubspecPath = projectPath ? path.join(projectPath, 'pubspec.yaml') : undefined;

    if (lineColMatch) {
      const line = parseInt(lineColMatch[1], 10);
      const column = parseInt(lineColMatch[2], 10);
      const rawReason = (lineColMatch[3] || '').trim();

      let title = `Syntax Error in pubspec.yaml (Line ${line})`;
      let detail = rawReason;
      let suggestion = 'Check your pubspec.yaml indentation and structure.';

      if (/dependency may only have one source/i.test(rawReason)) {
        title = `Invalid Dependency Structure (Line ${line})`;
        detail = 'A dependency may only have one source. You have misplaced sections or keys nested under a package name.';
        suggestion = 'In Flutter, "assets:" must NOT be inside "dependencies:". It belongs under the root "flutter:" section. Also ensure packages like "flutter_localizations:" are aligned directly under "dependencies:" (2 spaces indentation).';
      } else if (/mapping values are not allowed/i.test(rawReason) || /expected <block end>/i.test(rawReason)) {
        title = `Indentation / Mapping Error (Line ${line})`;
        detail = 'Invalid YAML spacing, tab characters, or misplaced colons.';
        suggestion = 'YAML strictly requires spaces (never tabs). Ensure each nested level is indented with exactly 2 spaces.';
      }

      return {
        isPubspecError: true,
        filePath: fullPubspecPath,
        line,
        column,
        title,
        detail,
        suggestion,
        codeSnippet: PubHealthService.extractPubspecSnippet(fullPubspecPath, line)
      };
    }

    if (/pubspec\.yaml/i.test(rawError)) {
      return {
        isPubspecError: true,
        filePath: fullPubspecPath,
        title: 'Invalid pubspec.yaml',
        detail: rawError.replace(/Command failed:[^\n]+/, '').trim(),
        suggestion: 'Verify that pubspec.yaml is formatted properly according to Flutter YAML specifications.'
      };
    }

    return null;
  }

  public static parsePubDepsJson(raw: string): Map<string, string[]> {
    const parentMap = new Map<string, string[]>();
    if (!raw) return parentMap;

    const parsed = PubHealthService.extractJson(raw) as {
      packages?: Array<{ name: string; kind?: string; dependencies?: string[] }>;
    };

    const packages = Array.isArray(parsed.packages) ? parsed.packages : [];
    for (const pkg of packages) {
      if (!pkg.name || pkg.kind === 'root') continue;
      const deps = Array.isArray(pkg.dependencies) ? pkg.dependencies : [];
      for (const dep of deps) {
        if (!parentMap.has(dep)) {
          parentMap.set(dep, []);
        }
        const parents = parentMap.get(dep)!;
        if (!parents.includes(pkg.name)) {
          // Put direct/dev parents first
          if (pkg.kind === 'direct' || pkg.kind === 'dev') {
            parents.unshift(pkg.name);
          } else {
            parents.push(pkg.name);
          }
        }
      }
    }
    return parentMap;
  }

  /**
   * Reads `pub outdated --json`.
   *
   * Throws when there is no JSON to read: an empty summary would otherwise
   * present an unreadable result as "0 packages, everything up to date".
   */
  public static parsePubOutdatedJson(
    raw: string,
    parentMap?: Map<string, string[]> | Record<string, string[]>
  ): PubHealthSummary {
    const parsed = PubHealthService.extractJson(raw) as { packages?: RawPubPackage[] };

    const rawPackages = Array.isArray(parsed.packages) ? parsed.packages : [];
    const packages: PubHealthItem[] = [];

    let upToDateCount = 0;
    let upgradableCount = 0;
    let majorUpdateCount = 0;

    for (const pkg of rawPackages) {
      const current = pkg.current?.version || 'none';
      const upgradable = pkg.upgradable?.version || current;
      const resolvable = pkg.resolvable?.version || upgradable;
      const latest = pkg.latest?.version || upgradable;

      let status: PubHealthItem['status'] = 'up_to_date';
      if (current !== 'none' && current !== latest) {
        if (current !== upgradable) {
          status = 'upgradable';
          upgradableCount++;
        } else {
          status = 'major_update';
          majorUpdateCount++;
        }
      } else {
        upToDateCount++;
      }

      let parentPackages: string[] | undefined;
      if (pkg.kind === 'transitive' && parentMap) {
        if (parentMap instanceof Map) {
          parentPackages = parentMap.get(pkg.package);
        } else {
          parentPackages = parentMap[pkg.package];
        }
      }

      packages.push({
        name: pkg.package,
        kind: pkg.kind || 'direct',
        currentVersion: current,
        upgradableVersion: upgradable,
        resolvableVersion: resolvable,
        latestVersion: latest,
        status,
        parentPackages
      });
    }

    return {
      total: packages.length,
      upToDateCount,
      upgradableCount,
      majorUpdateCount,
      packages,
      checkedAt: new Date().toISOString()
    };
  }

  private static extractJson(raw: string): Record<string, unknown> {
    const text = (raw || '').trim();
    if (!text) {
      throw new Error('flutter pub produced no output, so the dependency report could not be read.');
    }
    try {
      return JSON.parse(text);
    } catch {
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start !== -1 && end > start) {
        try {
          return JSON.parse(text.slice(start, end + 1));
        } catch {
          // fall through to the error below
        }
      }
      throw new Error(`flutter pub did not return JSON: ${text.slice(0, 400)}`);
    }
  }
}
