import * as fs from 'fs';
import * as path from 'path';
import { spawn, ChildProcess } from 'child_process';

export interface BuildRunnerOptions {
  watch?: boolean;
  deleteConflictingOutputs?: boolean;
  buildFilter?: string;
  cwd: string;
}

export interface BuildRunnerStatus {
  isRunning: boolean;
  isWatching: boolean;
  pid?: number;
  /** Exit code of the last process that finished. Null while one runs and before the first run. */
  lastExitCode?: number | null;
  /** True when the last process finished with a non-zero code, so the panel can say the build failed. */
  lastRunFailed?: boolean;
}

export type LogListener = (chunk: string, isError: boolean) => void;
export type StatusListener = (status: BuildRunnerStatus) => void;

/**
 * Characters a build filter may contain when it is placed in a shell command
 * line (the "VS Code Terminal" button). Glob syntax a build_runner filter
 * actually uses is here; anything a shell would act on is not.
 */
const SHELL_SAFE_FILTER = /^[A-Za-z0-9._\-/*:{}[\],@+]+$/;

/** Characters cmd.exe treats specially, so an argument carrying one is refused rather than quoted. */
const WINDOWS_UNSAFE_ARGUMENT = /[&|<>^%"\r\n]/;

export interface DartInvocation {
  file: string;
  args: string[];
  /** Always false: the process is started directly, never through a shell. */
  shell: false;
}

/** The argv for one run. No string is built, so a filter stays exactly one argument. */
export function buildRunnerArgs(options: {
  watch?: boolean;
  deleteConflictingOutputs?: boolean;
  buildFilter?: string;
}): string[] {
  const command = options.watch ? 'watch' : 'build';
  const args = ['run', 'build_runner', command];

  if (options.deleteConflictingOutputs !== false) {
    args.push('--delete-conflicting-outputs');
  }

  if (options.buildFilter && options.buildFilter.trim().length > 0) {
    args.push(`--build-filter=${options.buildFilter.trim()}`);
  }

  return args;
}

/**
 * Refuses a build filter that cannot be handed to a shell safely.
 *
 * The spawned process takes the filter as an argv entry, where no character is
 * special. The VS Code Terminal path builds a command line instead, so there the
 * filter is limited to the characters a glob is made of.
 */
export function assertShellSafeBuildFilter(filter: string): string {
  const trimmed = (filter || '').trim();
  if (!trimmed) return '';
  if (!SHELL_SAFE_FILTER.test(trimmed)) {
    throw new Error(
      'The build filter may only contain letters, numbers, dots, dashes, underscores, slashes and the glob characters * ? : { } [ ] , @ +'
    );
  }
  return trimmed;
}

function quoteWindowsArgument(argument: string): string {
  if (WINDOWS_UNSAFE_ARGUMENT.test(argument)) {
    throw new Error(
      'The build filter contains a character Windows would treat as a command separator. Use letters, numbers, dots, slashes and glob characters only.'
    );
  }
  return `"${argument}"`;
}

/**
 * How to start `dart` on this machine.
 *
 * On Windows `dart` is a `.bat` shim, which cannot be spawned directly without a
 * shell. The real `dart.exe` that ships beside it is preferred; when only the
 * shim is on PATH, cmd.exe is asked to `call` it with every argument quoted, and
 * arguments carrying a cmd metacharacter are refused instead of escaped.
 */
export function resolveDartInvocation(
  args: string[],
  options: {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
    fileExists?: (candidate: string) => boolean;
  } = {}
): DartInvocation {
  const platform = options.platform ?? process.platform;
  if (platform !== 'win32') {
    return { file: 'dart', args, shell: false };
  }

  const env = options.env ?? process.env;
  const fileExists = options.fileExists ?? fs.existsSync;
  const pathEntries = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  const candidates: string[] = [];
  for (const directory of pathEntries) {
    for (const name of ['dart.exe', 'dart.bat', 'dart.cmd']) {
      const candidate = path.join(directory, name);
      if (fileExists(candidate)) candidates.push(candidate);
    }
  }

  const executable = candidates.find(candidate => /\.exe$/i.test(candidate));
  if (executable) {
    return { file: executable, args, shell: false };
  }

  const shim = candidates.find(candidate => /\.(bat|cmd)$/i.test(candidate));
  if (shim) {
    const commandLine = [`call "${shim}"`, ...args.map(quoteWindowsArgument)].join(' ');
    return { file: env.ComSpec || env.COMSPEC || 'cmd.exe', args: ['/d', '/s', '/c', commandLine], shell: false };
  }

  // Nothing found on PATH: name the executable so Windows cannot pick the .bat.
  return { file: 'dart.exe', args, shell: false };
}

export class BuildRunnerService {
  private activeProcess: ChildProcess | null = null;
  private isWatching = false;
  private lastExitCode: number | null = null;
  private lastRunFailed = false;
  private logListeners: LogListener[] = [];
  private statusListeners: StatusListener[] = [];

  public getStatus(): BuildRunnerStatus {
    return {
      isRunning: this.activeProcess !== null,
      isWatching: this.isWatching,
      pid: this.activeProcess?.pid,
      lastExitCode: this.lastExitCode,
      lastRunFailed: this.lastRunFailed
    };
  }

  public isRunning(): boolean {
    return this.activeProcess !== null;
  }

  public onLog(listener: LogListener): () => void {
    this.logListeners.push(listener);
    return () => {
      this.logListeners = this.logListeners.filter(l => l !== listener);
    };
  }

  public onStatus(listener: StatusListener): () => void {
    this.statusListeners.push(listener);
    return () => {
      this.statusListeners = this.statusListeners.filter(l => l !== listener);
    };
  }

  private notifyLog(chunk: string, isError = false): void {
    for (const listener of this.logListeners) {
      try {
        listener(chunk, isError);
      } catch {}
    }
  }

  private notifyStatus(): void {
    const status = this.getStatus();
    for (const listener of this.statusListeners) {
      try {
        listener(status);
      } catch {}
    }
  }

  public async start(options: BuildRunnerOptions): Promise<void> {
    if (this.activeProcess) {
      throw new Error('A build_runner process is already active. Stop it first.');
    }
    if (!options.cwd || !fs.existsSync(options.cwd)) {
      throw new Error(`Project folder not found: ${options.cwd || '(none)'}`);
    }

    const args = buildRunnerArgs(options);
    const invocation = resolveDartInvocation(args);

    this.isWatching = !!options.watch;
    this.lastExitCode = null;
    this.lastRunFailed = false;
    this.notifyLog(`\n>>> dart ${args.join(' ')}\n[Working directory: ${options.cwd}]\n\n`);

    try {
      // No shell: the argv above reaches dart unchanged, so a filter containing
      // `;`, `&&` or `$()` is one argument and is never interpreted.
      this.activeProcess = spawn(invocation.file, invocation.args, {
        cwd: options.cwd,
        shell: invocation.shell,
        windowsHide: true,
        env: { ...process.env }
      });
    } catch (err: any) {
      this.isWatching = false;
      this.lastRunFailed = true;
      this.notifyLog(`Failed to spawn dart: ${err.message}\n`, true);
      this.notifyStatus();
      throw err;
    }

    this.notifyStatus();

    this.activeProcess.stdout?.on('data', data => {
      this.notifyLog(data.toString());
    });

    this.activeProcess.stderr?.on('data', data => {
      this.notifyLog(data.toString(), true);
    });

    this.activeProcess.on('close', (code, signal) => {
      const exitCode = typeof code === 'number' ? code : null;
      const failed = exitCode !== null && exitCode !== 0;
      this.lastExitCode = exitCode;
      this.lastRunFailed = failed;
      const summary = signal
        ? `build_runner stopped (${signal})`
        : `build_runner exited with code ${exitCode ?? 0}`;
      this.notifyLog(`\n[${summary}]\n`, failed);
      this.activeProcess = null;
      this.isWatching = false;
      this.notifyStatus();
    });

    this.activeProcess.on('error', err => {
      this.lastExitCode = null;
      this.lastRunFailed = true;
      this.notifyLog(`\n[Process error: ${err.message}]\n`, true);
      this.activeProcess = null;
      this.isWatching = false;
      this.notifyStatus();
    });
  }

  public stop(): boolean {
    if (!this.activeProcess) {
      return false;
    }

    try {
      if (process.platform === 'win32' && this.activeProcess.pid) {
        spawn('taskkill', ['/pid', this.activeProcess.pid.toString(), '/T', '/F']);
      } else {
        this.activeProcess.kill('SIGTERM');
      }
      this.notifyLog('\n[Process stop requested by user]\n');
      return true;
    } catch (err: any) {
      this.notifyLog(`\n[Failed to stop process: ${err.message}]\n`, true);
      return false;
    }
  }

  /**
   * Deletes `.dart_tool/build`.
   *
   * Refused while a build is running: deleting the folder under a live
   * build_runner turns into a confusing crash, and reporting success while the
   * process is still writing there would be a lie. A project folder that is not
   * there is an error, not an already-clean project.
   */
  public clearCache(projectRoot: string): { ok: boolean; message: string; deletedPath?: string } {
    if (this.activeProcess) {
      return {
        ok: false,
        message: 'Build Runner is running. Stop it before cleaning the cache.'
      };
    }

    const root = (projectRoot || '').trim();
    if (!root || !fs.existsSync(root)) {
      return {
        ok: false,
        message: `Project folder not found: ${root || '(none)'}. Nothing was deleted.`
      };
    }
    if (!fs.statSync(root).isDirectory()) {
      return {
        ok: false,
        message: `Not a project folder: ${root}. Nothing was deleted.`
      };
    }

    const buildCachePath = path.join(root, '.dart_tool', 'build');
    if (!fs.existsSync(buildCachePath)) {
      return { ok: true, message: 'No .dart_tool/build cache found. Already clean.' };
    }

    try {
      fs.rmSync(buildCachePath, { recursive: true, force: true });
      if (fs.existsSync(buildCachePath)) {
        return {
          ok: false,
          message: `Could not remove ${buildCachePath}; it still exists.`
        };
      }
      return {
        ok: true,
        message: 'Successfully removed .dart_tool/build cache.',
        deletedPath: buildCachePath
      };
    } catch (err: any) {
      return {
        ok: false,
        message: `Failed to remove cache: ${err.message}`
      };
    }
  }
}
