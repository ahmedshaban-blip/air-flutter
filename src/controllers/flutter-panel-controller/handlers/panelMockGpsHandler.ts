import {
  MockGpsService,
  GPS_PRESETS
} from '../../../domain/mock-gps';
import { SerialQueue } from '../../../infra/serial-queue';
import { PanelDeviceContext } from './panelNetworkHandler';

/** One lane for the GPS card: two injections may not interleave. */
const CARD_LANE = 'mock-gps';

function parseCoordinate(value: unknown, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number. Got "${String(value ?? '')}".`);
  }
  return parsed;
}

export class PanelMockGpsHandler {
  private readonly service: MockGpsService;
  private readonly queue = new SerialQueue();

  constructor(private readonly ctx: PanelDeviceContext) {
    this.service = new MockGpsService(() => this.ctx.getADBExecutable());
  }

  private async resolveSerial(serial?: string): Promise<string | undefined> {
    if (serial && serial.trim().length > 0) {
      return serial.trim();
    }
    const ctxSerial = this.ctx.getActiveDeviceSerial();
    if (ctxSerial && ctxSerial.trim().length > 0) {
      return ctxSerial.trim();
    }
    return await this.service.getConnectedDeviceSerial();
  }

  /** With several phones attached, say which choice is missing instead of guessing. */
  private async noDeviceMessage(): Promise<string> {
    const attached = await this.service.listAttachedSerials();
    if (attached.length > 1) {
      return `Two or more devices are attached (${attached.join(', ')}). Select the phone in the panel first.`;
    }
    return 'No active device connected to set GPS location.';
  }

  public async openModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (!panel) return;

    const serial = await this.resolveSerial();
    panel.webview.postMessage({
      command: 'openMockGpsModal',
      data: {
        serial: serial || '',
        presets: GPS_PRESETS
      }
    });
  }

  public async setLocation(
    rawLat: unknown,
    rawLon: unknown,
    rawAltitude: unknown = 0,
    targetSerial?: string
  ): Promise<void> {
    const panel = this.ctx.getPanel();
    const serial = await this.resolveSerial(targetSerial);
    if (!serial) {
      const message = await this.noDeviceMessage();
      this.ctx.showErrorMessage(message);
      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'error',
        error: message
      });
      return;
    }

    try {
      const lat = parseCoordinate(rawLat, 'Latitude');
      const lon = parseCoordinate(rawLon, 'Longitude');
      const altitude = rawAltitude === undefined || rawAltitude === null || rawAltitude === ''
        ? 0
        : parseCoordinate(rawAltitude, 'Altitude');

      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'loading',
        message: `Setting GPS coordinates to (${lat}, ${lon})…`
      });

      const res = await this.queue.run(CARD_LANE, () => this.service.setLocation(serial, lat, lon, altitude));
      this.ctx.showSuccessMessage(`GPS location updated: ${res.latitude}, ${res.longitude}`);
      this.ctx.postStatus(res.message, 'success');

      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'success',
        result: res
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to set GPS: ${msg}`);
      this.ctx.postStatus(`Failed to set GPS: ${msg}`, 'error');
      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'error',
        error: msg
      });
    }
  }

  public async resetLocation(targetSerial?: string): Promise<void> {
    const panel = this.ctx.getPanel();
    const serial = await this.resolveSerial(targetSerial);
    if (!serial) {
      const message = await this.noDeviceMessage();
      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'error',
        error: message
      });
      return;
    }

    try {
      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'loading',
        message: 'Resetting mock GPS to default…'
      });

      const res = await this.queue.run(CARD_LANE, () => this.service.resetLocation(serial));
      if (!res.ok) {
        // Nothing was active: say so instead of claiming a reset that never happened.
        this.ctx.postStatus(res.message, 'warning');
        panel?.webview.postMessage({
          command: 'mockGpsState',
          status: 'info',
          isReset: false,
          result: res
        });
        return;
      }

      this.ctx.showSuccessMessage(res.message);
      this.ctx.postStatus(res.message, 'success');

      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'success',
        isReset: true,
        result: res
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to reset GPS: ${msg}`);
      this.ctx.postStatus(`Failed to reset GPS: ${msg}`, 'error');
      panel?.webview.postMessage({
        command: 'mockGpsState',
        status: 'error',
        error: msg
      });
    }
  }

  /**
   * Closing the panel must hand the phone's real GPS back: the service removes
   * the test providers it registered before the timers stop mattering.
   */
  public async dispose(): Promise<void> {
    try {
      await this.service.dispose();
    } catch (error) {
      console.error('❌ PanelMockGpsHandler: could not restore real GPS on dispose:', error);
    }
  }
}
