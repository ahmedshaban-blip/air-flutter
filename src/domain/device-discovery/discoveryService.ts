import {
  AdbDeviceState,
  DiscoveredDevice,
  MdnsService,
  isIPv4,
  mergeDiscoveredDevices,
  parseArpTable,
  parseMdnsServices
} from './index';

/**
 * The IO half of device discovery: runs the three tools, then hands their text
 * to the pure functions in ./index. Everything is injected so the composition
 * can be tested without adb, a network or a phone.
 */
export interface CommandOutput {
  stdout: string;
  stderr: string;
}

export interface DiscoveryDeps {
  /** `adb <args>` against the configured adb binary. */
  runAdb: (args: string[], timeoutMs?: number) => Promise<CommandOutput>;
  /** A host tool such as `arp -a` or `ip neigh`. Rejects when it is not there. */
  runHost: (command: string, args: string[]) => Promise<CommandOutput>;
  /** TCP connect test, used only for the legacy fixed port. */
  isPortOpen: (host: string, port: number) => Promise<boolean>;
  /** The addresses worth probing on the legacy port. */
  scanLocalAddresses: () => Promise<string[]>;
  /** Identity of the device the user connected to last, if one is remembered. */
  lastConnectedIdentity?: string;
}

export interface DiscoveryResult {
  devices: DiscoveredDevice[];
  /** Non-fatal problems worth showing: which source was unavailable and why. */
  notes: string[];
}

const LEGACY_PORT = 5555;

/**
 * Discovery is bounded: the panel's first paint waits for it, so a slow network
 * must degrade to fewer rows rather than to a spinner that never clears.
 */
const MAX_PROBE_ADDRESSES = 64;

export async function discoverDevices(deps: DiscoveryDeps): Promise<DiscoveryResult> {
  const notes: string[] = [];

  // 1. mDNS first: it is the only source that knows the real port on Android 11+.
  let mdns: MdnsService[] = [];
  try {
    const { stdout } = await deps.runAdb(['mdns', 'services'], 10000);
    mdns = parseMdnsServices(stdout);
  } catch (error) {
    notes.push(`mDNS unavailable: ${messageOf(error)}`);
  }

  // 2. The ARP table gives MAC and vendor for addresses we can see.
  let arp = new Map<string, string>();
  for (const [command, args] of [['ip', ['neigh']], ['arp', ['-a']]] as Array<[string, string[]]>) {
    try {
      const { stdout } = await deps.runHost(command, args);
      arp = parseArpTable(stdout);
      if (arp.size > 0) {
        break;
      }
    } catch {
      // try the next tool
    }
  }
  if (arp.size === 0) {
    notes.push('No ARP table available: MAC and vendor are missing from the list.');
  }

  // 3. What adb already knows, for state and for names it can supply.
  const adb: Array<{ serial: string; state: AdbDeviceState; model?: string; manufacturer?: string }> = [];
  try {
    const { stdout } = await deps.runAdb(['devices', '-l'], 10000);
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || /^List of devices/i.test(trimmed)) {
        continue;
      }
      const [serial, rawState, ...props] = trimmed.split(/\s+/);
      if (!serial || !rawState) {
        continue;
      }
      const state: AdbDeviceState =
        rawState === 'device' || rawState === 'unauthorized' || rawState === 'offline' ? rawState : 'offline';
      const meta = new Map<string, string>();
      for (const prop of props) {
        const at = prop.indexOf(':');
        if (at > 0) {
          meta.set(prop.slice(0, at), prop.slice(at + 1));
        }
      }
      adb.push({
        serial,
        state,
        model: meta.get('model')?.replace(/_/g, ' '),
        manufacturer: meta.get('device') ? undefined : undefined
      });
    }
  } catch (error) {
    notes.push(`adb not usable: ${messageOf(error)}`);
  }

  // 4. The legacy fixed port, only as a fallback signal. Candidates are the
  //    addresses we can already see plus whatever a local scan returns.
  const candidates = new Set<string>();
  for (const ip of arp.keys()) {
    if (isIPv4(ip)) {
      candidates.add(ip);
    }
  }
  try {
    for (const ip of await withTimeout(deps.scanLocalAddresses().catch(() => []), 2500, [])) {
      if (isIPv4(ip)) {
        candidates.add(ip);
      }
    }
  } catch {
    // A missing scan only narrows the fallback, it does not break the list.
  }
  const sweep: Array<{ ip: string; port: string }> = [];
  const probeTargets = Array.from(candidates).slice(0, MAX_PROBE_ADDRESSES);
  if (candidates.size > MAX_PROBE_ADDRESSES) {
    notes.push(`Probed the first ${MAX_PROBE_ADDRESSES} addresses on the legacy port only.`);
  }
  const probeResults = await Promise.all(
    probeTargets.map(async (ip) => ({
      ip,
      open: await withTimeout(deps.isPortOpen(ip, LEGACY_PORT).catch(() => false), 1500, false)
    }))
  );
  for (const result of probeResults) {
    if (result.open) {
      sweep.push({ ip: result.ip, port: String(LEGACY_PORT) });
    }
  }

  const devices = mergeDiscoveredDevices({
    mdns,
    adb,
    sweep,
    arp,
    hostnames: new Map(),
    lastConnectedIdentity: deps.lastConnectedIdentity
  });

  return { devices, notes };
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
