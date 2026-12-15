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
  /** Stable key: `serial:<ro.serialno>` once we know it, else the mDNS name, else the MAC. */
  identity: string;
  /**
   * The phone's own hardware serial (`getprop ro.serialno`), or the one embedded in
   * its mDNS service name. This is the only key that survives a new network, a new
   * lease and a new port, so it wins over everything else when it is known.
   */
  serial?: string;
  /** The name the user gave this phone. Wins over everything when it is set. */
  alias?: string;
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
  serial?: string;
  alias?: string;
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

/**
 * The hardware serial hidden in an mDNS service name.
 *
 * Android advertises `adb-<serial>-<random>` (and, under TLS, the same string with
 * a `._adb-tls-connect._tcp` suffix). The random half changes on every pairing, so
 * only the middle is worth keeping. Anything that does not follow that shape is
 * not a serial and comes back undefined: guessing here would merge two phones.
 */
export function extractSerialFromMdnsName(name: string): string | undefined {
  const raw = clean(name);
  if (!raw) {
    return undefined;
  }
  const base = raw.split('._')[0].replace(/\.$/, '');
  const withSuffix = /^adb-([A-Za-z0-9]{4,})-/.exec(base);
  if (withSuffix) {
    return withSuffix[1];
  }
  const alone = /^adb-([A-Za-z0-9]{4,})$/.exec(base);
  return alone ? alone[1] : undefined;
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
  const serial = clean(input.serial);
  if (!identity && !serial) {
    return sortAndCap(list);
  }

  // The same phone can already be here twice: an old `adb:ip:port` row from before
  // we knew its serial, and the mDNS row it also appears as. Matching on the serial
  // first is what collapses those into one row instead of adding a third.
  // A known serial is the canonical identity, whatever key the caller arrived with:
  // that is what stops the same phone living under an address, an mDNS name and a
  // serial at once.
  const canonicalIdentity = serial ? `serial:${serial}` : (identity as string);
  const mac = clean(input.mac);
  const address = clean(input.ip);
  const matches = list.filter((device) => {
    if (serial && device.serial === serial) {
      return true;
    }
    if (device.identity === canonicalIdentity) {
      return true;
    }
    if (serial) {
      // A row remembered from its mDNS name is the same phone under another key.
      if (extractSerialFromMdnsName(device.identity) === serial) {
        return true;
      }
      // And a row remembered from its address, before we ever knew the serial, is
      // the one this serial was just learned at. Only a row with no serial of its
      // own can be absorbed this way, so a stale address can never steal a phone.
      return !device.serial && !!address && device.ip === address;
    }
    // The MAC is the weakest key, and only when the serial cannot speak: two phones
    // sharing a MAC-shaped string is far likelier than two sharing a serial.
    return !!mac && device.mac === mac;
  });
  const oldest = matches.reduce<RememberedDevice | undefined>(
    (best, device) => (!best || device.firstConnectedAt < best.firstConnectedAt ? device : best),
    undefined
  );
  const kept = matches[0];
  const alias = clean(input.alias) ?? matches.map((device) => clean(device.alias)).find(Boolean);
  const next: RememberedDevice = {
    identity: canonicalIdentity,
    // A name that is just the address is worse than the one we already had.
    name: clean(input.name) ?? kept?.name ?? canonicalIdentity,
    ip: clean(input.ip) ?? kept?.ip,
    port: clean(input.port) ?? kept?.port,
    mac: mac ?? kept?.mac,
    vendor: clean(input.vendor) ?? kept?.vendor,
    model: clean(input.model) ?? kept?.model,
    manufacturer: clean(input.manufacturer) ?? kept?.manufacturer,
    firstConnectedAt: oldest?.firstConnectedAt ?? now,
    lastConnectedAt: now,
    autoReconnect: matches.some((device) => device.autoReconnect)
  };
  if (serial) {
    next.serial = serial;
  } else {
    const known = matches.map((device) => clean(device.serial)).find(Boolean);
    if (known) {
      next.serial = known;
    }
  }
  if (alias) {
    next.alias = alias;
  }

  return sortAndCap([...list.filter((device) => !matches.includes(device)), next]);
}

/**
 * Give one remembered phone a name of its own. `key` is the record's identity or its
 * serial, so a caller that only knows one of the two still hits the right row. An
 * empty alias clears it and the row falls back to whatever it was called before.
 */
export function renameDevice(list: RememberedDevice[], key: string, alias: string): RememberedDevice[] {
  const target = clean(key);
  if (!target) {
    return list;
  }
  const next = clean(alias);
  const bareSerial = target.startsWith('serial:') ? target.slice('serial:'.length) : target;
  return list.map((device) => {
    const hit =
      device.identity === target ||
      device.serial === target ||
      (!!device.serial && device.serial === bareSerial);
    if (!hit) {
      return device;
    }
    if (next) {
      return { ...device, alias: next };
    }
    const cleared = { ...device };
    delete cleared.alias;
    return cleared;
  });
}

/** What a row should be called: the user's own name, then the model, then the rest. */
export function displayNameFor(device: RememberedDevice): string {
  return clean(device.alias) ?? clean(device.model) ?? device.name;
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

  async rename(key: string, alias: string): Promise<RememberedDevice[]> {
    const next = renameDevice(this.read(), key, alias);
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
    (row.serial === undefined || typeof row.serial === 'string') &&
    (row.alias === undefined || typeof row.alias === 'string') &&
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
