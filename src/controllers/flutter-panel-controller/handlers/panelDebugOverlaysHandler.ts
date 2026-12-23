import {
  FlutterDebugOverlaysService,
  FlutterKeystrokeSender,
  FlutterOverlayType,
  OVERLAY_HOTKEYS
} from '../../../domain/flutter-debug-overlays';
import { SerialQueue } from '../../../infra/serial-queue';
import { PanelDeviceContext } from './panelNetworkHandler';

/** One lane: two toggles may not interleave keystrokes into the run session. */
const CARD_LANE = 'debug-overlays';

export class PanelDebugOverlaysHandler {
  private readonly service: FlutterDebugOverlaysService;
  private readonly queue = new SerialQueue();

  constructor(
    private readonly ctx: PanelDeviceContext,
    sendKeystroke?: FlutterKeystrokeSender
  ) {
    this.service = new FlutterDebugOverlaysService(sendKeystroke);
  }

  public async openModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (!panel) return;

    panel.webview.postMessage({
      command: 'openDebugOverlaysModal',
      data: {
        state: this.service.getState(),
        meta: OVERLAY_HOTKEYS
      }
    });
  }

  public postState(): void {
    const panel = this.ctx.getPanel();
    if (!panel) return;
    panel.webview.postMessage({
      command: 'debugOverlaysState',
      state: this.service.getState(),
      meta: OVERLAY_HOTKEYS
    });
  }

  /** Posts the state the service actually holds, which re-enables the card. */
  private postStateWithError(message: string): void {
    this.ctx.getPanel()?.webview.postMessage({
      command: 'debugOverlaysState',
      state: this.service.getState(),
      meta: OVERLAY_HOTKEYS,
      error: message
    });
  }

  public async toggleOverlay(overlay: FlutterOverlayType): Promise<void> {
    const meta = OVERLAY_HOTKEYS[overlay];
    if (!meta) {
      this.ctx.showErrorMessage(`Unknown Flutter overlay "${String(overlay)}".`);
      return;
    }

    const result = await this.queue.run(CARD_LANE, () => this.service.toggleOverlay(overlay));
    if (result.error) {
      this.ctx.showErrorMessage(`Failed to toggle overlay: ${result.error}`);
      this.ctx.postStatus(`Failed to toggle overlay: ${result.error}`, 'error');
      this.postStateWithError(result.error);
      return;
    }

    const statusText = result.enabled ? 'enabled' : 'disabled';
    this.ctx.showSuccessMessage(`${meta.name} ${statusText} (keystroke: "${result.hotkey}")`);
    this.ctx.postStatus(`Flutter Overlay: ${meta.name} ${statusText}`, 'success');
    this.ctx.getPanel()?.webview.postMessage({
      command: 'debugOverlaysState',
      state: result.state,
      meta: OVERLAY_HOTKEYS
    });
  }

  public async resetAll(): Promise<void> {
    const result = await this.queue.run(CARD_LANE, () => this.service.resetAll());
    if (result.errors.length > 0) {
      const summary = `${result.errors.length} overlay${result.errors.length === 1 ? '' : 's'} could not be turned off: ${result.errors[0]}`;
      this.ctx.showErrorMessage(`Failed to reset overlays: ${summary}`);
      this.ctx.postStatus(`Failed to reset overlays: ${summary}`, 'error');
      this.postStateWithError(summary);
      return;
    }

    this.ctx.getPanel()?.webview.postMessage({
      command: 'debugOverlaysState',
      state: result.state,
      meta: OVERLAY_HOTKEYS
    });
    this.ctx.showSuccessMessage('Reset all Flutter debug overlays');
    this.ctx.postStatus('Flutter Overlay: all overlays turned off', 'success');
  }
}
