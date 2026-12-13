/**
 * Remembered devices: the phones the user has actually connected to, kept under a
 * stable identity rather than an address.
 *
 * A phone that reboots, rejoins Wi-Fi or hands out a new DHCP lease keeps its mDNS
 * service name (and, failing that, its MAC), so remembering by identity is what makes
 * "connect to my phone" work tomorrow. The address is stored too, but only as the last
 * place we saw it: it is updated on every sighting and never used as the key.
 *
 * Everything here is pure. The store at the bottom is the only part that touches
 * storage, and it takes the storage in, so both halves are testable without VS Code.
 */

export interface RememberedDevice {
  /** Stable key: the mDNS service name, or the MAC when mDNS never named it. */
  identity: string;
  /** Last name we could give it, never invented from an address when a real one exists. */
  name: string;
  /** Last address we saw it on, kept for a direct connect attempt. */
  ip?: string;
  port?: string;
  mac?: string;
  vendor?: string;
  /** The model adb reported while connected, e.g. "SM A15F". Never guessed from the OUI. */
  model?: string;
  /** The maker adb reported, when it did. */
  manufacturer?: string;
  /** First time we ever saw it, so the list can stay ordered by a stable value. */
  firstConnectedAt: number;
  /** Last time we connected to it. */
  lastConnectedAt: number;
  /** Whether the panel should try this device on start. At most one is ever true. */
  autoReconnect: boolean;
}

/** Ten phones is already more than anyone reconnects to; the list stays small and honest. */
export const MAX_REMEMBERED_DEVICES = 10;

export interface RememberedDeviceInput {
  identity: string;
  name?: string;
  ip?: string;
  port?: string;
  mac?: string;
  vendor?: string;
  /** Only ever set from adb, never from an address or an OUI. */
  model?: string;
  manufacturer?: string;
}

function clean(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normaliseIdentity(input: RememberedDeviceInput): string | undefined {
  const identity = clean(input.identity);
  if (!identity) {
    return undefined;
  }
  return identity;
}

/**
 * Add or refresh a device. An existing identity is updated in place: its address and
 * name follow the newest sighting, its first-seen time is kept, and its auto-reconnect
 * flag is untouched. The result is newest-first and capped.
 */
export function rememberDevice(
  list: RememberedDevice[],
  input: RememberedDeviceInput,
  now: number
): RememberedDevice[] {
  const identity = normaliseIdentity(input);
  if (!identity) {
    return sortAndCap(list);
  }

  const existing = list.find((device) => device.identity === identity);
  const next: RememberedDevice = {
    identity,
    // A name that is just the address is worse than the one we already had.
    name: clean(input.name) ?? existing?.name ?? identity,
    ip: clean(input.ip) ?? existing?.ip,
    port: clean(input.port) ?? existing?.port,
    mac: clean(input.mac) ?? existing?.mac,
    vendor: clean(input.vendor) ?? existing?.vendor,
    model: clean(input.model) ?? existing?.model,
    manufacturer: clean(input.manufacturer) ?? existing?.manufacturer,
    firstConnectedAt: existing?.firstConnectedAt ?? now,
    lastConnectedAt: now,
    autoReconnect: existing?.autoReconnect ?? false
  };

  return sortAndCap([...list.filter((device) => device.identity !== identity), next]);
}

/** Drop one device by identity. Removing an unknown identity changes nothing. */
export function forgetDevice(list: RememberedDevice[], identity: string): RememberedDevice[] {
  return list.filter((device) => device.identity !== identity);
}

/**
 * Mark one device for auto-reconnect and clear the flag on every other: two phones
 * fighting over the connection at start is worse than none.
 */
export function setAutoReconnect(
  list: RememberedDevice[],
  identity: string,
  enabled: boolean
): RememberedDevice[] {
  return list.map((device) => {
    if (device.identity === identity) {
      return { ...device, autoReconnect: enabled };
    }
    return enabled ? { ...device, autoReconnect: false } : device;
  });
}

/** The device the panel should try on start, if the user marked one. */
export function pickAutoReconnect(list: RememberedDevice[]): RememberedDevice | undefined {
  return list
    .filter((device) => device.autoReconnect)
    .sort((a, b) => b.lastConnectedAt - a.lastConnectedAt)[0];
}

/**
 * The address worth trying first for a remembered device: the port we last connected
 * on if we know it, otherwise the wireless-debugging default.
 */
export function rememberedEndpoint(device: RememberedDevice): string | undefined {
  if (!device.ip) {
    return undefined;
  }
  return `${device.ip}:${device.port ?? '5555'}`;
}

function sortAndCap(list: RememberedDevice[]): RememberedDevice[] {
  return [...list]
    .sort((a, b) => b.lastConnectedAt - a.lastConnectedAt)
    .slice(0, MAX_REMEMBERED_DEVICES);
}

export interface RememberedDeviceStorage {
  get<T>(key: string, defaultValue?: T): T | undefined;
  update(key: string, value: unknown): Thenable<void> | Promise<void> | void;
}

/**
 * Reads and writes the remembered list in extension storage. Reads are tolerant: a
 * corrupt or hand-edited entry is dropped rather than shown as a broken row.
 */
export class RememberedDeviceStore {
  constructor(
    private readonly storage: RememberedDeviceStorage,
    private readonly key: string
  ) {}

  read(): RememberedDevice[] {
    const raw = this.storage.get<unknown>(this.key, []);
    if (!Array.isArray(raw)) {
      return [];
    }
    return raw.filter(isRememberedDevice).sort((a, b) => b.lastConnectedAt - a.lastConnectedAt);
  }

  async remember(input: RememberedDeviceInput, now: number = Date.now()): Promise<RememberedDevice[]> {
    const next = rememberDevice(this.read(), input, now);
    await this.storage.update(this.key, next);
    return next;
  }

  async forget(identity: string): Promise<RememberedDevice[]> {
    const next = forgetDevice(this.read(), identity);
    await this.storage.update(this.key, next);
    return next;
  }

  async setAutoReconnect(identity: string, enabled: boolean): Promise<RememberedDevice[]> {
    const next = setAutoReconnect(this.read(), identity, enabled);
    await this.storage.update(this.key, next);
    return next;
  }
}

function isRememberedDevice(value: unknown): value is RememberedDevice {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const row = value as Partial<RememberedDevice>;
  return (
    typeof row.identity === 'string' &&
    row.identity.trim().length > 0 &&
    typeof row.name === 'string' &&
    typeof row.firstConnectedAt === 'number' &&
    typeof row.lastConnectedAt === 'number' &&
    typeof row.autoReconnect === 'boolean'
  );
}

/**
 * A start-up attempt happens once, however many times the panel re-renders or the
 * webview re-announces itself. Keeping the guard a tiny object makes the "once"
 * behaviour testable without a phone, a window or a network.
 */
export class OncePerStart {
  private used = false;

  shouldRun(): boolean {
    if (this.used) {
      return false;
    }
    this.used = true;
    return true;
  }
}

/** The line the panel shows when a start-up reconnect worked. */
export function autoReconnectSuccessLine(name: string): string {
  return `Reconnected to ${name} on start.`;
}

/**
 * The line the panel shows when a start-up reconnect failed. It is a line in the
 * panel, never a toast: a phone that is simply not on this network is not an error
 * worth interrupting someone for.
 */
export function autoReconnectFailureLine(name: string, endpoint: string, reason: string): string {
  const cleaned = (reason || '').trim().replace(/\s+/g, ' ');
  const short = cleaned.length > 160 ? `${cleaned.slice(0, 157)}...` : cleaned;
  return `Could not reconnect to ${name} at ${endpoint} on start${short ? `: ${short}` : '.'} Open the panel to connect it again.`;
}
