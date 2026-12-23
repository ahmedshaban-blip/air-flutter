/**
 * Reading and editing pubspec.yaml without handing pub a command line.
 *
 * `flutter pub add` is not a version editor: it re-writes a dependency into a
 * hosted `^constraint` whatever the dependency was before, and it adds a
 * package that is not in the file. Everything here works on the text instead,
 * so only the version constraint changes and a path, git or sdk dependency is
 * refused rather than converted.
 */

/** A replacement of the half-open range [start, end) in the original text. */
export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

/** Dart package names: lowercase letters, digits and underscores, no leading digit. */
export const DART_PACKAGE_NAME = /^[a-z_][a-z0-9_]*$/;

/** A caret constraint on a concrete pub version, such as ^1.2.3 or ^2.0.0-beta.1. */
export const CARET_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export function assertValidPackageName(name: unknown): string {
  const value = typeof name === 'string' ? name : '';
  if (!DART_PACKAGE_NAME.test(value)) {
    throw new Error(
      `Refusing to edit pubspec.yaml for "${String(name)}": only Dart package names (lowercase letters, digits and underscores) are accepted.`
    );
  }
  return value;
}

export function assertValidVersion(version: unknown, packageName: string): string {
  const value = typeof version === 'string' ? version.trim().replace(/^\^/, '') : '';
  if (!CARET_VERSION.test(value)) {
    throw new Error(
      `Refusing to write "${String(version)}" for ${packageName}: expected a concrete version such as 1.2.3.`
    );
  }
  return value;
}

export type DependencySource = 'hosted' | 'path' | 'git' | 'sdk' | 'missing-version';

export interface DependencyEntry {
  name: string;
  section: 'dependencies' | 'dev_dependencies';
  source: DependencySource;
  /** The constraint as written, without quotes. Empty when the source is not hosted. */
  constraint: string;
  /** Offsets of the constraint text itself, inside any quotes. */
  constraintStart: number;
  constraintEnd: number;
}

interface Line {
  start: number;
  end: number;
  content: string;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start <= text.length) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    const content = text.slice(start, end).replace(/\r$/, '');
    lines.push({ start, end, content });
    if (newline === -1) break;
    start = newline + 1;
  }
  return lines;
}

function stripQuotes(value: string, valueStart: number): { constraint: string; start: number; end: number } {
  const first = value.charAt(0);
  if ((first === '"' || first === "'") && value.length >= 2 && value.endsWith(first)) {
    return { constraint: value.slice(1, -1), start: valueStart + 1, end: valueStart + value.length - 1 };
  }
  return { constraint: value, start: valueStart, end: valueStart + value.length };
}

/**
 * Finds a dependency entry in `dependencies:` or `dev_dependencies:`.
 *
 * Handles both the inline form (`http: ^1.2.0`) and the block form
 * (`http:` followed by `version:`), and reports a non-hosted source instead of
 * pretending it has a constraint.
 */
export function findDependencyEntry(text: string, name: string): DependencyEntry | undefined {
  const lines = splitLines(text);
  let section: 'dependencies' | 'dev_dependencies' | undefined;

  for (let i = 0; i < lines.length; i++) {
    const content = lines[i].content;

    if (/^\S/.test(content)) {
      const header = content.match(/^(dependencies|dev_dependencies):\s*$/);
      section = header ? (header[1] as 'dependencies' | 'dev_dependencies') : undefined;
      continue;
    }
    if (!section) continue;

    const entry = content.match(/^ {2}([A-Za-z_][A-Za-z0-9_]*):(.*)$/);
    if (!entry || entry[1] !== name) continue;

    const rest = entry[2].trim();
    if (rest) {
      const valueStart = lines[i].start + content.indexOf(rest);
      const parsed = stripQuotes(rest, valueStart);
      return {
        name,
        section,
        source: 'hosted',
        constraint: parsed.constraint,
        constraintStart: parsed.start,
        constraintEnd: parsed.end
      };
    }

    // Block form: every more-indented line after the package name belongs to it.
    let source: DependencySource = 'missing-version';
    let constraint = '';
    let constraintStart = -1;
    let constraintEnd = -1;

    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j].content;
      if (line.trim() === '') continue;
      if (!/^\s{3,}\S/.test(line)) break;

      const key = line.match(/^\s{4,}([A-Za-z_]+):(.*)$/);
      if (!key) continue;

      if (key[1] === 'path' || key[1] === 'git' || key[1] === 'sdk') {
        source = key[1] as DependencySource;
        continue;
      }
      if (key[1] === 'version' && source === 'missing-version') {
        const value = key[2].trim();
        if (!value) continue;
        const valueStart = lines[j].start + line.indexOf(value);
        const parsed = stripQuotes(value, valueStart);
        source = 'hosted';
        constraint = parsed.constraint;
        constraintStart = parsed.start;
        constraintEnd = parsed.end;
      }
    }

    return {
      name,
      section,
      source: source === 'missing-version' ? 'missing-version' : source,
      constraint,
      constraintStart,
      constraintEnd
    };
  }

  return undefined;
}

/** Applies non-overlapping edits; later edits are applied first so offsets stay valid. */
export function applyTextEdits(text: string, edits: TextEdit[]): string {
  const ordered = [...edits].sort((a, b) => b.start - a.start);
  let next = text;
  for (const edit of ordered) {
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  }
  return next;
}

export interface ConstraintPlan {
  edits: TextEdit[];
  updated: Array<{ name: string; from: string; to: string }>;
  refused: Array<{ name: string; reason: string }>;
}

/**
 * Plans an in-place constraint change for each package.
 *
 * A package that is not in the file is refused, not added. A path, git or sdk
 * dependency is refused, not converted to a hosted constraint.
 */
export function planConstraintUpdates(
  text: string,
  packages: Array<{ name: string; version: string }>
): ConstraintPlan {
  const edits: TextEdit[] = [];
  const updated: Array<{ name: string; from: string; to: string }> = [];
  const refused: Array<{ name: string; reason: string }> = [];

  for (const pkg of packages) {
    let name: string;
    try {
      name = assertValidPackageName(pkg.name);
    } catch (error) {
      refused.push({ name: String(pkg.name), reason: error instanceof Error ? error.message : String(error) });
      continue;
    }

    const entry = findDependencyEntry(text, name);
    if (!entry) {
      refused.push({
        name,
        reason: `${name} is not declared in pubspec.yaml. The Pub Health doctor only changes versions of packages that are already declared; it does not add packages.`
      });
      continue;
    }
    if (entry.source === 'path' || entry.source === 'git' || entry.source === 'sdk') {
      refused.push({
        name,
        reason: `${name} is a ${entry.source} dependency. Its version comes from that ${entry.source} source, not from a hosted constraint, so nothing was changed.`
      });
      continue;
    }
    if (entry.source === 'missing-version' || entry.constraintStart < 0) {
      refused.push({
        name,
        reason: `${name} has no version constraint in pubspec.yaml, so there is nothing to raise.`
      });
      continue;
    }

    let version: string;
    try {
      version = assertValidVersion(pkg.version, name);
    } catch (error) {
      refused.push({ name, reason: error instanceof Error ? error.message : String(error) });
      continue;
    }

    edits.push({ start: entry.constraintStart, end: entry.constraintEnd, text: `^${version}` });
    updated.push({ name, from: entry.constraint, to: `^${version}` });
  }

  return { edits, updated, refused };
}

/** Reads the resolved version of every package from pubspec.lock. */
export function parseLockVersions(text: string): Map<string, string> {
  const versions = new Map<string, string>();
  let inPackages = false;
  let current: string | undefined;

  for (const line of text.split(/\r?\n/)) {
    if (/^packages:\s*$/.test(line)) {
      inPackages = true;
      current = undefined;
      continue;
    }
    if (inPackages && /^\S/.test(line)) {
      inPackages = false;
    }
    if (!inPackages) continue;

    const name = line.match(/^ {2}([A-Za-z_][A-Za-z0-9_]*):\s*$/);
    if (name) {
      current = name[1];
      continue;
    }
    const version = line.match(/^ {4}version:\s*"?([^"\s]+)"?/);
    if (version && current) {
      versions.set(current, version[1]);
      current = undefined;
    }
  }

  return versions;
}

/**
 * Returns pubspec.yaml text with a dependency_override pinning `name`.
 *
 * An existing override of the same package with a non-hosted source is refused:
 * replacing it with a constraint would silently drop that source.
 */
export function withDependencyOverride(text: string, name: string, version: string): string {
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let inOverrides = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^dependency_overrides:\s*$/.test(line)) {
      inOverrides = true;
      continue;
    }
    if (!inOverrides) continue;
    if (/^\S/.test(line)) break;

    const entry = line.match(/^ {2}([A-Za-z_][A-Za-z0-9_]*):(.*)$/);
    if (!entry || entry[1] !== name) continue;
    if (!entry[2].trim()) {
      throw new Error(
        `${name} already has a block dependency_override (for example a path or git source). Remove that override by hand before pinning a version.`
      );
    }
    lines[i] = `  ${name}: ^${version}`;
    return lines.join(newline);
  }

  const body = text.replace(/\s*$/, '');
  return `${body}${newline}${newline}dependency_overrides:${newline}  ${name}: ^${version}${newline}`;
}
