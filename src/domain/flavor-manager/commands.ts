export type FlavorCommandKind = 'run' | 'buildApk'

const RESERVED_FLAVOR_NAMES = new Set(['release', 'debug', 'profile', 'main', 'test', 'androidtest'])
const SAFE_ARGUMENT = /^[A-Za-z0-9_@+=:,./\\-]+$/

/** Quotes one argument for the shell VS Code hands the task to. */
export function quoteShellArg(value: string): string {
  if (value.length === 0) return '""'
  if (SAFE_ARGUMENT.test(value)) return value
  return `"${value.replace(/"/g, '\\"')}"`
}

export function validateFlavorName(name: string | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(trimmed)) {
    throw new Error(`"${name ?? ''}" is not a valid Gradle flavor name: use letters, digits and underscores, starting with a letter.`)
  }
  if (RESERVED_FLAVOR_NAMES.has(trimmed.toLowerCase())) {
    throw new Error(`"${trimmed}" is an Android build type, not a flavor. Pick another name.`)
  }
  return trimmed
}

export function validateEntrypoint(target: string | undefined): string | undefined {
  const trimmed = (target ?? '').trim()
  if (!trimmed) return undefined
  if (/[\u0000-\u001f]/.test(trimmed)) {
    throw new Error('The entrypoint path contains a line break or control character.')
  }
  return trimmed
}

/** `flutter run --flavor dev -t lib/main_dev.dart`, as separate arguments. */
export function buildFlavorArgs(kind: FlavorCommandKind, flavor: string, target?: string): string[] {
  const name = validateFlavorName(flavor)
  const entrypoint = validateEntrypoint(target)
  const args = kind === 'run' ? ['run'] : ['build', 'apk']
  args.push('--flavor', name)
  if (entrypoint) args.push('-t', entrypoint)
  return args
}

/** The same command as one shell line, with every argument quoted on its own. */
export function buildFlavorCommand(kind: FlavorCommandKind, flavor: string, target?: string): string {
  return ['flutter', ...buildFlavorArgs(kind, flavor, target)].map(quoteShellArg).join(' ')
}
