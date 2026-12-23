import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export * from './types';
import {
  AgentRole,
  AgentScaffoldOptions,
  AgentScaffoldResult,
  ToolAccessLevel,
  AgentFramework
} from './types';
import { getToolList } from './roles';
import { generateAgentMarkdown, generateTeamWorkflow } from './generators';

/** What to do with a generated file that already exists on disk. */
export type ExistingFileDecision = 'replace' | 'skip' | 'cancel';

/**
 * Hooks the panel passes in so the scaffold can ask before it touches a file
 * the user already has. Without a hook the scaffold still never loses work: it
 * backs the existing file up before replacing it.
 */
export interface AgentScaffoldHooks {
  onExistingFiles?: (info: {
    targetDir: string;
    existingFiles: string[];
  }) => Promise<ExistingFileDecision> | ExistingFileDecision;
}

const SURROUNDING_QUOTES = /^(['"])([\s\S]*)\1$/;

/**
 * Turn whatever the user typed or a dialog returned into a real path:
 * surrounding quotes are dropped and a leading `~` is expanded to the home
 * directory, so `"~/agents"` means the agents folder in home and not a folder
 * literally named `"~"`.
 */
export function normalizeTargetPath(raw: string): string {
  let value = String(raw ?? '').trim();
  const quoted = value.match(SURROUNDING_QUOTES);
  if (quoted) {
    value = quoted[2].trim();
  }
  if (value === '~') {
    value = os.homedir();
  } else if (value.startsWith('~/') || value.startsWith('~\\')) {
    value = path.join(os.homedir(), value.slice(2));
  }
  if (!value) {
    throw new Error('A target folder was requested but the path was empty.');
  }
  return path.resolve(value);
}

/** A folder that carries a project marker is treated as a project root. */
function isProjectRoot(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'pubspec.yaml')) ||
    fs.existsSync(path.join(dir, '.git'))
  );
}

/** True when `candidate` is the home directory or sits inside it. */
function isInsideHome(candidate: string): boolean {
  const home = path.resolve(os.homedir());
  const resolved = path.resolve(candidate);
  return resolved === home || resolved.startsWith(`${home}${path.sep}`);
}

/** A timestamped backup name that can never overwrite an earlier backup. */
function uniqueBackupPath(filePath: string): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 23);
  let candidate = `${filePath}.airflutter-backup-${stamp}`;
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = `${filePath}.airflutter-backup-${stamp}-${suffix++}`;
  }
  return candidate;
}

export class AgentScaffolder {
  /**
   * Resolves the target directory on disk based on chosen location type.
   *
   * Every user-supplied path goes through the same resolution, so a folder that
   * is a project root lands in `.agents/agents` whichever location type was
   * picked, and the same typed path never resolves to two different places.
   */
  public static resolveTargetDirectory(
    options: AgentScaffoldOptions,
    workspaceRoot?: string
  ): string {
    switch (options.targetLocationType) {
      case 'global':
        if (options.framework === 'antigravity') {
          return path.join(os.homedir(), '.gemini', 'config', 'agents');
        }
        return path.join(os.homedir(), '.agents', 'agents');
      case 'external':
      case 'custom':
        if (!options.targetPath) {
          throw new Error(
            options.targetLocationType === 'external'
              ? 'Target path must be specified for external project location.'
              : 'Target path must be specified for custom locations.'
          );
        }
        return this.resolveUserTarget(options.targetPath);
      case 'workspace':
      default: {
        if (!workspaceRoot) {
          throw new Error(
            'No project root is known for this scaffold. Open a Flutter project or choose a target folder instead.'
          );
        }
        const root = path.resolve(workspaceRoot);
        if (!fs.existsSync(root)) {
          throw new Error(`The project root does not exist: ${root}`);
        }
        return path.join(root, '.agents', 'agents');
      }
    }
  }

  /**
   * Resolve a folder the user named.
   *
   * The folder must exist or be a new folder directly inside the user's home
   * (which is what a `~/...` shorthand means); anything else is reported as
   * missing rather than created from whatever string arrived. An existing
   * folder that is a project root gets the agents folder inside it.
   */
  private static resolveUserTarget(rawPath: string): string {
    const resolved = normalizeTargetPath(rawPath);

    if (fs.existsSync(resolved)) {
      const stats = fs.statSync(resolved);
      if (!stats.isDirectory()) {
        throw new Error(`The target path is not a folder: ${resolved}`);
      }
      return isProjectRoot(resolved) ? path.join(resolved, '.agents', 'agents') : resolved;
    }

    if (!isInsideHome(resolved)) {
      throw new Error(
        `The target folder does not exist: ${resolved}. Pick an existing folder, or create it first.`
      );
    }
    return resolved;
  }

  /**
   * Returns list of tools based on access level, framework, and role.
   */
  public static getToolList(
    level: ToolAccessLevel,
    customTools?: string,
    framework: AgentFramework = 'antigravity',
    role?: AgentRole,
    agentToolsMap?: Record<string, string[]>
  ): string[] {
    return getToolList(level, customTools, framework, role, agentToolsMap);
  }

  /**
   * Generates single agent Markdown specification.
   */
  public static generateAgentMarkdown(
    role: AgentRole,
    options: AgentScaffoldOptions,
    customName?: string,
    customDesc?: string
  ): { filename: string; content: string } {
    return generateAgentMarkdown(role, options, customName, customDesc);
  }

  /**
   * Generates a complete Multi-Agent Team Pipeline with an Orchestration descriptor.
   */
  public static generateTeamWorkflow(
    options: AgentScaffoldOptions
  ): Array<{ filename: string; content: string }> {
    return generateTeamWorkflow(options);
  }

  /**
   * Writes the generated files without losing anything the user already has.
   *
   * A file that already exists is never replaced blindly: the caller is asked
   * first when it supplies a hook, and every replacement is preceded by a
   * timestamped backup that can be restored by hand. Files whose content is
   * already identical are left alone, and the returned summary says exactly
   * which of those happened.
   */
  public static async scaffold(
    options: AgentScaffoldOptions,
    workspaceRoot?: string,
    hooks?: AgentScaffoldHooks
  ): Promise<AgentScaffoldResult> {
    const targetDir = this.resolveTargetDirectory(options, workspaceRoot);

    await fs.promises.mkdir(targetDir, { recursive: true });

    const filesToGenerate: Array<{ filename: string; content: string }> =
      options.generationMode === 'team'
        ? this.generateTeamWorkflow(options)
        : [this.generateAgentMarkdown(options.role, options, options.customRoleName, options.customRoleDescription)];

    const existingFiles = filesToGenerate
      .filter((item) => fs.existsSync(path.join(targetDir, item.filename)))
      .map((item) => item.filename);

    let decision: ExistingFileDecision = 'replace';
    if (existingFiles.length && hooks?.onExistingFiles) {
      decision = await hooks.onExistingFiles({ targetDir, existingFiles });
    }

    if (decision === 'cancel') {
      return {
        targetDir,
        createdFiles: [],
        skippedFiles: existingFiles,
        unchangedFiles: [],
        backedUpFiles: [],
        cancelled: true,
        summary: `Cancelled: the ${existingFiles.length} existing file(s) in ${targetDir} were left untouched.`
      };
    }

    const createdFiles: string[] = [];
    const skippedFiles: string[] = [];
    const unchangedFiles: string[] = [];
    const backedUpFiles: string[] = [];

    for (const item of filesToGenerate) {
      const filePath = path.join(targetDir, item.filename);
      if (fs.existsSync(filePath)) {
        const current = await fs.promises.readFile(filePath, 'utf8');
        if (current === item.content) {
          unchangedFiles.push(item.filename);
          continue;
        }
        if (decision === 'skip') {
          skippedFiles.push(item.filename);
          continue;
        }
        const backupPath = uniqueBackupPath(filePath);
        await fs.promises.copyFile(filePath, backupPath);
        backedUpFiles.push(backupPath);
      }
      await fs.promises.writeFile(filePath, item.content, 'utf8');
      createdFiles.push(item.filename);
    }

    return {
      targetDir,
      createdFiles,
      skippedFiles,
      unchangedFiles,
      backedUpFiles,
      summary: this.describeResult(targetDir, createdFiles, skippedFiles, unchangedFiles, backedUpFiles)
    };
  }

  /** One honest sentence about what the run did, with no promise of a merge. */
  private static describeResult(
    targetDir: string,
    createdFiles: string[],
    skippedFiles: string[],
    unchangedFiles: string[],
    backedUpFiles: string[]
  ): string {
    const parts: string[] = [];
    const replaced = backedUpFiles.length;

    if (createdFiles.length) {
      parts.push(`wrote ${createdFiles.length} agent file(s) in ${targetDir}`);
    } else {
      parts.push(`wrote no files in ${targetDir}`);
    }
    if (replaced) {
      parts.push(
        `replaced ${replaced} existing file(s) after backing each one up (${backedUpFiles
          .map((entry) => path.basename(entry))
          .join(', ')})`
      );
    }
    if (skippedFiles.length) {
      parts.push(`kept ${skippedFiles.length} existing file(s) untouched (${skippedFiles.join(', ')})`);
    }
    if (unchangedFiles.length) {
      parts.push(`${unchangedFiles.length} file(s) already had the generated content`);
    }
    return `${parts.join('; ')}. Existing files are replaced, not merged.`;
  }
}
