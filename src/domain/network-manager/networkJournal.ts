import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

/**
 * What this tool changed on one device, and what the device had before.
 *
 * The panel needs this for two jobs that the device itself cannot answer:
 *  - put the user's own proxy and private DNS back when a simulation ends;
 *  - tell this tool's own stale proxy (written in an earlier session, now
 *    pointing at a closed port) apart from a proxy the user set themselves.
 *
 * It lives outside the extension host state on purpose: a window reload or a
 * VS Code restart must not turn our leftover proxy into "the user's proxy".
 */
export interface DeviceNetworkJournalEntry {
  serial: string
  /** True once the device's own settings have been captured for this entry. */
  baselineCaptured: boolean
  /** The proxy the device had before this tool first replaced it. */
  userProxy: string | null
  /** The proxy address this tool last wrote, so its own value is recognisable. */
  writtenProxy: string | null
  userDnsMode: string | null
  userDnsSpecifier: string | null
  /** The private-DNS specifier this tool last wrote. */
  writtenDnsSpecifier: string | null
  offlineMode: 'dns_drop' | 'hardware' | null
  /** The radios this tool turned off, so restore turns only those back on. */
  wifiOffByTool: boolean
  dataOffByTool: boolean
  updatedAt: string
}

interface JournalFile {
  version: 1
  devices: Record<string, DeviceNetworkJournalEntry>
}

function blankEntry(serial: string): DeviceNetworkJournalEntry {
  return {
    serial,
    baselineCaptured: false,
    userProxy: null,
    writtenProxy: null,
    userDnsMode: null,
    userDnsSpecifier: null,
    writtenDnsSpecifier: null,
    offlineMode: null,
    wifiOffByTool: false,
    dataOffByTool: false,
    updatedAt: new Date().toISOString()
  }
}

export class NetworkJournal {
  private static instance: NetworkJournal | null = null
  private entries: Record<string, DeviceNetworkJournalEntry> | null = null

  constructor(private readonly filePath: string) {}

  public static defaultPath(): string {
    return path.join(os.homedir(), '.air-flutter', 'network-journal.json')
  }

  public static shared(): NetworkJournal {
    if (!NetworkJournal.instance) {
      NetworkJournal.instance = new NetworkJournal(NetworkJournal.defaultPath())
    }
    return NetworkJournal.instance
  }

  /** Point the shared journal somewhere else (tests, or a fresh run). */
  public static useFile(filePath: string): NetworkJournal {
    NetworkJournal.instance = new NetworkJournal(filePath)
    return NetworkJournal.instance
  }

  public get(serial: string): DeviceNetworkJournalEntry | null {
    const entry = this.load()[serial]
    return entry ? { ...entry } : null
  }

  public update(serial: string, patch: Partial<DeviceNetworkJournalEntry>): DeviceNetworkJournalEntry {
    const devices = this.load()
    const next: DeviceNetworkJournalEntry = {
      ...(devices[serial] || blankEntry(serial)),
      ...patch,
      serial,
      updatedAt: new Date().toISOString()
    }
    devices[serial] = next
    this.save(devices)
    return { ...next }
  }

  public clear(serial: string): void {
    const devices = this.load()
    if (!(serial in devices)) {
      return
    }
    delete devices[serial]
    this.save(devices)
  }

  private load(): Record<string, DeviceNetworkJournalEntry> {
    if (this.entries) {
      return this.entries
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as JournalFile
      this.entries = parsed && parsed.devices ? parsed.devices : {}
    } catch {
      this.entries = {}
    }
    return this.entries
  }

  private save(devices: Record<string, DeviceNetworkJournalEntry>): void {
    this.entries = devices
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
      const payload: JournalFile = { version: 1, devices }
      fs.writeFileSync(this.filePath, JSON.stringify(payload, null, 2))
    } catch {
      // A read-only home must not break a simulation: the journal stays in memory.
    }
  }
}
