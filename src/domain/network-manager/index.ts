import * as os from 'os'
import * as dgram from 'dgram'
import { adbCallLabel, adbMetrics } from '../diagnostics/adb-metrics'
import { execFile } from 'child_process'
import { MockErrorProxyService, MockProxyOptions } from './mockErrorProxy'
import { isEmulatorSerial, isWirelessSerial } from '../device-kind'
import { NetworkJournal, DeviceNetworkJournalEntry } from './networkJournal'
import {
  NetworkStateUnreadableError,
  NetworkVerificationError,
  WirelessHardwareCutRefusedError
} from './errors'
import { formatEndpoint, splitEndpoint, validateDnsHostname, validateProxyTarget } from './validation'
import {
  NetworkConfigState,
  NetworkErrorSimulationResult,
  NetworkSimulationSummary,
  NetworkThrottleResult,
  OfflineMode,
  OfflineModePreference,
  ProxyReachability,
  UnknownNetworkState
} from './types'

export * from './types'
export {
  NetworkStateUnreadableError,
  NetworkValidationError,
  NetworkVerificationError,
  WirelessHardwareCutRefusedError
} from './errors'
export { NetworkJournal } from './networkJournal'

export const BLACKHOLE_PROXY_HOST = '127.0.0.1'
export const BLACKHOLE_PROXY_PORT = '54321'
export const DNS_OFFLINE_HOST = 'dns.offline.invalid'

/** Android writes `:0` to mean "no proxy"; reading it back gives `:0` or `null`. */
const NO_PROXY_VALUE = ':0'

const SETTINGS = {
  proxy: 'http_proxy',
  dnsMode: 'private_dns_mode',
  dnsSpecifier: 'private_dns_specifier',
  airplane: 'airplane_mode_on',
  wifi: 'wifi_on',
  mobileData: 'mobile_data'
} as const

const EMULATOR_PRESETS: Record<'normal' | '2g' | '3g' | 'delay3s', { speed: string; delay: string }> = {
  normal: { speed: 'full', delay: 'none' },
  '2g': { speed: 'gprs', delay: 'gprs' },
  '3g': { speed: 'umts', delay: 'edge' },
  delay3s: { speed: 'full', delay: 'gprs' }
}

/** Interfaces that are rarely the route to the phone. */
const VIRTUAL_INTERFACE = /^(ve-|vethernet|vmware|virtualbox|vboxnet|docker|br-|veth|virbr|utun|tun|tap|tailscale|zerotier|zt|ham|wsl|npcap|loopback)/i

const VERIFY_ATTEMPTS = 4
const VERIFY_DELAY_MS = 300

export interface OfflineModeOptions {
  /** The user confirmed a hardware cut on a device that is connected over Wi-Fi. */
  allowWirelessHardwareCut?: boolean
}

export class NetworkManager {
  /**
   * The address the operating system would use for an outbound route.
   *
   * The first non-internal IPv4 is often a Hyper-V, VPN or Docker adapter on
   * Windows, which the phone can never reach. A UDP connect picks the default
   * route without sending a packet; the interface list is only the fallback.
   */
  public static getLocalIp(): string {
    const routed = this.routeAddress()
    if (routed) {
      return routed
    }
    const interfaces = os.networkInterfaces()
    const candidates: Array<{ name: string; address: string }> = []
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          candidates.push({ name, address: iface.address })
        }
      }
    }
    const physical = candidates.filter(candidate => !VIRTUAL_INTERFACE.test(candidate.name))
    const chosen = physical[0] || candidates[0]
    return chosen ? chosen.address : '127.0.0.1'
  }

  public static isWirelessDevice(serial: string): boolean {
    return isWirelessSerial(serial)
  }

  public static isEmulator(serial: string): boolean {
    return isEmulatorSerial(serial)
  }

  /**
   * Read what the device actually has. A device that does not answer throws
   * `NetworkStateUnreadableError`; it is never reported as a clean, online device.
   */
  public static async getNetworkState(adbPath: string, serial: string): Promise<NetworkConfigState> {
    // One adb process, six sequential reads on the device.
    //
    // This used to be six concurrent `adb shell settings get` processes, and
    // concurrency is what hurt: while the phone was busy answering six shells
    // it stopped feeding the mirror's video socket, which is a visible freeze.
    // The values are the same either way; only the shape of the traffic changed.
    const settings = await this.readSettingsBatch(adbPath, serial, [
      SETTINGS.proxy,
      SETTINGS.dnsMode,
      SETTINGS.dnsSpecifier,
      SETTINGS.airplane,
      SETTINGS.wifi,
      SETTINGS.mobileData
    ])
    const proxy = settings[SETTINGS.proxy] ?? null
    const dnsMode = settings[SETTINGS.dnsMode] ?? null
    const dnsSpecifier = settings[SETTINGS.dnsSpecifier] ?? null
    const airplane = settings[SETTINGS.airplane] ?? null
    const wifi = settings[SETTINGS.wifi] ?? null
    const mobileData = settings[SETTINGS.mobileData] ?? null

    const cleanProxy = proxy && proxy !== NO_PROXY_VALUE ? proxy : null
    const cleanDnsMode = dnsMode || null
    const cleanDnsSpec = dnsSpecifier || null
    const wifiEnabled = wifi === null ? null : wifi === '1'
    const mobileDataEnabled = mobileData === null ? null : mobileData === '1'

    const isIsolatedOffline = cleanProxy === `${BLACKHOLE_PROXY_HOST}:${BLACKHOLE_PROXY_PORT}`
    const isDnsOffline = cleanDnsMode === 'hostname' && cleanDnsSpec === DNS_OFFLINE_HOST
    const radiosOff = wifiEnabled === false && mobileDataEnabled === false
    const isHardwareOffline = airplane === '1' || radiosOff
    const isOffline = isIsolatedOffline || isDnsOffline || isHardwareOffline

    let offlineMode: OfflineMode | null = null
    if (isDnsOffline) {
      offlineMode = 'dns_drop'
    } else if (isIsolatedOffline) {
      offlineMode = 'isolated'
    } else if (isHardwareOffline) {
      offlineMode = 'hardware'
    }

    const journal = NetworkJournal.shared().get(serial)
    const proxyIsToolOwned = Boolean(cleanProxy) && journal?.writtenProxy === cleanProxy

    const mockProxy = MockErrorProxyService.getInstance()
    let activeErrorSimulation: string | null = null
    let activeThrottle: string | null = null

    // Only claim a simulation when the device is actually pointed at our proxy.
    if (mockProxy.isRunning() && proxyIsToolOwned) {
      const options = mockProxy.getCurrentOptions()
      if (options.mode === 'delay') {
        activeThrottle = `${options.delayMs || 3000}ms Delay`
      } else if (options.mode.startsWith('error_')) {
        activeErrorSimulation = options.mode.replace('error_', 'HTTP ')
      }
    }

    if (isIsolatedOffline) {
      activeErrorSimulation = 'SocketException (Blackhole)'
    } else if (isDnsOffline) {
      activeErrorSimulation = 'Host Lookup Failed (DNS Drop)'
    }

    return {
      proxy: cleanProxy,
      dnsMode: cleanDnsMode,
      dnsSpecifier: cleanDnsSpec,
      localIp: this.getLocalIp(),
      isWireless: this.isWirelessDevice(serial),
      isEmulator: this.isEmulator(serial),
      isOffline,
      offlineMode,
      activeThrottle,
      activeErrorSimulation,
      stateKnown: true,
      stateError: null,
      proxyIsToolOwned,
      wifiEnabled,
      mobileDataEnabled
    }
  }

  /**
   * The state the panel must show when the device did not answer. Nothing is
   * claimed about the proxy, DNS or connectivity: only what the serial says.
   */
  public static unknownState(serial: string | undefined, localIp: string, reason: string): UnknownNetworkState {
    return {
      stateKnown: false,
      stateError: reason,
      proxy: null,
      dnsMode: null,
      dnsSpecifier: null,
      localIp,
      isWireless: serial ? this.isWirelessDevice(serial) : false,
      isEmulator: serial ? this.isEmulator(serial) : false,
      isOffline: null,
      offlineMode: null,
      activeThrottle: null,
      activeErrorSimulation: null,
      proxyIsToolOwned: false,
      wifiEnabled: null,
      mobileDataEnabled: null
    }
  }

  public static async setHttpProxy(adbPath: string, serial: string, host: string, port: string | number): Promise<string> {
    const target = validateProxyTarget(host, port)
    const value = formatEndpoint(target.host, target.port)
    await this.writeSetting(adbPath, serial, SETTINGS.proxy, value)
    await this.expectSetting(adbPath, serial, SETTINGS.proxy, value, 'HTTP proxy')
    return value
  }

  /** A proxy the user chose: remembered as the device's own value, not a simulation. */
  public static async setUserProxy(
    adbPath: string,
    serial: string,
    host: string,
    port: string | number
  ): Promise<string> {
    const value = await this.setHttpProxy(adbPath, serial, host, port)
    NetworkJournal.shared().update(serial, { userProxy: value, writtenProxy: null, baselineCaptured: true })
    return value
  }

  /** The user cleared the proxy themselves: there is nothing left to restore. */
  public static async clearUserProxy(adbPath: string, serial: string): Promise<void> {
    await this.clearHttpProxy(adbPath, serial)
    NetworkJournal.shared().update(serial, { userProxy: null, writtenProxy: null, baselineCaptured: true })
  }

  public static async setUserPrivateDns(adbPath: string, serial: string, hostname: string): Promise<void> {
    await this.setPrivateDns(adbPath, serial, hostname)
    NetworkJournal.shared().update(serial, {
      userDnsMode: 'hostname',
      userDnsSpecifier: hostname.trim(),
      writtenDnsSpecifier: null,
      baselineCaptured: true
    })
  }

  public static async clearUserPrivateDns(adbPath: string, serial: string): Promise<void> {
    await this.clearPrivateDns(adbPath, serial)
    NetworkJournal.shared().update(serial, {
      userDnsMode: 'off',
      userDnsSpecifier: null,
      writtenDnsSpecifier: null,
      baselineCaptured: true
    })
  }

  public static async clearHttpProxy(adbPath: string, serial: string): Promise<void> {
    await this.writeSetting(adbPath, serial, SETTINGS.proxy, NO_PROXY_VALUE)
    // `:0`, `null` and an unset key all mean "direct"; anything else is a proxy
    // that did not clear.
    const readBack = await this.readSetting(adbPath, serial, SETTINGS.proxy)
    if (readBack && readBack !== NO_PROXY_VALUE) {
      throw new NetworkVerificationError(
        `The device still reports the HTTP proxy "${readBack}" after clearing it.`,
        readBack
      )
    }
  }

  public static async setPrivateDns(adbPath: string, serial: string, hostname: string): Promise<void> {
    const host = validateDnsHostname(hostname)
    await this.writeSetting(adbPath, serial, SETTINGS.dnsMode, 'hostname')
    await this.writeSetting(adbPath, serial, SETTINGS.dnsSpecifier, host)
    await this.expectSetting(adbPath, serial, SETTINGS.dnsMode, 'hostname', 'private DNS mode')
    await this.expectSetting(adbPath, serial, SETTINGS.dnsSpecifier, host, 'private DNS host name')
  }

  public static async clearPrivateDns(adbPath: string, serial: string): Promise<void> {
    await this.writeSetting(adbPath, serial, SETTINGS.dnsMode, 'off')
    await this.runAdbShell(adbPath, serial, ['settings', 'delete', 'global', SETTINGS.dnsSpecifier]).catch(async () => {
      await this.runAdbShell(adbPath, serial, ['settings', 'put', 'global', SETTINGS.dnsSpecifier, 'null']).catch(
        () => undefined
      )
    })
    const mode = await this.readSetting(adbPath, serial, SETTINGS.dnsMode)
    if (mode && mode !== 'off') {
      throw new NetworkVerificationError(`The device still reports private DNS mode "${mode}" after turning it off.`, mode)
    }
  }

  public static async setWifiState(adbPath: string, serial: string, enabled: boolean): Promise<void> {
    await this.runAdbShell(adbPath, serial, ['svc', 'wifi', enabled ? 'enable' : 'disable'])
  }

  public static async setMobileDataState(adbPath: string, serial: string, enabled: boolean): Promise<void> {
    await this.runAdbShell(adbPath, serial, ['svc', 'data', enabled ? 'enable' : 'disable'])
  }

  public static async setAirplaneMode(adbPath: string, serial: string, enabled: boolean): Promise<void> {
    const val = enabled ? '1' : '0'
    await this.runAdbShell(adbPath, serial, ['cmd', 'connectivity', 'airplane-mode', enabled ? 'enable' : 'disable'])
      .catch(async () => {
        // Fallback for older Android releases
        await this.runAdbShell(adbPath, serial, ['settings', 'put', 'global', SETTINGS.airplane, val])
        await this.runAdbShell(adbPath, serial, [
          'am', 'broadcast', '-a', 'android.intent.action.AIRPLANE_MODE', '--ez', 'state', enabled ? 'true' : 'false'
        ])
      })
  }

  /**
   * DNS Drop Offline Mode (Instant rejection without hang):
   * Sets private DNS to an invalid host so all host lookups immediately throw SocketException in 0ms,
   * while keeping ADB transport (port 5555 for Wireless ADB) and scrcpy completely untouched.
   */
  public static async setDnsOffline(adbPath: string, serial: string, offline: boolean): Promise<void> {
    if (offline) {
      await this.captureBaseline(adbPath, serial)
      // Disable mobile data too, so Android/Samsung does not auto-switch to cellular data
      await this.setMobileDataState(adbPath, serial, false).catch(() => undefined)
      await this.setPrivateDns(adbPath, serial, DNS_OFFLINE_HOST)
      NetworkJournal.shared().update(serial, { writtenDnsSpecifier: DNS_OFFLINE_HOST, offlineMode: 'dns_drop' })
    } else {
      await this.clearPrivateDns(adbPath, serial)
      await this.setMobileDataState(adbPath, serial, true).catch(() => undefined)
      NetworkJournal.shared().update(serial, { writtenDnsSpecifier: null, offlineMode: null })
    }
  }

  /**
   * Offline mode with an explicit target.
   *
   * - `online` restores the device: it clears the offline mechanism, then reads
   *   the device back and fails if it still reports offline.
   * - `dns_drop` keeps the ADB link alive, so it is the only option offered on a
   *   wireless device.
   * - `hardware` cuts Wi-Fi and mobile data. On a device connected over Wi-Fi
   *   that also cuts this tool's own link, so it is refused unless the user
   *   confirmed it explicitly.
   *
   * Every branch re-reads the device before it reports the new state.
   */
  public static async setOfflineMode(
    adbPath: string,
    serial: string,
    offline: boolean,
    modePreference: OfflineModePreference = 'auto',
    options: OfflineModeOptions = {}
  ): Promise<{ mode: 'dns_drop' | 'hardware'; offline: boolean }> {
    const isWireless = this.isWirelessDevice(serial)
    const isEmu = this.isEmulator(serial)
    const requested: 'dns_drop' | 'hardware' =
      modePreference === 'dns_drop'
        ? 'dns_drop'
        : modePreference === 'hardware'
          ? 'hardware'
          : isEmu || !isWireless
            ? 'hardware'
            : 'dns_drop'

    if (!offline) {
      await this.restoreOnline(adbPath, serial)
      return { mode: requested, offline: false }
    }

    if (requested === 'hardware') {
      if (isWireless && !options.allowWirelessHardwareCut) {
        throw new WirelessHardwareCutRefusedError(serial)
      }
      const before = await this.getNetworkState(adbPath, serial)
      await this.clearPrivateDns(adbPath, serial)
      await this.setWifiState(adbPath, serial, false)
      await this.setMobileDataState(adbPath, serial, false)
      NetworkJournal.shared().update(serial, {
        offlineMode: 'hardware',
        wifiOffByTool: before.wifiEnabled === true,
        dataOffByTool: before.mobileDataEnabled === true
      })
      await this.waitForState(
        adbPath,
        serial,
        state => state.isOffline && state.offlineMode === 'hardware',
        'the radios to be off'
      )
      return { mode: 'hardware', offline: true }
    }

    // dns_drop: bring the radios back only if this tool (or a hardware cut) took
    // them away, so switching from a hardware cut to DNS drop never leaves the
    // device with no transport at all, and a phone whose Wi-Fi the user turned off
    // is not switched on behind their back.
    const before = await this.getNetworkState(adbPath, serial)
    const radiosWereCut =
      (before.isOffline && before.offlineMode === 'hardware') ||
      NetworkJournal.shared().get(serial)?.wifiOffByTool === true
    if (radiosWereCut) {
      await this.restoreRadios(adbPath, serial)
    }
    await this.setDnsOffline(adbPath, serial, true)
    await this.waitForState(adbPath, serial, state => state.offlineMode === 'dns_drop', 'the DNS drop to apply')
    return { mode: 'dns_drop', offline: true }
  }

  /**
   * Throttle the network. On an emulator the emulator console applies the
   * shaping and nothing else is touched; on a phone a local mock proxy does it.
   */
  public static async setNetworkThrottle(
    adbPath: string,
    serial: string,
    preset: 'normal' | '2g' | '3g' | 'delay3s'
  ): Promise<NetworkThrottleResult> {
    if (this.isEmulator(serial)) {
      const { speed, delay } = EMULATOR_PRESETS[preset]
      await this.applyEmulatorNetwork(adbPath, serial, speed, delay)
      // The emulator console answered for both settings: no proxy, no mock server.
      return { appliedVia: 'emulator', endpoint: null, reachability: null }
    }

    if (preset === 'normal') {
      const restored = await this.restoreUserProxy(adbPath, serial)
      if (restored.wrote) {
        await this.waitForState(
          adbPath,
          serial,
          state => state.proxy === restored.expected,
          'the proxy to return to its own value'
        )
      }
      return { appliedVia: 'mock_proxy', endpoint: null, reachability: null }
    }

    const delayMs = preset === 'delay3s' ? 3000 : preset === '2g' ? 1500 : 600
    const { endpoint, reachability } = await this.startMockProxy(adbPath, serial, { mode: 'delay', delayMs })
    return { appliedVia: 'mock_proxy', endpoint, reachability }
  }

  /**
   * Inject a simulated error state. `none` clears every simulation this tool
   * started, including a user proxy it had replaced.
   */
  public static async simulateErrorState(
    adbPath: string,
    serial: string,
    errorType: 'none' | 'connection_refused' | 'http_500' | 'http_404' | 'http_401'
  ): Promise<NetworkErrorSimulationResult> {
    if (errorType === 'none') {
      const restored = await this.restoreUserProxy(adbPath, serial)
      await this.restoreUserDns(adbPath, serial)
      if (restored.wrote) {
        await this.waitForState(
          adbPath,
          serial,
          state => state.proxy === restored.expected,
          'the proxy to return to its own value'
        )
      }
      return { endpoint: null, reachability: null }
    }

    if (errorType === 'connection_refused') {
      await this.restoreUserProxy(adbPath, serial)
      await this.setDnsOffline(adbPath, serial, true)
      await this.waitForState(adbPath, serial, state => state.offlineMode === 'dns_drop', 'the DNS drop to apply')
      return { endpoint: null, reachability: null }
    }

    const mode = errorType.replace('http_', 'error_') as 'error_500' | 'error_404' | 'error_401'
    const { endpoint, reachability } = await this.startMockProxy(adbPath, serial, { mode })
    return { endpoint, reachability }
  }

  /**
   * Single source of truth for "what counts as an active network modification".
   * Derived values are folded into their cause so one action never counts twice:
   * - the blackhole proxy belongs to offline (isolated), not to a user HTTP proxy;
   * - the invalid-DNS specifier belongs to offline (dns_drop), not to Private DNS;
   * - the mock proxy behind throttling / error injection is not a user proxy.
   */
  public static summarizeSimulation(state: NetworkConfigState): NetworkSimulationSummary {
    const items: string[] = []
    const offline = state.isOffline === true

    if (offline) {
      items.push(
        state.offlineMode === 'dns_drop'
          ? 'Offline (host drop)'
          : state.offlineMode === 'hardware'
            ? 'Offline (radios off)'
            : 'Offline'
      )
    }
    if (state.activeThrottle) {
      items.push(state.activeThrottle)
    }
    if (state.activeErrorSimulation && !offline) {
      items.push(state.activeErrorSimulation)
    }

    const internalProxyInUse =
      offline || Boolean(state.activeThrottle) || Boolean(state.activeErrorSimulation) || state.proxyIsToolOwned === true
    if (state.proxy && !internalProxyInUse) {
      items.push('HTTP proxy')
    }
    if (state.dnsMode === 'hostname' && state.dnsSpecifier && !offline) {
      items.push('Private DNS')
    }

    return { count: items.length, items }
  }

  /**
   * Single source of truth for restoring the device's network to defaults.
   * Every step is attempted; a failing step is reported by name instead of
   * aborting the rest, so a partial restore still recovers what it can. The
   * device is read back at the end: a restore that did not take is a failure,
   * not a success.
   */
  public static async restoreDefaults(adbPath: string, serial: string): Promise<{ failedSteps: string[] }> {
    const steps: Array<{ name: string; run: () => Promise<unknown> }> = [
      { name: 'stop mock proxy', run: () => this.stopMockProxy() },
      { name: 'restore own HTTP proxy', run: () => this.restoreDefaultsProxy(adbPath, serial) },
      { name: 'restore own private DNS', run: () => this.restoreUserDns(adbPath, serial) },
      { name: 'restore online mode', run: () => this.restoreOnline(adbPath, serial) },
      {
        name: 'reset network throttle',
        run: () => this.setNetworkThrottle(adbPath, serial, 'normal')
      },
      { name: 'clear error simulation', run: () => this.simulateErrorState(adbPath, serial, 'none') },
      {
        name: 'verify device state',
        run: async () => {
          const state = await this.getNetworkState(adbPath, serial)
          if (state.isOffline || state.proxyIsToolOwned) {
            throw new NetworkVerificationError(`The device still reports ${this.describeState(state)}.`)
          }
        }
      }
    ]

    const failedSteps: string[] = []
    for (const step of steps) {
      try {
        await step.run()
      } catch {
        failedSteps.push(step.name)
      }
    }
    if (failedSteps.length === 0) {
      NetworkJournal.shared().clear(serial)
    }
    return { failedSteps }
  }

  /** Stop the mock proxy and drop its connections (bounded, never hangs). */
  public static async stopMockProxy(): Promise<void> {
    await MockErrorProxyService.getInstance().stop()
  }

  /**
   * The panel is closing: do not leave the phone pointing at a port that is
   * about to disappear. Restore the device's own proxy first, then stop.
   */
  public static async releaseOnPanelClose(adbPath: string, serial: string): Promise<void> {
    const journal = NetworkJournal.shared().get(serial)
    if (journal?.writtenProxy) {
      await this.restoreUserProxy(adbPath, serial).catch(() => undefined)
    }
    await this.stopMockProxy()
  }

  /**
   * Ask the device itself whether it can reach the proxy address we are about
   * to hand it. `confirmed` means a TCP connection to the port opened from the
   * device; `unconfirmed` means the host answered a ping but the port could not
   * be probed; an unreachable host throws instead of reporting success.
   */
  public static async probeProxyFromDevice(
    adbPath: string,
    serial: string,
    host: string,
    port: number
  ): Promise<ProxyReachability> {
    const probe =
      `toybox nc -w 2 ${host} ${port} < /dev/null > /dev/null 2>&1 && echo AF_PORT_OPEN ` +
      `|| (ping -c 1 -W 2 ${host} > /dev/null 2>&1 && echo AF_HOST_UP || echo AF_UNREACHABLE)`

    let output = ''
    try {
      output = await this.runAdbShell(adbPath, serial, [probe])
    } catch {
      // The device could not run the probe at all; that is not proof either way.
      return 'unconfirmed'
    }

    if (output.includes('AF_PORT_OPEN')) {
      return 'confirmed'
    }
    if (output.includes('AF_HOST_UP')) {
      return 'unconfirmed'
    }
    if (output.includes('AF_UNREACHABLE')) {
      throw new NetworkVerificationError(
        `The device could not reach ${host}:${port}. Check that this computer and the device are on the same network, and that a firewall allows the port.`
      )
    }
    // Neither `nc` nor `ping` answered (an old or restricted shell): the port is
    // unproven, so it is reported as unconfirmed rather than as a success.
    return 'unconfirmed'
  }

  /** A short, factual description of what the device reports. */
  public static describeState(state: NetworkConfigState): string {
    const parts: string[] = []
    parts.push(state.isOffline ? `offline (${state.offlineMode || 'unknown mode'})` : 'online')
    if (state.proxy) {
      parts.push(`proxy ${state.proxy}${state.proxyIsToolOwned ? ' (written by this tool)' : ''}`)
    }
    if (state.dnsMode === 'hostname' && state.dnsSpecifier) {
      parts.push(`private DNS ${state.dnsSpecifier}`)
    }
    return parts.join(', ')
  }

  // --- internals ---------------------------------------------------------

  private static routeAddress(): string | null {
    let socket: dgram.Socket | null = null
    try {
      socket = dgram.createSocket('udp4')
      socket.on('error', () => undefined)
      socket.connect(53, '1.1.1.1')
      const address = socket.address()
      if (address && address.address && address.address !== '0.0.0.0' && !address.address.startsWith('127.')) {
        return address.address
      }
      return null
    } catch {
      return null
    } finally {
      try {
        socket?.close()
      } catch {
        // Already closed.
      }
    }
  }

  /**
   * Reads several global settings in one adb process.
   *
   * Each read is a separate line of output in the order asked, because each
   * command is echoed with a marker first: a value that is empty or `null`
   * would otherwise be indistinguishable from a missing line.
   */
  private static async readSettingsBatch(
    adbPath: string,
    serial: string,
    keys: string[]
  ): Promise<Record<string, string | null>> {
    const marker = '__AIRFLUTTER_SETTING__'
    const script = keys
      .map(key => `echo ${marker}${key}; settings get global ${key}`)
      .join('; ')

    let output: string
    try {
      output = await this.runAdbShell(adbPath, serial, [script])
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new NetworkStateUnreadableError(serial, reason)
    }

    const result: Record<string, string | null> = {}
    let currentKey: string | undefined
    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed.startsWith(marker)) {
        currentKey = trimmed.slice(marker.length)
        result[currentKey] = null
        continue
      }
      if (currentKey && trimmed !== '') {
        result[currentKey] = trimmed === 'null' ? null : trimmed
        currentKey = undefined
      }
    }

    if (Object.keys(result).length !== keys.length) {
      // The batched read did not come back in the shape expected (an OEM shell
      // that mangles multi-command strings, say). Fall back to one call per key
      // rather than reporting a device state that was never read.
      const fallback: Record<string, string | null> = {}
      for (const key of keys) {
        fallback[key] = await this.readSetting(adbPath, serial, key)
      }
      return fallback
    }

    return result
  }

  private static async readSetting(adbPath: string, serial: string, key: string): Promise<string | null> {
    let output: string
    try {
      output = await this.runAdbShell(adbPath, serial, ['settings', 'get', 'global', key])
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new NetworkStateUnreadableError(serial, reason)
    }
    const value = (output || '').trim()
    return value === '' || value === 'null' ? null : value
  }

  private static async writeSetting(adbPath: string, serial: string, key: string, value: string): Promise<void> {
    await this.runAdbShell(adbPath, serial, ['settings', 'put', 'global', key, value])
  }

  private static async expectSetting(
    adbPath: string,
    serial: string,
    key: string,
    expected: string,
    label: string
  ): Promise<void> {
    const actual = await this.readSetting(adbPath, serial, key)
    if (actual !== expected) {
      throw new NetworkVerificationError(
        `The device did not keep the ${label}: asked for "${expected}", the device reports "${actual === null ? 'nothing' : actual}".`,
        actual === null ? undefined : actual
      )
    }
  }

  /** Read the device until `predicate` holds, or fail with what it actually reports. */
  private static async waitForState(
    adbPath: string,
    serial: string,
    predicate: (state: NetworkConfigState) => boolean,
    expected: string
  ): Promise<NetworkConfigState> {
    let last: NetworkConfigState | null = null
    for (let attempt = 0; attempt < VERIFY_ATTEMPTS; attempt += 1) {
      last = await this.getNetworkState(adbPath, serial)
      if (predicate(last)) {
        return last
      }
      await new Promise(resolve => setTimeout(resolve, VERIFY_DELAY_MS))
    }
    throw new NetworkVerificationError(
      `The device did not confirm ${expected}; it reports ${this.describeState(last as NetworkConfigState)}.`,
      last ? this.describeState(last) : undefined
    )
  }

  private static async restoreRadios(adbPath: string, serial: string): Promise<void> {
    await this.setWifiState(adbPath, serial, true).catch(() => undefined)
    await this.setMobileDataState(adbPath, serial, true).catch(() => undefined)
    await this.setAirplaneMode(adbPath, serial, false).catch(() => undefined)
  }

  /** Bring the device back online and confirm it, or throw with what is left. */
  private static async restoreOnline(adbPath: string, serial: string): Promise<void> {
    const entry = NetworkJournal.shared().get(serial)
    const state = await this.getNetworkState(adbPath, serial).catch(() => null)
    const hardwareOffline = Boolean(state && state.isOffline && state.offlineMode === 'hardware')

    if (entry?.wifiOffByTool || hardwareOffline) {
      await this.setWifiState(adbPath, serial, true).catch(() => undefined)
    }
    if (entry?.dataOffByTool || hardwareOffline) {
      await this.setMobileDataState(adbPath, serial, true).catch(() => undefined)
    }
    await this.setAirplaneMode(adbPath, serial, false).catch(() => undefined)
    await this.restoreUserDns(adbPath, serial)
    NetworkJournal.shared().update(serial, { offlineMode: null, wifiOffByTool: false, dataOffByTool: false })
    await this.waitForState(adbPath, serial, current => !current.isOffline, 'the device to come back online')
  }

  /**
   * Undo a proxy this tool wrote, and only that. A device whose proxy this tool
   * never touched keeps it: clearing a simulation must not clear a proxy the
   * user set themselves.
   */
  private static async restoreUserProxy(
    adbPath: string,
    serial: string
  ): Promise<{ wrote: boolean; expected: string | null }> {
    await this.stopMockProxy()
    const journal = NetworkJournal.shared()
    const entry = journal.get(serial)
    if (!entry || !entry.writtenProxy) {
      return { wrote: false, expected: entry?.userProxy || null }
    }

    const userProxy = entry.userProxy
    const target = userProxy ? splitEndpoint(userProxy) : null
    if (target) {
      await this.setHttpProxy(adbPath, serial, target.host, target.port)
    } else {
      await this.clearHttpProxy(adbPath, serial)
    }
    journal.update(serial, { writtenProxy: null })
    this.pruneJournal(serial)
    return { wrote: true, expected: target ? userProxy : null }
  }

  /**
   * "Restore defaults" also removes a proxy that no journal entry explains, so a
   * stale value from an earlier session cannot survive the button.
   */
  private static async restoreDefaultsProxy(adbPath: string, serial: string): Promise<void> {
    const journal = NetworkJournal.shared()
    const entry = journal.get(serial)
    if (entry?.writtenProxy) {
      await this.restoreUserProxy(adbPath, serial)
      return
    }
    if (entry?.userProxy) {
      const target = splitEndpoint(entry.userProxy)
      if (target) {
        await this.setHttpProxy(adbPath, serial, target.host, target.port)
        return
      }
    }
    await this.clearHttpProxy(adbPath, serial)
    journal.update(serial, { writtenProxy: null })
    this.pruneJournal(serial)
  }

  /** Drop the entry once nothing of this tool's is left on the device. */
  private static pruneJournal(serial: string): void {
    const journal = NetworkJournal.shared()
    const entry = journal.get(serial)
    if (!entry) {
      return
    }
    const clean =
      !entry.writtenProxy && !entry.writtenDnsSpecifier && !entry.offlineMode && !entry.wifiOffByTool && !entry.dataOffByTool
    if (clean) {
      journal.clear(serial)
    }
  }

  /** Put back the private DNS the device had before this tool replaced it. */
  private static async restoreUserDns(adbPath: string, serial: string): Promise<void> {
    const journal = NetworkJournal.shared()
    const entry = journal.get(serial)
    if (entry?.userDnsMode === 'hostname' && entry.userDnsSpecifier) {
      await this.setPrivateDns(adbPath, serial, entry.userDnsSpecifier)
    } else {
      await this.clearPrivateDns(adbPath, serial)
    }
    journal.update(serial, { writtenDnsSpecifier: null })
  }

  /**
   * Remember the device's own settings at the moment this tool writes over them.
   *
   * It is captured per simulation, not once ever: if the user changed their proxy
   * between two runs, the value to restore is the one on the device now. A value
   * this tool left behind itself is not mistaken for the user's.
   */
  private static async captureBaseline(adbPath: string, serial: string): Promise<DeviceNetworkJournalEntry> {
    const journal = NetworkJournal.shared()
    const entry = journal.get(serial)
    const state = await this.getNetworkState(adbPath, serial)
    const proxyIsOurs = Boolean(state.proxy) && entry?.writtenProxy === state.proxy
    const dnsIsOurs = state.dnsMode === 'hostname' && state.dnsSpecifier === DNS_OFFLINE_HOST
    return journal.update(serial, {
      baselineCaptured: true,
      userProxy: proxyIsOurs ? entry?.userProxy ?? null : state.proxy,
      userDnsMode: dnsIsOurs ? entry?.userDnsMode ?? null : state.dnsMode,
      userDnsSpecifier: dnsIsOurs ? entry?.userDnsSpecifier ?? null : state.dnsSpecifier
    })
  }

  /**
   * Start the mock proxy on an address this device can reach, point the device
   * at it, and probe the port from the device before claiming it works.
   */
  private static async startMockProxy(
    adbPath: string,
    serial: string,
    options: MockProxyOptions
  ): Promise<{ endpoint: string; reachability: ProxyReachability }> {
    await this.captureBaseline(adbPath, serial)
    const bindHost = this.getLocalIp()
    const mockProxy = MockErrorProxyService.getInstance()
    const { port } = await mockProxy.start({ ...options, bindHost })
    const endpoint = formatEndpoint(bindHost, port)

    try {
      await this.setHttpProxy(adbPath, serial, bindHost, port)
      NetworkJournal.shared().update(serial, { writtenProxy: endpoint })
      const reachability = await this.probeProxyFromDevice(adbPath, serial, bindHost, port)
      return { endpoint, reachability }
    } catch (error) {
      // Roll back rather than leave the phone pointed at an address it cannot use.
      await this.restoreUserProxy(adbPath, serial).catch(() => undefined)
      await this.stopMockProxy().catch(() => undefined)
      throw error
    }
  }

  private static async applyEmulatorNetwork(
    adbPath: string,
    serial: string,
    speed: string,
    delay: string
  ): Promise<void> {
    await this.expectEmulatorAck(adbPath, serial, ['emu', 'network', 'speed', speed], `speed ${speed}`)
    await this.expectEmulatorAck(adbPath, serial, ['emu', 'network', 'delay', delay], `delay ${delay}`)
  }

  /**
   * The emulator console answers "OK" for a command it applied and "KO: ..."
   * for one it did not. Exit status alone proves nothing, so the answer is read.
   */
  private static async expectEmulatorAck(
    adbPath: string,
    serial: string,
    args: string[],
    label: string
  ): Promise<void> {
    const answer = (await this.runAdb(adbPath, ['-s', serial, ...args])).trim()
    if (answer !== 'OK') {
      throw new NetworkVerificationError(
        `The emulator did not apply the network ${label} (answered "${answer || 'nothing'}").`,
        answer || undefined
      )
    }
  }

  private static runAdbShell(adbPath: string, serial: string, args: string[]): Promise<string> {
    return this.runAdb(adbPath, ['-s', serial, 'shell', ...args])
  }

  private static runAdb(adbPath: string, args: string[]): Promise<string> {
    const started = Date.now()
    const done = (): void => adbMetrics.record(adbCallLabel(args), Date.now() - started)
    return new Promise((resolve, reject) => {
      execFile(
        adbPath,
        args,
        { windowsHide: true, timeout: 15000 },
        (error, stdout, stderr) => {
          done()
          if (error) {
            reject(new Error(stderr || stdout || error.message))
          } else {
            resolve(stdout.trim())
          }
        }
      )
    })
  }
}
