import { adbCallLabel, adbMetrics } from '../diagnostics/adb-metrics'
import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import * as globalStateKeys from '../../config/global-state-keys'
import { getCommonADBPaths } from '../adb-resolver/adb-path'
import { DeviceParser } from './deviceParser'
import { hardwareSerialFromMdns, mergeDeviceTransports } from './merge'
import { isMirrorSessionActive } from '../diagnostics/mirror-session-state'
import { NetworkUtils } from './networkUtils'

export * from './types'
import {
  AndroidDevice,
  AndroidDeviceState,
  AndroidDeviceTransport,
  CommandResult,
  NetworkDevice,
  StateStorage,
  WirelessConnectionResult
} from './types'

const findLocalDevices: () => Promise<Array<{ name?: string; ip: string }>> = require('local-devices')

/**
 * `adb pair` either answers the dialog or it waits on something that will never
 * resolve. Twenty seconds is long enough for a phone on the same network and
 * short enough that the person watching the spinner gets a sentence, not a hang.
 */
const PAIR_TIMEOUT_MS = 20000

export class AndroidDeviceManager {
  private adbExecutable: string | undefined

  constructor(private readonly storage: StateStorage) {}

  /**
   * The attached phones, one row per handset.
   *
   * adb can reach the same phone by several names at once (a random
   * wireless-debugging port, the classic tcpip port, an mDNS name), and the
   * panel used to list each as a separate device. Rows that share a hardware
   * serial are folded together here.
   */
  public async listDevices(): Promise<AndroidDevice[]> {
    const { stdout } = await this.runADB(['devices', '-l'])
    const parsed = this.parseDevices(stdout)
    if (parsed.length < 2) {
      return parsed
    }
    return mergeDeviceTransports(parsed, id => this.resolveHardwareSerial(id))
  }

  /** `ro.serialno` per adb serial, cached for the session. */
  private hardwareSerials = new Map<string, string | undefined>()

  private async resolveHardwareSerial(id: string): Promise<string | undefined> {
    const fromMdns = hardwareSerialFromMdns(id)
    if (fromMdns) {
      return fromMdns
    }
    if (this.hardwareSerials.has(id)) {
      return this.hardwareSerials.get(id)
    }
    // Never ask the phone anything while a mirror owns the transport: the
    // duplicate rows are a display problem, not worth a frame of video.
    if (isMirrorSessionActive()) {
      return undefined
    }
    const serial = await this.runADB(['-s', id, 'shell', 'getprop', 'ro.serialno'], 5000)
      .then(result => String(result.stdout || '').trim())
      .catch(() => '')
    const value = serial && serial !== 'unknown' ? serial : undefined
    this.hardwareSerials.set(id, value)
    return value
  }

  public async discoverNetworkDevices(): Promise<NetworkDevice[]> {
    const { stdout } = await this.runADB(['mdns', 'services'], 10000)
    const discoveredDevices = this.parseMDNSDevices(stdout)
    const savedDevice = this.getSavedNetworkDevice()
    const legacyDevices = await this.discoverLegacyADBDevices()
    return this.mergeNetworkDevices([
      ...discoveredDevices,
      ...(savedDevice ? [savedDevice] : []),
      ...legacyDevices
    ])
  }

  public async connectNetworkDevice(endpoint: string): Promise<void> {
    this.validateEndpoint(endpoint)
    const { stdout, stderr } = await this.runADB(['connect', endpoint], 20000)
    const connectionOutput = `${stdout}\n${stderr}`.trim()
    if (!/(connected to|already connected to)/i.test(connectionOutput)) {
      throw new Error(connectionOutput || `Could not connect to ${endpoint}.`)
    }
    await this.requireOnlineDevice(endpoint)
  }

  /**
   * Android 11+ wireless pairing without a cable: `adb pair <host>:<pairPort> <code>`.
   *
   * The pairing port is not the debugging port. It appears in the phone's
   * Wireless debugging > Pair device with pairing code dialog and stops
   * answering the moment that dialog closes, which makes a stale port the most
   * common failure. adb's own lines never say which cause applies, so each
   * failure is translated into one sentence a person can act on.
   */
  public async pairDevice(host: string, pairPort: string, code: string): Promise<string> {
    let targetHost = String(host || '').trim()
    let targetPort = String(pairPort || '').trim()
    const pairingCode = String(code || '').trim()
    // The phone's dialog shows "192.168.1.5:37123" as one string; accept it pasted whole.
    const combined = targetHost.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/)
    if (combined) {
      targetHost = combined[1]
      if (!targetPort) targetPort = combined[2]
    }

    if (!targetHost) {
      throw new Error('Enter the phone address shown in the pairing dialog.')
    }
    if (!/^\d{1,5}$/.test(targetPort)) {
      throw new Error('The pairing port is the number in the pairing dialog, for example 37123.')
    }
    if (!/^\d{6}$/.test(pairingCode)) {
      throw new Error('The pairing code is the 6 digits shown in the pairing dialog.')
    }

    let output = ''
    try {
      const { stdout, stderr } = await this.runADB(
        ['pair', `${targetHost}:${targetPort}`, pairingCode],
        PAIR_TIMEOUT_MS
      )
      output = `${stdout}\n${stderr}`.trim()
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error)
      // Only a call that actually ran out of time is a timeout. Reporting every
      // failure as one sent people chasing the network when the code was wrong.
      const timedOut = Boolean((error as { timedOut?: boolean } | undefined)?.timedOut)
      throw new Error(this.explainPairFailure(raw, targetHost, targetPort, timedOut))
    }

    if (!/successfully paired/i.test(output)) {
      throw new Error(this.explainPairFailure(output, targetHost, targetPort))
    }
    return output
  }

  private explainPairFailure(raw: string, host: string, port: string, timedOut = false): string {
    const text = String(raw || '').trim() || 'adb returned no output'
    const lastLine = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).pop() || text
    // Every message ends with adb's own last line. A translated sentence that
    // hides what adb actually said cannot be acted on by anyone.
    const suffix = ` adb said: ${lastLine}`
    if (/incorrect|wrong (?:code|password)|authenticat/i.test(text)) {
      return `The phone rejected the code for ${host}:${port}. Read the 6 digits again from the pairing dialog and type them while it is still open — the code changes every time it opens.${suffix}`
    }
    if (/refused|connection reset/i.test(text)) {
      return `Nothing is listening on port ${port} at ${host}. That port belongs to the pairing dialog and changes every time it opens, so open Wireless debugging > Pair device with pairing code again and use the port shown now.${suffix}`
    }
    if (/no route to host|unreachable|host is down/i.test(text)) {
      return `This computer cannot reach ${host} at all. The phone and this computer have to be on the same network, and guest or corporate Wi-Fi that isolates clients will block pairing — if that is the network, join a normal one or use a hotspot.${suffix}`
    }
    if (/timed out|timeout|did not respond/i.test(text)) {
      return `${host}:${port} did not answer within ${Math.round(PAIR_TIMEOUT_MS / 1000)} seconds. Check that the phone is on the same network and that no VPN is sending this computer's traffic elsewhere.${suffix}`
    }
    if (timedOut) {
      return `adb did not finish pairing with ${host}:${port} within ${Math.round(PAIR_TIMEOUT_MS / 1000)} seconds. Nothing came back, so this is one of four things: the pairing dialog closed before the command reached it, the code was typed while the dialog had already changed it, adb is waiting on a key-exchange prompt it cannot show here, or the adb server is holding a stale connection to ${host} (adb kill-server then try again). Open Wireless debugging > Pair device with pairing code again, read the port and code from the dialog that is open now, and retry.${suffix}`
    }
    return `Pairing failed: ${lastLine}`
  }

  /**
   * After a successful pair the debugging port is found the way discovery finds
   * it: a port the user typed first (that is an instruction, not a hint), then
   * mDNS, because Android 11+ randomises it, and only then the usual 5555.
   */
  public async connectAfterPairing(host: string, preferredPort?: string): Promise<string> {
    const targetHost = String(host || '').trim()
    const typedPort = String(preferredPort || '').trim()
    const typedEndpoint = /^\d{1,5}$/.test(typedPort) ? `${targetHost}:${typedPort}` : ''
    const failures: string[] = []

    const attempt = async (endpoint: string): Promise<boolean> => {
      try {
        await this.connectNetworkDevice(endpoint)
        return true
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error)
        failures.push(`${endpoint}: ${raw}`)
        return false
      }
    }

    // A typed debug port is what the person read off the phone: use it before
    // hunting, and only fall through if the phone is not answering on it.
    if (typedEndpoint && (await attempt(typedEndpoint))) {
      return typedEndpoint
    }

    // Right after pairing the phone has not always advertised its connect service
    // yet, and Android 11+ does not listen on 5555, so look for ~15 s before giving up.
    let advertisedPort = ''
    for (let hunt = 0; hunt < 3 && !advertisedPort; hunt += 1) {
      advertisedPort = (await this.findAdvertisedConnectPort(targetHost)) || ''
      if (!advertisedPort && hunt < 2) {
        await this.delay(3000)
      }
    }

    if (advertisedPort) {
      const discovered = `${targetHost}:${advertisedPort}`
      if (discovered !== typedEndpoint && (await attempt(discovered))) {
        return discovered
      }
    }

    const fallbackEndpoint = `${targetHost}:5555`
    if (fallbackEndpoint !== typedEndpoint && fallbackEndpoint !== `${targetHost}:${advertisedPort}`) {
      if (await attempt(fallbackEndpoint)) {
        return fallbackEndpoint
      }
    }

    throw new Error(
      `The phone is paired, but none of the ports it could use answered (${failures.join(
        ' | '
      )}). ${
        advertisedPort
          ? 'Keep Wireless debugging on, then press Connect on its row.'
          : 'The phone did not advertise its debugging port over mDNS (some routers block multicast), so the default port was tried. Read the port under Wireless debugging > IP address & Port and connect to it by hand.'
      }`
    )
  }

  /**
   * The proof that a device is usable: a real adb round trip against that exact
   * serial. Returns the model string exactly as the phone reports it.
   */
  public async verifyPairedDevice(serial: string): Promise<string> {
    this.validateSerial(serial)
    await this.requireOnlineDevice(serial)
    const { stdout } = await this.runADB(['-s', serial, 'shell', 'getprop', 'ro.product.model'], 15000)
    const model = stdout.trim()
    if (!model) {
      throw new Error(`adb reached ${serial} but the phone did not report a model.`)
    }
    return model
  }

  public async connectUSBDevice(
    serial: string,
    port = '5555'
  ): Promise<WirelessConnectionResult> {
    this.validateSerial(serial)
    this.validatePort(port)

    const selectedDevice = await this.getOnlineUSBDevice(serial)
    const ipAddress = await this.findWifiIPAddress(serial)
    const endpoint = await this.enableWirelessADB(serial, ipAddress, port)
    await this.requireOnlineDevice(endpoint)

    return {
      ipAddress,
      port,
      message: `Connected ${selectedDevice.name} wirelessly at ${endpoint}`
    }
  }

  /**
   * Restores wireless ADB on a phone that is already reachable (for example
   * after a reboot), without needing it on USB. Used by the Wi-Fi heal action.
   */
  public async reconnectWirelessDevice(serial: string, port = '5555'): Promise<string> {
    this.validateSerial(serial)
    this.validatePort(port)

    await this.runADB(['connect', serial], 20000)
    await this.waitForDevice(serial)

    if (/:\d+$/.test(serial)) {
      // Already an IP endpoint: just re-enable TCP/IP mode in place.
      await this.runADB(['-s', serial, 'tcpip', port], 20000)
      return serial
    }

    const ipAddress = await this.findWifiIPAddress(serial)
    const endpoint = await this.enableWirelessADB(serial, ipAddress, port)
    await this.requireOnlineDevice(endpoint)
    return endpoint
  }

  public async disconnectDevice(serial: string): Promise<void> {
    this.validateSerial(serial)
    if (!serial.includes(':')) {
      throw new Error('Only wireless devices can be disconnected from ADB.')
    }

    const result = await this.runADB(['disconnect', serial])
    const output = `${result.stdout}\n${result.stderr}`
    if (!/disconnected/i.test(output)) {
      throw new Error(output.trim() || `Could not disconnect ${serial}.`)
    }
  }

  public async addReversePort(serial: string, port: number): Promise<void> {
    this.validateReverseTarget(serial, port)
    await this.runADB(['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`])
  }

  public async listReversePorts(serial: string): Promise<number[]> {
    this.validateSerial(serial)
    const { stdout } = await this.runADB(['-s', serial, 'reverse', '--list'])
    const ports = new Set<number>()

    for (const line of stdout.split(/\r?\n/)) {
      const match = line.match(/\btcp:(\d+)\s+tcp:(\d+)\b/)
      if (match && match[1] === match[2]) {
        ports.add(Number(match[1]))
      }
    }

    return Array.from(ports).sort((a, b) => a - b)
  }

  public async removeReversePort(serial: string, port: number): Promise<void> {
    this.validateReverseTarget(serial, port)
    await this.runADB(['-s', serial, 'reverse', '--remove', `tcp:${port}`])
  }

  public async removeAllReversePorts(serial: string): Promise<void> {
    this.validateSerial(serial)
    await this.runADB(['-s', serial, 'reverse', '--remove-all'])
  }

  public async getADBExecutable(): Promise<string> {
    if (this.adbExecutable) {
      return this.adbExecutable
    }

    const candidates = this.getADBCandidates()
    let lastError: Error | undefined

    for (const candidate of candidates) {
      try {
        await this.execute(candidate, ['version'], 5000)
        this.adbExecutable = candidate
        return candidate
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
      }
    }

    throw new Error(
      `ADB not found. Install Android platform-tools or configure the ADB path.${
        lastError ? ` (${lastError.message})` : ''
      }`
    )
  }

  private async runADB(args: string[], timeout = 15000): Promise<CommandResult> {
    const adb = await this.getADBExecutable()
    const started = Date.now()
    try {
      return await this.execute(adb, args, timeout)
    } finally {
      adbMetrics.record(adbCallLabel(args), Date.now() - started)
    }
  }

  private execute(
    executable: string,
    args: string[],
    timeout: number
  ): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      execFile(
        executable,
        args,
        {
          windowsHide: true,
          timeout,
          maxBuffer: 1024 * 1024
        },
        (error, stdout, stderr) => {
          const stdoutText = String(stdout || '')
          const stderrText = String(stderr || '')

          if (error) {
            const details = (stderrText || stdoutText || error.message).trim()
            const failure = new Error(details) as Error & { timedOut?: boolean }
            // execFile kills the child when its timeout elapses; that is the only
            // case a caller may describe as "did not answer in time".
            failure.timedOut = Boolean(
              (error as { killed?: boolean }).killed ||
                (error as { code?: string }).code === 'ETIMEDOUT' ||
                /timed out/i.test(error.message || '')
            )
            reject(failure)
            return
          }

          resolve({ stdout: stdoutText, stderr: stderrText })
        }
      )
    })
  }

  private getADBCandidates(): string[] {
    const executableName = os.type() === 'Windows_NT' ? 'adb.exe' : 'adb'
    const candidates: string[] = []
    const configuredPath = this.storage.get<string>(globalStateKeys.customADBPathKey())

    if (typeof configuredPath === 'string' && configuredPath.trim()) {
      const normalizedPath = configuredPath.trim()
      candidates.push(
        fs.existsSync(normalizedPath) && fs.statSync(normalizedPath).isDirectory()
          ? path.join(normalizedPath, executableName)
          : normalizedPath
      )
    }

    for (const adbFolder of getCommonADBPaths({
      osType: os.type(),
      homeDir: os.homedir()
    })) {
      candidates.push(path.join(adbFolder, executableName))
    }

    candidates.push('adb')
    return Array.from(new Set(candidates))
  }

  private parseDevices(output: string): AndroidDevice[] {
    return DeviceParser.parseDevices(output)
  }

  private parseMDNSDevices(output: string): NetworkDevice[] {
    return DeviceParser.parseMDNSDevices(output)
  }

  private getMDNSDeviceName(serviceName: string): string {
    return DeviceParser.getMDNSDeviceName(serviceName)
  }

  private getSavedNetworkDevice(): NetworkDevice | undefined {
    const ipAddress = this.storage.get<string>(globalStateKeys.lastUsedIP())
    const port = this.storage.get<string>(globalStateKeys.lastUsedPort(), '5555')
    if (!ipAddress || !port || !this.isValidIPv4(ipAddress)) {
      return undefined
    }
    return {
      id: `saved:${ipAddress}:${port}`,
      name: 'Previously used device',
      endpoint: `${ipAddress}:${port}`
    }
  }

  /**
   * The connect port the phone advertises right now, from `adb mdns services`.
   * The pairing service (`_adb-tls-pairing._tcp`) is never a device and is not
   * parsed at all, so it can never be mistaken for the debugging port.
   */
  private async findAdvertisedConnectPort(host: string): Promise<string | undefined> {
    try {
      const { stdout } = await this.runADB(['mdns', 'services'], 10000)
      const match = this.parseMDNSDevices(stdout).find(
        device => device.endpoint.substring(0, device.endpoint.lastIndexOf(':')) === host
      )
      return match ? match.endpoint.substring(match.endpoint.lastIndexOf(':') + 1) : undefined
    } catch {
      return undefined
    }
  }

  private async discoverLegacyADBDevices(): Promise<NetworkDevice[]> {
    try {
      const localDevices = await findLocalDevices()
      const candidates = localDevices.filter(device => this.isValidIPv4(device.ip))
      const openPorts = await Promise.all(
        candidates.map(device => this.isTCPPortOpen(device.ip, 5555))
      )
      return candidates
        .filter((_, index) => openPorts[index])
        .map(device => ({
          id: `lan:${device.ip}:5555`,
          name: device.name && device.name !== '?' ? device.name : `ADB device ${device.ip}`,
          endpoint: `${device.ip}:5555`
        }))
    } catch {
      return []
    }
  }

  private isTCPPortOpen(host: string, port: number): Promise<boolean> {
    return NetworkUtils.isTCPPortOpen(host, port)
  }

  private mergeNetworkDevices(devices: NetworkDevice[]): NetworkDevice[] {
    return DeviceParser.mergeNetworkDevices(devices)
  }

  private parseDeviceLine(line: string): AndroidDevice | null {
    return DeviceParser.parseDeviceLine(line)
  }

  private async getOnlineUSBDevice(serial: string): Promise<AndroidDevice> {
    const selectedDevice = (await this.listDevices()).find(device => device.id === serial)
    if (!selectedDevice) {
      throw new Error('The selected USB device is no longer connected.')
    }
    if (selectedDevice.transport !== 'usb') {
      throw new Error('Select a physical device connected through USB.')
    }
    if (selectedDevice.state === 'unauthorized') {
      throw new Error('Authorize USB debugging on the phone, then refresh the list.')
    }
    if (selectedDevice.state !== 'device') {
      throw new Error(`The selected USB device is ${selectedDevice.state}.`)
    }
    return selectedDevice
  }

  private async enableWirelessADB(
    serial: string,
    ipAddress: string,
    port: string
  ): Promise<string> {
    await this.runADB(['-s', serial, 'tcpip', port], 20000)
    await this.delay(1500)

    const endpoint = `${ipAddress}:${port}`
    const { stdout, stderr } = await this.runADB(['connect', endpoint], 20000)
    const connectionOutput = `${stdout}\n${stderr}`.trim()
    if (!/(connected to|already connected to)/i.test(connectionOutput)) {
      throw new Error(connectionOutput || `Could not connect to ${endpoint}.`)
    }
    return endpoint
  }

  private async requireOnlineDevice(endpoint: string): Promise<void> {
    const wirelessDevices = await this.waitForDevice(endpoint)
    const wirelessDevice = wirelessDevices.find(device => device.id === endpoint)
    if (!wirelessDevice || wirelessDevice.state !== 'device') {
      throw new Error(`ADB did not report ${endpoint} as an online device.`)
    }
  }

  private async findWifiIPAddress(serial: string): Promise<string> {
    const routeResult = await this.runADB(['-s', serial, 'shell', 'ip', 'route'])
    const routeMatch = routeResult.stdout.match(
      /(?:wlan\d+|wifi\d+).*?\bsrc\s+(\d{1,3}(?:\.\d{1,3}){3})/i
    )

    if (routeMatch && this.isValidIPv4(routeMatch[1])) {
      return routeMatch[1]
    }

    const addressResult = await this.runADB([
      '-s',
      serial,
      'shell',
      'ip',
      '-f',
      'inet',
      'addr',
      'show',
      'wlan0'
    ])
    const addressMatch = addressResult.stdout.match(
      /\binet\s+(\d{1,3}(?:\.\d{1,3}){3})/i
    )

    if (addressMatch && this.isValidIPv4(addressMatch[1])) {
      return addressMatch[1]
    }

    throw new Error(
      'Could not read the phone Wi-Fi address. Connect the phone to Wi-Fi and try again.'
    )
  }

  private async waitForDevice(endpoint: string): Promise<AndroidDevice[]> {
    let devices: AndroidDevice[] = []
    for (let attempt = 0; attempt < 4; attempt += 1) {
      devices = await this.listDevices()
      if (devices.some(device => device.id === endpoint && device.state === 'device')) {
        return devices
      }
      await this.delay(500)
    }
    return devices
  }

  private isValidIPv4(value: string): boolean {
    return NetworkUtils.isValidIPv4(value)
  }

  private validateSerial(serial: string): void {
    return NetworkUtils.validateSerial(serial)
  }

  private validatePort(port: string): void {
    return NetworkUtils.validatePort(port)
  }

  private validateReverseTarget(serial: string, port: number): void {
    this.validateSerial(serial)
    this.validatePort(String(port))
  }

  private validateEndpoint(endpoint: string): void {
    return NetworkUtils.validateEndpoint(endpoint)
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, milliseconds))
  }
}
