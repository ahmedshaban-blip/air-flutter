/** Shared text helpers for the workflow generator. */
export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/** A YAML scalar in single quotes, with internal quotes doubled the way YAML expects. */
export function yamlSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}
