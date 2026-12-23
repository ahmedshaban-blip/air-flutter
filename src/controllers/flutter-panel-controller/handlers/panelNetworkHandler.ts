import * as vscode from 'vscode';
import {
  NetworkManager,
  NetworkStatePayload,
  NetworkThrottleResult,
  OfflineModePreference,
  NetworkValidationError,
  NetworkVerificationError,
  WirelessHardwareCutRefusedError
} from '../../../domain/network-manager';
import { SslDoctorService } from '../../../domain/ssl-doctor';
import { PanelHandlerContext } from './panelCompatHandler';

export interface PanelDeviceContext extends PanelHandlerContext {
  getActiveDeviceSerial(): string | undefined;
  getADBExecutable(): Promise<string>;
  notifyOfflineState?(isOffline: boolean): void;
}

const CONFIRM_WIRELESS_CUT = 'CUT';

export class PanelNetworkHandler {
  private disposeHookedPanel: vscode.WebviewPanel | undefined;

  constructor(private readonly ctx: PanelDeviceContext) {}

  public async openProxyModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (panel) {
      this.ensureDisposeHook();
      panel.webview.postMessage({ command: 'openProxyModal' });
    }
    await this.handleGetNetworkState();
  }

  /**
   * Post what the device reports. When the read fails, the panel is told the
   * state is unknown; it is never shown a clean, online device that nobody read.
   */
  public async handleGetNetworkState(): Promise<void> {
    this.ensureDisposeHook();
    const serial = this.ctx.getActiveDeviceSerial();
    const localIp = NetworkManager.getLocalIp();

    if (!serial) {
      const data = NetworkManager.unknownState(undefined, localIp, 'No device is connected.');
      this.postNetworkState(data);
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const state = await NetworkManager.getNetworkState(adbPath, serial);
      this.postNetworkState(state);
      this.ctx.notifyOfflineState?.(state.isOffline);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.postStatus(`⚠️ Network state unknown: ${msg}`, 'warning');
      this.postNetworkState(NetworkManager.unknownState(serial, localIp, msg));
    }
  }

  /**
   * Each control sends the state it wants: `dns_drop` and `hardware` mean "be
   * offline this way", `online` means "be online". Nothing is inferred from the
   * other mode's state, so clicking one can never flip the device by accident.
   */
  public async handleToggleOffline(modePreference?: OfflineModePreference): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    const preference: OfflineModePreference = modePreference || 'auto';

    try {
      const adbPath = await this.ctx.getADBExecutable();
      // Only the legacy toggle needs to know the current state; the buttons say
      // which state they want, so they work even when a read is flaky.
      const targetOffline =
        preference === 'online'
          ? false
          : preference === 'auto'
            ? !(await NetworkManager.getNetworkState(adbPath, serial)).isOffline
            : true;

      const result = await this.applyOfflineTarget(adbPath, serial, targetOffline, preference);
      if (!result) {
        return;
      }

      this.ctx.notifyOfflineState?.(result.offline);
      if (result.offline) {
        const modeLabel =
          result.mode === 'dns_drop'
            ? 'host lookups blocked, ADB link intact'
            : 'Wi-Fi and mobile data off';
        this.ctx.postStatus(`📶 Offline (${modeLabel}) — confirmed by the device`, 'warning');
        vscode.window.showInformationMessage(`📶 Device offline: ${modeLabel}.`);
      } else {
        this.ctx.postStatus('🌐 Online — the device reports it is back online', 'success');
        vscode.window.showInformationMessage('🌐 Device is back online.');
      }

      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('toggle offline mode', error);
    }
  }

  public async handleGenerateFlutterOverrides(): Promise<void> {
    const projectPath = this.ctx.getInitialProjectPath();
    if (!projectPath) {
      this.ctx.showErrorMessage('No active Flutter workspace found.');
      return;
    }

    try {
      const sslDoctor = new SslDoctorService();
      const res = sslDoctor.generateDevHttpOverrides(projectPath);
      if (res.ok) {
        this.ctx.showSuccessMessage('Created lib/dev_http_overrides.dart! Add HttpOverrides.global = DevHttpOverrides(); in main() to route all Flutter calls through the lab.');
        vscode.window.showInformationMessage('✅ Created lib/dev_http_overrides.dart. Add HttpOverrides.global = DevHttpOverrides(); in main().');
      } else {
        this.ctx.showErrorMessage(`Failed to create overrides: ${res.message}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Error generating overrides: ${msg}`);
    }
  }

  public async handleSetNetworkThrottle(preset: 'normal' | '2g' | '3g' | 'delay3s'): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const res = await NetworkManager.setNetworkThrottle(adbPath, serial, preset);

      if (preset === 'normal') {
        this.ctx.postStatus('⚡ Network speed restored to normal', 'success');
        vscode.window.showInformationMessage('⚡ Network speed restored to normal.');
      } else {
        this.reportThrottle(preset, res);
      }

      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('throttle the network', error);
    }
  }

  public async handleSimulateError(
    errorType: 'none' | 'connection_refused' | 'http_500' | 'http_404' | 'http_401'
  ): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const res = await NetworkManager.simulateErrorState(adbPath, serial, errorType);

      if (errorType === 'none') {
        this.ctx.postStatus('✅ Network error simulation cleared', 'success');
        vscode.window.showInformationMessage('✅ Network error simulation cleared.');
      } else if (errorType === 'connection_refused') {
        this.ctx.postStatus('💥 Host lookups blocked — apps fail immediately with a SocketException', 'warning');
        vscode.window.showInformationMessage('💥 Connection drop simulated (lookups fail immediately).');
      } else {
        const code = errorType.replace('http_', '');
        this.ctx.postStatus(
          `🚨 Plain HTTP requests get HTTP ${code}. HTTPS is refused at the tunnel (502), so those apps see a handshake failure, not ${code}.`,
          'warning'
        );
        vscode.window.showInformationMessage(
          `🚨 HTTP ${code} for plain HTTP; HTTPS connections are refused (502) instead.`
        );
        if (res.reachability === 'unconfirmed') {
          this.ctx.postStatus('⚠️ The device could not confirm the mock proxy port; check both are on the same network.', 'warning');
        }
      }

      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('simulate an error state', error);
    }
  }

  public async handleResetNetworkSimulation(): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const { failedSteps } = await NetworkManager.restoreDefaults(adbPath, serial);

      if (failedSteps.length === 0) {
        this.ctx.postStatus('🔄 Network restored to the device defaults — confirmed by the device', 'success');
        vscode.window.showInformationMessage('🔄 Network restored to the device defaults.');
      } else {
        const detail = Array.from(new Set(failedSteps)).join(', ');
        this.ctx.postStatus(`⚠️ Network restore partly failed: ${detail}`, 'warning');
        vscode.window.showWarningMessage(`⚠️ Some steps did not restore: ${detail}`);
      }

      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('restore network defaults', error);
    }
  }

  public async handleSetProxy(host?: string, port?: string): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }
    if (!host || !port) {
      this.ctx.showErrorMessage('Proxy Host and Port are required.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const value = await NetworkManager.setUserProxy(adbPath, serial, host, port);
      this.ctx.postStatus(`✅ HTTP proxy set to ${value} — confirmed by the device`, 'success');
      vscode.window.showInformationMessage(`✅ HTTP proxy set to ${value}.`);
      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('set the HTTP proxy', error);
    }
  }

  public async handleClearProxy(): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      await NetworkManager.clearUserProxy(adbPath, serial);
      this.ctx.postStatus('✅ HTTP proxy cleared — confirmed by the device', 'success');
      vscode.window.showInformationMessage('✅ HTTP proxy cleared on the device.');
      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('clear the HTTP proxy', error);
    }
  }

  public async handleSetPrivateDns(host?: string): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }
    if (!host) {
      this.ctx.showErrorMessage('Private DNS hostname is required.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      await NetworkManager.setUserPrivateDns(adbPath, serial, host);
      this.ctx.postStatus(`✅ Private DNS set to ${host.trim()} — confirmed by the device`, 'success');
      vscode.window.showInformationMessage(`✅ Private DNS set to ${host.trim()}.`);
      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('set Private DNS', error);
    }
  }

  public async handleClearPrivateDns(): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      await NetworkManager.clearUserPrivateDns(adbPath, serial);
      this.ctx.postStatus('✅ Private DNS turned off — confirmed by the device', 'success');
      vscode.window.showInformationMessage('✅ Private DNS turned off on the device.');
      await this.handleGetNetworkState();
    } catch (error) {
      this.reportNetworkError('turn off Private DNS', error);
    }
  }

  /** The panel is going away: give the phone its own proxy back, then stop. */
  public dispose(): void {
    void (async () => {
      try {
        const serial = this.ctx.getActiveDeviceSerial();
        if (serial) {
          const adbPath = await this.ctx.getADBExecutable();
          await NetworkManager.releaseOnPanelClose(adbPath, serial);
        } else {
          await NetworkManager.stopMockProxy();
        }
      } catch {
        await NetworkManager.stopMockProxy().catch(() => undefined);
      }
    })();
  }

  // --- internals ---------------------------------------------------------

  /**
   * A closed panel must not leave a mock proxy listening, nor leave the phone
   * pointed at a port that just disappeared.
   */
  private ensureDisposeHook(): void {
    const panel = this.ctx.getPanel();
    if (!panel || this.disposeHookedPanel === panel || typeof panel.onDidDispose !== 'function') {
      return;
    }
    this.disposeHookedPanel = panel;
    panel.onDidDispose(() => this.dispose());
  }

  private postNetworkState(state: NetworkStatePayload): void {
    const payload = state.stateKnown
      ? { ...state, simulationSummary: NetworkManager.summarizeSimulation(state) }
      : { ...state };
    this.ctx.getPanel()?.webview.postMessage({ command: 'networkState', data: payload });
  }

  /**
   * Apply the requested offline state, asking for a typed confirmation first
   * when a hardware cut would sever a wireless device's own ADB link.
   * Returns null when the user backed out.
   */
  private async applyOfflineTarget(
    adbPath: string,
    serial: string,
    targetOffline: boolean,
    preference: OfflineModePreference
  ): Promise<{ mode: 'dns_drop' | 'hardware'; offline: boolean } | null> {
    if (!targetOffline) {
      return NetworkManager.setOfflineMode(adbPath, serial, false, 'auto');
    }

    try {
      return await NetworkManager.setOfflineMode(adbPath, serial, true, preference);
    } catch (error) {
      if (!(error instanceof WirelessHardwareCutRefusedError)) {
        throw error;
      }
      const confirmed = await this.confirmWirelessHardwareCut(serial);
      if (!confirmed) {
        this.ctx.postStatus('⚠️ Hardware cut cancelled — the device stays online. Use Instant DNS Drop on a wireless device.', 'warning');
        await this.handleGetNetworkState();
        return null;
      }
      return NetworkManager.setOfflineMode(adbPath, serial, true, 'hardware', { allowWirelessHardwareCut: true });
    }
  }

  private async confirmWirelessHardwareCut(serial: string): Promise<boolean> {
    const answer = await vscode.window.showInputBox({
      title: 'Cut the radios on a Wi-Fi device?',
      prompt: `This device is connected over Wi-Fi (${serial}). Turning Wi-Fi off cuts its own ADB link, so this panel will not be able to turn it back on. Type ${CONFIRM_WIRELESS_CUT} to continue.`,
      placeHolder: CONFIRM_WIRELESS_CUT,
      ignoreFocusOut: true,
      validateInput: value => (value === CONFIRM_WIRELESS_CUT ? undefined : `Type ${CONFIRM_WIRELESS_CUT} exactly to confirm.`)
    });
    return answer === CONFIRM_WIRELESS_CUT;
  }

  private reportThrottle(preset: '2g' | '3g' | 'delay3s', res: NetworkThrottleResult): void {
    const label = preset === 'delay3s' ? '3000ms latency' : preset === '2g' ? 'Slow 2G' : 'Regular 3G';
    if (res.appliedVia === 'emulator') {
      this.ctx.postStatus(`⏳ ${label} via the emulator network engine — confirmed by the emulator console`, 'warning');
      vscode.window.showInformationMessage(`⏳ Network throttled to ${label} (emulator network engine).`);
      return;
    }
    const endpoint = res.endpoint ? ` at ${res.endpoint}` : '';
    if (res.reachability === 'confirmed') {
      this.ctx.postStatus(`⏳ ${label} via the local mock proxy${endpoint} — the device reached the port`, 'warning');
      vscode.window.showInformationMessage(`⏳ Network throttled to ${label} (local mock proxy).`);
    } else {
      this.ctx.postStatus(
        `⏳ ${label} via the local mock proxy${endpoint}, but the device did not confirm the port. Check that both are on the same network.`,
        'warning'
      );
      vscode.window.showWarningMessage(`⏳ Throttled to ${label}, but the device could not confirm it can reach this computer.`);
    }
  }

  private reportNetworkError(action: string, error: unknown): void {
    const msg = error instanceof Error ? error.message : String(error);
    if (error instanceof NetworkValidationError) {
      this.ctx.showErrorMessage(`Cannot ${action}: ${msg}`);
      this.ctx.postStatus(`❌ ${msg}`, 'error');
      return;
    }
    if (error instanceof NetworkVerificationError) {
      this.ctx.showErrorMessage(`Could not confirm the change: ${msg}`);
      this.ctx.postStatus(`⚠️ The device did not confirm the change: ${msg}`, 'warning');
      void this.handleGetNetworkState();
      return;
    }
    this.ctx.showErrorMessage(`Failed to ${action}: ${msg}`);
    this.ctx.postStatus(`❌ Network error: ${msg}`, 'error');
    void this.handleGetNetworkState();
  }
}
