import * as fs from 'fs'
import * as path from 'path'

/**
 * How Air Flutter finds and launches the Flutter SDK for pub commands.
 *
 * On Windows `flutter` is `flutter.bat`, and neither `execFile` nor `spawn`
 * can launch a `.bat` on its own: the first reports ENOENT even though the
 * shim is on PATH, the second refuses the shim outright. The panel therefore
 * resolved `flutter` to nothing and reported "spawn flutter ENOENT" on a
 * machine where the same command worked in the user's terminal.
 *
 * Resolution is separated from launching so both halves can be tested on any
 * platform: this module never touches a real process.
 */

/** Shown when no Flutter SDK can be found, instead of the raw ENOENT. */
export const FLUTTER_NOT_FOUND_MESSAGE =
  'Flutter SDK not found. Set "airFlutter.flutterPath" in settings, or add the Flutter SDK to PATH, then run the check again.'

/** Shim extensions Windows resolves through PATHEXT, in the OS's own order. */
const WINDOWS_SHIM_EXTENSIONS = ['.bat', '.cmd', '.exe']

export interface FlutterResolveEnvironment {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  exists?: (candidate: string) => boolean
  isDirectory?: (candidate: string) => boolean
}

export interface FlutterInvocation {
  command: string
  args: string[]
  /** True when the command line is handed to cmd.exe exactly as written. */
  windowsVerbatimArguments: boolean
}

/** True when the file has to be launched through cmd.exe rather than directly. */
export function isWindowsCmdShim(file: string): boolean {
  return /\.(bat|cmd)$/i.test(file)
}

function defaultExists(candidate: string): boolean {
  try {
    return fs.existsSync(candidate)
  } catch {
    return false
  }
}

function defaultIsDirectory(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory()
  } catch {
    return false
  }
}

/**
 * The real on-disk executable to launch.
 *
 * A configured value may be the SDK root (`C:\src\flutter`), the bin directory
 * or the launcher itself; a bare name is looked up on PATH with the platform's
 * own extensions. Returns undefined when nothing exists, so the caller can say
 * what to fix instead of passing ENOENT to the user.
 */
export function resolveFlutterExecutable(
  configured?: string,
  options: FlutterResolveEnvironment = {}
): string | undefined {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const exists = options.exists ?? defaultExists
  const isDirectory = options.isDirectory ?? defaultIsDirectory
  // The platform decides the separators too, not the machine running the test.
  const pathImpl = platform === 'win32' ? path.win32 : path.posix
  const launcher = platform === 'win32' ? 'flutter.bat' : 'flutter'

  const trimmed = (configured ?? '').trim()
  if (trimmed) {
    if (isDirectory(trimmed)) {
      const inBin = pathImpl.join(trimmed, 'bin', launcher)
      if (exists(inBin)) return inBin
      const inRoot = pathImpl.join(trimmed, launcher)
      if (exists(inRoot)) return inRoot
      return undefined
    }
    if (exists(trimmed)) return trimmed
    if (platform === 'win32' && !pathImpl.extname(trimmed) && exists(`${trimmed}.bat`)) {
      return `${trimmed}.bat`
    }
    return undefined
  }

  const pathEntries = (env.PATH ?? '').split(pathImpl.delimiter).filter(Boolean)
  const names = platform === 'win32'
    ? WINDOWS_SHIM_EXTENSIONS.map(extension => `flutter${extension}`)
    : ['flutter']

  for (const directory of pathEntries) {
    for (const name of names) {
      const candidate = pathImpl.join(directory, name)
      if (exists(candidate)) return candidate
    }
  }
  return undefined
}

/**
 * Quotes one argument for the cmd.exe command line.
 *
 * A quote inside an argument cannot be escaped safely on a cmd.exe line, so it
 * is refused rather than mangled. `%` and `!` are left to the caller: the only
 * argument that is not a literal is a package name, and `PubHealthService`
 * rejects names carrying shell metacharacters before they reach here.
 */
function quoteForCmd(value: string): string {
  if (value === '') return '""'
  if (value.includes('"')) {
    throw new Error(`Refusing to pass an argument containing a double quote to cmd.exe: ${value}`)
  }
  return /[\s&|<>^()%!]/.test(value) ? `"${value}"` : value
}

/**
 * The command and argument vector to hand to execFile.
 *
 * A plain binary is launched directly, exactly as before, so the "no shell"
 * guarantee holds everywhere it can. A `.bat`/`.cmd` shim is launched through
 * `cmd.exe /d /s /c` with one pre-quoted command line, which is the only way
 * Windows runs a shim; `/s` keeps cmd from stripping the outer quotes of a
 * path that contains spaces, and `/d` skips AutoRun commands.
 */
export function buildFlutterInvocation(
  executable: string,
  args: string[],
  options: { platform?: NodeJS.Platform; comSpec?: string; env?: NodeJS.ProcessEnv } = {}
): FlutterInvocation {
  const platform = options.platform ?? process.platform
  if (platform !== 'win32' || !isWindowsCmdShim(executable)) {
    return { command: executable, args: [...args], windowsVerbatimArguments: false }
  }
  const env = options.env ?? process.env
  const comSpec = options.comSpec ?? env.ComSpec ?? 'cmd.exe'
  return {
    command: comSpec,
    args: ['/d', '/s', '/c', [executable, ...args].map(quoteForCmd).join(' ')],
    windowsVerbatimArguments: true
  }
}
