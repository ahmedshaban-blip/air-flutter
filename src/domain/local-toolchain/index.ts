import { execFile } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

/**
 * Reads the Flutter and JDK toolchains installed on the developer's machine.
 *
 * The Workflow Builder generates CI that pins a Flutter release and a JDK, so the
 * machine the code is written on is the reference the CI should match. Detection
 * never changes a form value on its own: it reports what exists and the panel
 * offers a one-click "use this" action.
 *
 * `flutter doctor -v` is the only reliable source for the JDK the Android
 * toolchain actually builds with (a bare `java` on PATH is frequently a
 * different runtime), so it is consulted before falling back to JAVA_HOME and
 * PATH. It is slow, which is why the result is cached and every step is bounded.
 */

export type FlutterSource = 'fvm' | 'configured' | 'path'
export type JavaSource = 'flutter-config' | 'flutter-doctor' | 'java-home' | 'android-studio' | 'path'

export interface LocalFlutterToolchain {
  version: string | null
  channel: string | null
  source: FlutterSource | null
}

export interface LocalJavaToolchain {
  /** Major version, which is what the CI field takes ("17", "21"). */
  version: string | null
  /** Full reported version, kept for display fallbacks. */
  fullVersion: string | null
  source: JavaSource | null
}

export interface LocalToolchainResult {
  flutter: LocalFlutterToolchain
  java: LocalJavaToolchain
}

export interface CommandResult {
  stdout: string
  stderr: string
  failed: boolean
}

export type CommandRunner = (command: string, args: string[], timeoutMs: number) => Promise<CommandResult>

export interface LocalToolchainOptions {
  /** `airFlutter.flutterPath` when the user configured one. */
  flutterPath?: string
  /** Project root, used to pick up an FVM-pinned SDK. */
  projectPath?: string
  /** Injected in tests so no real process is spawned. */
  runner?: CommandRunner
  /** Bypass the cached result. */
  force?: boolean
}

const CACHE_TTL_MS = 5 * 60 * 1000
const FLUTTER_TIMEOUT_MS = 20000
const CONFIG_TIMEOUT_MS = 10000
const DOCTOR_TIMEOUT_MS = 25000
const JAVA_TIMEOUT_MS = 8000

const WINDOWS_SHIM_EXTENSIONS = ['.cmd', '.bat', '.exe', '.ps1']

/** Mirror of `src/mcp/executableResolver.ts`, kept local so `domain` never imports the MCP feature. */
function resolveExecutable(name: string): string | undefined {
  if (process.platform !== 'win32' || path.isAbsolute(name) || /\.(exe|cmd|bat|ps1|com)$/i.test(name)) {
    return undefined
  }
  const pathEntries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  for (const dir of pathEntries) {
    for (const extension of WINDOWS_SHIM_EXTENSIONS) {
      const candidate = path.join(dir, `${name}${extension}`)
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return undefined
}

const defaultRunner: CommandRunner = (command, args, timeoutMs) =>
  new Promise(resolve => {
    const resolved = resolveExecutable(command)
    const isCmdShim = resolved !== undefined && /\.(cmd|bat)$/i.test(resolved)
    // A `.bat`/`.cmd` shim cannot be spawned directly on Windows (EINVAL), and
    // pre-quoting it for cmd.exe breaks because Node re-escapes the quotes. `call`
    // keeps the command line from starting with a quote, which is what makes a
    // shim path containing spaces survive next to quoted arguments.
    const file = isCmdShim ? process.env.ComSpec || 'cmd.exe' : resolved || command
    const argv = isCmdShim ? ['/d', '/c', 'call', resolved as string, ...args] : args

    execFile(file, argv, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ stdout: stdout ?? '', stderr: stderr ?? '', failed: Boolean(error) })
    })
  })

/** Parses `flutter --version --machine`, tolerating first-run chatter before the JSON. */
export function parseFlutterMachineJson(raw: string): { version: string | null; channel: string | null } | null {
  const start = raw.indexOf('{')
  if (start === -1) return null
  try {
    const parsed = JSON.parse(raw.slice(start))
    if (!parsed || typeof parsed !== 'object') return null
    const version = typeof parsed.frameworkVersion === 'string'
      ? parsed.frameworkVersion
      : typeof parsed.flutterVersion === 'string'
        ? parsed.flutterVersion
        : null
    const channel = typeof parsed.channel === 'string' ? parsed.channel : null
    return version || channel ? { version, channel } : null
  } catch {
    return null
  }
}

/** Parses the human `flutter --version` output: `Flutter 3.35.1 • channel stable • ...`. */
export function parseFlutterVersionText(raw: string): { version: string | null; channel: string | null } | null {
  const versionMatch = /Flutter\s+(\d+[A-Za-z0-9.\-+]*)/.exec(raw)
  const channelMatch = /channel\s+([A-Za-z]+)/.exec(raw)
  if (!versionMatch && !channelMatch) return null
  return {
    version: versionMatch ? versionMatch[1] : null,
    channel: channelMatch ? channelMatch[1].toLowerCase() : null
  }
}

/** Reads `jdk-dir` out of `flutter config --list`. */
export function parseFlutterConfigJdkDir(raw: string): string | null {
  const match = /jdk-dir:\s*(.+)/.exec(raw)
  if (!match) return null
  const value = match[1].trim().replace(/^["']|["']$/g, '')
  if (!value || /^\(not set\)$/i.test(value)) return null
  return value
}

/** Reads the `Java binary at:` path that `flutter doctor -v` reports for the Android toolchain. */
export function parseFlutterDoctorJavaBinary(raw: string): string | null {
  const match = /Java binary at:\s*(.+)/.exec(raw)
  if (!match) return null
  const value = match[1].trim().replace(/\s*\(.*\)$/, '')
  return value || null
}

/** Reads `Java version OpenJDK Runtime Environment (build 17.0.7+7)` from `flutter doctor -v`. */
export function parseFlutterDoctorJavaVersion(raw: string): { version: string; fullVersion: string } | null {
  const match = /Java version\s+([^\r\n(]+)\(build\s+([^)]+)\)/.exec(raw)
  if (!match) return null
  const fullVersion = match[2].trim()
  const major = toMajorVersion(fullVersion)
  return major ? { version: major, fullVersion } : null
}

/** Parses any `java -version` output (`1.8.0_312`, `17.0.7`, `21`). */
export function parseJavaVersionText(raw: string): { version: string; fullVersion: string } | null {
  const match = /version\s+"([^"]+)"/.exec(raw)
  if (!match) return null
  const fullVersion = match[1]
  const major = toMajorVersion(fullVersion)
  return major ? { version: major, fullVersion } : null
}

function toMajorVersion(fullVersion: string): string | null {
  const cleaned = fullVersion.replace(/^(\d+)\.(\d+)\..*$/, (_m, first: string, second: string) =>
    first === '1' ? second : first
  )
  const major = /^(\d+)/.exec(cleaned)
  return major ? major[1] : null
}

function javaBinaryName(): string {
  return process.platform === 'win32' ? 'java.exe' : 'java'
}

/** Android Studio ships the JDK the Android toolchain falls back to. */
export function androidStudioJbrCandidates(): string[] {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA
    const candidates = [
      'C:\\Program Files\\Android\\Android Studio\\jbr',
      'C:\\Program Files\\Android\\Android Studio Preview\\jbr'
    ]
    if (localAppData) {
      candidates.push(
        path.join(localAppData, 'Programs', 'Android Studio', 'jbr'),
        path.join(localAppData, 'Android', 'Android Studio', 'jbr')
      )
    }
    return candidates
  }
  if (process.platform === 'darwin') {
    return ['/Applications/Android Studio.app/Contents/jbr/Contents/Home']
  }
  const home = process.env.HOME
  return [
    '/opt/android-studio/jbr',
    '/usr/local/android-studio/jbr',
    ...(home ? [path.join(home, 'android-studio', 'jbr'), path.join(home, '.local', 'share', 'android-studio', 'jbr')] : [])
  ]
}

export class LocalToolchainDetector {
  private static cache: { key: string; at: number; result: LocalToolchainResult } | null = null

  public static async detect(options: LocalToolchainOptions = {}): Promise<LocalToolchainResult> {
    const key = `${options.projectPath ?? ''}|${options.flutterPath ?? ''}`
    const cached = this.cache
    if (!options.force && cached && cached.key === key && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.result
    }

    const runner = options.runner ?? defaultRunner
    const flutterCommand = this.resolveFlutterCommand(options)
    const flutter = await this.detectFlutter(runner, flutterCommand)
    const java = await this.detectJava(runner, flutterCommand)

    const result: LocalToolchainResult = { flutter, java }
    this.cache = { key, at: Date.now(), result }
    return result
  }

  /** Clears the memoized detection (used by tests). */
  public static resetCache(): void {
    this.cache = null
  }

  /**
   * The Flutter executable to invoke: an FVM SDK inside the project, then
   * `airFlutter.flutterPath`, then `flutter` on PATH. Public because the panel's
   * build and run commands have to launch the same SDK detection reports on.
   */
  public static resolveFlutterCommand(options: LocalToolchainOptions = {}): {
    command: string
    source: FlutterSource
    pinnedVersion?: string
  } {
    if (options.projectPath) {
      const fvmNames = process.platform === 'win32' ? ['flutter.bat', 'flutter'] : ['flutter']
      for (const name of fvmNames) {
        const fvmSdk = path.join(options.projectPath, '.fvm', 'flutter_sdk', 'bin', name)
        if (fs.existsSync(fvmSdk)) {
          return { command: fvmSdk, source: 'fvm' }
        }
      }
      const fvmRc = path.join(options.projectPath, '.fvmrc')
      if (fs.existsSync(fvmRc)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(fvmRc, 'utf8'))
          const version = typeof parsed === 'object' && parsed && typeof parsed.flutter === 'string' ? parsed.flutter : null
          if (version) {
            return { command: options.flutterPath || 'flutter', source: 'fvm', pinnedVersion: version }
          }
        } catch {
          // A malformed .fvmrc is simply ignored.
        }
      }
    }
    if (options.flutterPath) {
      return { command: options.flutterPath, source: 'configured' }
    }
    return { command: 'flutter', source: 'path' }
  }

  private static async detectFlutter(
    runner: CommandRunner,
    flutter: { command: string; source: FlutterSource; pinnedVersion?: string }
  ): Promise<LocalFlutterToolchain> {
    if (flutter.pinnedVersion) {
      return { version: flutter.pinnedVersion, channel: null, source: 'fvm' }
    }

    const machine = await runner(flutter.command, ['--version', '--machine'], FLUTTER_TIMEOUT_MS)
    if (!machine.failed) {
      const parsed = parseFlutterMachineJson(machine.stdout || machine.stderr)
      if (parsed) {
        return { version: parsed.version, channel: parsed.channel, source: flutter.source }
      }
    }

    const text = await runner(flutter.command, ['--version'], FLUTTER_TIMEOUT_MS)
    const parsed = parseFlutterVersionText(`${text.stdout}\n${text.stderr}`)
    if (!parsed) {
      return { version: null, channel: null, source: null }
    }
    return { version: parsed.version, channel: parsed.channel, source: flutter.source }
  }

  private static async detectJava(
    runner: CommandRunner,
    flutter: { command: string; source: FlutterSource; pinnedVersion?: string }
  ): Promise<LocalJavaToolchain> {
    // Flutter resolves the Android JDK in this order: `flutter config --jdk-dir`,
    // JAVA_HOME, the Android Studio JBR, then PATH. Mirroring it is far cheaper
    // than `flutter doctor -v` (~12s on a warm machine) and gives the same answer.
    const fromConfig = await this.detectJavaViaFlutter(runner, flutter.command)
    if (fromConfig) return fromConfig

    const onHost = await this.detectJavaOnHost(runner)
    if (onHost.version) return onHost

    // Last resort: Flutter may know about a JDK none of the paths above describe.
    const fromDoctor = await this.detectJavaViaDoctor(runner, flutter.command)
    return fromDoctor ?? onHost
  }

  /** `flutter config --list` names the JDK when the user pinned one; it is the fastest accurate answer. */
  private static async detectJavaViaFlutter(
    runner: CommandRunner,
    flutterCommand: string
  ): Promise<LocalJavaToolchain | null> {
    const config = await runner(flutterCommand, ['config', '--list'], CONFIG_TIMEOUT_MS)
    if (config.failed) return null
    const jdkDir = parseFlutterConfigJdkDir(`${config.stdout}\n${config.stderr}`)
    if (!jdkDir) return null

    const javaBinary = path.join(jdkDir, 'bin', javaBinaryName())
    const probed = await this.probeJava(runner, javaBinary, 'flutter-config')
    return probed
  }

  /** `flutter doctor -v` reports the JDK the Android toolchain builds with. */
  private static async detectJavaViaDoctor(
    runner: CommandRunner,
    flutterCommand: string
  ): Promise<LocalJavaToolchain | null> {
    const doctor = await runner(flutterCommand, ['doctor', '-v'], DOCTOR_TIMEOUT_MS)
    const output = `${doctor.stdout}\n${doctor.stderr}`

    const binary = parseFlutterDoctorJavaBinary(output)
    if (binary) {
      const probed = await this.probeJava(runner, binary, 'flutter-doctor')
      if (probed) return probed
    }

    const parsed = parseFlutterDoctorJavaVersion(output)
    return parsed ? { version: parsed.version, fullVersion: parsed.fullVersion, source: 'flutter-doctor' } : null
  }

  /** JAVA_HOME, then Android Studio's bundled JBR, then whatever `java` resolves to on PATH. */
  private static async detectJavaOnHost(runner: CommandRunner): Promise<LocalJavaToolchain> {
    const javaHome = process.env.JAVA_HOME
    if (javaHome) {
      const probed = await this.probeJava(runner, path.join(javaHome, 'bin', javaBinaryName()), 'java-home')
      if (probed) return probed
    }

    for (const jbrHome of androidStudioJbrCandidates()) {
      const probed = await this.probeJava(runner, path.join(jbrHome, 'bin', javaBinaryName()), 'android-studio')
      if (probed) return probed
    }

    const probed = await this.probeJava(runner, 'java', 'path')
    return probed ?? { version: null, fullVersion: null, source: null }
  }

  private static async probeJava(
    runner: CommandRunner,
    javaBinary: string,
    source: JavaSource
  ): Promise<LocalJavaToolchain | null> {
    const result = await runner(javaBinary, ['-version'], JAVA_TIMEOUT_MS)
    const parsed = parseJavaVersionText(`${result.stdout}\n${result.stderr}`)
    return parsed ? { version: parsed.version, fullVersion: parsed.fullVersion, source } : null
  }
}
