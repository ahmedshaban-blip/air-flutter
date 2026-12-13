/**
 * Validation helpers for the catalog's parameter definitions.
 *
 * Split out of src/mcp/catalog.ts on 2026-12-13, unchanged. Entries reference them as
 * `validate: required` and `validate: isHttpUrl`.
 */
export const required = (value: string): string | undefined =>
  value && value.trim().length > 0 ? undefined : 'This value is required.';

export const isHttpUrl = (value: string): string | undefined => {
  if (!/^https?:\/\//i.test(value.trim())) {
    return 'Enter a full URL starting with http:// or https://';
  }
  return undefined;
};
