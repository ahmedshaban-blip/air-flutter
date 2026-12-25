/**
 * Which phone the tools act on, and how that choice survives a reload.
 *
 * The rule before this module: a wireless phone was preferred, and when the
 * listing held more than one candidate the answer was "no device". With two
 * phones attached that made every one-shot action refuse, while the sidebar
 * card said "No phone connected" — there was no way to say which phone was
 * meant. The pick the user makes here is the answer; the old preference only
 * decides when nothing has been picked yet.
 */

import * as globalStateKeys from '../../config/global-state-keys'

/** A phone as adb reports it, in the terms the picker needs. */
export interface SelectionCandidate {
  id: string
  /** The label adb gave the phone (its model, usually). */
  name?: string
  status: string
  transport: string
  /**
   * Other adb serials for the same handset (a second wireless port, an mDNS
   * name). A pick stored against one of them still means this phone.
   */
  alternates?: string[]
}

export type DeviceSelectionProblem = 'no-device' | 'ambiguous' | 'offline'

/** The phone to act on, or why there is no single answer. */
export interface DeviceSelection {
  device?: SelectionCandidate
  serial?: string
  /**
   * Set when the picked phone is gone and exactly one phone remains: the answer
   * is that phone, and the caller has to say so instead of switching silently.
   */
  fellBackFrom?: string
  problem?: DeviceSelectionProblem
}

/** adb says `device`; the panel and sidebar say `online`. Both mean usable. */
export function isOnline(candidate: SelectionCandidate): boolean {
  return candidate.status === 'online' || candidate.status === 'device'
}

/**
 * The phone to use when nothing has been picked: the only attached phone, or
 * the only wireless one when a cable phone is attached next to it. Anything
 * else is a real choice the user has to make, so it answers undefined.
 */
export function preferredDevice(candidates: SelectionCandidate[]): string | undefined {
  const attached = (candidates || []).filter(isOnline)
  const wireless = attached.filter(candidate => candidate.transport !== 'usb')
  if (wireless.length === 1) {
    return wireless[0].id
  }
  if (wireless.length === 0 && attached.length === 1) {
    return attached[0].id
  }
  return undefined
}

/**
 * The picked phone when it is still attached, the only remaining phone when the
 * picked one is gone, and nothing when the user still has to choose.
 */
export function resolveDeviceSelection(
  candidates: SelectionCandidate[],
  selectedSerial?: string
): DeviceSelection {
  const list = candidates || []
  const online = list.filter(isOnline)
  const requested = String(selectedSerial || '').trim()

  if (requested) {
    // The stored pick may name a transport that has since gone (the random
    // wireless-debugging port changes on every reboot); the same phone is still
    // here under another name, so the pick follows the phone, not the port.
    const match =
      list.find(candidate => candidate.id === requested) ||
      list.find(candidate => (candidate.alternates || []).includes(requested))
    if (match) {
      // An attached-but-unauthorized phone is still the user's choice: naming it
      // tells them to authorize it instead of switching phones behind their back.
      return isOnline(match)
        ? { device: match, serial: match.id }
        : { device: match, serial: match.id, problem: 'offline' }
    }
    if (online.length === 1) {
      return { device: online[0], serial: online[0].id, fellBackFrom: requested }
    }
    if (online.length === 0) {
      return { problem: 'no-device', fellBackFrom: requested }
    }
    return { problem: 'ambiguous', fellBackFrom: requested }
  }

  if (online.length === 0) {
    return { problem: 'no-device' }
  }
  const serial = preferredDevice(list)
  if (!serial) {
    return { problem: 'ambiguous' }
  }
  return { device: online.find(candidate => candidate.id === serial), serial }
}

/** "Pixel 7 (R58M1111)", or just the serial when the phone reported no model. */
export function describeDevice(candidate: SelectionCandidate | undefined): string {
  if (!candidate) {
    return ''
  }
  const name = String(candidate.name || '').trim()
  return name && name !== candidate.id ? `${name} (${candidate.id})` : candidate.id
}

/** What state has to offer for the pick to survive a reload. */
export interface SelectionStorage {
  get<T>(key: string, defaultValue?: T): T | undefined
  update?(key: string, value: unknown): Thenable<void> | Promise<void> | void
}

/** The stored pick, or undefined when the user never chose one. */
export function readSelectedSerial(storage: SelectionStorage | undefined): string | undefined {
  const value = storage?.get<string>(globalStateKeys.selectedDeviceSerial())
  const serial = typeof value === 'string' ? value.trim() : ''
  return serial || undefined
}

/** Remembers the pick. A storage without `update` (a read-only stub) is a no-op. */
export async function saveSelectedSerial(
  storage: SelectionStorage | undefined,
  serial: string
): Promise<void> {
  const value = String(serial || '').trim()
  if (!storage?.update) {
    return
  }
  await storage.update(globalStateKeys.selectedDeviceSerial(), value)
}
