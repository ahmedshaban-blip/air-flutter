import * as path from 'path'
import * as vscode from 'vscode'
import {
  DEFAULT_DEVICE_SKIN,
  DeviceSkinId,
  MirrorPerformanceProfile
} from '../../domain/mirror-profile'
import { DeviceControlService, DeviceHardwareAction } from '../../domain/mirror-controls'
import { EmbeddedMirrorStream } from '../../domain/screen-mirror/embeddedStreamServer'
import { getEmbeddedMirrorHtml } from './embeddedMirrorHtml'

export interface EmbeddedMirrorStartOptions {
  extensionContext: vscode.ExtensionContext
  adbPath: string
  deviceSerial: string
  deviceName: string
  skinId?: DeviceSkinId
  performanceProfile?: MirrorPerformanceProfile
  onDispose: () => void
}

const BITRATE_BY_PROFILE: Record<MirrorPerformanceProfile, number> = {
  // The embedded stream is a screenrecord pipe at ~544 px on the short edge
  // (~544x1208 on a 1080x2400 panel), and screenrecord's own default is far
  // above what was asked for here. 1.5 Mbps for that frame area at 60 fps is
  // 0.04 bit per pixel, which the encoder cannot spend on motion: the picture
  // breaks into blocks and the decoder shows it as stutter. 8 Mbps is ~0.2 bit
  // per pixel, the same budget Fast now uses on the scrcpy path.
  speed: 8_000_000,
  balanced: 3_000_000,
  ultra: 6_000_000
}

const FALLBACK_INTERVAL_BY_PROFILE: Record<MirrorPerformanceProfile, number> = {
  speed: 250,
  balanced: 150,
  ultra: 90
}

export class EmbeddedMirrorPanel {
  private readonly panel: vscode.WebviewPanel
  private readonly stream: EmbeddedMirrorStream
  private disposed = false

  private constructor(
    private readonly options: EmbeddedMirrorStartOptions,
    dimensions: { width: number; height: number }
  ) {
    const mediaRoot = vscode.Uri.file(path.join(options.extensionContext.extensionPath, 'media'))
    this.panel = vscode.window.createWebviewPanel(
      'airFlutterEmbeddedMirror',
      `📱 ${options.deviceName}`,
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [mediaRoot]
      }
    )

    const initialSkin = options.skinId || DEFAULT_DEVICE_SKIN
    this.panel.webview.html = getEmbeddedMirrorHtml({
      webview: this.panel.webview,
      extensionPath: options.extensionContext.extensionPath,
      deviceSerial: options.deviceSerial,
      deviceName: options.deviceName,
      initialSkinId: initialSkin,
      initialWidth: dimensions.width,
      initialHeight: dimensions.height
    })

    const profile = options.performanceProfile || 'balanced'
    this.stream = new EmbeddedMirrorStream(
      {
        adbPath: options.adbPath,
        serial: options.deviceSerial,
        width: dimensions.width,
        height: dimensions.height,
        bitRate: BITRATE_BY_PROFILE[profile],
        fallbackIntervalMs: FALLBACK_INTERVAL_BY_PROFILE[profile]
      },
      {
        onH264Chunk: chunk => {
          if (!this.disposed) {
            this.panel.webview.postMessage({ command: 'h264', ...chunk })
          }
        },
        onFallbackFrame: base64Png => {
          if (!this.disposed) {
            this.panel.webview.postMessage({ command: 'frame', data: base64Png })
          }
        },
        onError: message => {
          if (!this.disposed) {
            this.panel.webview.postMessage({ command: 'error', message })
          }
        },
        onStop: () => {
          // Stream stopped cleanly
        }
      }
    )

    this.panel.onDidChangeViewState(e => {
      this.stream.setPaused(!e.webviewPanel.visible)
    })

    this.panel.webview.onDidReceiveMessage(async message => {
      await this.handleMessage(message)
    })

    this.panel.onDidDispose(() => {
      this.cleanup()
    })

    this.stream.start()
  }

  public static async create(options: EmbeddedMirrorStartOptions): Promise<EmbeddedMirrorPanel> {
    const dimensions = await DeviceControlService.getScreenDimensions(
      options.adbPath,
      options.deviceSerial
    ).catch(() => ({ width: 1080, height: 2400 }))
    return new EmbeddedMirrorPanel(options, dimensions)
  }

  public reveal(): void {
    if (!this.disposed) {
      this.panel.reveal(vscode.ViewColumn.Beside)
    }
  }

  public dispose(): void {
    if (!this.disposed) {
      this.panel.dispose()
    }
  }

  private async handleMessage(message: Record<string, unknown>): Promise<void> {
    try {
      switch (message.command) {
        case 'hardwareAction': {
          const action = message.action as DeviceHardwareAction
          await DeviceControlService.sendHardwareAction(
            this.options.adbPath,
            this.options.deviceSerial,
            action
          )
          break
        }
        case 'tap': {
          await DeviceControlService.tap(
            this.options.adbPath,
            this.options.deviceSerial,
            Number(message.x),
            Number(message.y)
          )
          break
        }
        case 'swipe': {
          await DeviceControlService.swipe(
            this.options.adbPath,
            this.options.deviceSerial,
            Number(message.x1),
            Number(message.y1),
            Number(message.x2),
            Number(message.y2),
            Number(message.durationMs || 220)
          )
          break
        }
        case 'popOut': {
          this.panel.reveal()
          await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow')
          break
        }
        case 'stop': {
          this.dispose()
          break
        }
        default:
          break
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      vscode.window.showErrorMessage(`Embedded Mirror control failed: ${msg}`)
    }
  }

  private cleanup(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.stream.stop()
    // A rotate from this panel locked the phone's orientation. Give the phone
    // its own auto-rotate setting back before the panel goes away, otherwise it
    // stays stuck in whichever way it was last turned.
    void DeviceControlService.restoreRotation(
      this.options.adbPath,
      this.options.deviceSerial
    ).catch(() => undefined)
    this.options.onDispose()
  }
}
