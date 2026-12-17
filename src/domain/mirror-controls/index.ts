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
