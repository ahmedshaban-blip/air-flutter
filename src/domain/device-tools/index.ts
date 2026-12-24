import { execFile, ChildProcess } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import * as globalStateKeys from '../../config/global-state-keys'
import { getCommonADBPaths } from '../adb-resolver/adb-path'
import { AndroidDevice, AndroidDeviceManager } from '../android-device-manager'
import { isEmulatorSerial, isWirelessSerial } from '../device-kind'
import {
  SelectionCandidate,
  readSelectedSerial,
  resolveDeviceSelection,
  preferredDevice
} from './device-selection'

export * from './device-selection'

/** The minimum a device has to say to be a target. */
export interface SelectableDevice {
  id: string
  state: string
  transport?: string
}

/**
 * Picks the one phone every entry point should act on.
 *
 * The wireless phone is preferred, because that is the phone the panel works
 * with cable-free. When the choice is ambiguous this returns undefined instead
 * of the first device some listing happened to return, so no caller silently
 * acts on a phone the user did not pick; the caller then asks the user to
 * choose instead of guessing.
 */
export function selectTargetDevice(devices: SelectableDevice[]): string | undefined {
  return preferredDevice(
    (devices || []).map(device => ({
      id: device.id,
      status: device.state,
      transport: device.transport || ''
    }))
  )
}

/** A device as the panel's own lists describe it (connected = wireless, usb). */
export interface PanelDeviceLike {
  id: string
  /** The label the phone reported, when the caller has one; the serial is enough otherwise. */
  name?: string
  status: string
  transport: string
}

/**
 * The panel's lists in the selector's terms, so getActiveDeviceSerial resolves
 * the same phone the sidebar and mock GPS resolve instead of its own
 * "first online, wireless first" ordering.
 */
export function selectTargetFromPanelDevices(devices: PanelDeviceLike[]): string | undefined {
  return selectTargetDevice(
    (devices || []).map(device => ({
      id: device.id,
      state: device.status === 'online' ? 'device' : device.status,
      transport: device.transport
    }))
  )
}

export type PanelTargetProblem = 'no-device' | 'ambiguous' | 'not-attached' | 'offline'

/** The phone a one-shot action should run against, or why there is no single answer. */
export interface PanelTargetResolution {
  device?: PanelDeviceLike
  problem?: PanelTargetProblem
}

/**
 * The selector's answer with the device attached, for actions that have to name
 * the phone they touched. A requested id always wins (the user picked that row),
 * and a USB phone is as valid a target as a wireless one: the cable only changes
 * the transport, not whether `adb -s <serial>` reaches the phone.
 */
export function resolvePanelTargetDevice(
  devices: PanelDeviceLike[],
  requestedId?: string,
  selectedSerial?: string
): PanelTargetResolution {
  const list = devices || []
  const requested = String(requestedId || '').trim()
  if (requested) {
    const match = list.find(device => device.id === requested)
    if (!match) {
      return { problem: 'not-attached' }
    }
    if (match.status !== 'online') {
      return { problem: 'offline' }
    }
    return { device: match }
  }
  const online = list.filter(device => device.status === 'online')
  if (online.length === 0) {
    return { problem: 'no-device' }
  }
  // The phone the user picked wins over the wireless preference, and it is the
  // only thing that resolves two phones that preference cannot separate.
  const selection = resolveDeviceSelection(list.map(toCandidate), selectedSerial)
  if (selection.serial) {
    const chosen = list.find(device => device.id === selection.serial)
    if (chosen && selection.problem === 'offline') {
      return { problem: 'offline', device: chosen }
    }
    return { device: chosen }
  }
  return { problem: selection.problem === 'offline' ? 'offline' : 'ambiguous' }
}

/** The panel's device shape in the selector's terms. */
export function toCandidate(device: PanelDeviceLike): SelectionCandidate {
  return {
    id: device.id,
    name: device.name,
    status: device.status === 'online' ? 'online' : device.status,
    transport: device.transport
  }
}

/** The phone to act on: the pick, else the only candidate, else nothing. */
export function selectDeviceForPanel(
  devices: PanelDeviceLike[],
  selectedSerial?: string
): { serial?: string; fellBackFrom?: string } {
  const selection = resolveDeviceSelection((devices || []).map(toCandidate), selectedSerial)
  return { serial: selection.serial, fellBackFrom: selection.fellBackFrom }
}

export interface DeviceInfoSnapshot {
  serial: string
  model: string
  manufacturer: string
  androidVersion: string
  apiLevel: string
  batteryLevel: number | null
  batteryStatus: 'charging' | 'discharging' | 'not-charging' | 'full' | 'unknown'
  batteryTemperature: number | null
  networkType: string
  wifiSsid: string
  ipAddress: string
  screenOn: boolean
  /** True when the serial belongs to a running Android emulator. */
  isEmulator: boolean
}

interface StateStorage {
  get<T>(key: string, defaultValue?: T): T | undefined
  update?(key: string, value: unknown): Thenable<void> | Promise<void> | void
}

/**
 * Reads live phone state through `adb shell` and runs the one-shot developer
 * actions. Every call targets an explicit serial, so it never guesses which
 * phone the user meant.
 */
export class DeviceToolsService {
  private adbExecutable: string | undefined
  /**
   * Wi-Fi SSID and wlan0 address, cached per serial.
   *
   * They are the two reads that only change when the phone joins a different
   * network, and each one is its own adb round trip. On a Wi-Fi mirror that
   * round trip shares the link with the video, so re-reading them on every
   * five-second tick was pure contention. The values are refreshed on a slow
   * cadence instead, and the serial-keyed entry means a different phone never
   * inherits the previous one's network.
   */
  private networkCache = new Map<string, { wifiSsid: string; ipAddress: string; at: number }>()
  private static readonly NETWORK_CACHE_MS = 60000

  constructor(
    private readonly storage: StateStorage,
    private readonly deviceManager: AndroidDeviceManager
  ) {}

  /** Drops the cached SSID/IP for a serial, e.g. after a reconnect. */
  public forgetNetworkInfo(serial: string): void {
    this.networkCache.delete(serial)
  }

  public async getDeviceInfo(serial: string): Promise<DeviceInfoSnapshot> {
    this.validateSerial(serial)

    // One adb process for the whole snapshot.
    //
    // This used to be four concurrent shells (getprop, dumpsys battery,
    // dumpsys connectivity, dumpsys power) and then two more for the network
    // reads. Six adb processes on the device at once is what makes a mirror
    // freeze: the phone stops feeding the video socket while it answers them.
    // The same commands now run one after another inside a single shell, so the
    // device is asked for one thing at a time.
    const marker = '__AIRFLUTTER_INFO__'
    const isEmulator = isEmulatorSerial(serial)
    const cached = this.networkCache.get(serial)
    const networkFresh =
      Boolean(cached) && Date.now() - (cached as { at: number }).at < DeviceToolsService.NETWORK_CACHE_MS
    const sections = ['getprop', 'dumpsys battery', 'dumpsys connectivity', 'dumpsys power']
    if (!isEmulator) {
      if (!networkFresh) {
        // An emulator only has virtual networking, so these are skipped there;
        // the SSID read is behind a shell test so the interface name does not
        // need a call of its own first.
        sections.push(
          'if [ -n "$(getprop wifi.interface)" ]; then dumpsys wifi | grep SSID; fi',
          'ip addr show wlan0'
        )
      }
    }
    const script = sections.map(section => `echo ${marker}${section}; ${section}`).join('; ')
    const raw = await this.shell(serial, [script], 25000)
    const parts = this.splitSections(raw, marker)

    const props = parts['getprop'] || ''
    const battery = parts['dumpsys battery'] || ''
    const connectivity = parts['dumpsys connectivity'] || ''
    const screen = parts['dumpsys power'] || ''

    const readProp = (name: string): string => {
      const match = props.match(new RegExp(`\\[${name}\\]:\\s*\\[([^\\]]*)\\]`))
      return match ? match[1].trim() : ''
    }

    const batteryLevelMatch = battery.match(/level:\s*(\d+)/i)
    const batteryStatusMatch = battery.match(/status:\s*(\d+)/i)
    const temperatureMatch = battery.match(/temperature:\s*(\d+)/i)

    const batteryLevel = batteryLevelMatch ? Number(batteryLevelMatch[1]) : null
    const batteryStatus = this.toBatteryStatus(
      batteryStatusMatch ? Number(batteryStatusMatch[1]) : -1
    )
    const batteryTemperature = temperatureMatch ? Number(temperatureMatch[1]) / 10 : null

    const networkType = this.toNetworkType(connectivity)
    const { wifiSsid, ipAddress } = isEmulator
      ? { wifiSsid: '', ipAddress: '' }
      : networkFresh
        ? { wifiSsid: cached?.wifiSsid || '', ipAddress: cached?.ipAddress || '' }
        : this.parseNetworkSection(serial, parts)

    return {
      serial,
      model: readProp('ro.product.model') || readProp('ro.product.vendor.model') || 'Android device',
      manufacturer:
        readProp('ro.product.manufacturer') || readProp('ro.product.vendor.manufacturer'),
      androidVersion: readProp('ro.build.version.release'),
      apiLevel: readProp('ro.build.version.sdk'),
      batteryLevel,
      batteryStatus,
      batteryTemperature,
      networkType,
      wifiSsid,
      ipAddress,
      screenOn: /mWakefulness=Awake|Display Power: state=ON/i.test(screen),
      isEmulator
    }
  }

  /** `screencap` writes the PNG to stdout; the phone stays untouched. */
  public async captureScreenshot(serial: string, destination: string): Promise<string> {
    this.validateSerial(serial)
    const adb = await this.getADBExecutable()

    await fs.promises.mkdir(path.dirname(destination), { recursive: true })

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      execFile(
        adb,
        ['-s', serial, 'exec-out', 'screencap', '-p'],
        { windowsHide: true, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: 30000 },
        (error, stdout) => {
          if (error) {
            reject(new Error(error.message))
            return
          }
          resolve(stdout as unknown as Buffer)
        }
      )
    })

    if (!buffer || buffer.length < 1024) {
      throw new Error('The phone returned an empty screenshot. Unlock it and try again.')
    }

    await fs.promises.writeFile(destination, buffer)
    return destination
  }

  public async wakeScreen(serial: string): Promise<void> {
    this.validateSerial(serial)
    await this.shell(serial, ['input', 'keyevent', 'KEYCODE_WAKEUP'], 10000)
    // Some OEM builds ignore WAKEUP while the screen is off; MENU is the fallback.
    await this.shell(serial, ['input', 'keyevent', 'KEYCODE_MENU'], 10000).catch(() => undefined)
  }

  public async installApk(serial: string, apkPath: string): Promise<string> {
    this.validateSerial(serial)
    if (!fs.existsSync(apkPath)) {
      throw new Error(`APK file not found: ${apkPath}`)
    }
    try {
      // `adb install` registers the package for every device user, so phones
      // with a clone/DUAL_APP profile show a duplicate launcher icon. Pushing
      // the APK and running `pm install --user 0` targets the owner only.
      return await this.installApkForOwner(serial, apkPath)
    } catch {
      // Some builds reject `pm install` over shell or block /data/local/tmp;
      // fall back to the classic install so the action still succeeds.
      const { stdout, stderr } = await this.runADB(['-s', serial, 'install', '-r', '-d', apkPath], 180000)
      if (stderr && !stdout.includes('Success')) {
        throw new Error(stderr)
      }
      return `${stdout}\n${stderr}`.trim()
    }
  }

  private async installApkForOwner(serial: string, apkPath: string): Promise<string> {
    const remotePath = `/data/local/tmp/${path.basename(apkPath)}`
    await this.runADB(['-s', serial, 'push', apkPath, remotePath], 600000)
    try {
      const { stdout, stderr } = await this.runADB(
        ['-s', serial, 'shell', 'pm', 'install', '--user', '0', '-r', '-d', remotePath],
        180000
      )
      if (!stdout.includes('Success')) {
        throw new Error(`${stdout}${stderr}`.trim() || 'pm install returned no success marker')
      }
      return `${stdout}\n${stderr}`.trim()
    } finally {
      await this.runADB(['-s', serial, 'shell', 'rm', '-f', remotePath], 15000).catch(() => undefined)
    }
  }

  public async sendText(serial: string, text: string): Promise<void> {
    this.validateSerial(serial)
    if (!text) {
      return
    }
    // Android `input text` accepts string. Spaces should be %s. Special shell chars escaped.
    const escaped = text
      .replace(/\\/g, '\\\\')
      .replace(/ /g, '%s')
      .replace(/"/g, '\\"')
      .replace(/'/g, "\\'")
      .replace(/([&<>;|()$`*?~!=])/g, '\\$1')
    await this.shell(serial, ['input', 'text', escaped], 15000)
  }

  /**
   * Full radio reset: reboot, wait for the phone, then restore wireless ADB.
   *
   * Nothing here claims the wireless link is back until a phone answers on it:
   * the reboot path used to wait three minutes and then announce "Wireless ADB
   * restored" even when the phone never reappeared, which sent the user back to
   * a device list that was still empty.
   */
  public async healWifi(serial: string, onProgress: (message: string) => void): Promise<string> {
    this.validateSerial(serial)

    const isEmulator = isEmulatorSerial(serial)
    const isWireless = isWirelessSerial(serial)
    const port = isWireless ? serial.split(':').pop()! : '5555'

    onProgress('Rebooting the phone…')
    await this.shell(serial, ['reboot'], 10000).catch(() => undefined)

    onProgress('Waiting for the phone to come back…')
    await this.waitUntilGone(serial)
    const restored = await this.waitUntilOnline(serial, 180000)

    if (isEmulator) {
      // An emulator has no wireless ADB to restore; the reboot is the whole fix.
      if (!restored) {
        throw new Error(`The emulator ${serial} did not come back after the reboot.`)
      }
      onProgress('Emulator restarted.')
      return restored
    }

    if (!isWireless) {
      if (!restored) {
        throw new Error(
          `The phone ${serial} did not reappear over USB within 3 minutes. Replug the cable and check that USB debugging is still authorized.`
        )
      }
      return restored
    }

    onProgress('Restoring wireless ADB…')
    await this.delay(6000)
    await this.runADB(['connect', serial], 20000).catch(() => undefined)

    const candidate = await this.deviceManager
      .reconnectWirelessDevice(restored || serial, port)
      .catch(() => undefined)
    if (candidate) {
      await this.runADB(['connect', candidate], 20000).catch(() => undefined)
    }

    // Only an endpoint that answers counts as restored. A device that appears
    // in `adb devices` proves nothing: a half-open wireless entry lists as
    // "device" and then times out on every command, which is exactly the state
    // a failed heal leaves behind.
    const endpoint = candidate || serial
    const answering = await this.probeDevice(endpoint)
    if (!answering) {
      throw new Error(
        `The phone did not answer on ${endpoint} after the reboot. Wireless ADB was not restored: turn Wireless debugging on again on the phone (its port changes when it restarts) and pair or connect by hand.`
      )
    }

    onProgress(`Wireless ADB restored on ${answering}`)
    return answering
  }

  /**
   * One phone, one target: the sidebar, the panel and mock GPS all resolve the
   * connected device through selectTargetDevice.
   */
  public async listConnectedSerial(): Promise<string | undefined> {
    const devices = await this.deviceManager.listDevices().catch(() => [] as AndroidDevice[])
    // The sidebar, logcat and every tool read this one answer, so the phone the
    // user picked in the device list is the phone all of them act on.
    return resolveDeviceSelection(
      devices.map(device => ({
        id: device.id,
        name: device.name,
        status: device.state,
        transport: device.transport
      })),
      readSelectedSerial(this.storage)
    ).serial
  }

  /**
   * Splits one combined shell output back into its sections.
   *
   * The marker line starts each section, so a command that printed nothing
   * still gets an empty entry instead of swallowing the next command's output.
   */
  private splitSections(output: string, marker: string): Record<string, string> {
    const sections: Record<string, string> = {}
    let current: string | undefined
    let buffer: string[] = []

    const flush = (): void => {
      if (current !== undefined) {
        sections[current] = buffer.join('\n').trim()
      }
      buffer = []
    }

    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed.startsWith(marker)) {
        flush()
        current = trimmed.slice(marker.length)
        continue
      }
      if (current !== undefined) {
        buffer.push(line)
      }
    }
    flush()
    return sections
  }

  /** SSID and wlan0 address out of the combined snapshot, cached per serial. */
  private parseNetworkSection(
    serial: string,
    sections: Record<string, string>
  ): { wifiSsid: string; ipAddress: string } {
    const ssidMatch = (sections['if [ -n "$(getprop wifi.interface)" ]; then dumpsys wifi | grep SSID; fi'] || '')
      .match(/SSID:\s*"?([^",\n]+)"?/)
    const ipMatch = (sections['ip addr show wlan0'] || '').match(/inet\s+(\d+\.\d+\.\d+\.\d+)/)
    const result = {
      wifiSsid: ssidMatch ? ssidMatch[1].trim() : '',
      ipAddress: ipMatch ? ipMatch[1].trim() : ''
    }
    this.networkCache.set(serial, { ...result, at: Date.now() })
    return result
  }

  // --- internals -----------------------------------------------------------

  private toBatteryStatus(raw: number): DeviceInfoSnapshot['batteryStatus'] {
    // BatteryManager: 2 charging, 3 discharging, 4 not charging, 5 full
    switch (raw) {
      case 2:
        return 'charging'
      case 3:
        return 'discharging'
      case 4:
        // NOT_CHARGING: plugged in but not charging (thermal or battery-care hold).
        return 'not-charging'
      case 5:
        return 'full'
      default:
        return 'unknown'
    }
  }

  private toNetworkType(connectivity: string): string {
    if (/WIFI|WifiNetworkAgent/i.test(connectivity) && /CONNECTED/i.test(connectivity)) {
      return 'wifi'
    }
    if (/MOBILE|CellularNetworkAgent/i.test(connectivity) && /CONNECTED/i.test(connectivity)) {
      return 'mobile'
    }
    if (/ETHERNET/i.test(connectivity)) {
      return 'ethernet'
    }
    if (/CONNECTED/i.test(connectivity)) {
      return 'connected'
    }
    return 'offline'
  }

  /**
   * Asks adb itself whether this serial is online right now, or undefined when
   * it is not. The manager's cached list is not proof: a half-open wireless
   * entry stays in it and then times out on every command.
   */
  private async probeDevice(serial: string): Promise<string | undefined> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const { stdout } = await this.runADB(['devices'], 8000)
        const online = stdout
          .split(/\r?\n/)
          .map(line => line.trim().split(/\s+/))
          .some(parts => parts[0] === serial && parts[1] === 'device')
        if (online) {
          return serial
        }
      } catch {
        // no answer; retry once
      }
      if (attempt === 0) {
        await this.delay(1500)
      }
    }
    return undefined
  }

  private async waitUntilGone(serial: string): Promise<void> {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const devices = await this.deviceManager.listDevices().catch(() => [] as AndroidDevice[])
      if (!devices.some(device => device.id === serial)) {
        return
      }
      await this.delay(1000)
    }
  }

  private async waitUntilOnline(serial: string, timeout: number): Promise<string | undefined> {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const devices = await this.deviceManager.listDevices().catch(() => [] as AndroidDevice[])
      const match = devices.find(device => device.id === serial && device.state === 'device')
      if (match) {
        return match.id
      }
      // A rebooted wireless phone often returns on the same address only after
      // adb re-connects; a USB phone just reappears.
      await this.delay(3000)
    }
    return undefined
  }

  private async shell(serial: string, args: string[], timeout: number): Promise<string> {
    this.validateSerial(serial)
    const { stdout, stderr } = await this.runADB(['-s', serial, 'shell', ...args], timeout)
    return `${stdout}${stderr}`
  }

  private async getADBExecutable(): Promise<string> {
    if (this.adbExecutable) {
      return this.adbExecutable
    }

    const executableName = os.type() === 'Windows_NT' ? 'adb.exe' : 'adb'
    const candidates: string[] = []
    const configured = this.storage.get<string>(globalStateKeys.customADBPathKey())

    if (typeof configured === 'string' && configured.trim()) {
      const normalized = configured.trim()
      candidates.push(
        fs.existsSync(normalized) && fs.statSync(normalized).isDirectory()
          ? path.join(normalized, executableName)
          : normalized
      )
    }
    candidates.push(...getCommonADBPaths({ osType: os.type(), homeDir: os.homedir() }))

    for (const candidate of candidates) {
      try {
        await this.execute(candidate, ['version'], 5000)
        this.adbExecutable = candidate
        return candidate
      } catch {
        // try the next candidate
      }
    }

    // Fall back to the manager's own resolver before giving up.
    this.adbExecutable = await this.deviceManager.getADBExecutable()
    return this.adbExecutable
  }

  private async runADB(args: string[], timeout: number): Promise<{ stdout: string; stderr: string }> {
    const adb = await this.getADBExecutable()
    return this.execute(adb, args, timeout)
  }

  private execute(
    executable: string,
    args: string[],
    timeout: number
  ): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      execFile(
        executable,
        args,
        { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 },
        (error, stdout, stderr) => {
          const stdoutText = String(stdout || '')
          const stderrText = String(stderr || '')
          if (error) {
            reject(new Error((stderrText || stdoutText || error.message).trim()))
            return
          }
          resolve({ stdout: stdoutText, stderr: stderrText })
        }
      )
    })
  }

  private validateSerial(serial: string): void {
    if (!serial || !/^[A-Za-z0-9._:-]+$/.test(serial)) {
      throw new Error('Invalid Android device serial.')
    }
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, milliseconds))
  }
}

export type SpawnedLogcat = {
  process: ChildProcess
  close: () => void
}
