/** The offline mechanism the device is actually in, or was asked to enter. */
export type OfflineMode = 'isolated' | 'dns_drop' | 'hardware'

/**
 * What the panel asked for. `online` is an explicit restore target, not a toggle:
 * the buttons send the state they want, so clicking one can never invert the
 * device by reading the other mode's state.
 */
export type OfflineModePreference = 'auto' | 'dns_drop' | 'hardware' | 'online'

export interface NetworkConfigState {
  /** True: every field below was read from the device. */
  stateKnown: true
  proxy: string | null
  dnsMode: string | null
  dnsSpecifier: string | null
  localIp: string
  isWireless: boolean
  isEmulator: boolean
  isOffline: boolean
  offlineMode: OfflineMode | null
  activeThrottle: string | null
  activeErrorSimulation: string | null
  /** Why the read failed, when `stateKnown` is false. */
  stateError: string | null
  /** The proxy on the device is one this tool wrote, not the user's own. */
  proxyIsToolOwned: boolean
  /** `settings get global wifi_on`, null when the device did not answer. */
  wifiEnabled: boolean | null
  /** `settings get global mobile_data`, null when the device did not answer. */
  mobileDataEnabled: boolean | null
}

/**
 * The state the panel must show when the device did not answer. Nothing is
 * claimed: `isOffline` is null (not false), so no consumer can read "online" out
 * of a device nobody read.
 */
export interface UnknownNetworkState {
  stateKnown: false
  stateError: string
  proxy: null
  dnsMode: null
  dnsSpecifier: null
  localIp: string
  isWireless: boolean
  isEmulator: boolean
  isOffline: null
  offlineMode: null
  activeThrottle: null
  activeErrorSimulation: null
  proxyIsToolOwned: false
  wifiEnabled: null
  mobileDataEnabled: null
}

/** What the panel receives: a read state, or the unknown state. */
export type NetworkStatePayload = NetworkConfigState | UnknownNetworkState

/** A plain-language account of every temporary network modification that is live. */
export interface NetworkSimulationSummary {
  count: number
  items: string[]
}

/** How sure the device's side of a proxy handoff is. */
export type ProxyReachability = 'confirmed' | 'unconfirmed'

export interface NetworkThrottleResult {
  appliedVia: 'emulator' | 'mock_proxy'
  /** The address written to the device, when the mock proxy answered. */
  endpoint: string | null
  reachability: ProxyReachability | null
}

export interface NetworkErrorSimulationResult {
  endpoint: string | null
  reachability: ProxyReachability | null
}
