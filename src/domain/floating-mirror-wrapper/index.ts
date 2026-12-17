import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { DeviceSkinId, loadDeviceSkins, resolveDeviceSkin } from '../mirror-skins';

export interface FloatingWrapperLaunchOptions {
  extensionPath: string;
  scrcpyPath: string;
  adbPath: string;
  deviceSerial: string;
  deviceName: string;
  skinId: DeviceSkinId;
  alwaysOnTop: boolean;
  extraScrcpyArgs?: string[];
}

export class FloatingMirrorWrapperManager {
  private readonly activeProcesses = new Map<string, ChildProcess>();

  public getBinaryPath(extensionPath: string): string {
    return path.join(extensionPath, 'bin', 'win32', 'AirFlutterMirrorWrapper.exe');
  }

  public isAvailable(extensionPath: string): boolean {
    return process.platform === 'win32' && fs.existsSync(this.getBinaryPath(extensionPath));
  }

  public launch(options: FloatingWrapperLaunchOptions): ChildProcess {
    if (process.platform !== 'win32') {
      throw new Error('Floating Device Window mode is currently supported on Windows only.');
    }

    const wrapperExe = this.getBinaryPath(options.extensionPath);
    if (!fs.existsSync(wrapperExe)) {
      throw new Error(
        'Floating Device Wrapper binary not found. Build native/mirror-wrapper first.'
      );
    }

    this.stop(options.deviceSerial);

    const skins = loadDeviceSkins(options.extensionPath);
    const skin = resolveDeviceSkin(skins, options.skinId);
    const skinImagePath = skin?.portraitImage
      ? path.join(options.extensionPath, 'media', 'skins', skin.portraitImage)
      : '';

    const args = [
      '--scrcpy',
      options.scrcpyPath,
      '--adb',
      options.adbPath,
      '--serial',
      options.deviceSerial,
      '--title',
      options.deviceName,
      '--skin',
      skinImagePath,
      '--topmost',
      options.alwaysOnTop ? '1' : '0',
      ...(options.extraScrcpyArgs ?? []),
    ];

    const child = spawn(wrapperExe, args, {
      detached: false,
      stdio: 'ignore',
      windowsHide: false,
    });

    this.activeProcesses.set(options.deviceSerial, child);
    child.on('exit', () => {
      if (this.activeProcesses.get(options.deviceSerial) === child) {
        this.activeProcesses.delete(options.deviceSerial);
      }
    });

    return child;
  }

  public stop(deviceSerial: string): void {
    const existing = this.activeProcesses.get(deviceSerial);
    if (existing && !existing.killed) {
      existing.kill();
    }
    this.activeProcesses.delete(deviceSerial);
  }

  public stopAll(): void {
    for (const serial of Array.from(this.activeProcesses.keys())) {
      this.stop(serial);
    }
  }
}
