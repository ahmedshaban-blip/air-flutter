/**
 * Errors that carry *why* a network change was refused or could not be
 * confirmed. The panel branches on these instead of matching message text, so a
 * refusal is never reported as a success.
 */

/** A host, port or DNS name the device would reject (or that would break every lookup). */
export class NetworkValidationError extends Error {
  public readonly code = 'invalid_target'

  constructor(public readonly field: 'host' | 'port' | 'dns', message: string) {
    super(message)
    this.name = 'NetworkValidationError'
  }
}

/**
 * Cutting the Wi-Fi radio on a device that is connected over Wi-Fi also cuts its
 * own ADB link, so the change can neither be verified nor undone from here.
 */
export class WirelessHardwareCutRefusedError extends Error {
  public readonly code = 'wireless_hardware_cut'

  constructor(public readonly serial: string) {
    super(
      'This device is connected over Wi-Fi, so cutting the radios would also cut its own ADB link. ' +
        'Use Instant DNS Drop (the wireless-safe offline mode), or confirm the hardware cut explicitly.'
    )
    this.name = 'WirelessHardwareCutRefusedError'
  }
}

/** The command was sent but the device did not report the state we asked for. */
export class NetworkVerificationError extends Error {
  public readonly code = 'not_verified'

  constructor(message: string, public readonly reportedState?: string) {
    super(message)
    this.name = 'NetworkVerificationError'
  }
}

/** The device did not answer its network settings at all (offline, unauthorised, gone). */
export class NetworkStateUnreadableError extends Error {
  public readonly code = 'state_unreadable'

  constructor(public readonly serial: string, public readonly reason: string) {
    super(`Could not read the network settings of ${serial}: ${reason}`)
    this.name = 'NetworkStateUnreadableError'
  }
}
