import { execFile } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { AppIdentityStudio } from '../app-identity-studio'
import { FlutterSearchOptions, buildFlutterInvocation, flutterNotFoundMessage, resolveFlutter } from '../pub-health/flutterExecutable'

/**
 * "Build Windows installer": turn the name the user typed into a real setup.exe.
 *
 * The installer takes its three values from the environment, so the display name
 * typed in the studio is the single source for the window title, the executable
 * name, the shortcut, the install folder and the setup file's own name. The
 * executable comes from CMakeLists' BINARY_NAME - what the build actually
 * produced - never from the pubspec package name.
 *
 * Everything here is pure filesystem work plus an injected runner, so the whole
 * flow can be exercised on Linux.
 */

export type InstallerStepStatus = 'ok' | 'added' | 'warn' | 'error'

export interface InstallerStep {
  id: 'platform' | 'iss' | 'iscc' | 'build' | 'package'
  label: string
  status: InstallerStepStatus
  detail: string
}

export interface IsccResolution {
  executable?: string
  source?: 'setting' | 'install-root' | 'path'
  searched: string[]
}

export interface IsccSearchOptions {
  /** `airFlutter.isccPath`. */
  configuredPath?: string
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  exists?: (candidate: string) => boolean
  isDirectory?: (candidate: string) => boolean
}

export interface InstallerPreflight {
  projectPath: string
  appName: string
  appExe: string
  appVersion: string
  issPath: string
  issExists: boolean
  iscc?: IsccResolution
  steps: InstallerStep[]
  /** True when every step before the build is satisfied. */
  ready: boolean
}

export interface InstallerBuildRequest {
  projectPath: string
  /** The display name exactly as the user typed it. */
  displayName?: string
  iscc?: IsccSearchOptions
  flutter?: FlutterSearchOptions
  runner?: InstallerRunner
  onProgress?: (step: InstallerStep) => void
}

export interface InstallerProcessResult {
  exitCode: number
  stdout: string
  stderr: string
  errorMessage?: string
}

export type InstallerRunner = (
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  verbatim: boolean
) => Promise<InstallerProcessResult>

export interface InstallerBuildResult {
  ok: boolean
  steps: InstallerStep[]
  installerPath?: string
  errors: string[]
}

/** The one-line fix when Inno Setup is not installed. */
export const ISCC_MISSING_MESSAGE =
  'Inno Setup 6 was not found. Install it with: winget install -e --id JRSoftware.InnoSetup'

const ISCC_NAME = 'ISCC.exe'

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

/** The usual Inno Setup 6 install locations, in the order worth trying. */
export function isccInstallRoots(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== 'win32') return []
  const roots: string[] = []
  const programFilesX86 = (env['ProgramFiles(x86)'] ?? '').trim()
  const programFiles = (env.ProgramFiles ?? '').trim()
  const localAppData = (env.LOCALAPPDATA ?? '').trim()
  if (programFilesX86) roots.push(path.win32.join(programFilesX86, 'Inno Setup 6'))
  if (programFiles) roots.push(path.win32.join(programFiles, 'Inno Setup 6'))
  if (localAppData) roots.push(path.win32.join(localAppData, 'Programs', 'Inno Setup 6'))
  return roots
}

/**
 * Finds ISCC.exe the same way the Flutter SDK is found: the setting first, the
 * usual install roots, then PATH. Nothing is spawned here.
 */
export function findIscc(options: IsccSearchOptions = {}): IsccResolution {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const exists = options.exists ?? defaultExists
  const isDirectory = options.isDirectory ?? defaultIsDirectory
  const pathImpl = platform === 'win32' ? path.win32 : path.posix
  const searched: string[] = []

  const configured = (options.configuredPath ?? '').trim()
  if (configured) {
    const candidates = isDirectory(configured)
      ? [pathImpl.join(configured, ISCC_NAME), pathImpl.join(configured, 'ISCC.exe')]
      : [configured]
    for (const candidate of candidates) {
      if (exists(candidate)) return { executable: candidate, source: 'setting', searched }
    }
    searched.push(`airFlutter.isccPath = ${configured} (not found)`)
  } else {
    searched.push('airFlutter.isccPath (not set)')
  }

  for (const root of isccInstallRoots(env, platform)) {
    const candidate = pathImpl.join(root, ISCC_NAME)
    if (exists(candidate)) return { executable: candidate, source: 'install-root', searched }
    searched.push(candidate)
  }

  for (const directory of (env.PATH ?? '').split(pathImpl.delimiter).filter(Boolean)) {
    const candidate = pathImpl.join(directory, ISCC_NAME)
    if (exists(candidate)) return { executable: candidate, source: 'path', searched }
  }
  searched.push(`PATH (${(env.PATH ?? '').split(pathImpl.delimiter).filter(Boolean).length} entries)`)

  return { searched }
}

/** One line, naming every place it looked, instead of a spawn error. */
export function isccMissingMessage(resolution: IsccResolution): string {
  const tried = resolution.searched.length ? ` Looked in: ${resolution.searched.join('; ')}.` : ''
  return `${ISCC_MISSING_MESSAGE}.${tried}`
}

/** The pubspec version without its build number: `1.2.3+4` becomes `1.2.3`. */
export function readPubspecVersion(pubspec: string): string | undefined {
  const match = pubspec.match(/^version:\s*([0-9]+(?:\.[0-9]+)*)(?:\+[0-9A-Za-z.-]+)?\s*$/m)
  return match ? match[1] : undefined
}

/** The pubspec package name. */
export function readPubspecName(pubspec: string): string | undefined {
  const match = pubspec.match(/^name:\s*([A-Za-z0-9_]+)\s*$/m)
  return match ? match[1] : undefined
}

function readFileOrEmpty(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

/**
 * The executable name the Windows build produces: BINARY_NAME from
 * windows/CMakeLists.txt, which is what the rename writes and what the build
 * emits. The pubspec package name is only a fallback for a project that has no
 * Windows CMakeLists yet.
 */
export function readWindowsExeName(projectPath: string): string {
  const cmake = readFileOrEmpty(path.join(projectPath, 'windows', 'CMakeLists.txt'))
  const binary = AppIdentityStudio.extractBinaryName(cmake) || AppIdentityStudio.extractCMakeProjectName(cmake)
  if (binary) return binary
  const pubspec = readFileOrEmpty(path.join(projectPath, 'pubspec.yaml'))
  return AppIdentityStudio.sanitizeCMakeName(readPubspecName(pubspec) || 'app')
}

/** The display name the project currently carries, from Runner.rc. */
export function readWindowsDisplayName(projectPath: string): string {
  const rc = readFileOrEmpty(path.join(projectPath, 'windows', 'runner', 'Runner.rc'))
  const product = rc.match(/VALUE\s+"ProductName"\s*,\s*"([^"]*)"/)
  if (product && product[1].trim()) return product[1]
  const pubspec = readFileOrEmpty(path.join(projectPath, 'pubspec.yaml'))
  return readPubspecName(pubspec) || 'App'
}

/** The installer script, in the shape the generated Windows workflows use. */
export function buildIssContent(values: { appName: string; appExe: string; appVersion: string }): string {
  const appName = values.appName || 'App'
  return `; Generated by Air Flutter - the three values come from the environment the
; build passes in, so the name typed in App Identity Studio is the only source.
#define AppName GetEnv('APP_NAME')
#define AppExe GetEnv('APP_EXE')
#define AppVersion GetEnv('APP_VERSION')

[Setup]
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppName}
DefaultDirName={autopf}\\{#AppName}
DefaultGroupName={#AppName}
UninstallDisplayName={#AppName}
UninstallDisplayIcon={app}\\{#AppExe}
OutputBaseFilename={#AppName}-{#AppVersion}-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\\..\\build\\windows\\x64\\runner\\Release\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\\{#AppName}"; Filename: "{app}\\{#AppExe}"
Name: "{autodesktop}\\{#AppName}"; Filename: "{app}\\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
`
}

/** Where the build puts the executable the installer packages. */
export function releaseDirectory(projectPath: string): string {
  return path.join(projectPath, 'build', 'windows', 'x64', 'runner', 'Release')
}

/**
 * Everything that can be checked before anything runs: the platform, the
 * installer script (present or generated), and ISCC.
 */
export function preflightInstaller(
  projectPath: string,
  options: { displayName?: string; iscc?: IsccSearchOptions } = {}
): InstallerPreflight {
  const steps: InstallerStep[] = []

  const windowsRunner = fs.existsSync(path.join(projectPath, 'windows', 'runner'))
  steps.push({
    id: 'platform',
    label: 'Windows platform',
    status: windowsRunner ? 'ok' : 'error',
    detail: windowsRunner
      ? 'windows/runner exists.'
      : 'This project has no Windows platform. Run "flutter create --platforms=windows ." first.'
  })

  const installerDir = path.join(projectPath, 'windows', 'installer')
  const existing = fs.existsSync(installerDir)
    ? fs.readdirSync(installerDir).filter(name => name.toLowerCase().endsWith('.iss'))
    : []
  const issPath = existing.length > 0
    ? path.join(installerDir, existing[0])
    : path.join(installerDir, 'air-flutter.iss')
  steps.push({
    id: 'iss',
    label: 'Installer script',
    status: existing.length > 0 ? 'ok' : 'added',
    detail: existing.length > 0
      ? `Using windows/installer/${existing[0]}.`
      : 'windows/installer/air-flutter.iss will be created.'
  })

  const iscc = findIscc(options.iscc)
  steps.push({
    id: 'iscc',
    label: 'Inno Setup compiler',
    status: iscc.executable ? 'ok' : 'error',
    detail: iscc.executable
      ? `${iscc.executable} (${iscc.source === 'setting' ? 'airFlutter.isccPath' : iscc.source === 'path' ? 'PATH' : 'install folder'}).`
      : isccMissingMessage(iscc)
  })

  const appName = (options.displayName ?? '').trim() || readWindowsDisplayName(projectPath)
  const appExe = readWindowsExeName(projectPath)
  const appVersion = readPubspecVersion(readFileOrEmpty(path.join(projectPath, 'pubspec.yaml'))) || '1.0.0'

  return {
    projectPath,
    appName,
    appExe,
    appVersion,
    issPath,
    issExists: existing.length > 0,
    iscc,
    steps,
    ready: windowsRunner && Boolean(iscc.executable)
  }
}

function defaultRunner(): InstallerRunner {
  return (command, args, cwd, env, verbatim) =>
    new Promise(resolve => {
      execFile(
        command,
        args,
        { cwd, env, timeout: 15 * 60 * 1000, maxBuffer: 20 * 1024 * 1024, windowsHide: true, windowsVerbatimArguments: verbatim },
        (error, stdout, stderr) => {
          const exitCode = error
            ? typeof (error as NodeJS.ErrnoException).code === 'number'
              ? ((error as unknown as { code: number }).code)
              : 1
            : 0
          resolve({ exitCode, stdout: stdout || '', stderr: stderr || '', errorMessage: error ? error.message : undefined })
        }
      )
    })
}

/**
 * Builds the Windows release and wraps it in a setup.exe.
 *
 * The order is deliberate: nothing is compiled or packaged until the platform
 * and ISCC both exist, and a failed `flutter build` stops before ISCC, so a
 * half-written installer is never produced from a stale build directory.
 */
export async function buildWindowsInstaller(request: InstallerBuildRequest): Promise<InstallerBuildResult> {
  const { projectPath } = request
  const runner = request.runner ?? defaultRunner()
  const progress = request.onProgress ?? (() => undefined)
  const steps: InstallerStep[] = []
  const errors: string[] = []

  const pre = preflightInstaller(projectPath, { displayName: request.displayName, iscc: request.iscc })
  for (const step of pre.steps) {
    steps.push(step)
    progress(step)
  }
  if (!pre.ready) {
    for (const step of pre.steps) {
      if (step.status === 'error') errors.push(step.detail)
    }
    return { ok: false, steps, errors }
  }

  // The installer script is written only when the project has none: an existing
  // one is the user's, and rewriting it would throw away their customisations.
  if (!pre.issExists) {
    try {
      fs.mkdirSync(path.dirname(pre.issPath), { recursive: true })
      fs.writeFileSync(pre.issPath, buildIssContent({ appName: pre.appName, appExe: pre.appExe, appVersion: pre.appVersion }), 'utf8')
      const step: InstallerStep = {
        id: 'iss',
        label: 'Installer script',
        status: 'added',
        detail: `Created ${path.relative(projectPath, pre.issPath).replace(/\\/g, '/')}.`
      }
      steps.push(step)
      progress(step)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const step: InstallerStep = { id: 'iss', label: 'Installer script', status: 'error', detail: `Could not write the installer script: ${message}` }
      steps.push(step)
      progress(step)
      return { ok: false, steps, errors: [step.detail] }
    }
  }

  // 1. the Flutter build
  const resolution = resolveFlutter(request.flutter)
  if (!resolution.executable) {
    const step: InstallerStep = { id: 'build', label: 'Flutter build', status: 'error', detail: flutterNotFoundMessage(resolution) }
    steps.push(step)
    progress(step)
    return { ok: false, steps, errors: [step.detail] }
  }
  const flutterInvocation = buildFlutterInvocation(resolution.executable, ['build', 'windows', '--release'])
  const buildStep: InstallerStep = { id: 'build', label: 'Flutter build', status: 'ok', detail: 'flutter build windows --release' }
  const build = await runner(flutterInvocation.command, flutterInvocation.args, projectPath, process.env, flutterInvocation.windowsVerbatimArguments)
  if (build.exitCode !== 0) {
    buildStep.status = 'error'
    buildStep.detail = `flutter build windows --release failed: ${(build.stderr || build.stdout || build.errorMessage || '').trim().split(/\r?\n/).slice(-3).join(' ')}`
    steps.push(buildStep)
    progress(buildStep)
    return { ok: false, steps, errors: [buildStep.detail] }
  }
  steps.push(buildStep)
  progress(buildStep)

  // 2. the installer, with the three values the script reads
  const iscc = pre.iscc!.executable!
  const env = { ...process.env, APP_NAME: pre.appName, APP_EXE: `${pre.appExe}.exe`, APP_VERSION: pre.appVersion }
  const packageStep: InstallerStep = { id: 'package', label: 'Installer', status: 'ok', detail: 'ISCC' }
  const packaged = await runner(iscc, [path.basename(pre.issPath)], path.dirname(pre.issPath), env, false)
  if (packaged.exitCode !== 0) {
    packageStep.status = 'error'
    packageStep.detail = `ISCC failed: ${(packaged.stderr || packaged.stdout || packaged.errorMessage || '').trim().split(/\r?\n/).slice(-3).join(' ')}`
    steps.push(packageStep)
    progress(packageStep)
    return { ok: false, steps, errors: [packageStep.detail] }
  }

  const produced = path.join(path.dirname(pre.issPath), 'Output', `${pre.appName}-${pre.appVersion}-setup.exe`)
  packageStep.detail = produced
  steps.push(packageStep)
  progress(packageStep)
  return { ok: true, steps, installerPath: produced, errors }
}
