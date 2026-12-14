/**
 * The device discovery list.
 *
 * Pure parsing and composition only: everything here takes the text a tool
 * produced and returns data, so it can be tested without a phone, a network or
 * an adb binary. The discovery service in ./discoveryService does the IO.
 *
 * Two rules hold everywhere in this module:
 *  1. A name is only used when a source actually supplied it. Nothing is
 *     invented, and a device we cannot name reports its IP.
 *  2. Identity is stable across address changes. mDNS service names and adb
 *     serials survive a new IP; `ip:port` does not, so it is the last resort.
 */

export type AdbDeviceState = 'device' | 'unauthorized' | 'offline' | 'unknown';

export type NameSource = 'device' | 'mdns' | 'hostname' | 'vendor' | 'ip';

export interface MdnsService {
  /** e.g. adb-XXXXXX-YYYYYY */
  serviceName: string;
  ip: string;
  /** The port adb is actually listening on. Android 11+ uses a random one. */
  port: string;
  endpoint: string;
}

export interface DiscoveredDevice {
  /** Stable identity: mDNS service name, else adb serial, else ip:port. */
  identity: string;
  name: string;
  nameSource: NameSource;
  ip: string;
  port: string;
  endpoint: string;
  mac?: string;
  vendor?: string;
  /** Whether the legacy fixed port answered. Not the same as "adb reachable". */
  portOpen: boolean;
  adbState: AdbDeviceState;
  lastConnected: boolean;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isIPv4(value: string): boolean {
  const match = IPV4.exec(value.trim());
  if (!match) {
    return false;
  }
  return match.slice(1).every((part) => Number(part) <= 255);
}

/**
 * `adb mdns services` output. Lines look like:
 *   adb-44021FDH2004K5-abcdef _adb-tls-connect._tcp 192.168.1.24:37143
 *   adb-RK8X5QWSDZ-wKIZwR _adb._tcp 5.5.5.100:5555
 *
 * adb emits more than one service type, and which one a phone uses depends on the
 * Android version and on how wireless debugging was switched on. Android 11+ advertises
 * `_adb-tls-connect._tcp` with a random port; older builds, and some vendor ROMs, advertise
 * the legacy `_adb._tcp` on the fixed 5555. Both are real devices, so the rule here is
 * "anything adb-shaped", not a list of the types we happened to see first: an adb-prefixed
 * type we do not know is still a device, never silently dropped.
 */
const ADB_SERVICE_TYPE = /^_adb(?:[.-]|$)/i;

/** A TLS connect service is the most useful: it carries the port adb is really on. */
function mdnsTypeRank(type: string): number {
  if (type === '_adb-tls-connect._tcp') {
    return 3;
  }
  if (type === '_adb._tcp') {
    return 2;
  }
  return 1;
}

export function parseMdnsServices(output: string): MdnsService[] {
  const byServiceName = new Map<string, { service: MdnsService; rank: number }>();
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^List of discovered/i.test(line)) {
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length < 3) {
      continue;
    }
    const [serviceName, rawType, endpoint] = parts;
    // adb prints the type with a trailing dot on some platforms.
    const type = rawType.toLowerCase().replace(/\.+$/, '');
    if (!ADB_SERVICE_TYPE.test(type)) {
      continue;
    }
    // The pairing service carries the port of the "Pair device with pairing code"
    // dialog. It is not a debuggable device, and its port stops answering when the
    // dialog closes, so it must never be listed or chosen as a connect endpoint.
    if (/^_adb-tls-pairing(?:[.-]|$)/i.test(type)) {
      continue;
    }
    const separator = endpoint.lastIndexOf(':');
    if (separator <= 0) {
      continue;
    }
    const ip = endpoint.slice(0, separator);
    const port = endpoint.slice(separator + 1);
    if (!isIPv4(ip) || !/^\d+$/.test(port)) {
      continue;
    }
    // The same phone can advertise both the legacy and the TLS service. That is one
    // device, and the row should carry the port adb is actually listening on.
    const rank = mdnsTypeRank(type);
    const existing = byServiceName.get(serviceName);
    if (!existing || rank > existing.rank) {
      byServiceName.set(serviceName, { service: { serviceName, ip, port, endpoint }, rank });
    }
  }
  return Array.from(byServiceName.values()).map((entry) => entry.service);
}

/** `arp -a` on macOS/Linux and on Windows, plus `ip neigh` on Linux. */
export function parseArpTable(output: string): Map<string, string> {
  const table = new Map<string, string>();
  const mac = /([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})/i;
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    const ipMatch = line.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
    const macMatch = line.match(mac);
    if (!ipMatch || !macMatch) {
      continue;
    }
    const ip = ipMatch[1];
    if (!isIPv4(ip)) {
      continue;
    }
    const normalised = macMatch[1].toLowerCase().replace(/-/g, ':');
    if (normalised === '00:00:00:00:00:00' || /^ff:ff:ff/.test(normalised)) {
      continue;
    }
    if (!table.has(ip)) {
      table.set(ip, normalised);
    }
  }
  return table;
}

/**
 * A deliberately small OUI table: the phone makers this extension is actually
 * used with. An address that is not in it returns undefined, and the row shows
 * no vendor rather than a guess.
 */
const OUI: Array<[string, string]> = [
  ['00:1a:7d', 'Samsung'],
  ['00:12:fb', 'Samsung'],
  ['34:23:ba', 'Samsung'],
  ['5c:0a:5b', 'Samsung'],
  ['8c:77:12', 'Samsung'],
  ['f4:0e:22', 'Samsung'],
  ['3c:5a:b4', 'Google'],
  ['54:60:09', 'Google'],
  ['94:eb:2c', 'Google'],
  ['f4:f5:d8', 'Google'],
  ['00:9a:cd', 'OnePlus'],
  ['64:a2:f9', 'OnePlus'],
  ['c0:ee:fb', 'OnePlus'],
  ['28:ff:3e', 'Xiaomi'],
  ['34:ce:00', 'Xiaomi'],
  ['64:b4:73', 'Xiaomi'],
  ['78:02:f8', 'Xiaomi'],
  ['50:8f:4c', 'Xiaomi'],
  ['00:ee:bd', 'HTC'],
  ['18:26:49', 'Huawei'],
  ['48:db:50', 'Huawei'],
  ['70:72:3c', 'Huawei'],
  ['e0:24:7f', 'Huawei'],
  ['00:0e:6d', 'Oppo'],
  ['3c:9d:69', 'Oppo'],
  ['ac:c1:ee', 'Oppo'],
  ['2c:54:91', 'Motorola'],
  ['40:78:6a', 'Motorola'],
  ['f8:e0:79', 'Motorola'],
  ['00:1b:11', 'Nokia'],
  ['9c:5c:8e', 'Nokia'],
  ['10:df:8b', 'Sony'],
  ['30:a8:db', 'Sony'],
  ['00:0a:f5', 'Apple'],
  ['3c:07:54', 'Apple'],
  ['a4:83:e7', 'Apple']
];

export function vendorFromMac(mac: string | undefined): string | undefined {
  if (!mac) {
    return undefined;
  }
  const prefix = mac.toLowerCase().slice(0, 8);
  const hit = OUI.find(([oui]) => oui === prefix);
  return hit ? hit[1] : undefined;
}

export interface NameInputs {
  model?: string;
  manufacturer?: string;
  mdnsServiceName?: string;
  hostname?: string;
  vendor?: string;
  ip: string;
}

/**
 * Resolution order, as agreed: the device's own model and manufacturer, then
 * the mDNS instance name, then the hostname, then the vendor, then the IP.
 */
export function resolveDeviceName(inputs: NameInputs): { name: string; nameSource: NameSource } {
  const model = inputs.model?.trim();
  const manufacturer = inputs.manufacturer?.trim();
  if (model) {
    const known = manufacturer && !model.toLowerCase().startsWith(manufacturer.toLowerCase());
    return { name: known ? `${manufacturer} ${model}` : model, nameSource: 'device' };
  }
  const mdnsInstance = inputs.mdnsServiceName?.replace(/^adb-/i, '').trim();
  if (mdnsInstance) {
    // adb names the service adb-<serial>-<random>; the serial is the useful part.
    const serial = mdnsInstance.split('-')[0];
    return { name: serial || mdnsInstance, nameSource: 'mdns' };
  }
  const hostname = inputs.hostname?.trim();
  if (hostname && hostname !== '?' && !isIPv4(hostname)) {
    return { name: hostname, nameSource: 'hostname' };
  }
  if (inputs.vendor) {
    return { name: `${inputs.vendor} device`, nameSource: 'vendor' };
  }
  return { name: inputs.ip, nameSource: 'ip' };
}

export interface MergeInputs {
  mdns: MdnsService[];
  /** Devices adb already knows about, keyed by their serial or endpoint. */
  adb: Array<{ serial: string; state: AdbDeviceState; model?: string; manufacturer?: string }>;
  arp: Map<string, string>;
  hostnames: Map<string, string>;
  /** Identity of the device the user connected to last, if any. */
  lastConnectedIdentity?: string;
}

/**
 * Compose one row per device. mDNS wins over the sweep for the same address
 * because it carries the real port, and identity prefers the mDNS service name
 * so a device that changes IP is still recognised as the same device.
 */
export function mergeDiscoveredDevices(inputs: MergeInputs): DiscoveredDevice[] {
  const byIdentity = new Map<string, DiscoveredDevice>();

  const adbByEndpoint = new Map<string, { state: AdbDeviceState; model?: string; manufacturer?: string }>();
  const adbBySerial = new Map<string, { state: AdbDeviceState; model?: string; manufacturer?: string }>();
  for (const device of inputs.adb) {
    adbByEndpoint.set(device.serial, device);
    adbBySerial.set(device.serial, device);
  }

  const push = (row: DiscoveredDevice) => {
    const existing = byIdentity.get(row.identity);
    if (!existing) {
      byIdentity.set(row.identity, row);
      return;
    }
    // Prefer the row that knows more, without ever downgrading a real name.
    byIdentity.set(row.identity, {
      ...existing,
      ...row,
      name: existing.nameSource === 'ip' ? row.name : existing.name,
      nameSource: existing.nameSource === 'ip' ? row.nameSource : existing.nameSource,
      mac: row.mac ?? existing.mac,
      vendor: row.vendor ?? existing.vendor,
      adbState: row.adbState !== 'unknown' ? row.adbState : existing.adbState,
      portOpen: existing.portOpen || row.portOpen
    });
  };

  for (const service of inputs.mdns) {
    const mac = inputs.arp.get(service.ip);
    const vendor = vendorFromMac(mac);
    const adb = adbByEndpoint.get(service.endpoint) || adbBySerial.get(service.serviceName);
    const { name, nameSource } = resolveDeviceName({
      model: adb?.model,
      manufacturer: adb?.manufacturer,
      mdnsServiceName: service.serviceName,
      hostname: inputs.hostnames.get(service.ip),
      vendor,
      ip: service.ip
    });
    push({
      identity: service.serviceName,
      name,
      nameSource,
      ip: service.ip,
      port: service.port,
      endpoint: service.endpoint,
      mac,
      vendor,
      portOpen: false,
      adbState: adb?.state ?? 'unknown',
      lastConnected: inputs.lastConnectedIdentity === service.serviceName
    });
  }

  // Devices adb already knows about that neither source listed (USB, or a
  // connection made outside the panel) still belong in the list.
  for (const device of inputs.adb) {
    const [host, port] = splitEndpoint(device.serial);
    if (!host || !isIPv4(host)) {
      continue;
    }
    const already = Array.from(byIdentity.values()).some((row) => row.endpoint === device.serial);
    if (already) {
      continue;
    }
    const mac = inputs.arp.get(host);
    const vendor = vendorFromMac(mac);
    const { name, nameSource } = resolveDeviceName({
      model: device.model,
      manufacturer: device.manufacturer,
      hostname: inputs.hostnames.get(host),
      vendor,
      ip: host
    });
    push({
      identity: device.serial,
      name,
      nameSource,
      ip: host,
      port: port ?? '',
      endpoint: device.serial,
      mac,
      vendor,
      portOpen: false,
      adbState: device.state,
      lastConnected: inputs.lastConnectedIdentity === device.serial
    });
  }

  return Array.from(byIdentity.values()).sort((a, b) => {
    if (a.lastConnected !== b.lastConnected) {
      return a.lastConnected ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

export function splitEndpoint(endpoint: string): [string, string | undefined] {
  const separator = endpoint.lastIndexOf(':');
  if (separator <= 0) {
    return [endpoint, undefined];
  }
  const host = endpoint.slice(0, separator);
  const port = endpoint.slice(separator + 1);
  return isIPv4(host) && /^\d+$/.test(port) ? [host, port] : [endpoint, undefined];
}
