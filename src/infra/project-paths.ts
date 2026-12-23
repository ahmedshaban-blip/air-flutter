/**
 * Containment helpers for paths that arrive from the webview.
 *
 * Every asset, Dart or generated file Air Flutter touches is named by a string
 * the panel sent back. Those strings are untrusted: `assets/../victim.txt`
 * starts with `assets/` and still escapes the folder, and an absolute path
 * ignores the project root entirely. Resolve every candidate through this
 * module before reading, writing or deleting anything.
 */
import * as fs from 'fs';
import * as path from 'path';

/** Project sub-trees Air Flutter is allowed to touch. */
export type ProjectSubtree = 'assets' | 'lib';

export class UnsafeProjectPathError extends Error {
  constructor(public readonly candidate: string, public readonly reason: string) {
    super(`Refused "${candidate}": ${reason}.`);
    this.name = 'UnsafeProjectPathError';
  }
}

export interface ContainedProjectPath {
  /** Absolute path on disk. */
  absolute: string;
  /** Normalised, project-relative path using forward slashes. */
  relative: string;
}

const ABSOLUTE_FORMS: RegExp[] = [
  /^[a-zA-Z]:[\\/]/, // C:\ or C:/
  /^[\\/]{2}/, // UNC \\server\share or //server/share
  /^[\\/]/, // POSIX absolute
  /^~[\\/]?/ // home-relative
];

export function isAbsoluteLike(candidate: string): boolean {
  return ABSOLUTE_FORMS.some(pattern => pattern.test(candidate));
}

/**
 * Normalise a caller-supplied project-relative path, refusing empty values,
 * absolute paths and any `..` segment (before or after normalisation).
 */
export function normalizeProjectRelativePath(candidate: string): string {
  if (typeof candidate !== 'string') {
    throw new UnsafeProjectPathError(String(candidate), 'the path is not a string');
  }
  const raw = candidate.trim();
  if (raw.length === 0) {
    throw new UnsafeProjectPathError(candidate, 'the path is empty');
  }
  if (raw.includes('\0')) {
    throw new UnsafeProjectPathError(candidate, 'it contains a null byte');
  }
  const slashed = raw.replace(/\\/g, '/');
  if (isAbsoluteLike(slashed)) {
    throw new UnsafeProjectPathError(candidate, 'it is an absolute path');
  }
  if (slashed.split('/').some(segment => segment === '..')) {
    throw new UnsafeProjectPathError(candidate, 'it contains a ".." segment');
  }
  const normalized = path.posix.normalize(slashed);
  if (normalized === '.' || normalized === '' || normalized === '..' || normalized.startsWith('../')) {
    throw new UnsafeProjectPathError(candidate, 'it does not name a file inside the project');
  }
  return normalized.replace(/^\.\//, '');
}

/**
 * Resolve `candidate` against `projectRoot`, refusing anything that leaves the
 * root or that names a sub-tree outside `allowedSubtrees`.
 */
export function resolveProjectPath(
  projectRoot: string,
  candidate: string,
  allowedSubtrees: readonly ProjectSubtree[] = ['assets']
): ContainedProjectPath {
  const root = path.resolve(projectRoot);
  const relative = normalizeProjectRelativePath(candidate);
  const subtree = relative.split('/')[0];
  if (!allowedSubtrees.includes(subtree as ProjectSubtree)) {
    const allowed = allowedSubtrees.map(item => `${item}/`).join(' or ');
    throw new UnsafeProjectPathError(candidate, `only files under ${allowed} can be touched`);
  }
  const absolute = path.resolve(root, ...relative.split('/'));
  assertInside(root, absolute, candidate);
  return { absolute, relative };
}

/**
 * Same as {@link resolveProjectPath}, plus a symlink check: the deepest part of
 * the path that exists on disk must resolve inside the real project root, so a
 * link inside `assets/` cannot be used to write outside the project.
 */
export async function resolveProjectPathReal(
  projectRoot: string,
  candidate: string,
  allowedSubtrees: readonly ProjectSubtree[] = ['assets']
): Promise<ContainedProjectPath> {
  const resolved = resolveProjectPath(projectRoot, candidate, allowedSubtrees);
  const root = path.resolve(projectRoot);
  const rootReal = await realpathOrSelf(root);
  const existingReal = await realpathOrSelf(await deepestExisting(resolved.absolute));
  const relative = path.relative(rootReal, existingReal);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError(candidate, 'it points outside the project through a link');
  }
  return resolved;
}

function assertInside(root: string, absolute: string, candidate: string): void {
  const relative = path.relative(root, absolute);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError(candidate, 'it resolves outside the project');
  }
}

async function realpathOrSelf(target: string): Promise<string> {
  try {
    return await fs.promises.realpath(target);
  } catch {
    return path.resolve(target);
  }
}

async function deepestExisting(target: string): Promise<string> {
  let current = path.resolve(target);
  for (;;) {
    try {
      await fs.promises.lstat(current);
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return current;
      current = parent;
    }
  }
}

/** Human-readable reason for a rejection, for status messages and reports. */
export function describePathError(error: unknown): string {
  if (error instanceof UnsafeProjectPathError) return error.reason;
  return error instanceof Error ? error.message : String(error);
}
