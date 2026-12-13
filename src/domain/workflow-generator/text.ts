/** Shared text helpers for the workflow generator. */
export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}
