import { execFile, spawn, ChildProcess } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'
import {
  buildMirrorAudioArguments,
  buildMirrorStatsArguments,
  buildMirrorTuningArguments,
  DEFAULT_DEVICE_SKIN,
  filterScrcpyArgumentsWithDropped,
  MIRROR_DISPLAY_BUFFER_MS,
  MirrorLaunchPreferences,
  parseScrcpyHelpOptions
} from '../mirror-profile'
import { MirrorStatsParser, MirrorStatsUpdate } from '../mirror-stats'
import { adbMetrics } from '../diagnostics/adb-metrics'
import { MirrorDiagnostics, parsePanelRefreshRate } from '../diagnostics/mirror-diagnostics'
import { markMirrorSessionEnded, markMirrorSessionStarted } from '../diagnostics/mirror-session-state'
import { logLine } from '../../infra/extension-log'
import { FloatingMirrorWrapper } from './floatingWrapper'

export interface MirrorOptions extends Partial<MirrorLaunchPreferences> {
  /** Turn the phone display off and keep it off for the whole session. */
  displayOff?: boolean
  /** Start an app by package name once mirroring is live. */
  startApp?: string
  /**
   * Send keys as a simulated physical keyboard (Android UHID) instead of
   * through the Android input API. Required for per-keystroke language
   * switching on the computer keyboard.
   */
  hardwareKeyboard?: boolean
  /** Mirror into a separate Android virtual display. */
  wirelessDisplay?: boolean
  /**
   * Ask scrcpy to print its fps / skipped-frame counter so the panel can show
   * what the link is actually delivering. Off unless the debug setting is on.
   */
  stats?: boolean
}

export class ScreenMirrorManager {
  private scrcpyExecutable: string | undefined
  private activeProcesses: Map<string, ChildProcess> = new Map()
  private screenOffDevices: Set<string> = new Set()
  private activeSessions: Map<string, { executable: string; args: string[]; adbPath: string; floating?: boolean }> = new Map()
  private lastActiveSerial: string | undefined
  private orphanPids: number[] = []
  private readonly _onMirroringStateChanged = new vscode.EventEmitter<{ isMirroring: boolean; serial?: string }>()
  public readonly onMirroringStateChanged = this._onMirroringStateChanged.event
  /**
   * Long options each scrcpy executable advertises, from one `--help` read per
   * path. `undefined` records a probe that could not answer, so it is not
   * retried on every launch.
   */
  private scrcpyOptions = new Map<string, Set<string> | undefined>()
  /** The phone's panel refresh rate, read once per session before the stream starts. */
  private panelRates = new Map<string, number | undefined>()
  /**
   * The one-line readout in the Air Flutter output channel. Runs only while a
   * mirror session is live, so normal logs stay quiet.
   */
  private readonly diagnostics = new MirrorDiagnostics(
    line => logLine(line),
    windowMs => adbMetrics.consume(windowMs)
  )
  private readonly _onMirrorStats = new vscode.EventEmitter<{ serial: string } & MirrorStatsUpdate>()
  public readonly onMirrorStats = this._onMirrorStats.event

  constructor(private readonly context: vscode.ExtensionContext) {}

  public async start(
    deviceSerial: string,
    deviceName: string,
    adbPath: string,
    options: MirrorOptions = {}
  ): Promise<void> {
    if (!/^[A-Za-z0-9._:-]+$/.test(deviceSerial)) {
      throw new Error('Invalid Android device serial.')
    }

    const executable = await this.getScrcpyExecutable()
    await this.samplePanelRefreshRate(adbPath, deviceSerial)
    const args = await this.supportedScrcpyArguments(
      executable,
      [
        ...this.getScrcpyArguments(deviceSerial, deviceName, options, this.panelRates.get(deviceSerial)),
        ...this.getExtraArguments(),
        ...this.getStatsArguments(options)
      ]
    )

    if (options.displayMode === 'floating') {
      const floatingArgs = args.filter(a => a !== '--always-on-top')
      if (!floatingArgs.includes('--window-borderless')) {
        floatingArgs.push('--window-borderless')
      }
      await this.launchFloatingWrapper(
        executable,
        floatingArgs,
        adbPath,
        deviceSerial,
        deviceName,
        options.deviceSkin || DEFAULT_DEVICE_SKIN
      )
      return
    }

    await this.launchScrcpy(executable, args, adbPath, deviceSerial)
  }

  /**
   * Streams the phone into a virtual display the computer owns: the physical
   * panel stays off while the desktop window shows a fully usable screen.
   */
  public async startWirelessDisplay(
    deviceSerial: string,
    deviceName: string,
    adbPath: string,
    options: MirrorOptions = {}
  ): Promise<void> {
    if (!/^[A-Za-z0-9._:-]+$/.test(deviceSerial)) {
      throw new Error('Invalid Android device serial.')
    }

    const executable = await this.getScrcpyExecutable()
    await this.samplePanelRefreshRate(adbPath, deviceSerial)
    const tuningArgs = this.getTuningArguments(options, this.panelRates.get(deviceSerial))
    const audioArgs = this.getAudioArguments(options)

    const args: string[] = [
      '--serial',
      deviceSerial,
      '--new-display',
      '--video-codec=h264',
      ...tuningArgs,
      '--always-on-top',
      // The virtual display is the point of this mode, but the physical panel
      // has to go dark too, otherwise the phone stays lit on the desk.
      '--turn-screen-off',
      // The virtual display has no taskbar of its own; let the mirrored window
      // reach the phone's navigation buttons without touching the physical
      // panel, which would wake it.
      '--no-vd-system-decorations',
      '--window-title',
      `Air Flutter - ${deviceName} (phone display off)`
    ]

    args.push(...audioArgs)
    args.push(...this.getExtraArguments())
    args.push(...this.getStatsArguments(options))
    if (options.startApp) {
      args.push(`--start-app=${options.startApp}`)
    }

    await this.launchScrcpy(
      executable,
      await this.supportedScrcpyArguments(executable, args),
      adbPath,
      deviceSerial
    )
  }

  private getScrcpyArguments(
    deviceSerial: string,
    deviceName: string,
    options: MirrorOptions,
    panelHz?: number
  ): string[] {
    const tuningArgs = this.getTuningArguments(options, panelHz)
    const audioArgs = this.getAudioArguments(options)
    const alwaysOnTop = options.alwaysOnTop !== false
    const args: string[] = [
      '--serial',
      deviceSerial,
      '--video-codec=h264',
      ...tuningArgs,
      '--stay-awake',
      '--window-title',
      `Air Flutter - ${deviceName}`
    ]

    if (alwaysOnTop) {
      args.push('--always-on-top')
    }
    if (options.borderless) {
      args.push('--window-borderless')
    }
    if (options.displayOff) {
      args.push('--turn-screen-off')
    }
    if (options.hardwareKeyboard) {
      // The Android input API maps the computer's keys to the device's active
      // input method, so foreign layouts never reach the app. A simulated HID
      // keyboard delivers real keystrokes, so the device treats them like a
      // physical keyboard and switches language per keystroke.
      args.push('--keyboard=uhid')
    }
    if (options.startApp) {
      args.push(`--start-app=${options.startApp}`)
    }
    args.push(...audioArgs)
    return args
  }

  /**
   * Extra scrcpy arguments from settings, so a different bitrate, size or codec
   * can be tried without a rebuild. Probe-filtered like everything else.
   */
  private getExtraArguments(): string[] {
    const raw = vscode.workspace
      .getConfiguration('airFlutter')
      .get<string>('mirroringExtraArguments', '')
      .trim()
    if (!raw) {
      return []
    }
    return raw.split(/\s+/).filter(Boolean)
  }

  /**
   * Reads the panel refresh rate once, before the video starts.
   *
   * Without it a frame rate has no meaning: 38 fps on a 60 Hz panel is a
   * different problem from 38 fps on a panel that is itself running at 40. One
   * adb call before the stream starts costs nothing and it is never repeated
   * during the session.
   */
  private async samplePanelRefreshRate(adbPath: string, deviceSerial: string): Promise<void> {
    if (this.panelRates.has(deviceSerial)) {
      return
    }
    this.panelRates.set(deviceSerial, undefined)
    try {
      const output = await new Promise<string>(resolve => {
        execFile(
          adbPath,
          [
            '-s',
            deviceSerial,
            'shell',
            // Several sources, because no single one is present on every
            // Android version: the active display mode's fps is the number we
            // want, mRefreshRate is the old name for it, and peak_refresh_rate
            // is a user setting that can also be null.
            'dumpsys display | grep -m2 -oE "(mRefreshRate|fps|refreshRate)=[0-9.]+" | head -2; ' +
              'dumpsys SurfaceFlinger | grep -m1 -oE "refresh-rate [0-9.]+"; ' +
              'settings get system peak_refresh_rate'
          ],
          { windowsHide: true, timeout: 8000 },
          (error, stdout) => resolve(error ? '' : String(stdout || ''))
        )
      })
      const value = parsePanelRefreshRate(output)
      if (value !== undefined) {
        this.panelRates.set(deviceSerial, value)
      }
    } catch {
      // A panel rate we cannot read is simply left out of the line.
    }
  }

  /**
   * Drops every argument the executable does not advertise.
   *
   * A flag an older scrcpy does not know makes it exit at startup with
   * "unknown option", which is a mirror that does not start at all. The probe
   * is one `--help` read per executable path, cached for the session.
   */
  private async supportedScrcpyArguments(executable: string, args: string[]): Promise<string[]> {
    const supported = await this.getSupportedScrcpyOptions(executable)
    const { args: filtered, dropped } = filterScrcpyArgumentsWithDropped(args, supported)
    // The exact command line, once per session: every later report can then say
    // what was actually passed rather than what the code intended to pass.
    logLine(`mirror: ${executable} ${filtered.join(' ')}`)
    if (dropped.length > 0) {
      // Silent omission is what made "is --max-fps even reaching the phone?"
      // unanswerable. If this scrcpy does not advertise a flag, it is named.
      logLine(`mirror: this scrcpy does not advertise ${dropped.join(', ')} - not passed`)
    }
    return filtered
  }

  private async getSupportedScrcpyOptions(executable: string): Promise<Set<string> | undefined> {
    if (this.scrcpyOptions.has(executable)) {
      return this.scrcpyOptions.get(executable)
    }

    const help = await new Promise<string | undefined>(resolve => {
      execFile(
        executable,
        ['--help'],
        { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024 },
        (error, stdout, stderr) => {
          const text = `${stdout || ''}\n${stderr || ''}`
          // Some builds exit non-zero after printing help, so the text decides.
          resolve(text.trim() ? text : undefined)
        }
      )
    })

    const options = help ? parseScrcpyHelpOptions(help) : undefined
    this.scrcpyOptions.set(executable, options && options.size > 0 ? options : undefined)
    return options && options.size > 0 ? options : undefined
  }

  private getTuningArguments(options: MirrorOptions, panelHz?: number): string[] {
    if (options.performanceProfile) {
      return buildMirrorTuningArguments(options.performanceProfile, panelHz)
    }
    const configuration = vscode.workspace.getConfiguration('airFlutter')
    return [
      `--max-size=${configuration.get<number>('mirroringMaxSize', 1600)}`,
      `--max-fps=${configuration.get<number>('mirroringMaxFps', 60)}`,
      `--video-bit-rate=${configuration.get<string>('mirroringVideoBitRate', '6M')}`,
      `--video-buffer=${MIRROR_DISPLAY_BUFFER_MS}`,
      '--hwdec=auto'
    ]
  }

  /**
   * scrcpy's fps counter goes to stderr, which the launch path already reads,
   * so the readout costs one flag and no extra adb traffic on the Wi-Fi link.
   */
  private getStatsArguments(options: MirrorOptions): string[] {
    // Always on: the diagnostics line needs the frame rate to be useful, and
    // the flag only makes scrcpy print one counter line per second. The panel
    // readout that shows those numbers is still behind the mirroringStats
    // setting; the probe drops the flag on a scrcpy that does not list it.
    return buildMirrorStatsArguments(options.stats ?? true)
  }

  private getAudioArguments(options: MirrorOptions): string[] {
    if (options.audioRoute) {
      return buildMirrorAudioArguments(options.audioRoute)
    }
    return vscode.workspace.getConfiguration('airFlutter').get<boolean>('mirroringAudio', false)
      ? ['--audio-source=output']
      : ['--no-audio']
  }

  /** Opens the device's physical-keyboard layout picker so the mapping can be set. */
  public async configureHardwareKeyboardLayout(adbPath: string, serial: string): Promise<void> {
    if (!/^[A-Za-z0-9._:-]+$/.test(serial)) {
      throw new Error('Invalid Android device serial.')
    }

    await new Promise<void>((resolve, reject) => {
      execFile(
        adbPath,
        ['-s', serial, 'shell', 'am', 'start', '-a', 'android.settings.HARD_KEYBOARD_SETTINGS'],
        { windowsHide: true, timeout: 15000 },
        error => (error ? reject(error) : resolve())
      )
    })
  }

  private async launchFloatingWrapper(
    executable: string,
    args: string[],
    adbPath: string,
    deviceSerial: string,
    deviceName: string,
    skinId: NonNullable<MirrorOptions['deviceSkin']>
  ): Promise<void> {
    this.terminateExisting(deviceSerial)
    const child = await FloatingMirrorWrapper.launch({
      extensionPath: this.context.extensionPath,
      scrcpyExecutable: executable,
      scrcpyArgs: args,
      adbPath,
      deviceSerial,
      deviceName,
      skinId
    })
    this.registerActiveChild(child, executable, args, adbPath, deviceSerial, true)
  }

  /**
   * Starts scrcpy and only reports success once it is still running.
   *
   * A spawn event only says the process was created: scrcpy exits within a
   * second or two when it cannot reach the phone, cannot parse an argument or
   * finds a second instance, and the old code had already resolved by then, so
   * a failed launch showed up in the panel as a running mirror. The stderr it
   * wrote was thrown away. Now an early exit rejects with that stderr, and the
   * window is short enough that a real session is never held up.
   */
  private launchScrcpy(
    executable: string,
    args: string[],
    adbPath: string,
    deviceSerial: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.terminateExisting(deviceSerial)

      const child = spawn(executable, args, {
        windowsHide: true,
        // stdout is piped as well as stderr: scrcpy's fps counter is a log
        // line, and which of the two streams carries it depends on the build.
        // Reading only stderr is why the readout said "fps n/a" on his machine.
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ADB: adbPath }
      })

      let stderr = ''
      let settled = false
      const statsEnabled = args.includes('--print-fps')
      this.diagnostics.setStatsAvailable(statsEnabled)
      const statsParser = statsEnabled ? new MirrorStatsParser() : undefined
      const stdoutStream = child.stdout
      if (stdoutStream && statsParser) {
        stdoutStream.setEncoding?.('utf8')
        stdoutStream.on('data', (chunk: string | Buffer) => {
          const update = statsParser.feed(String(chunk))
          if (update) {
            this.diagnostics.updateStats(update)
            this._onMirrorStats.fire({ serial: deviceSerial, ...update })
          }
        })
      }
      const stderrStream = child.stderr
      if (stderrStream) {
        stderrStream.setEncoding?.('utf8')
        stderrStream.on('data', (chunk: string | Buffer) => {
          const text = String(chunk)
          if (stderr.length < 8000) stderr += text
          if (statsParser) {
            const update = statsParser.feed(text)
            if (update) {
              this.diagnostics.updateStats(update)
              this._onMirrorStats.fire({ serial: deviceSerial, ...update })
            }
          }
        })
      }

      const describe = (fallback: string): string => {
        const text = stderr.trim().split(/\r?\n/).filter(Boolean).pop()
        return text ? `${fallback} ${text}` : fallback
      }

      let graceTimer: NodeJS.Timeout | undefined
      const settle = (error?: Error): void => {
        if (settled) return
        settled = true
        if (graceTimer) clearTimeout(graceTimer)
        if (error) reject(error)
        else resolve()
      }

      // scrcpy that survives this window is a session; one that exits inside it
      // never started.
      graceTimer = setTimeout(() => {
        this.registerActiveChild(child, executable, args, adbPath, deviceSerial)
        settle()
      }, 2500)

      child.once('error', error => {
        settle(new Error(`scrcpy could not be started (${error.message}). Select the scrcpy executable and try again.`))
      })
      child.once('exit', (code, signal) => {
        if (settled) return
        settle(
          new Error(
            describe(
              `scrcpy exited immediately (${signal ? `signal ${signal}` : `code ${code}`}) without starting a mirror.`
            )
          )
        )
      })
    })
  }

  private terminateExisting(deviceSerial: string): void {
    const existing = this.activeProcesses.get(deviceSerial)
    if (existing) {
      this.killSession(existing, deviceSerial)
      this.activeProcesses.delete(deviceSerial)
      this.activeSessions.delete(deviceSerial)
    }
  }

  /**
   * Ends a session, process tree included.
   *
   * Floating mode runs scrcpy inside the PowerShell frame host, so killing the
   * child this manager holds only closed the frame: the scrcpy window kept
   * running and its adb connection stayed open. On Windows the whole tree is
   * killed instead, which is the only handle we have on the nested process.
   */
  private killSession(child: ChildProcess, deviceSerial: string): void {
    const session = this.activeSessions.get(deviceSerial)
    const pid = child.pid
    if (session?.floating && typeof pid === 'number' && process.platform === 'win32') {
      try {
        execFile('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true }, () => undefined)
      } catch {
        // fall through to the plain kill below
      }
      return
    }
    if (typeof pid === 'number') {
      this.orphanPids.push(pid)
    }
    try {
      child.kill()
    } catch {
      // ignore
    }
  }

  private registerActiveChild(
    child: ChildProcess,
    executable: string,
    args: string[],
    adbPath: string,
    deviceSerial: string,
    floating = false
  ): void {
    this.activeProcesses.set(deviceSerial, child)
    this.activeSessions.set(deviceSerial, { executable, args: [...args], adbPath, floating })
    if (args.includes('--turn-screen-off')) {
      this.screenOffDevices.add(deviceSerial)
    } else {
      this.screenOffDevices.delete(deviceSerial)
    }
    this.lastActiveSerial = deviceSerial
    markMirrorSessionStarted()
    this.diagnostics.start(deviceSerial, this.panelRates.get(deviceSerial))
    this._onMirroringStateChanged.fire({ isMirroring: true, serial: deviceSerial })
    child.once('exit', () => {
      if (floating && process.platform === 'win32') {
        // The frame closed on its own: take any scrcpy it left with it.
        const pid = child.pid
        if (typeof pid === 'number') {
          execFile('taskkill', ['/T', '/PID', String(pid)], { windowsHide: true }, () => undefined)
        }
      }
      if (this.activeProcesses.get(deviceSerial) === child) {
        this.activeProcesses.delete(deviceSerial)
        this.activeSessions.delete(deviceSerial)
        this.screenOffDevices.delete(deviceSerial)
        if (this.lastActiveSerial === deviceSerial) {
          this.lastActiveSerial = this.activeProcesses.keys().next().value
        }
        if (this.activeProcesses.size === 0) {
          this.diagnostics.stop()
          markMirrorSessionEnded()
        }
        this._onMirroringStateChanged.fire({ isMirroring: this.activeProcesses.size > 0, serial: deviceSerial })
      }
    })
  }

  /**
   * Stops mirroring sessions. If deviceSerial is omitted, stops all sessions.
   */
  public async stop(deviceSerial?: string): Promise<boolean> {
    let stoppedAny = false

    if (deviceSerial && this.activeProcesses.has(deviceSerial)) {
      const proc = this.activeProcesses.get(deviceSerial)
      if (proc) {
        this.killSession(proc, deviceSerial)
        stoppedAny = true
      }
      this.activeProcesses.delete(deviceSerial)
      this.activeSessions.delete(deviceSerial)
      this.screenOffDevices.delete(deviceSerial)
      if (this.lastActiveSerial === deviceSerial) {
        this.lastActiveSerial = this.activeProcesses.keys().next().value
      }
    } else {
      for (const [serial, proc] of this.activeProcesses) {
        this.killSession(proc, serial)
        stoppedAny = true
      }
      this.activeProcesses.clear()
      this.activeSessions.clear()
      this.screenOffDevices.clear()
      this.lastActiveSerial = undefined
    }

    // Ensure any orphaned scrcpy/wrapper processes are terminated — only the ones this
    // process tree launched, never unrelated scrcpy instances the user started.
    const orphans = this.orphanPids
    this.orphanPids = []
    if (process.platform === 'win32') {
      for (const pid of orphans) {
        try {
          await new Promise<void>((resolve) => {
            execFile('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true }, (error) => {
              if (!error) {
                stoppedAny = true
              }
              resolve()
            })
          })
        } catch {
          // ignore
        }
      }
    } else {
      for (const pid of orphans) {
        try {
          process.kill(pid, 'SIGTERM')
          stoppedAny = true
        } catch {
          // ignore
        }
      }
    }

    if (this.activeProcesses.size === 0) {
      this.diagnostics.stop()
    }
    this._onMirroringStateChanged.fire({ isMirroring: this.activeProcesses.size > 0 })
    return stoppedAny
  }

  public isMirroring(deviceSerial?: string): boolean {
    if (deviceSerial) {
      return this.activeProcesses.has(deviceSerial)
    }
    return this.activeProcesses.size > 0
  }

  public getActiveDeviceSerial(): string | undefined {
    return this.lastActiveSerial
  }

  public wasPhysicalDisplayTurnedOff(deviceSerial: string): boolean {
    return this.screenOffDevices.has(deviceSerial)
  }

  public markPhysicalDisplayOn(deviceSerial: string): void {
    this.screenOffDevices.delete(deviceSerial)
  }

  public markPhysicalDisplayOff(deviceSerial: string): void {
    this.screenOffDevices.add(deviceSerial)
  }

  public async restartWithPhysicalDisplayOff(deviceSerial: string): Promise<void> {
    const session = this.activeSessions.get(deviceSerial)
    if (!session) {
      throw new Error('No active mirror session was found for this device.')
    }
    const args = session.args.includes('--turn-screen-off')
      ? [...session.args]
      : [...session.args, '--turn-screen-off']
    await this.launchScrcpy(session.executable, args, session.adbPath, deviceSerial)
  }

  public async selectScrcpyExecutable(): Promise<string | undefined> {
    const selectedFiles = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      openLabel: 'Select scrcpy executable',
      filters: process.platform === 'win32'
        ? { 'scrcpy executable': ['exe'] }
        : undefined
    })

    if (!selectedFiles || !selectedFiles[0]) {
      return undefined
    }

    const selectedPath = selectedFiles[0].fsPath
    await this.verifyScrcpy(selectedPath)
    await vscode.workspace
      .getConfiguration('airFlutter')
      .update('scrcpyPath', selectedPath, vscode.ConfigurationTarget.Global)
    this.scrcpyExecutable = selectedPath
    return selectedPath
  }

  private async getScrcpyExecutable(): Promise<string> {
    if (this.scrcpyExecutable) {
      return this.scrcpyExecutable
    }

    const configuredPath = vscode.workspace
      .getConfiguration('airFlutter')
      .get<string>('scrcpyPath', '')
      .trim()
    const executableName = process.platform === 'win32' ? 'scrcpy.exe' : 'scrcpy'
    const candidates = [
      configuredPath,
      path.join(this.context.extensionPath, 'bin', executableName),
      'scrcpy'
    ].filter(Boolean)

    for (const candidate of Array.from(new Set(candidates))) {
      const executable =
        fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()
          ? path.join(candidate, executableName)
          : candidate
      try {
        await this.verifyScrcpy(executable)
        this.scrcpyExecutable = executable
        return executable
      } catch {
        // Try the next configured or discoverable executable.
      }
    }

    throw new Error(
      'scrcpy was not found. Use “Air Flutter: Select scrcpy Executable” and choose scrcpy.exe.'
    )
  }

  private verifyScrcpy(executable: string): Promise<void> {
    return new Promise((resolve, reject) => {
      execFile(
        executable,
        ['--version'],
        { windowsHide: true, timeout: 5000 },
        error => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        }
      )
    })
  }
}
