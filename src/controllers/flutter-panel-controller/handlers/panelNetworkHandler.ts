import * as vscode from 'vscode';
import { NetworkManager } from '../../../domain/network-manager';
import { SslDoctorService } from '../../../domain/ssl-doctor';
import { PanelHandlerContext } from './panelCompatHandler';
import { PanelNetworkProxyHandler } from './panelNetworkProxyHandler';

export interface PanelDeviceContext extends PanelHandlerContext {
  getActiveDeviceSerial(): string | undefined;
  getADBExecutable(): Promise<string>;
  notifyOfflineState?(isOffline: boolean): void;
}

export class PanelNetworkHandler extends PanelNetworkProxyHandler {
  public async openProxyModal(): Promise<void> {
    await this.ctx.openFlutterPanel();
    const panel = this.ctx.getPanel();
    if (panel) {
      panel.webview.postMessage({ command: 'openProxyModal' });
    }
    await this.handleGetNetworkState();
  }

  public async handleToggleOffline(modePreference?: 'auto' | 'dns_drop' | 'hardware'): Promise<void> {
    const serial = this.ctx.getActiveDeviceSerial();
    if (!serial) {
      this.ctx.showErrorMessage('No online device connected.');
      return;
    }

    try {
      const adbPath = await this.ctx.getADBExecutable();
      const currentState = await NetworkManager.getNetworkState(adbPath, serial);
      const targetOffline = !currentState.isOffline;

      const result = await NetworkManager.setOfflineMode(adbPath, serial, targetOffline, modePreference || 'auto');
      this.ctx.notifyOfflineState?.(result.offline);

      if (result.offline) {
        const modeLabel = result.mode === 'dns_drop'
          ? 'Instant Host Drop (Wireless Safe: ADB link 100% intact)'
          : 'Hardware Radio Cut (Wi-Fi & Data Off)';
        this.ctx.postStatus(`📶 Offline Mode ENABLED (${modeLabel})`, 'warning');
        vscode.window.showInformationMessage(`📶 Offline Mode ENABLED (${modeLabel})`);
      } else {
        this.ctx.postStatus('🌐 Online Mode RESTORED', 'success');
        vscode.window.showInformationMessage('🌐 Online Mode RESTORED');
      }

      await this.handleGetNetworkState();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to toggle offline mode: ${msg}`);
      this.ctx.postStatus(`❌ Network error: ${msg}`, 'error');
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
        this.ctx.postStatus('⚡ Network speed restored to NORMAL', 'success');
        vscode.window.showInformationMessage('⚡ Network speed restored to normal.');
      } else {
        const label = preset === 'delay3s' ? '3000ms Latency' : preset.toUpperCase();
        const viaLabel = res.appliedVia === 'emulator' ? 'Emulator network engine' : 'Local Mock Proxy';
        this.ctx.postStatus(`⏳ Network throttled to ${label} via ${viaLabel}`, 'warning');
        vscode.window.showInformationMessage(`⏳ Network throttled to ${label} (${viaLabel})`);
      }

      await this.handleGetNetworkState();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to throttle network: ${msg}`);
      this.ctx.postStatus(`❌ Throttle error: ${msg}`, 'error');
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
      await NetworkManager.simulateErrorState(adbPath, serial, errorType);

      if (errorType === 'none') {
        this.ctx.postStatus('✅ Network error simulation CLEARED', 'success');
        vscode.window.showInformationMessage('✅ Network error simulation cleared.');
      } else if (errorType === 'connection_refused') {
        this.ctx.postStatus('💥 Simulating Connection Drop (Immediate SocketException)', 'warning');
        vscode.window.showInformationMessage('💥 Connection Drop simulated (Immediate failure).');
      } else {
        const code = errorType.replace('http_', 'HTTP ');
        this.ctx.postStatus(`🚨 Simulating ${code} Server Error`, 'warning');
        vscode.window.showInformationMessage(`🚨 Simulating ${code} Server Error on all endpoints.`);
      }

      await this.handleGetNetworkState();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to simulate error state: ${msg}`);
      this.ctx.postStatus(`❌ Error simulation failed: ${msg}`, 'error');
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
        this.ctx.postStatus('🔄 Network restored to defaults', 'success');
        vscode.window.showInformationMessage('🔄 Network restored to defaults.');
      } else {
        const detail = Array.from(new Set(failedSteps)).join(', ');
        this.ctx.postStatus(`⚠️ Network restore partly failed: ${detail}`, 'warning');
        vscode.window.showWarningMessage(`⚠️ Some steps did not restore: ${detail}`);
      }

      await this.handleGetNetworkState();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.ctx.showErrorMessage(`Failed to restore network defaults: ${msg}`);
      this.ctx.postStatus(`❌ Network restore failed: ${msg}`, 'error');
    }
  }

}
