import { execFile } from 'child_process'

export type DeviceHardwareAction =
  | 'volumeUp'
  | 'volumeDown'
  | 'mute'
  | 'power'
  | 'home'
  | 'back'
  | 'recents'
  | 'rotate'

const KEYCODE_MAP: Record<Exclude<DeviceHardwareAction, 'rotate'>, string> = {
  volumeUp: '24',
  volumeDown: '25',
  mute: '164',
  power: '26',
  home: '3',
  back: '4',
  recents: '187'
}

export interface DeviceScreenDimensions {
  width: number
  height: number
}

interface RotationSnapshot {
  accelerometerRotation: string
  userRotation: string
}

/**
 * The rotation settings a phone had before this session locked them.
 *
 * Toggling rotation has to switch auto-rotate off (Android ignores a forced
 * `user_rotation` while the accelerometer drives it), and that used to be the
 * end of it: the phone stayed locked in the last orientation long after the
 * mirror closed. The snapshot is what `restoreRotation` puts back on dispose.
 */
const rotationSnapshots = new Map<string, RotationSnapshot>()

export class DeviceControlService {
  private static assertSerial(serial: string): void {
    if (!/^[A-Za-z0-9._:-]+$/.test(serial)) {
      throw new Error('Invalid Android device serial.')
    }
  }

  public static async sendHardwareAction(
    adbPath: string,
    serial: string,
    action: DeviceHardwareAction
  ): Promise<void> {
    this.assertSerial(serial)

    if (action === 'rotate') {
      await this.toggleRotation(adbPath, serial)
      return
    }

    const keycode = KEYCODE_MAP[action]
    await this.execAdb(adbPath, ['-s', serial, 'shell', 'input', 'keyevent', keycode])
  }

  public static async tap(
    adbPath: string,
    serial: string,
    x: number,
    y: number
  ): Promise<void> {
    this.assertSerial(serial)
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'input',
      'tap',
      String(Math.round(x)),
      String(Math.round(y))
    ])
  }

  public static async swipe(
    adbPath: string,
    serial: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    durationMs = 220
  ): Promise<void> {
    this.assertSerial(serial)
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'input',
      'swipe',
      String(Math.round(x1)),
      String(Math.round(y1)),
      String(Math.round(x2)),
      String(Math.round(y2)),
      String(Math.max(50, Math.min(2000, Math.round(durationMs))))
    ])
  }

  public static async getScreenDimensions(
    adbPath: string,
    serial: string
  ): Promise<DeviceScreenDimensions> {
    this.assertSerial(serial)
    const stdout = await this.execAdb(adbPath, ['-s', serial, 'shell', 'wm', 'size'])
    const overrideMatch = stdout.match(/Override size:\s*(\d+)x(\d+)/i)
    const physicalMatch = stdout.match(/Physical size:\s*(\d+)x(\d+)/i)
    const match = overrideMatch || physicalMatch
    if (!match) {
      return { width: 1080, height: 2400 }
    }
    return { width: Number(match[1]), height: Number(match[2]) }
  }

  private static async toggleRotation(adbPath: string, serial: string): Promise<void> {
    const current = (
      await this.execAdb(adbPath, ['-s', serial, 'shell', 'settings', 'get', 'system', 'user_rotation'])
    ).trim()
    const autoRotate = (
      await this.execAdb(adbPath, ['-s', serial, 'shell', 'settings', 'get', 'system', 'accelerometer_rotation'])
    ).trim()
    if (!rotationSnapshots.has(serial)) {
      rotationSnapshots.set(serial, {
        accelerometerRotation: this.normaliseSetting(autoRotate, '1'),
        userRotation: this.normaliseSetting(current, '0')
      })
    }
    const next = current === '1' ? '0' : '1'
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'settings',
      'put',
      'system',
      'accelerometer_rotation',
      '0'
    ])
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'settings',
      'put',
      'system',
      'user_rotation',
      next
    ])
    // Put auto-rotate back immediately. Leaving it off is what made a rotate
    // permanent: the phone stayed pinned to the last orientation until the
    // user found the quick-settings tile.
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'settings',
      'put',
      'system',
      'accelerometer_rotation',
      this.normaliseSetting(autoRotate, '1')
    ])
  }

  /**
   * Puts the phone's own rotation settings back after a rotate was used.
   * Returns false when this session never locked rotation, so a dispose is free.
   */
  public static async restoreRotation(adbPath: string, serial: string): Promise<boolean> {
    this.assertSerial(serial)
    const snapshot = rotationSnapshots.get(serial)
    if (!snapshot) {
      return false
    }
    rotationSnapshots.delete(serial)
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'settings',
      'put',
      'system',
      'user_rotation',
      snapshot.userRotation
    ])
    await this.execAdb(adbPath, [
      '-s',
      serial,
      'shell',
      'settings',
      'put',
      'system',
      'accelerometer_rotation',
      snapshot.accelerometerRotation
    ])
    return true
  }

  /** True when this session changed the phone's rotation settings. */
  public static hasRotationSnapshot(serial: string): boolean {
    return rotationSnapshots.has(serial)
  }

  private static normaliseSetting(value: string, fallback: string): string {
    const trimmed = (value || '').trim()
    // `settings get` answers "null" for a key that was never written.
    return trimmed && trimmed !== 'null' ? trimmed : fallback
  }

  private static execAdb(adbPath: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        adbPath,
        args,
        { windowsHide: true, timeout: 8000 },
        (error, stdout, stderr) => {
          if (error) {
            reject(new Error(stderr || stdout || error.message))
            return
          }
          resolve(stdout || '')
        }
      )
    })
  }
}
