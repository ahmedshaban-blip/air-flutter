import { BuildEnvVar, WebCicdOptions } from './types';

/**
 * The branch lands in the generated YAML inside quotes, so anything that would
 * break the document or the trigger list is rejected here, before a file is written.
 */
export function validateBranch(raw: string): { ok: boolean; value: string; error?: string } {
  const value = (raw || '').trim();
  if (!value) return { ok: false, value, error: 'Enter the branch that should deploy on push.' };
  if (/\s/.test(value)) return { ok: false, value, error: 'A branch name cannot contain spaces.' };
  if (value.startsWith('-')) return { ok: false, value, error: 'A branch name cannot start with a dash.' };
  if (/["'`\\]/.test(value)) return { ok: false, value, error: 'A branch name cannot contain quotes or backslashes.' };
  if (value.includes('..')) return { ok: false, value, error: 'A branch name cannot contain "..".' };
  return { ok: true, value };
}

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * A build variable becomes an env key in the generated YAML and reads a secret by
 * name, so both halves have to be plain names. An empty list is always valid.
 */
export function validateBuildEnv(entries: BuildEnvVar[] | undefined): string | null {
  const seen = new Set<string>();
  for (const entry of entries || []) {
    const name = (entry.name || '').trim();
    const secret = (entry.secret || '').trim();
    if (!NAME_PATTERN.test(name)) {
      return `"${name || '(empty)'}" is not a valid variable name. Use letters, digits and underscores, starting with a letter or an underscore.`;
    }
    if (!NAME_PATTERN.test(secret)) {
      return `"${secret || '(empty)'}" is not a valid secret name. Use letters, digits and underscores, starting with a letter or an underscore.`;
    }
    if (seen.has(name)) return `${name} is listed twice in the build-time variables.`;
    seen.add(name);
  }
  return null;
}

/** Everything that must hold before any file is written. */
export function validateOptions(options: WebCicdOptions): string | null {
  const branch = validateBranch(options.branch);
  if (!branch.ok) return branch.error || 'Invalid branch.';
  if (!options.platforms || options.platforms.length === 0) {
    return 'Pick at least one platform.';
  }
  if (new Set(options.platforms).size !== options.platforms.length) {
    return 'A platform was selected twice.';
  }
  const buildEnvProblem = validateBuildEnv(options.buildEnv);
  if (buildEnvProblem) return buildEnvProblem;
  for (const [label, value] of [['Live site URL', options.siteUrl], ['Page marker', options.siteMarker]] as const) {
    // Both land in the settings block inside single quotes.
    if (value && /['\n\r]/.test(value)) return `${label} cannot contain quotes or line breaks.`;
  }
  const triggers = options.triggers || [];
  if (!triggers.includes('push') && !triggers.includes('pull_request')) {
    return 'Pick push, pull_request, or both.';
  }
  if (triggers.includes('pull_request') && !triggers.includes('push')) {
    // Legal, but a deploy workflow that never runs on push surprises people.
    return null;
  }
  return null;
}
