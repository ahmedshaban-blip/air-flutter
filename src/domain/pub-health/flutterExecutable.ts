import { execFileSync } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

/**
 * How Air Flutter finds and launches the Flutter SDK for pub commands.
 *
 * On Windows `flutter` is `flutter.bat`, and neither `execFile` nor `spawn`
 * can launch a `.bat` on its own: the first reports ENOENT even though the
 * shim is on PATH, the second refuses the shim outright. The extension host's
 * PATH is also not the user's shell PATH, so "it works in my terminal" is not
 * evidence that a bare `flutter` resolves here.
 *
 * Resolution walks a fixed list of sources in order and records every place it
 * looked, so a failure names them instead of guessing. Launching is separate,
 * and neither half touches a real process (except the final `where flutter`
 * fallback, which is injected in tests).
 */

/** First sentence of the message shown when no Flutter SDK can be found. */
export const FLUTTER_NOT_FOUND_MESSAGE =
  'Flutter SDK not found. Set "airFlutter.flutterPath" in settings, or add the Flutter SDK to PATH, then run the check again.'

/** Shim extensions Windows resolves through PATHEXT, in the OS's own order. */
const WINDOWS_SHIM_EXTENSIONS = ['.bat', '.cmd', '.exe']

export type FlutterSource =
  | 'configured'
  | 'dart-setting'
  | 'install-root'
  | 'fvm'
  | 'path'
  | 'where'

export interface FlutterSearchOptions {
  /** `airFlutter.flutterPath`: an SDK root, its bin directory, or the launcher. */
  configuredPath?: string
  /** `dart.flutterSdkPath`, the Dart extension's own setting. */
  dartSdkPath?: string
  /** The open project, for an FVM-pinned SDK. */
  workspacePath?: string
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  exists?: (candidate: string) => boolean
  isDirectory?: (candidate: string) => boolean
  /** `where flutter` on Windows, `command -v flutter` elsewhere. */
  whereFlutter?: () => string | undefined
}

export interface FlutterResolution {
  executable?: string
  source?: FlutterSource
  /** Every place that was looked at, in order, for the failure message. */
  searched: string[]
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
 * Picks the launchable line out of `where flutter`.
 *
 * A Flutter SDK ships both `flutter` (a shell script) and `flutter.bat` in the
 * same directory, and `where` lists the extension-less one first. Launching
 * that on Windows fails, so a `.bat`/`.cmd`/`.exe` line wins whenever there is
 * one; otherwise the first line is returned as it came.
 */
export function pickWhereLine(stdout: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const lines = (stdout || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return undefined
  if (platform === 'win32') {
    const launchable = lines.find(line => /\.(bat|cmd|exe)$/i.test(line))
    if (launchable) return launchable
  }
  return lines[0]
}

/** The `where flutter` answer, run through the platform's shell. */
export function whereFlutterOnPath(): string | undefined {
  const isWindows = process.platform === 'win32'
  try {
    const stdout = execFileSync(
      isWindows ? process.env.ComSpec || 'cmd.exe' : 'sh',
      isWindows ? ['/d', '/s', '/c', 'where flutter'] : ['-c', 'command -v flutter'],
      { encoding: 'utf8', timeout: 5000, windowsHide: true }
    )
    return pickWhereLine(stdout, process.platform)
  } catch {
    return undefined
  }
}

/**
 * The SDK root behind a launcher path (`C:\src\flutter\bin\flutter.bat`
 * becomes `C:\src\flutter`), for offering the setting without the user
 * having to type it.
 */
export function flutterSdkRoot(executable: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const pathImpl = platform === 'win32' ? path.win32 : path.posix
  const binDirectory = pathImpl.dirname(executable)
  if (pathImpl.basename(binDirectory).toLowerCase() !== 'bin') return undefined
  return pathImpl.dirname(binDirectory)
}

/**
 * The real on-disk executable to launch, and where it was found.
 *
 * Order: `airFlutter.flutterPath`, `dart.flutterSdkPath`, the usual install
 * roots, an FVM SDK in the project, the extension host's PATH, and finally
 * `where flutter` from a real shell. The first source that exists wins; every
 * miss is recorded in `searched`.
 */
export function resolveFlutter(options: FlutterSearchOptions = {}): FlutterResolution {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const exists = options.exists ?? defaultExists
  const isDirectory = options.isDirectory ?? defaultIsDirectory
  const isWindows = platform === 'win32'
  // The platform decides the separators too, not the machine running the test.
  const pathImpl = isWindows ? path.win32 : path.posix
  const launcher = isWindows ? 'flutter.bat' : 'flutter'
  const searched: string[] = []

  /** Every candidate a configured value could mean, in the order worth trying. */
  const candidatesFor = (value: string): string[] => {
    if (isDirectory(value)) {
      return [pathImpl.join(value, 'bin', launcher), pathImpl.join(value, launcher)]
    }
    const direct = [value]
    if (isWindows && !pathImpl.extname(value)) direct.push(`${value}.bat`)
    return direct
  }

  const fromSetting = (label: string, value: string | undefined, source: FlutterSource): FlutterResolution | undefined => {
    const trimmed = (value ?? '').trim()
    if (!trimmed) {
      searched.push(`${label} (not set)`)
      return undefined
    }
    const candidates = candidatesFor(trimmed)
    for (const candidate of candidates) {
      if (exists(candidate)) return { executable: candidate, source, searched }
    }
    searched.push(`${label} = ${trimmed} (not found)`)
    return undefined
  }

  // a. the panel's own setting
  const configured = fromSetting('airFlutter.flutterPath', options.configuredPath, 'configured')
  if (configured) return configured

  // b. the Dart extension's setting
  const fromDart = fromSetting('dart.flutterSdkPath', options.dartSdkPath, 'dart-setting')
  if (fromDart) return fromDart

  // c. the usual install roots, then an FVM SDK inside the project
  const roots: string[] = []
  if (isWindows) {
    const localAppData = (env.LOCALAPPDATA ?? '').trim()
    const userProfile = (env.USERPROFILE ?? '').trim()
    if (localAppData) roots.push(pathImpl.join(localAppData, 'flutter', 'bin'))
    if (userProfile) {
      roots.push(pathImpl.join(userProfile, 'flutter', 'bin'))
      roots.push(pathImpl.join(userProfile, 'fvm', 'default', 'bin'))
    }
    roots.push('C:\\src\\flutter\\bin')
    roots.push('C:\\flutter\\bin')
  } else {
    const home = (env.HOME ?? '').trim()
    if (home) {
      roots.push(pathImpl.join(home, 'flutter', 'bin'))
      roots.push(pathImpl.join(home, 'fvm', 'default', 'bin'))
    }
    roots.push('/opt/flutter/bin', '/usr/local/flutter/bin')
  }
  if (options.workspacePath) {
    roots.push(pathImpl.join(options.workspacePath, '.fvm', 'flutter_sdk', 'bin'))
  }
  for (const root of roots) {
    const candidate = pathImpl.join(root, launcher)
    if (exists(candidate)) {
      return { executable: candidate, source: root.includes('fvm') ? 'fvm' : 'install-root', searched }
    }
    searched.push(candidate)
  }

  // d. the extension host's PATH
  const pathEntries = (env.PATH ?? '').split(pathImpl.delimiter).filter(Boolean)
  const names = isWindows ? WINDOWS_SHIM_EXTENSIONS.map(extension => `flutter${extension}`) : ['flutter']
  for (const directory of pathEntries) {
    for (const name of names) {
      const candidate = pathImpl.join(directory, name)
      if (exists(candidate)) return { executable: candidate, source: 'path', searched }
    }
  }
  searched.push(`PATH (${pathEntries.length} entries)`)

  // e. what a real shell says, because the host's PATH is not always the shell's
  if (options.whereFlutter) {
    const found = options.whereFlutter()
    searched.push(isWindows ? 'where flutter' : 'command -v flutter')
    if (found && exists(found)) return { executable: found, source: 'where', searched }
  }

  return { searched }
}

/** The failure message, naming every place that was looked at. */
export function flutterNotFoundMessage(resolution: FlutterResolution): string {
  const tried = resolution.searched.length > 0 ? ` Looked in: ${resolution.searched.join('; ')}.` : ''
  return `Flutter SDK not found.${tried} Set "airFlutter.flutterPath" in settings, or add the Flutter SDK to PATH, then run the check again.`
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

/**
 * Kept for callers that only need the path. Returns undefined when nothing was
 * found; `resolveFlutter` is the form that also says where it looked.
 */
export function resolveFlutterExecutable(
  configured?: string,
  options: Omit<FlutterSearchOptions, 'configuredPath'> = {}
): string | undefined {
  return resolveFlutter({ ...options, configuredPath: configured }).executable
}
