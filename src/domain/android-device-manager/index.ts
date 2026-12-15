import { discoverDevices } from '../device-discovery/discoveryService';
import { DiscoveredDevice } from '../device-discovery';
import { execFile } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'

/**
 * `adb pair` either answers the dialog or it waits on something that will never
 * resolve. Twenty seconds is long enough for a phone on the same network and
 * short enough that the person watching the spinner gets a sentence, not a hang.
 */
const PAIR_TIMEOUT_MS = 20000
import * as path from 'path'
import * as globalStateKeys from '../../config/global-state-keys'
import { getCommonADBPaths } from '../adb-resolver/adb-path'
import { DeviceParser } from './deviceParser'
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


export class AndroidDeviceManager {
  private adbExecutable: string | undefined

  constructor(private readonly storage: StateStorage) {}

  public async listDevices(): Promise<AndroidDevice[]> {
    const { stdout } = await this.runADB(['devices', '-l'])
    return this.parseDevices(stdout)
  }

  /**
   * The rich list: every device we can see, with the port adb is actually on,
   * MAC, vendor, adb state and whether it is the last one used. Falls back to
   * the legacy shape for anything that cannot supply the new fields.
   */
  public async discoverNetworkDevicesDetailed(): Promise<{ devices: DiscoveredDevice[]; notes: string[] }> {
    return discoverDevices({
      runAdb: (args, timeoutMs) => this.runADB(args, timeoutMs),
      runHost: (command, args) => this.runHostCommand(command, args),
      isPortOpen: (host, port) => this.isTCPPortOpen(host, port),
      // No subnet sweep. findLocalDevices() opens a TCP socket to every address in
      // the interface's subnet at once: 254 on a home /24, 65,533 on a /16, which
      // floods the extension host and aborts VS Code. mDNS and the ARP table are the
      // sources; discovery never fans out across the network.
      scanLocalAddresses: async () => [],
      lastConnectedIdentity: this.storage.get<string>(globalStateKeys.lastUsedIdentity())
    });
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
      // 20 s, not 30: `adb pair` either answers the dialog quickly or it is
      // waiting on something that will not resolve. The user is staring at a
      // spinner for every second of this.
      const { stdout, stderr } = await this.runADB(
        ['pair', `${targetHost}:${targetPort}`, pairingCode],
        PAIR_TIMEOUT_MS
      )
      output = `${stdout}\n${stderr}`.trim()
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error)
      throw new Error(this.explainPairFailure(raw, targetHost, targetPort, true))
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
    if (timedOut && !/incorrect|refused|no route|unreachable|timed out|timeout/i.test(text)) {
      return `adb did not finish pairing with ${host}:${port} within ${Math.round(PAIR_TIMEOUT_MS / 1000)} seconds. Nothing came back, so this is one of four things: the pairing dialog closed before the command reached it, the code was typed while the dialog had already changed it, adb is waiting on a key-exchange prompt it cannot show here, or the adb server is holding a stale connection to ${host} (adb kill-server then try again). Open Wireless debugging > Pair device with pairing code again, read the port and code from the dialog that is open now, and retry.${suffix}`
    }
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
    return `Pairing failed: ${lastLine}`
  }

  /**
   * After a successful pair the debugging port is found the way discovery finds
   * it: mDNS first, because Android 11+ randomises it, then the usual 5555.
   */
  public async connectAfterPairing(host: string, fallbackPort = '5555'): Promise<string> {
    const targetHost = String(host || '').trim()
    const fallback = String(fallbackPort || '5555').trim()
    let endpoint = ''

    // Right after pairing the phone has not always advertised its connect service
    // yet, and Android 11+ does not listen on 5555, so look for ~15 s before giving up.
    for (let attempt = 0; attempt < 3 && !endpoint; attempt += 1) {
      try {
        const { devices } = await this.discoverNetworkDevicesDetailed()
        const advertised = devices.find(device => device.ip === targetHost && device.port)
        if (advertised && advertised.port) {
          endpoint = `${targetHost}:${advertised.port}`
        }
      } catch {
        endpoint = ''
      }
      if (!endpoint && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }
    if (!endpoint) {
      endpoint = `${targetHost}:${fallback}`
    }

    try {
      await this.connectNetworkDevice(endpoint)
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error)
      throw new Error(`The phone is paired, but ${endpoint} did not answer (${raw}). ${endpoint.endsWith(':' + fallback) ? 'The phone did not advertise its debugging port over mDNS (some routers block multicast), so the default port was tried. Read the port under Wireless debugging > IP address & Port and connect to it by hand.' : 'Keep Wireless debugging on, then press Connect on its row.'}`)
    }
    return endpoint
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

  /**
   * The phone's own hardware serial (`ro.serialno`). This is the one identifier that
   * does not change when the phone joins another network or takes a new port, so it
   * is what a remembered device is keyed on once it is known.
   *
   * It never throws. A phone that is too old, too locked down or too slow to answer
   * simply has no serial here, and the caller falls back to what discovery gave it:
   * a naming feature must never be the reason a connection fails.
   */
  public async getDeviceSerial(deviceId: string): Promise<string | undefined> {
    const target = String(deviceId || '').trim()
    if (!target) {
      return undefined
    }
    try {
      const { stdout } = await this.runADB(['-s', target, 'shell', 'getprop', 'ro.serialno'], 3000)
      const serial = stdout.trim()
      if (!serial || /^(unknown|null|undefined|0)$/i.test(serial)) {
        return undefined
      }
      return serial
    } catch {
      return undefined
    }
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

  /** Runs a host tool such as `arp -a` or `ip neigh`; rejects if it is absent. */
  private async runHostCommand(command: string, args: string[]): Promise<CommandResult> {
    return this.execute(command, args, 5000)
  }

  private async runADB(args: string[], timeout = 15000): Promise<CommandResult> {
    const adb = await this.getADBExecutable()
    return this.execute(adb, args, timeout)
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
            reject(new Error(details))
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

  private async discoverLegacyADBDevices(): Promise<NetworkDevice[]> {
    // No LAN sweep. local-devices opens a TCP socket to every address in the subnet
    // at once, which aborted the extension host on any network wider than a /24.
    // mDNS and the neighbour table describe the network; nothing here probes it.
    return []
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
