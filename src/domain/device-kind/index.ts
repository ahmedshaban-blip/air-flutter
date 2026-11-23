/**
 * Single source of truth for classifying an ADB device by its serial.
 *
 * This repo previously duplicated the emulator test (a regex in NetworkManager,
 * a `startsWith` in MockGps, and `transport` in DeviceParser). Route every new
 * check through here so USB, wireless, and emulator handling can never drift.
 */

export type DeviceKind = 'emulator' | 'wireless' | 'usb'

/** `emulator-5554`, `emulator-5556`, ... (case-insensitive). */
export function isEmulatorSerial(serial: string): boolean {
  return /^emulator-\d+/i.test((serial || '').trim())
}

/** A TCP endpoint such as `192.168.1.5:5555` — i.e. ADB over Wi-Fi. */
export function isWirelessSerial(serial: string): boolean {
  return /:\d+$/.test((serial || '').trim())
}

/** Classify a serial; emulator wins over wireless, which wins over USB. */
export function deviceKindOf(serial: string): DeviceKind {
  if (isEmulatorSerial(serial)) {
    return 'emulator'
  }
  if (isWirelessSerial(serial)) {
    return 'wireless'
  }
  return 'usb'
}
