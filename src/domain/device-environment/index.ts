import { execFile } from 'child_process';
import {
  ProcessResult,
  adbFailure,
  isBatteryOverridden,
  localeMatches,
  normalizeLocaleTag,
  parseAmGetConfigLocale,
  parseBatteryLevel,
  parseBatteryStatus,
  parseDensityOverride,
  parseNightMode
} from './adb-output';

export type { ProcessResult } from './adb-output';

export interface DeviceEnvironmentState {
  fontScale: number;
  isDarkMode: boolean;
  batteryLevel: number;
  isBatteryOverridden: boolean;
  locale: string;
  density: number | null;
  rotation: number | 'auto';
}

/** A device command that failed, or that the device did not actually apply. */
export class DeviceCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeviceCommandError';
  }
}

export interface VerifiedFontScale {
  fontScale: number;
}

export interface VerifiedNightMode {
  isDarkMode: boolean;
}

export interface VerifiedBattery {
  level: number;
  charging: boolean;
}

export interface VerifiedDensity {
  density: number | null;
}

export interface VerifiedLocale {
  locale: string;
  requiresRestart: boolean;
}

export interface VerifiedRotation {
  rotation: number | 'auto';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class DeviceEnvironmentService {
  constructor(
    private readonly getADBExecutable: () => Promise<string>,
    private readonly runProcess: (
      executable: string,
      args: string[],
      timeout?: number
    ) => Promise<ProcessResult> = DeviceEnvironmentService.executeProcess
  ) {}

  public static async executeProcess(
    executable: string,
    args: string[],
    timeout = 10000
  ): Promise<ProcessResult> {
    return new Promise(resolve => {
      execFile(executable, args, { timeout, windowsHide: true }, (error, stdout, stderr) => {
        const code = error && typeof (error as { code?: unknown }).code === 'number'
          ? (error as { code: number }).code
          : undefined;
        resolve({
          stdout: stdout || '',
          stderr: stderr || '',
          errorMessage: error ? error.message : undefined,
          exitCode: code
        });
      });
    });
  }

  private async buildAdbArgs(serial: string | undefined, shellArgs: string[]): Promise<string[]> {
    const adb = await this.getADBExecutable();
    const args: string[] = [];
    if (serial && serial.trim().length > 0) {
      args.push('-s', serial.trim());
    }
    args.push('shell', ...shellArgs);
    return [adb, ...args];
  }

  /** Runs a device command and throws when adb reports a non-zero exit, whatever stdout holds. */
  private async runAdb(serial: string | undefined, shellArgs: string[]): Promise<string> {
    const [adb, ...args] = await this.buildAdbArgs(serial, shellArgs);
    const result = await this.runProcess(adb, args);
    const failure = adbFailure(result);
    if (failure) {
      throw new DeviceCommandError(`"${shellArgs.join(' ')}" failed: ${failure}`);
    }
    return result.stdout.trim();
  }

  /** For probing commands whose failure is information (an unsupported subcommand, say). */
  private async tryRunAdb(serial: string | undefined, shellArgs: string[]): Promise<ProcessResult> {
    const [adb, ...args] = await this.buildAdbArgs(serial, shellArgs);
    try {
      return await this.runProcess(adb, args);
    } catch (error) {
      return { stdout: '', stderr: '', errorMessage: messageOf(error) };
    }
  }

  private static succeeded(result: ProcessResult): boolean {
    return adbFailure(result) === null;
  }

  private async readLocale(serial?: string): Promise<string | null> {
    const fromService = await this.tryRunAdb(serial, ['cmd', 'locale', 'get']);
    if (DeviceEnvironmentService.succeeded(fromService)) {
      const tag = normalizeLocaleTag(fromService.stdout);
      if (tag) {
        return tag;
      }
    }
    const fromConfig = await this.tryRunAdb(serial, ['am', 'get-config']);
    if (DeviceEnvironmentService.succeeded(fromConfig)) {
      const tag = parseAmGetConfigLocale(fromConfig.stdout);
      if (tag) {
        return tag;
      }
    }
    const fromProperty = await this.tryRunAdb(serial, ['getprop', 'persist.sys.locale']);
    if (DeviceEnvironmentService.succeeded(fromProperty)) {
      const tag = normalizeLocaleTag(fromProperty.stdout);
      if (tag) {
        return tag;
      }
    }
    return null;
  }

  public async getState(serial?: string): Promise<DeviceEnvironmentState> {
    let failures = 0;
    const track = async <T>(read: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await read();
      } catch {
        failures += 1;
        return fallback;
      }
    };

    const fontScale = await track(async () => {
      const out = await this.runAdb(serial, ['settings', 'get', 'system', 'font_scale']);
      const parsed = parseFloat(out);
      return !isNaN(parsed) && parsed > 0 ? parsed : 1.0;
    }, 1.0);

    const isDarkMode = await track(async () => {
      const out = await this.runAdb(serial, ['cmd', 'uimode', 'night']);
      return parseNightMode(out) === true;
    }, false);

    const battery = await track(async () => {
      const out = await this.runAdb(serial, ['dumpsys', 'battery']);
      return {
        level: parseBatteryLevel(out) ?? 100,
        overridden: isBatteryOverridden(out)
      };
    }, { level: 100, overridden: false });

    const locale = await track(async () => {
      const tag = await this.readLocale(serial);
      if (!tag) {
        throw new DeviceCommandError('The device did not report a locale.');
      }
      return tag;
    }, 'unknown');

    const density = await track(async () => {
      const out = await this.runAdb(serial, ['wm', 'density']);
      return parseDensityOverride(out);
    }, null as number | null);

    const rotation = await track(async () => {
      const accel = await this.runAdb(serial, ['settings', 'get', 'system', 'accelerometer_rotation']);
      if (accel.trim() === '1') {
        return 'auto' as const;
      }
      const userRot = await this.runAdb(serial, ['settings', 'get', 'system', 'user_rotation']);
      const parsed = parseInt(userRot.trim(), 10);
      return (isNaN(parsed) ? 'auto' : parsed) as number | 'auto';
    }, 'auto' as number | 'auto');

    if (failures === 6) {
      throw new DeviceCommandError('Could not read the device state: every command failed. Is the device still connected?');
    }

    return {
      fontScale,
      isDarkMode,
      batteryLevel: battery.level,
      isBatteryOverridden: battery.overridden,
      locale,
      density,
      rotation
    };
  }

  public async setFontScale(serial: string | undefined, scale: number): Promise<VerifiedFontScale> {
    const wanted = scale.toFixed(2);
    await this.runAdb(serial, ['settings', 'put', 'system', 'font_scale', wanted]);
    const readBack = await this.runAdb(serial, ['settings', 'get', 'system', 'font_scale']);
    const applied = parseFloat(readBack);
    if (isNaN(applied) || Math.abs(applied - scale) > 0.001) {
      throw new DeviceCommandError(
        `The device did not take the font scale: asked for ${wanted}, it reports "${readBack || 'nothing'}".`
      );
    }
    return { fontScale: applied };
  }

  public async setDarkMode(serial: string | undefined, enabled: boolean): Promise<VerifiedNightMode> {
    await this.runAdb(serial, ['cmd', 'uimode', 'night', enabled ? 'yes' : 'no']);
    const readBack = await this.runAdb(serial, ['cmd', 'uimode', 'night']);
    const applied = parseNightMode(readBack);
    if (applied === null) {
      throw new DeviceCommandError(
        `Could not confirm night mode: the device answered "${readBack || 'nothing'}".`
      );
    }
    if (applied !== enabled) {
      throw new DeviceCommandError(
        `The device did not take night mode: asked for ${enabled ? 'on' : 'off'}, it reports ${applied ? 'on' : 'off'}.`
      );
    }
    return { isDarkMode: applied };
  }

  public async setBatteryLevel(
    serial: string | undefined,
    level: number,
    charging = false
  ): Promise<VerifiedBattery> {
    const wanted = Math.max(1, Math.min(100, Math.round(level)));
    await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'level', wanted.toString()]);
    if (charging) {
      await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'status', '2']); // 2 = CHARGING
      await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'ac', '1']);
    } else {
      await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'status', '3']); // 3 = DISCHARGING
      await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'ac', '0']);
      await this.runAdb(serial, ['dumpsys', 'battery', 'set', 'usb', '0']);
    }

    const readBack = await this.runAdb(serial, ['dumpsys', 'battery']);
    const appliedLevel = parseBatteryLevel(readBack);
    if (appliedLevel !== wanted) {
      throw new DeviceCommandError(
        `The device did not take the battery level: asked for ${wanted}%, it reports ${appliedLevel === null ? 'nothing' : `${appliedLevel}%`}.`
      );
    }
    const status = parseBatteryStatus(readBack);
    const chargingNow = status === 2 || status === 5;
    const plugged = status === 2 || status === 4 || status === 5;
    if (charging ? !chargingNow : plugged) {
      throw new DeviceCommandError(
        `The device did not take the power state: asked for ${charging ? 'charging' : 'unplugged'}, it reports status ${status === null ? 'unknown' : status}.`
      );
    }
    return { level: appliedLevel, charging: chargingNow };
  }

  public async resetBattery(serial: string | undefined): Promise<{ level: number | null }> {
    await this.runAdb(serial, ['dumpsys', 'battery', 'reset']);
    const readBack = await this.runAdb(serial, ['dumpsys', 'battery']);
    if (isBatteryOverridden(readBack)) {
      throw new DeviceCommandError('The device still reports simulated battery values after the reset.');
    }
    return { level: parseBatteryLevel(readBack) };
  }

  public async setLocale(serial: string | undefined, localeTag: string): Promise<VerifiedLocale> {
    const requested = normalizeLocaleTag(localeTag);
    if (!requested) {
      throw new DeviceCommandError(`"${localeTag}" is not a locale tag.`);
    }

    // `cmd locale set` is what the system reads; `persist.sys.locale` alone is
    // not, so there is no silent fallback here: a refusal is reported as one.
    await this.runAdb(serial, ['cmd', 'locale', 'set', requested]);

    const actual = await this.readLocale(serial);
    if (!actual || !localeMatches(requested, actual)) {
      throw new DeviceCommandError(
        `The device accepted "${requested}" but still reports "${actual ?? 'nothing'}".`
      );
    }
    return { locale: actual, requiresRestart: true };
  }

  public async setDensity(serial: string | undefined, dpi: number | 'reset'): Promise<VerifiedDensity> {
    if (dpi === 'reset') {
      await this.runAdb(serial, ['wm', 'density', 'reset']);
      const readBack = await this.runAdb(serial, ['wm', 'density']);
      const override = parseDensityOverride(readBack);
      if (override !== null) {
        throw new DeviceCommandError(
          `The device still reports an override density of ${override} DPI after the reset.`
        );
      }
      return { density: null };
    }

    const wanted = Math.max(100, Math.min(800, Math.round(dpi)));
    await this.runAdb(serial, ['wm', 'density', wanted.toString()]);
    const readBack = await this.runAdb(serial, ['wm', 'density']);
    const override = parseDensityOverride(readBack);
    if (override !== wanted) {
      throw new DeviceCommandError(
        `The device did not take the density: asked for ${wanted} DPI, it reports ${override === null ? 'no override' : `${override} DPI`}.`
      );
    }
    return { density: override };
  }

  public async setRotation(
    serial: string | undefined,
    rotation: number | 'auto'
  ): Promise<VerifiedRotation> {
    if (rotation === 'auto') {
      await this.runAdb(serial, ['settings', 'put', 'system', 'accelerometer_rotation', '1']);
      const accel = await this.runAdb(serial, ['settings', 'get', 'system', 'accelerometer_rotation']);
      if (accel.trim() !== '1') {
        throw new DeviceCommandError(
          `The device did not take auto-rotate: it reports accelerometer_rotation ${accel.trim() || 'nothing'}.`
        );
      }
      return { rotation: 'auto' };
    }

    const wanted = rotation.toString();
    await this.runAdb(serial, ['settings', 'put', 'system', 'accelerometer_rotation', '0']);
    await this.runAdb(serial, ['settings', 'put', 'system', 'user_rotation', wanted]);
    const accel = await this.runAdb(serial, ['settings', 'get', 'system', 'accelerometer_rotation']);
    const userRotation = await this.runAdb(serial, ['settings', 'get', 'system', 'user_rotation']);
    if (accel.trim() !== '0' || userRotation.trim() !== wanted) {
      throw new DeviceCommandError(
        `The device did not take the rotation: asked for ${wanted}, it reports user_rotation ${userRotation.trim() || 'nothing'} (accelerometer_rotation ${accel.trim() || 'nothing'}).`
      );
    }
    return { rotation: Number(userRotation.trim()) };
  }
}
