import { DeviceEnvironmentService, ProcessResult } from '../../../domain/device-environment';
import {
  parseBatteryLevelInput,
  parseBooleanInput,
  parseDensityInput,
  parseFontScale,
  parseLocaleInput,
  parseRotationInput
} from '../../../domain/device-environment/validation';
import { SerialQueue } from '../../../infra/serial-queue';
import { PanelDeviceContext } from './panelNetworkHandler';

type ProcessRunner = (
  executable: string,
  args: string[],
  timeout?: number
) => Promise<ProcessResult>;

/** One lane for the whole card: two writes to the device may not overlap. */
const CARD_LANE = 'device-environment';

export class PanelDeviceEnvironmentHandler {
  private readonly service: DeviceEnvironmentService;
  private readonly queue = new SerialQueue();

  constructor(private readonly ctx: PanelDeviceContext, runProcess?: ProcessRunner) {
    this.service = new DeviceEnvironmentService(() => this.ctx.getADBExecutable(), runProcess);
  }

  private resolveSerial(): string | undefined {
    return this.ctx.getActiveDeviceSerial();
  }

  public async fetchState(): Promise<void> {
    const serial = this.resolveSerial();
    const panel = this.ctx.getPanel();
    if (!serial) {
      panel?.webview.postMessage({
        command: 'deviceEnvironmentState',
        data: null,
        error: 'No active device connected.'
      });
      return;
    }

    try {
      const state = await this.service.getState(serial);
      panel?.webview.postMessage({
        command: 'deviceEnvironmentState',
        data: state
      });
    } catch (err: any) {
      panel?.webview.postMessage({
        command: 'deviceEnvironmentState',
        data: null,
        error: err.message
      });
    }
  }

  /** Every write ends with exactly one reply, so the card is never left disabled. */
  private reportFailure(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.ctx.showErrorMessage(message);
    this.ctx.postStatus(message, 'error');
    this.ctx.getPanel()?.webview.postMessage({
      command: 'deviceEnvironmentState',
      data: null,
      error: message
    });
  }

  private async write(
    apply: (serial: string) => Promise<void>
  ): Promise<void> {
    const serial = this.resolveSerial();
    if (!serial) {
      this.reportFailure(new Error('No active device connected.'));
      return;
    }
    try {
      await this.queue.run(CARD_LANE, async () => {
        await apply(serial);
      });
    } catch (error) {
      this.reportFailure(error);
    }
  }

  public async setFontScale(rawScale: unknown): Promise<void> {
    await this.write(async serial => {
      const fontScale = parseFontScale(rawScale);
      const applied = await this.service.setFontScale(serial, fontScale);
      this.ctx.postStatus(
        `Device font scale set to ${applied.fontScale.toFixed(2)}×. Restart the running app to see it.`,
        'info'
      );
      await this.fetchState();
    });
  }

  public async setDarkMode(rawEnabled: unknown): Promise<void> {
    await this.write(async serial => {
      const enabled = parseBooleanInput(rawEnabled, 'Night mode');
      const applied = await this.service.setDarkMode(serial, enabled);
      this.ctx.postStatus(
        `Device UI night mode set to ${applied.isDarkMode ? 'ON' : 'OFF'}.`,
        'info'
      );
      await this.fetchState();
    });
  }

  public async setBatteryLevel(rawLevel: unknown, rawCharging: unknown = false): Promise<void> {
    await this.write(async serial => {
      const level = parseBatteryLevelInput(rawLevel);
      const charging = parseBooleanInput(rawCharging, 'Charging');
      const applied = await this.service.setBatteryLevel(serial, level, charging);
      this.ctx.postStatus(
        `Simulated device battery set to ${applied.level}% (${applied.charging ? 'Charging' : 'Unplugged'}).`,
        'info'
      );
      await this.fetchState();
    });
  }

  public async resetBattery(): Promise<void> {
    await this.write(async serial => {
      const applied = await this.service.resetBattery(serial);
      const level = applied.level === null ? '' : ` (${applied.level}%)`;
      this.ctx.postStatus(`Battery simulation cleared; the device reports its hardware level${level}.`, 'success');
      await this.fetchState();
    });
  }

  public async setLocale(rawLocaleTag: unknown): Promise<void> {
    await this.write(async serial => {
      const localeTag = parseLocaleInput(rawLocaleTag);
      const applied = await this.service.setLocale(serial, localeTag);
      this.ctx.postStatus(
        `Device locale set to ${applied.locale}. Restart the running app to see it.`,
        'info'
      );
      await this.fetchState();
    });
  }

  public async setDensity(rawDpi: unknown): Promise<void> {
    await this.write(async serial => {
      const dpi = parseDensityInput(rawDpi);
      const applied = await this.service.setDensity(serial, dpi);
      const label = applied.density === null ? 'override cleared, back to the physical density' : `${applied.density} DPI`;
      this.ctx.postStatus(`Device display density updated (${label}).`, 'info');
      await this.fetchState();
    });
  }

  public async setRotation(rawRotation: unknown): Promise<void> {
    await this.write(async serial => {
      const rotation = parseRotationInput(rawRotation);
      const applied = await this.service.setRotation(serial, rotation);
      this.ctx.postStatus(
        `Device screen rotation set to ${applied.rotation === 'auto' ? 'auto-rotate' : `${applied.rotation}°`}.`,
        'info'
      );
      await this.fetchState();
    });
  }
}
