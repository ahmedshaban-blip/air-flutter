/**
 * One phone is one row.
 *
 * adb reaches the same handset by several names at once: the classic
 * `ip:5555` tcpip port, a random wireless-debugging port that changes on every
 * reboot, and an mDNS name like
 * `adb-RK8X500WSDZ-wKIZwR._adb-tls-connect._tcp`. The panel listed all three as
 * separate phones, marked one of them USB, and left a dead one selected.
 *
 * The hardware serial (`ro.serialno`) is the identity that survives all of
 * that, so entries that share one are folded into a single row that carries
 * every transport it is reachable on.
 */
import { AndroidDevice } from './types'

/** How a serial reads: an mDNS adb service name is wireless, never USB. */
export function isWirelessSerial(serial: string): boolean {
  const value = String(serial || '')
  return (
    value.includes(':') ||
    /\._adb-tls-connect\._tcp\.?$/i.test(value) ||
    /\._adb-tls-pairing\._tcp\.?$/i.test(value) ||
    /^adb-[^.]*_adb-tls-connect\._tcp\.?$/i.test(value)
  )
}

/**
 * The hardware serial inside an mDNS service name, or undefined.
 *
 * adb names the service `adb-<hardware serial>-<random>`; the random suffix is
 * the part after the last dash, so everything before it is the serial.
 */
export function hardwareSerialFromMdns(serial: string): string | undefined {
  const match = /^adb-(.+)-[^-]+\._adb-tls-connect\._tcp\.?$/i.exec(String(serial || ''))
  return match ? match[1] : undefined
}

/** A phone as one row, with every name it answers to. */
export interface MergedDevice extends AndroidDevice {
  /** Other adb serials that are the same handset. */
  alternates?: string[]
  /** Every transport this phone is reachable on, e.g. ['wireless']. */
  transports?: string[]
  /** `ro.serialno`, when it was read. */
  hardwareSerial?: string
}

/** The entry to keep when a phone answers on several transports. */
function preferTransport(left: MergedDevice, right: MergedDevice): MergedDevice {
  const leftOnline = left.state === 'device'
  const rightOnline = right.state === 'device'
  if (leftOnline !== rightOnline) {
    return leftOnline ? left : right
  }
  // A dead random wireless-debugging port is the most common duplicate, so an
  // entry whose port is the classic one wins over it.
  const classic = (device: MergedDevice): number => (/:5555$/.test(device.id) ? 2 : 0)
  return classic(right) > classic(left) ? right : left
}

/**
 * Folds entries that share a hardware serial into one row.
 *
 * `resolveSerial` is given an adb serial and returns its `ro.serialno`, or
 * undefined when it could not be read. Entries with no serial are left alone:
 * guessing that two unknown phones are the same would hide a real second phone.
 */
export async function mergeDeviceTransports(
  devices: AndroidDevice[],
  resolveSerial: (id: string) => Promise<string | undefined>
): Promise<MergedDevice[]> {
  if (!devices || devices.length < 2) {
    return (devices || []).map(device => ({ ...device }))
  }

  const serials = new Map<string, string | undefined>()
  await Promise.all(
    devices.map(async device => {
      serials.set(device.id, await resolveSerial(device.id).catch(() => undefined))
    })
  )

  const groups = new Map<string, MergedDevice[]>()
  const order: string[] = []
  for (const device of devices) {
    const serial = serials.get(device.id)
    const key = serial ? `serial:${serial}` : `id:${device.id}`
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)!.push({
      ...device,
      transport: isWirelessSerial(device.id) ? 'wireless' : device.transport,
      hardwareSerial: serial
    })
  }

  return order.map(key => {
    const entries = groups.get(key)!
    const primary = entries.reduce(preferTransport)
    const alternates = entries.map(entry => entry.id).filter(id => id !== primary.id)
    const transports = Array.from(
      new Set(entries.map(entry => (isWirelessSerial(entry.id) ? 'wireless' : entry.transport)))
    )
    return {
      ...primary,
      alternates: alternates.length ? alternates : undefined,
      transports
    }
  })
}

/** Every adb name this row answers to, primary first. */
export function deviceNames(device: MergedDevice): string[] {
  return [device.id, ...(device.alternates || [])]
}
