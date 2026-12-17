import { execFile } from 'child_process';

export type MirrorHardwareAction =
  | 'volumeUp'
  | 'volumeDown'
  | 'volumeMute'
  | 'power'
  | 'back'
  | 'home'
  | 'recents'
  | 'rotate';

const ACTION_KEYEVENTS: Record<Exclude<MirrorHardwareAction, 'rotate'>, number> = {
  volumeUp: 24,
  volumeDown: 25,
  volumeMute: 164,
  power: 26,
  back: 4,
  home: 3,
  recents: 187,
};

function runAdb(adbPath: string, args: string[], timeoutMs = 4000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(adbPath, args, { timeout: timeoutMs }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr?.trim() || error.message));
        return;
      }
      resolve(stdout.trim());
    });
  });
}

export class MirrorHardwareController {
  public async sendAction(
    adbPath: string,
    deviceSerial: string,
    action: MirrorHardwareAction
  ): Promise<void> {
    if (action === 'rotate') {
      await this.toggleOrientation(adbPath, deviceSerial);
      return;
    }

    const keycode = ACTION_KEYEVENTS[action];
    await runAdb(adbPath, [
      '-s',
      deviceSerial,
      'shell',
      'input',
      'keyevent',
      String(keycode),
    ]);
  }

  private async toggleOrientation(adbPath: string, deviceSerial: string): Promise<void> {
    const current = await runAdb(adbPath, [
      '-s',
      deviceSerial,
      'shell',
      'settings',
      'get',
      'system',
      'user_rotation',
    ]);
    const next = current === '1' ? '0' : '1';
    await runAdb(adbPath, [
      '-s',
      deviceSerial,
      'shell',
      'settings',
      'put',
      'system',
      'accelerometer_rotation',
      '0',
    ]);
    await runAdb(adbPath, [
      '-s',
      deviceSerial,
      'shell',
      'settings',
      'put',
      'system',
      'user_rotation',
      next,
    ]);
  }
}
