import * as vscode from 'vscode';
import * as fs from 'fs';
import { AndroidDeviceManager } from '../../domain/android-device-manager';
import { DiscoveredDevice } from '../../domain/device-discovery';
import {
  RememberedDevice,
  autoReconnectCandidates,
  extractSerialFromMdnsName,
  findDeviceForSighting,
} from '../../domain/remembered-devices';
import { DeviceMonitor } from '../../domain/device-monitor';
import { FlutterDevice, FlutterDeviceService } from '../../domain/flutter-device-service';
import { FlutterRunManager } from '../../domain/flutter-run-manager';
import { ScrcpyManager } from '../../domain/scrcpy-manager';
import { getSettings } from '../../infrastructure/settings';
import type { FlutterPanelController } from './FlutterPanelController';
import { FlutterPanelControllerHelpers } from './FlutterPanelControllerHelpers';
import { FlutterPanelControllerPaths } from './FlutterPanelControllerPaths';

export class FlutterPanelControllerDeviceOps {
  private readonly helpers: FlutterPanelControllerHelpers;
  private readonly paths: FlutterPanelControllerPaths;

  constructor(private readonly host: FlutterPanelController) {
    this.helpers = new FlutterPanelControllerHelpers(host);
    this.paths = new FlutterPanelControllerPaths(host);
  }

  private get context() {
    return this.host['context'];
  }

  private get resolver() {
    return this.host['resolver'];
  }

  private get deviceManager() {
    return this.host['deviceManager'];
  }

  private get deviceMonitor() {
    return this.host['deviceMonitor'];
  }

  private get flutterDeviceService() {
    return this.host['flutterDeviceService'];
  }

  private get runManager() {
    return this.host['runManager'];
  }

  private get scrcpyManager() {
    return this.host['scrcpyManager'];
  }

  private get discovery() {
    return this.host['discovery'];
  }

  private get appIdentityService() {
    return this.host['appIdentityService'];
  }

  private get appStateService() {
    return this.host['appStateService'];
  }

  private get assetService() {
    return this.host['assetService'];
  }

  private get buildRunnerService() {
    return this.host['buildRunnerService'];
  }

  private get codeCleanupService() {
    return this.host['codeCleanupService'];
  }

  private get deepLinkService() {
    return this.host['deepLinkService'];
  }

  private get deviceEnvironmentService() {
    return this.host['deviceEnvironmentService'];
  }

  private get flavorService() {
    return this.host['flavorService'];
  }

  private get localizationService() {
    return this.host['localizationService'];
  }

  private get networkProxyService() {
    return this.host['networkProxyService'];
  }

  private get permissionService() {
    return this.host['permissionService'];
  }

  private get pubHealthService() {
    return this.host['pubHealthService'];
  }

  private get storageInspectorService() {
    return this.host['storageInspectorService'];
  }

  private get workflowService() {
    return this.host['workflowService'];
  }

  private get activeProject() {
    return this.host['activeProject'];
  }

  private set activeProject(value: FlutterPanelController['activeProject']) {
    this.host['activeProject'] = value;
  }

  private get selectedDeviceId() {
    return this.host['selectedDeviceId'];
  }

  private set selectedDeviceId(value: string | undefined) {
    this.host['selectedDeviceId'] = value;
  }

  private get selectedRunMode() {
    return this.host['selectedRunMode'];
  }

  private set selectedRunMode(value: 'debug' | 'profile' | 'release') {
    this.host['selectedRunMode'] = value;
  }

  private get selectedFlavor() {
    return this.host['selectedFlavor'];
  }

  private set selectedFlavor(value: string | undefined) {
    this.host['selectedFlavor'] = value;
  }

  private get devices() {
    return this.host['devices'];
  }

  private set devices(value: FlutterDevice[]) {
    this.host['devices'] = value;
  }

  private get adbDevices() {
    return this.host['adbDevices'];
  }

  private set adbDevices(value: FlutterPanelController['adbDevices']) {
    this.host['adbDevices'] = value;
  }

  private get discoveredDevices() {
    return this.host['discoveredDevices'];
  }

  private set discoveredDevices(value: DiscoveredDevice[]) {
    this.host['discoveredDevices'] = value;
  }

  private get lastManualIp() {
    return this.host['lastManualIp'];
  }

  private set lastManualIp(value: string | undefined) {
    this.host['lastManualIp'] = value;
  }

  private get lastManualPort() {
    return this.host['lastManualPort'];
  }

  private set lastManualPort(value: number | undefined) {
    this.host['lastManualPort'] = value;
  }

  private get isPairing() {
    return this.host['isPairing'];
  }

  private set isPairing(value: boolean) {
    this.host['isPairing'] = value;
  }

  private get isConnecting() {
    return this.host['isConnecting'];
  }

  private set isConnecting(value: boolean) {
    this.host['isConnecting'] = value;
  }

  private get isAutoReconnecting() {
    return this.host['isAutoReconnecting'];
  }

  private set isAutoReconnecting(value: boolean) {
    this.host['isAutoReconnecting'] = value;
  }

  private get reconnectAttempts() {
    return this.host['reconnectAttempts'];
  }

  private set reconnectAttempts(value: number) {
    this.host['reconnectAttempts'] = value;
  }

  private get autoReconnectTimer() {
    return this.host['autoReconnectTimer'];
  }

  private set autoReconnectTimer(value: NodeJS.Timeout | undefined) {
    this.host['autoReconnectTimer'] = value;
  }

  private get adbPollTimer() {
    return this.host['adbPollTimer'];
  }

  private set adbPollTimer(value: NodeJS.Timeout | undefined) {
    this.host['adbPollTimer'] = value;
  }

  private get statusBar() {
    return this.host['statusBar'];
  }

  private get output() {
    return this.host['output'];
  }

  private get view() {
    return this.host['view'];
  }

  private get panel() {
    return this.host['panel'];
  }

  private get activeEditorFile() {
    return this.host['activeEditorFile'];
  }

  private get onDidChangeTreeDataEmitter() {
    return this.host['onDidChangeTreeDataEmitter'];
  }

  private get disposables() {
    return this.host['disposables'];
  }

  private get isDiscovering() {
    return this.host['isDiscovering'];
  }

  private set isDiscovering(value: boolean) {
    this.host['isDiscovering'] = value;
  }

  private get cachedToolchainStatus() {
    return this.host['cachedToolchainStatus'];
  }

  private set cachedToolchainStatus(value: FlutterPanelController['cachedToolchainStatus']) {
    this.host['cachedToolchainStatus'] = value;
  }

  private get cachedAppIdentity() {
    return this.host['cachedAppIdentity'];
  }

  private set cachedAppIdentity(value: FlutterPanelController['cachedAppIdentity']) {
    this.host['cachedAppIdentity'] = value;
  }

  private get cachedFlavors() {
    return this.host['cachedFlavors'];
  }

  private set cachedFlavors(value: string[]) {
    this.host['cachedFlavors'] = value;
  }

  private get cachedFlutterConfig() {
    return this.host['cachedFlutterConfig'];
  }

  private set cachedFlutterConfig(value: FlutterPanelController['cachedFlutterConfig']) {
    this.host['cachedFlutterConfig'] = value;
  }

  private get cachedAssets() {
    return this.host['cachedAssets'];
  }

  private set cachedAssets(value: FlutterPanelController['cachedAssets']) {
    this.host['cachedAssets'] = value;
  }

  private get cachedLocalization() {
    return this.host['cachedLocalization'];
  }

  private set cachedLocalization(value: FlutterPanelController['cachedLocalization']) {
    this.host['cachedLocalization'] = value;
  }

  private get cachedPubHealth() {
    return this.host['cachedPubHealth'];
  }

  private set cachedPubHealth(value: FlutterPanelController['cachedPubHealth']) {
    this.host['cachedPubHealth'] = value;
  }

  private get cachedPermissions() {
    return this.host['cachedPermissions'];
  }

  private set cachedPermissions(value: FlutterPanelController['cachedPermissions']) {
    this.host['cachedPermissions'] = value;
  }

  private get cachedRuntimePermissions() {
    return this.host['cachedRuntimePermissions'];
  }

  private set cachedRuntimePermissions(value: FlutterPanelController['cachedRuntimePermissions']) {
    this.host['cachedRuntimePermissions'] = value;
  }

  private get cachedCodeCleanup() {
    return this.host['cachedCodeCleanup'];
  }

  private set cachedCodeCleanup(value: FlutterPanelController['cachedCodeCleanup']) {
    this.host['cachedCodeCleanup'] = value;
  }

  private get cachedApkAnalysis() {
    return this.host['cachedApkAnalysis'];
  }

  private set cachedApkAnalysis(value: FlutterPanelController['cachedApkAnalysis']) {
    this.host['cachedApkAnalysis'] = value;
  }

  private get cachedStorageData() {
    return this.host['cachedStorageData'];
  }

  private set cachedStorageData(value: FlutterPanelController['cachedStorageData']) {
    this.host['cachedStorageData'] = value;
  }

  private get cachedDeviceEnv() {
    return this.host['cachedDeviceEnv'];
  }

  private set cachedDeviceEnv(value: FlutterPanelController['cachedDeviceEnv']) {
    this.host['cachedDeviceEnv'] = value;
  }

  private get cachedProxyState() {
    return this.host['cachedProxyState'];
  }

  private set cachedProxyState(value: FlutterPanelController['cachedProxyState']) {
    this.host['cachedProxyState'] = value;
  }

  private get cachedDeepLinks() {
    return this.host['cachedDeepLinks'];
  }

  private set cachedDeepLinks(value: FlutterPanelController['cachedDeepLinks']) {
    this.host['cachedDeepLinks'] = value;
  }

  private get cachedScreenPower() {
    return this.host['cachedScreenPower'];
  }

  private set cachedScreenPower(value: FlutterPanelController['cachedScreenPower']) {
    this.host['cachedScreenPower'] = value;
  }

  private get cachedWorkflows() {
    return this.host['cachedWorkflows'];
  }

  private set cachedWorkflows(value: FlutterPanelController['cachedWorkflows']) {
    this.host['cachedWorkflows'] = value;
  }

  private get cachedMcpStatus() {
    return this.host['cachedMcpStatus'];
  }

  private set cachedMcpStatus(value: FlutterPanelController['cachedMcpStatus']) {
    this.host['cachedMcpStatus'] = value;
  }

  private get cachedDebugOverlays() {
    return this.host['cachedDebugOverlays'];
  }

  private set cachedDebugOverlays(value: FlutterPanelController['cachedDebugOverlays']) {
    this.host['cachedDebugOverlays'] = value;
  }

  private get cachedMockGpsLocation() {
    return this.host['cachedMockGpsLocation'];
  }

  private set cachedMockGpsLocation(value: FlutterPanelController['cachedMockGpsLocation']) {
    this.host['cachedMockGpsLocation'] = value;
  }

  private get cachedRecentGpsLocations() {
    return this.host['cachedRecentGpsLocations'];
  }

  private set cachedRecentGpsLocations(value: FlutterPanelController['cachedRecentGpsLocations']) {
    this.host['cachedRecentGpsLocations'] = value;
  }

  private get cachedMirrorProfile() {
    return this.host['cachedMirrorProfile'];
  }

  private set cachedMirrorProfile(value: FlutterPanelController['cachedMirrorProfile']) {
    this.host['cachedMirrorProfile'] = value;
  }

  private get cachedCompatReport() {
    return this.host['cachedCompatReport'];
  }

  private set cachedCompatReport(value: FlutterPanelController['cachedCompatReport']) {
    this.host['cachedCompatReport'] = value;
  }

  private postState(state: Record<string, unknown>) {
    return this.helpers.postState(state);
  }

  private pushAllState() {
    return this.helpers.pushAllState();
  }

  private updateStatusBar() {
    return this.helpers.updateStatusBar();
  }

  private log(msg: string) {
    return this.helpers.log(msg);
  }

  private handleMessage(msg: Record<string, unknown>) {
    return this.host['handleMessage'](msg);
  }

  private parseEndpoint(endpoint: string) {
    return this.paths.parseEndpoint(endpoint);
  }

  private isWirelessEndpoint(id: string) {
    return this.paths.isWirelessEndpoint(id);
  }

  private isMdnsDeviceId(id: string) {
    return this.paths.isMdnsDeviceId(id);
  }

  private isUsbDeviceId(id: string) {
    return this.paths.isUsbDeviceId(id);
  }

  private isEmulatorDeviceId(id: string) {
    return this.paths.isEmulatorDeviceId(id);
  }

  private extractBaseName(id: string) {
    return this.paths.extractBaseName(id);
  }

  private getProjectName() {
    return this.paths.getProjectName();
  }

  private normalizeDevicePlatform(targetPlatform: string | undefined) {
    return this.paths.normalizeDevicePlatform(targetPlatform);
  }

  private normalizeRunMode(mode: unknown) {
    return this.paths.normalizeRunMode(mode);
  }

  private rememberedDeviceStore() {
    return this.host['rememberedDeviceStore']();
  }

  private findDiscoveredForEndpoint(ip: string, port: number) {
    return this.host['findDiscoveredForEndpoint'](ip, port);
  }

  private getPreferredDeviceId() {
    return this.host['getPreferredDeviceId']();
  }

  private getDeviceForMirroring() {
    return this.host['getDeviceForMirroring']();
  }

  public async connectEndpoint(ip: string, port: number): Promise<void> {
    this.isConnecting = true;
    this.lastManualIp = ip;
    this.lastManualPort = port;
    this.postState({ isConnecting: true, error: null });
    this.log(`Connecting to ${ip}:${port}...`);
    try {
      const msg = await this.deviceManager.connect(ip, port);
      this.log(msg);
      this.reconnectAttempts = 0;
      await this.refreshDevices();
      const connectedId = `${ip}:${port}`;
      this.selectedDeviceId = connectedId;
      await this.rememberConnectedDevice(ip, port);
      this.pushAllState();
      vscode.window.setStatusBarMessage(`Air Flutter: Connected to ${connectedId}`, 4000);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log(`Connect error: ${message}`);
      this.postState({ error: message });
      vscode.window.showErrorMessage(`Air Flutter: ${message}`);
    } finally {
      this.isConnecting = false;
      this.postState({ isConnecting: false });
    }
  }

  public async rememberConnectedDevice(ip: string, port: number): Promise<void> {
    const endpoint = `${ip}:${port}`;
    const adbEntry = this.adbDevices.find((d) => d.id === endpoint);
    const flutterEntry = this.devices.find((d) => d.id === endpoint);
    const discovered = this.findDiscoveredForEndpoint(ip, port);

    const model =
      adbEntry?.model ||
      (flutterEntry?.name && flutterEntry.name !== endpoint ? flutterEntry.name : undefined);

    const adbSerial = await this.deviceManager.getDeviceSerial(endpoint);
    const serial =
      adbSerial ||
      (discovered?.identity ? extractSerialFromMdnsName(discovered.identity) : undefined);

    const identity = serial
      ? `serial:${serial}`
      : discovered?.identity || (discovered?.mac ? `mac:${discovered.mac}` : `adb:${endpoint}`);

    const name = model || discovered?.name || endpoint;

    await this.rememberedDeviceStore().remember({
      identity,
      name,
      model,
      serial,
      mac: discovered?.mac,
      ip,
      port,
      endpoint,
    });
  }

  public async refreshRememberedModels(): Promise<void> {
    const store = this.rememberedDeviceStore();
    const list = store.list();
    if (list.length === 0) return;

    for (const d of this.adbDevices) {
      if (d.status !== 'device') continue;
      const parsed = this.parseEndpoint(d.id);
      if (!parsed) continue;
      const discovered = this.findDiscoveredForEndpoint(parsed.ip, parsed.port);
      const adbSerial = await this.deviceManager.getDeviceSerial(d.id);
      const serial =
        adbSerial ||
        (discovered?.identity ? extractSerialFromMdnsName(discovered.identity) : undefined);

      const match = findDeviceForSighting(list, {
        identity: discovered?.identity || (discovered?.mac ? `mac:${discovered.mac}` : `adb:${d.id}`),
        mac: discovered?.mac,
        ip: parsed.ip,
        serial,
      });

      const resolvedModel = d.model || match?.model;
      const needsUpdate =
        match &&
        ((resolvedModel && resolvedModel !== match.model) ||
          (serial && serial !== match.serial) ||
          match.endpoint !== d.id);

      if (match && needsUpdate) {
        await store.remember({
          identity: serial ? `serial:${serial}` : match.identity,
          name: resolvedModel || match.name,
          model: resolvedModel,
          serial: serial || match.serial,
          mac: discovered?.mac || match.mac,
          ip: parsed.ip,
          port: parsed.port,
          endpoint: d.id,
        });
      }
    }
  }

  public async connectViaUsb(): Promise<void> {
    this.isConnecting = true;
    this.postState({ isConnecting: true, error: null });
    try {
      const adbDevices = await this.deviceManager.getDevices();
      const usbDevices = adbDevices.filter((d) => d.status === 'device' && this.isUsbDeviceId(d.id));
      if (usbDevices.length === 0) {
        const msg =
          'No USB Android device detected. Plug in your phone via USB cable with USB Debugging enabled, then try again.';
        this.postState({ error: msg });
        vscode.window.showWarningMessage(`Air Flutter: ${msg}`);
        return;
      }

      const usb = usbDevices[0];
      const port = getSettings().defaultPort || 5555;
      this.log(`Enabling TCP/IP mode on USB device ${usb.id} (port ${port})...`);
      await this.deviceManager.tcpip(port, usb.id);

      await new Promise((r) => setTimeout(r, 1500));

      const ip = await this.deviceManager.getDeviceIp(usb.id);
      if (!ip) {
        const msg =
          'TCP/IP mode enabled on port 5555, but could not detect the phone Wi-Fi IP. Check that Wi-Fi is connected on your phone and enter its IP manually.';
        this.postState({ error: msg });
        vscode.window.showWarningMessage(`Air Flutter: ${msg}`);
        return;
      }

      this.log(`Detected Wi-Fi IP ${ip}. Connecting wirelessly to ${ip}:${port}...`);
      const connectMsg = await this.deviceManager.connect(ip, port);
      this.log(connectMsg);
      this.lastManualIp = ip;
      this.lastManualPort = port;
      await this.refreshDevices();
      this.selectedDeviceId = `${ip}:${port}`;
      await this.rememberConnectedDevice(ip, port);
      this.pushAllState();
      vscode.window.showInformationMessage(
        `Air Flutter: Connected wirelessly to ${ip}:${port}. You can now unplug the USB cable!`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log(`USB-to-Wi-Fi error: ${message}`);
      this.postState({ error: message });
      vscode.window.showErrorMessage(`Air Flutter: ${message}`);
    } finally {
      this.isConnecting = false;
      this.postState({ isConnecting: false });
    }
  }

  public async connectViaUsbSilent(): Promise<boolean> {
    try {
      const adbDevices = await this.deviceManager.getDevices();
      const usbDevices = adbDevices.filter((d) => d.status === 'device' && this.isUsbDeviceId(d.id));
      if (usbDevices.length === 0) {
        return false;
      }
      const usb = usbDevices[0];
      const port = getSettings().defaultPort || 5555;
      this.log(`USB device ${usb.id} detected. Enabling wireless TCP/IP on port ${port}...`);
      await this.deviceManager.tcpip(port, usb.id);
      await new Promise((r) => setTimeout(r, 1500));

      const ip = await this.deviceManager.getDeviceIp(usb.id);
      if (!ip) {
        return false;
      }

      this.log(`Connecting wirelessly to ${ip}:${port}...`);
      const connectMsg = await this.deviceManager.connect(ip, port);
      this.log(connectMsg);
      this.lastManualIp = ip;
      this.lastManualPort = port;
      await this.refreshDevices();
      this.selectedDeviceId = `${ip}:${port}`;
      await this.rememberConnectedDevice(ip, port);
      this.pushAllState();
      return true;
    } catch {
      return false;
    }
  }

  public async disconnectEndpoint(endpoint?: string): Promise<void> {
    try {
      const parsed = endpoint ? this.parseEndpoint(endpoint) : undefined;
      if (parsed) {
        await this.deviceManager.disconnect(parsed.ip, parsed.port);
      } else {
        await this.deviceManager.disconnect();
      }
      this.log(`Disconnected ${endpoint || 'all wireless devices'}`);
      await this.refreshDevices();
      this.pushAllState();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.postState({ error: message });
    }
  }

  public async refreshDevices(): Promise<void> {
    try {
      const [adbList, flutterList] = await Promise.all([
        this.deviceManager.getDevices().catch(() => []),
        this.flutterDeviceService.getDevices().catch(() => []),
      ]);
      this.adbDevices = adbList;
      this.devices = flutterList;
      await this.refreshRememberedModels();

      const connectedWireless = this.adbDevices.filter(
        (d) => d.status === 'device' && (this.isWirelessEndpoint(d.id) || this.isMdnsDeviceId(d.id)),
      );
      const usbDevices = this.adbDevices.filter(
        (d) => d.status === 'device' && this.isUsbDeviceId(d.id),
      );
      const emulatorDevices = this.adbDevices.filter(
        (d) => d.status === 'device' && this.isEmulatorDeviceId(d.id),
      );

      if (connectedWireless.length > 0 && !this.selectedDeviceId) {
        this.selectedDeviceId = connectedWireless[0].id;
      } else if (usbDevices.length > 0 && !this.selectedDeviceId) {
        this.selectedDeviceId = usbDevices[0].id;
      } else if (emulatorDevices.length > 0 && !this.selectedDeviceId) {
        this.selectedDeviceId = emulatorDevices[0].id;
      } else if (this.devices.length > 0 && !this.selectedDeviceId) {
        this.selectedDeviceId = this.devices[0].id;
      }

      if (
        this.selectedDeviceId &&
        !this.devices.some((d) => d.id === this.selectedDeviceId) &&
        !this.adbDevices.some((d) => d.id === this.selectedDeviceId && d.status === 'device')
      ) {
        this.selectedDeviceId =
          connectedWireless[0]?.id ||
          usbDevices[0]?.id ||
          emulatorDevices[0]?.id ||
          this.devices[0]?.id;
      }

      this.updateStatusBar();
      this.onDidChangeTreeDataEmitter.fire();
      this.postConnectedDevices();
    } catch (err) {
      this.log(`Refresh devices failed: ${err}`);
    }
  }

  public postConnectedDevices(): void {
    const remembered = this.rememberedDeviceStore().list();
    const list: Array<{
      id: string;
      name: string;
      alias?: string;
      model?: string;
      identity?: string;
      endpoint: string;
      type: 'wireless' | 'usb' | 'emulator' | 'other';
      platform: 'android' | 'ios' | 'desktop' | 'web';
      status: string;
      source: 'adb' | 'flutter';
      selected: boolean;
    }> = [];

    const seenIds = new Set<string>();
    const seenBaseNames = new Set<string>();

    for (const d of this.adbDevices) {
      if (d.status !== 'device') continue;
      seenIds.add(d.id);
      seenBaseNames.add(this.extractBaseName(d.id));
      const parsed = this.parseEndpoint(d.id);
      const discovered = parsed ? this.findDiscoveredForEndpoint(parsed.ip, parsed.port) : undefined;
      const saved = parsed
        ? findDeviceForSighting(remembered, {
            identity: discovered?.identity || `adb:${d.id}`,
            mac: discovered?.mac,
            ip: parsed.ip,
          })
        : findDeviceForSighting(remembered, { identity: d.id });
      const resolvedModel = d.model || saved?.model;
      const displayName = saved?.alias || resolvedModel || d.id;
      const type: 'wireless' | 'usb' | 'emulator' | 'other' =
        this.isWirelessEndpoint(d.id) || this.isMdnsDeviceId(d.id)
          ? 'wireless'
          : this.isEmulatorDeviceId(d.id)
          ? 'emulator'
          : this.isUsbDeviceId(d.id)
          ? 'usb'
          : 'other';
      list.push({
        id: d.id,
        name: displayName,
        ...(saved?.alias ? { alias: saved.alias } : {}),
        ...(resolvedModel && resolvedModel !== saved?.alias ? { model: resolvedModel } : {}),
        ...(saved?.identity ? { identity: saved.identity } : {}),
        endpoint: d.id,
        type,
        platform: 'android',
        status: d.status,
        source: 'adb',
        selected: d.id === this.selectedDeviceId,
      });
    }

    for (const f of this.devices) {
      if (seenIds.has(f.id)) continue;
      if (seenBaseNames.has(this.extractBaseName(f.id))) continue;
      seenIds.add(f.id);
      const platform = this.normalizeDevicePlatform(f.targetPlatform);
      const isEmulator = this.isEmulatorDeviceId(f.id) || Boolean(f.emulator);
      list.push({
        id: f.id,
        name: f.name || f.id,
        endpoint: f.id,
        type: isEmulator
          ? 'emulator'
          : this.isWirelessEndpoint(f.id) || this.isMdnsDeviceId(f.id)
          ? 'wireless'
          : platform === 'android' || platform === 'ios'
          ? 'usb'
          : 'other',
        platform,
        status: 'device',
        source: 'flutter',
        selected: f.id === this.selectedDeviceId,
      });
    }

    this.postState({
      connectedDevices: list,
      selectedDeviceId: this.selectedDeviceId || null,
    });
  }

  public async scanNetwork(): Promise<void> {
    if (this.isDiscovering) {
      return;
    }
    this.isDiscovering = true;
    this.postState({ isDiscovering: true });
    try {
      const found = await this.discovery.scan(2500);
      this.discoveredDevices = found;
      this.postNetworkDevices();
    } catch (err) {
      this.log(`Network scan error: ${err}`);
    } finally {
      this.isDiscovering = false;
      this.postState({ isDiscovering: false });
    }
  }

  public postNetworkDevices(): void {
    const remembered = this.rememberedDeviceStore().list();
    const connectedEndpoints = new Set(
      this.adbDevices.filter((d) => d.status === 'device').map((d) => d.id),
    );

    const rows: Array<{
      identity: string;
      name: string;
      alias?: string;
      model?: string;
      ip: string;
      port: number;
      endpoint: string;
      status: 'online' | 'remembered' | 'connected';
      source: string;
      autoReconnect: boolean;
      lastConnectedAt?: number;
      remembered: boolean;
    }> = [];

    const matchedRemembered = new Set<string>();

    for (const d of this.discoveredDevices) {
      const saved = findDeviceForSighting(remembered, {
        identity: d.identity,
        mac: d.mac,
        ip: d.ip,
      });
      if (saved) {
        matchedRemembered.add(saved.identity);
      }
      const isConnected = connectedEndpoints.has(d.endpoint);
      const resolvedModel = saved?.model;
      const displayName = saved?.alias || resolvedModel || d.name;
      rows.push({
        identity: saved?.identity || d.identity,
        name: displayName,
        ...(saved?.alias ? { alias: saved.alias } : {}),
        ...(resolvedModel && resolvedModel !== saved?.alias ? { model: resolvedModel } : {}),
        ip: d.ip,
        port: d.port,
        endpoint: d.endpoint,
        status: isConnected ? 'connected' : 'online',
        source: d.source,
        autoReconnect: saved?.autoReconnect ?? false,
        lastConnectedAt: saved?.lastConnectedAt,
        remembered: Boolean(saved),
      });
    }

    for (const r of remembered) {
      if (matchedRemembered.has(r.identity)) continue;
      const isConnected = connectedEndpoints.has(r.endpoint);
      const displayName = r.alias || r.model || r.name;
      rows.push({
        identity: r.identity,
        name: displayName,
        ...(r.alias ? { alias: r.alias } : {}),
        ...(r.model && r.model !== r.alias ? { model: r.model } : {}),
        ip: r.ip,
        port: r.port,
        endpoint: r.endpoint,
        status: isConnected ? 'connected' : 'remembered',
        source: 'remembered',
        autoReconnect: r.autoReconnect,
        lastConnectedAt: r.lastConnectedAt,
        remembered: true,
      });
    }

    this.postState({
      networkDevices: rows,
      isDiscovering: this.isDiscovering,
    });
  }

  public startAdbPolling(): void {
    this.stopAdbPolling();
    this.adbPollTimer = setInterval(() => {
      this.refreshDevices().then(() => this.postNetworkDevices());
    }, 3000);
    this.disposables.push({ dispose: () => this.stopAdbPolling() });
  }

  public stopAdbPolling(): void {
    if (this.adbPollTimer) {
      clearInterval(this.adbPollTimer);
      this.adbPollTimer = undefined;
    }
  }

  public startAutoReconnectLoop(): void {
    const settings = getSettings();
    if (!settings.autoReconnect) {
      return;
    }
    this.autoReconnectTimer = setInterval(async () => {
      if (this.isAutoReconnecting || this.isConnecting || this.isPairing) {
        return;
      }
      const adbDevices = await this.deviceManager.getDevices().catch(() => []);
      const hasWireless = adbDevices.some(
        (d) => d.status === 'device' && this.isWirelessEndpoint(d.id),
      );
      if (hasWireless) {
        this.reconnectAttempts = 0;
        return;
      }

      const candidates = autoReconnectCandidates(this.rememberedDeviceStore().list());
      const discoveredByIdentity = new Map(this.discoveredDevices.map((d) => [d.identity, d]));
      const discoveredByMac = new Map(
        this.discoveredDevices.filter((d) => d.mac).map((d) => [d.mac!, d]),
      );
      const discoveredByIp = new Map(this.discoveredDevices.map((d) => [d.ip, d]));

      const target = candidates
        .map((c) => {
          const live =
            discoveredByIdentity.get(c.identity) ||
            (c.mac ? discoveredByMac.get(c.mac) : undefined) ||
            discoveredByIp.get(c.ip);
          return live ? { ip: live.ip, port: live.port } : { ip: c.ip, port: c.port };
        })
        .find(Boolean) ??
        (this.lastManualIp && this.lastManualPort
          ? { ip: this.lastManualIp, port: this.lastManualPort }
          : undefined);

      if (!target) {
        return;
      }

      if (this.reconnectAttempts >= settings.autoReconnectMaxAttempts) {
        return;
      }

      this.isAutoReconnecting = true;
      this.reconnectAttempts += 1;
      this.postState({ isAutoReconnecting: true, reconnectAttempts: this.reconnectAttempts });
      this.log(
        `Auto-reconnect attempt ${this.reconnectAttempts}/${settings.autoReconnectMaxAttempts} to ${target.ip}:${target.port}...`,
      );
      try {
        await this.deviceManager.connect(target.ip, target.port);
        this.reconnectAttempts = 0;
        this.log(`Auto-reconnected to ${target.ip}:${target.port}`);
        await this.refreshDevices();
        await this.rememberConnectedDevice(target.ip, target.port);
        this.postNetworkDevices();
        this.pushAllState();
      } catch {
        // silent retry on next interval
      } finally {
        this.isAutoReconnecting = false;
        this.postState({ isAutoReconnecting: false });
      }
    }, Math.max(3, getSettings().autoReconnectIntervalSeconds) * 1000);

    this.disposables.push({
      dispose: () => {
        if (this.autoReconnectTimer) {
          clearInterval(this.autoReconnectTimer);
        }
      },
    });
  }
}
