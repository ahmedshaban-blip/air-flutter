/**
 * Panel controller helpers - the localhost bridge plumbing, the flutter CLI wrappers and the
 * status and troubleshooting reporting the rest of the controller leans on.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. Sits under the device operations in the
 * chain (Service -> DeviceOps -> Delegates -> Helpers), so the methods the device operations
 * declared abstract are implemented here and every call site keeps working.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { getTroubleshootingContent } from './views/troubleshootingHtml';
import { AppStateWiper, WipeOperation } from '../../domain/app-state-wiper';
import { LocalhostBridge } from '../../domain/localhost-bridge';
import { AndroidDeviceManager } from '../../domain/android-device-manager';
import * as globalStateKeys from '../../config/global-state-keys';
interface Device {
  id: string;
  name: string;
  status: 'online' | 'offline' | 'unauthorized';
  type: 'device' | 'emulator';
  transport: 'usb' | 'wireless' | 'emulator';
}
import { FlutterPanelControllerDelegates } from './FlutterPanelControllerDelegates';

export abstract class FlutterPanelControllerHelpers extends FlutterPanelControllerDelegates {
  protected abstract connectWirelessDevice(): Promise<void>;
  protected abstract refreshConnectedDevices(): Promise<void>;
  protected abstract openFlutterPanel(): Promise<void>;
  protected abstract handleFlutterCommand(commandId: string): Promise<void>;
  protected abstract getInitialProjectPath(): string;
  protected abstract readonly _onRecordingStateChanged: any;
  protected abstract recordingTimer?: NodeJS.Timeout;
  protected abstract screenRecorder: any;

  protected connectedDevices: Device[] = [];
  protected currentPanel!: vscode.WebviewPanel | undefined;
  protected deviceManager!: AndroidDeviceManager;
  protected localhostBridge!: LocalhostBridge;
  protected usbDevices: Device[] = [];

  protected getActiveDeviceSerial(): string | undefined {
    // The phone the user picked wins while it is still online. Otherwise fall back
    // to the first online device, so a single-phone setup never has to choose.
    const stored = this.context.globalState.get<string>(globalStateKeys.activeDeviceSerial());
    const online = [...this.connectedDevices, ...this.usbDevices].filter(d => d.status === 'online');
    if (stored && online.some(d => d.id === stored)) {
      return stored;
    }
    return this.connectedDevices.find(d => d.status === 'online')?.id ||
      this.usbDevices.find(d => d.status === 'online')?.id;
  }

  protected getBridgeDevices(): Device[] {
    return [...this.connectedDevices, ...this.usbDevices].filter(device => device.status === 'online');
  }

  protected pushLocalhostBridgeState(): void {
    this.currentPanel?.webview.postMessage({
      command: 'localhostBridgeState',
      devices: this.getBridgeDevices(),
      rules: this.localhostBridge.getRules(),
      activeId: this.getActiveDeviceSerial()
    });
  }

  protected async refreshLocalhostBridge(): Promise<void> {
    try {
      const deviceIds = this.getBridgeDevices().map(device => device.id);
      if (deviceIds.length > 0) {
        await this.localhostBridge.refresh(deviceIds);
      }
      this.pushLocalhostBridgeState();
    } catch (error) {
      this.reportLocalhostBridgeError('Could not inspect reverse ports', error);
    }
  }

  protected async applyLocalhostBridge(deviceId: string, port: number): Promise<void> {
    try {
      this.requireBridgeDevice(deviceId);
      await this.localhostBridge.apply(deviceId, port);
      const message = `Localhost tcp:${port} is linked to ${deviceId}.`;
      this.postStatus(`✅ ${message}`, 'success');
      this.currentPanel?.webview.postMessage({ command: 'showToast', message, type: 'success' });
    } catch (error) {
      this.reportLocalhostBridgeError(`Could not link tcp:${port}`, error);
    }
  }

  protected async removeLocalhostBridge(deviceId: string, port: number): Promise<void> {
    try {
      this.requireBridgeDevice(deviceId);
      await this.localhostBridge.remove(deviceId, port);
      const message = `Unlinked tcp:${port} from ${deviceId}.`;
      this.postStatus(`✅ ${message}`, 'success');
      this.currentPanel?.webview.postMessage({ command: 'showToast', message, type: 'success' });
    } catch (error) {
      this.reportLocalhostBridgeError(`Could not unlink tcp:${port}`, error);
    }
  }

  protected async removeAllLocalhostBridges(deviceId: string): Promise<void> {
    try {
      this.requireBridgeDevice(deviceId);
      await this.localhostBridge.removeAll(deviceId);
      const message = `Removed all reverse ports from ${deviceId}.`;
      this.postStatus(`✅ ${message}`, 'success');
      this.currentPanel?.webview.postMessage({ command: 'showToast', message, type: 'success' });
    } catch (error) {
      this.reportLocalhostBridgeError('Could not remove reverse ports', error);
    }
  }

  protected requireBridgeDevice(deviceId: string): void {
    if (!deviceId || !this.getBridgeDevices().some(device => device.id === deviceId)) {
      throw new Error('Select an online Android device and try again.');
    }
  }

  protected reportLocalhostBridgeError(prefix: string, error: unknown): void {
    const detail = error instanceof Error ? error.message : String(error);
    const message = `${prefix}: ${detail}`;
    this.postStatus(`❌ ${message}`, 'error');
    this.currentPanel?.webview.postMessage({ command: 'showToast', message, type: 'error' });
    vscode.window.showErrorMessage(message);
  }

  protected postStatus(message: string, type: 'info' | 'success' | 'warning' | 'error') {
    this.currentPanel?.webview.postMessage({
      command: 'addStatusMessage',
      message,
      type
    });
  }

  // Removed unused methods: analyzeProject, formatCode, injectResources, buildIOS, buildWeb, upgradeFlutterSDK

  protected showSuccessMessage(message: string) {
    console.log(`✅ FlutterPanelController: Success message: ${message}`)
    vscode.window.showInformationMessage(message);
  }

  protected showErrorMessage(message: string) {
    console.error(`❌ FlutterPanelController: Error message: ${message}`)
    vscode.window.showErrorMessage(message);
  }

  protected async showTroubleshootingGuide() {
    console.log('🔧 FlutterPanelController: Showing troubleshooting guide');
    
    const troubleshootingPanel = vscode.window.createWebviewPanel(
      'airFlutterTroubleshooting',
      '🔧 Air Flutter - Device Setup Guide',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.context.extensionUri, 'screenshots'),
          vscode.Uri.joinPath(this.context.extensionUri, 'media')
        ]
      }
    );

    troubleshootingPanel.webview.html = this.getTroubleshootingContent(troubleshootingPanel);

    troubleshootingPanel.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'backToPanel':
            troubleshootingPanel.dispose();
            if (this.currentPanel) {
              this.currentPanel.reveal();
            } else {
              this.openFlutterPanel();
            }
            break;
          case 'testConnection':
            troubleshootingPanel.dispose();
            await this.connectWirelessDevice();
            break;
        }
      }
    );
  }

  protected getTroubleshootingContent(panel: vscode.WebviewPanel): string {
    return getTroubleshootingContent(this.context, panel);
  }

  protected isFlutterProject(workspacePath: string): boolean {
    try {
      const pubspecPath = path.join(workspacePath, 'pubspec.yaml');
      return fs.existsSync(pubspecPath);
    } catch (error) {
      console.error('❌ FlutterPanelController: Error checking Flutter project:', error);
      return false;
    }
  }

  protected async runFlutterApp() {
    console.log('🚀 FlutterPanelController: runFlutterApp called')
    await this.handleFlutterCommand('runApp');
  }

  protected async runFlutterAppDirect() {
    console.log('🚀 FlutterPanelController: runFlutterAppDirect called')
    const terminal = vscode.window.createTerminal('Flutter Run');
    terminal.show();
    terminal.sendText('flutter run');
  }

  // Removed unused methods: buildFlutterApp, hotReload, hotRestart, stopApp

  protected async cleanProject() {
    console.log('🧹 FlutterPanelController: cleanProject called')
    await this.handleFlutterCommand('cleanProject');
  }

  protected async cleanProjectDirect() {
    console.log('🧹 FlutterPanelController: cleanProjectDirect called')
    const terminal = vscode.window.createTerminal('Flutter Clean');
    terminal.show();
    terminal.sendText('flutter clean');
  }

  protected async flutterDoctor() {
    console.log('👨‍⚕️ FlutterPanelController: flutterDoctor called')
    await this.handleFlutterCommand('runFlutterDoctor');
  }

  protected async flutterDoctorDirect() {
    console.log('👨‍⚕️ FlutterPanelController: flutterDoctorDirect called')
    const terminal = vscode.window.createTerminal('Flutter Doctor');
    terminal.show();
    terminal.sendText('flutter doctor');
  }

  protected async getPackages() {
    console.log('📦 FlutterPanelController: getPackages called')
    await this.handleFlutterCommand('getPackages');
  }

  protected async getPackagesDirect() {
    console.log('📦 FlutterPanelController: getPackagesDirect called')
    const terminal = vscode.window.createTerminal('Flutter Packages');
    terminal.show();
    terminal.sendText('flutter pub get');
  }

  protected async upgradePackages() {
    console.log('⬆️ FlutterPanelController: upgradePackages called')
    await this.handleFlutterCommand('upgradePackages');
  }

  protected async upgradePackagesDirect() {
    console.log('⬆️ FlutterPanelController: upgradePackagesDirect called')
    const terminal = vscode.window.createTerminal('Flutter Upgrade Packages');
    terminal.show();
    terminal.sendText('flutter pub upgrade');
  }

  protected async buildAPK() {
    console.log('📱 FlutterPanelController: buildAPK called')
    await this.handleFlutterCommand('buildAPK');
  }

  protected async buildAPKDirect() {
    console.log('📱 FlutterPanelController: buildAPKDirect called')
    const terminal = vscode.window.createTerminal('Flutter Build APK');
    terminal.show();
    terminal.sendText('flutter build apk');
  }

  protected async buildAAB() {
    console.log('📦 FlutterPanelController: buildAAB called')
    await this.handleFlutterCommand('buildAAB');
  }

  protected async buildAABDirect() {
    console.log('📦 FlutterPanelController: buildAABDirect called')
    const terminal = vscode.window.createTerminal('Flutter Build AAB');
    terminal.show();
    terminal.sendText('flutter build appbundle');
  }

  protected notifyRecordingState(isRecording: boolean, duration: number) {
    this.currentPanel?.webview.postMessage({
      command: 'recordingState',
      isRecording,
      duration
    });
    this._onRecordingStateChanged.fire({ isRecording, duration });
  }

  protected async toggleScreenRecording() {
    const adbPath = await this.deviceManager.getADBExecutable();

    if (this.screenRecorder.isRecording()) {
      if (this.recordingTimer) {
        clearInterval(this.recordingTimer);
        this.recordingTimer = undefined;
      }
      this.postStatus('⏹️ Stopping screen recording & finalizing MP4...', 'info');

      try {
        const rootPath = this.getInitialProjectPath() || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const outputDir = rootPath ? path.join(rootPath, 'screenshots') : path.join(process.cwd(), 'screenshots');

        const videoPath = await this.screenRecorder.stopRecording(adbPath, outputDir);

        this.notifyRecordingState(false, 0);

        this.postStatus(`🎬 Video saved: ${path.basename(videoPath)}`, 'success');
        const choice = await vscode.window.showInformationMessage(
          `🎬 Screen recording saved: ${path.basename(videoPath)}`,
          'Open Video'
        );
        if (choice === 'Open Video') {
          vscode.env.openExternal(vscode.Uri.file(videoPath));
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.showErrorMessage(`Failed to stop recording: ${msg}`);
        this.postStatus(`❌ Screen recording error: ${msg}`, 'error');
        this.notifyRecordingState(false, 0);
      }
    } else {
      let serial = this.getActiveDeviceSerial();
      if (!serial) {
        await this.refreshConnectedDevices();
        serial = this.getActiveDeviceSerial();
      }
      if (!serial) {
        this.showErrorMessage('No online device connected to record screen.');
        return;
      }

      try {
        await this.screenRecorder.startRecording(adbPath, serial);
        this.postStatus('🔴 Screen recording started...', 'info');

        this.notifyRecordingState(true, 0);

        if (this.recordingTimer) {
          clearInterval(this.recordingTimer);
        }
        this.recordingTimer = setInterval(() => {
          if (!this.screenRecorder.isRecording()) {
            if (this.recordingTimer) {
              clearInterval(this.recordingTimer);
              this.recordingTimer = undefined;
            }
            this.notifyRecordingState(false, 0);
            return;
          }
          const duration = this.screenRecorder.getDurationSeconds();
          this.notifyRecordingState(true, duration);
        }, 1000);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.showErrorMessage(`Failed to start recording: ${msg}`);
        this.postStatus(`❌ Screen recording error: ${msg}`, 'error');
      }
    }
  }

  /** Detects the applicationId and forwards it so the wiper card can show it. */
  protected async pushAppStatePackage(deviceId?: string): Promise<void> {
    const serial = deviceId || this.getActiveDeviceSerial();
    const projectPath = this.getInitialProjectPath();
    const detected = projectPath ? AppStateWiper.readApplicationId(projectPath) : undefined;
    if (detected && !AppStateWiper.isLikelySystemPackage(detected)) {
      this.currentPanel?.webview.postMessage({
        command: 'appStatePackageSelected',
        deviceId: serial,
        packageId: detected
      });
    }
  }
}
