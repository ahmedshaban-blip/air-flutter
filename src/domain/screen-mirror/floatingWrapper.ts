import { spawn, ChildProcess } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { DeviceSkinId } from '../mirror-profile'
import { resolveDeviceSkin } from '../mirror-skins'

export interface FloatingWrapperLaunchConfig {
  extensionPath: string
  scrcpyExecutable: string
  scrcpyArgs: string[]
  adbPath: string
  deviceSerial: string
  deviceName: string
  skinId: DeviceSkinId
}

/**
 * Launches the Windows native floating device frame host (PowerShell + WinForms
 * + Win32 SetParent) that wraps a borderless scrcpy window inside a realistic
 * phone frame with Always-on-Top and attached volume/hardware controls.
 */
export class FloatingMirrorWrapper {
  public static isSupportedPlatform(): boolean {
    return process.platform === 'win32'
  }

  public static launch(config: FloatingWrapperLaunchConfig): Promise<ChildProcess> {
    if (!this.isSupportedPlatform()) {
      return Promise.reject(
        new Error(
          'Floating Device Window mode is currently supported on Windows only. Use Embedded Studio or Classic scrcpy on this OS.'
        )
      )
    }

    const scriptPath = path.join(config.extensionPath, 'scripts', 'floating-device-host.ps1')
    if (!fs.existsSync(scriptPath)) {
      return Promise.reject(new Error(`Floating host script not found at ${scriptPath}`))
    }

    const skin = resolveDeviceSkin(config.extensionPath, config.skinId)
    const uniqueWindowTitle = `AirFlutterFloat_${Date.now()}_${Math.floor(Math.random() * 10000)}`
    const normalizedArgs = this.replaceWindowTitle(config.scrcpyArgs, uniqueWindowTitle)

    const argsPayload = Buffer.from(JSON.stringify(normalizedArgs), 'utf8').toString('base64')
    const skinPayload = Buffer.from(
      JSON.stringify({
        id: skin.id,
        label: skin.label,
        aspectRatio: skin.aspectRatio,
        frameColor: skin.frameColor,
        accentColor: skin.accentColor,
        cornerRadiusPx: skin.cornerRadiusPx,
        hasPunchHole: skin.hasPunchHole,
        hasDynamicIsland: skin.hasDynamicIsland,
        screenRect: skin.screenRect,
        imagePath: skin.imagePath || ''
      }),
      'utf8'
    ).toString('base64')

    const psArgs = [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-STA',
      '-WindowStyle',
      'Hidden',
      '-File',
      scriptPath,
      '-ScrcpyPath',
      config.scrcpyExecutable,
      '-ScrcpyArgsBase64',
      argsPayload,
      '-AdbPath',
      config.adbPath,
      '-DeviceSerial',
      config.deviceSerial,
      '-DeviceName',
      config.deviceName,
      '-SkinConfigBase64',
      skinPayload,
      '-WindowMatchTitle',
      uniqueWindowTitle
    ]

    return new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', psArgs, {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, ADB: config.adbPath }
      })

      child.once('spawn', () => resolve(child))
      child.once('error', reject)
    })
  }

  private static replaceWindowTitle(args: string[], uniqueTitle: string): string[] {
    const out: string[] = []
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--window-title') {
        i += 1
        continue
      }
      if (args[i].startsWith('--window-title=')) {
        continue
      }
      out.push(args[i])
    }
    out.push('--window-title', uniqueTitle)
    return out
  }
}
