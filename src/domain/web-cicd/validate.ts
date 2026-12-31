import { WebCicdOptions } from './types';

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
