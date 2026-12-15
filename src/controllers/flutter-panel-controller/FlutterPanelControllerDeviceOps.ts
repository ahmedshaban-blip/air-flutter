/**
 * Panel controller device operations - connecting, disconnecting, refreshing and mirroring
 * Android devices, plus the scrcpy and wireless helpers those flows use.
 *
 * Extracted verbatim from ./FlutterPanelController.ts. The controller still owns the fields
 * and builds them in its constructor; this class declares them so the methods keep working,
 * and FlutterPanelController extends it, so every method name and signature is unchanged.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { execFile } from 'child_process';
import { DeviceToolsService } from '../../domain/device-tools';
import { PanelDeviceContext } from './handlers/panelNetworkHandler';
import {
  AndroidDevice,
  AndroidDeviceManager,
  NetworkDevice
} from '../../domain/android-device-manager';
import * as appStateKeys from '../../config/global-state-keys';
import { FlutterPanelControllerHelpers } from './FlutterPanelControllerHelpers';
import { ADBConnection } from '../../domain/adb-wrapper';
import { LocalhostBridge } from '../../domain/localhost-bridge';
import { MirrorLaunchPreferences, MirroringState } from '../../domain/mirror-profile';
import { MirrorOptions, ScreenMirrorManager } from '../../domain/screen-mirror';
import { ScreenPowerService } from '../../domain/screen-power';
import {
  OncePerStart,
  RememberedDevice,
  RememberedDeviceStore,
  autoReconnectFailureLine,
  autoReconnectSuccessLine,
  displayNameFor,
  extractSerialFromMdnsName,
  pickAutoReconnect,
  rememberedEndpoint
} from '../../domain/remembered-devices';

interface Device {
  id: string;
  name: string;
  /** The remembered record this row belongs to, so Rename can target it. */
  identity?: string;
  /** The name the user gave this phone, when they gave it one. */
  alias?: string;
  /** The model adb reported, kept beside the alias so the row stays identifiable. */
  model?: string;
  status: 'online' | 'offline' | 'unauthorized';
  type: 'device' | 'emulator';
  transport: 'usb' | 'wireless' | 'emulator';
}




export abstract class FlutterPanelControllerDeviceOps extends FlutterPanelControllerHelpers {
  protected abstract readonly _onMirroringStateChanged: vscode.EventEmitter<any>;

  protected networkDevices: NetworkDevice[] = [];
  protected adbConnection!: ADBConnection;
  protected deviceTools!: DeviceToolsService;
  protected screenMirrorManager!: ScreenMirrorManager;
  protected screenPower = new ScreenPowerService();
  private rememberedStore?: RememberedDeviceStore;
  private readonly autoReconnectOnce = new OncePerStart();

  /** Built once, against the extension's global state. */
  protected rememberedDeviceStore(): RememberedDeviceStore {
    if (!this.rememberedStore) {
      this.rememberedStore = new RememberedDeviceStore(this.context.globalState, appStateKeys.rememberedDevices());
    }
    return this.rememberedStore;
  }

  /**
   * Record a device we just connected to, under the most stable identity we can find
   * for it: its MAC when the network told us, else the mDNS identity discovery gave
   * it, else the address we used. The address is stored as the last sighting, never
   * as the key, so tomorrow's connect survives a new lease.
   */
  protected async rememberConnectedDevice(ip: string, port: string, adbName?: string) {
    try {
      const endpoint = `${ip}:${port}`;
      const discovered: NetworkDevice | undefined = this.networkDevices.find(
        (device) => device.endpoint === endpoint || (device.ip === ip && device.port === port)
      );
      // The hardware serial is the only key that survives a new network: home and
      // work hand out different addresses and different ports, and the phone is
      // still the same phone. Ask adb first, then read it out of the mDNS name.
      const serial =
        (await this.deviceManager.getDeviceSerial(endpoint)) ??
        extractSerialFromMdnsName(discovered?.identity ?? '') ??
        extractSerialFromMdnsName(discovered?.name ?? '');
      const identity = serial
        ? `serial:${serial}`
        : (discovered?.mac ? `mac:${discovered.mac}` : undefined) ??
          discovered?.identity ??
          `adb:${endpoint}`;
      const name = discovered?.name && discovered.name !== ip ? discovered.name : `${ip}:${port}`;
      // The model adb reported is the one thing that makes a phone recognisable in a
      // list, and it is only ever taken from adb, never guessed from an OUI.
      const model = adbName && adbName.trim() && adbName !== ip && adbName !== `${ip}:${port}` ? adbName : undefined;
      await this.rememberedDeviceStore().remember({
        identity,
        serial,
        name,
        ip,
        port,
        mac: discovered?.mac,
        vendor: discovered?.vendor,
        model
      });
      // The phone the user just connected to is the one worth trying next start.
      await this.rememberedDeviceStore().setAutoReconnect(identity, true);
    } catch (error) {
      // Remembering is a convenience: never let it fail a connection that worked.
      console.log('Could not remember the device:', error);
    }
  }

  protected async handleConnectDevice(ip: string, port: string) {
    console.log(`🔗 FlutterPanelController: handleConnectDevice called for ${ip}:${port}`)
    
    try {
      // Use actual ADB to connect to the device
      if (port) {
        await this.context.globalState.update(appStateKeys.lastUsedPort(), port);
      }
      if (ip) {
        await this.context.globalState.update(appStateKeys.lastUsedIP(), ip);
      }
      
      // Show connecting message
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `🔄 Connecting to ${ip}:${port}...`,
          type: 'info'
        });
      }
      
      try {
        // Try to connect using ADB
        const result = await this.adbConnection.ConnectToDevice(ip, port);
        console.log(`ADB Connection result: ${result}`);
        
        // Create device object from successful connection
        const newDevice = {
          id: `${ip}:${port}`,
          name: `Device ${ip}:${port}`,
          status: 'online' as const,
          type: 'device' as const,
          transport: 'wireless' as const
        };

        // Check if device already exists
        const existingDevice = this.connectedDevices.find(d => d.id === newDevice.id);
        if (!existingDevice) {
          this.connectedDevices.push(newDevice);
          console.log(`✅ FlutterPanelController: Device ${ip}:${port} added to connected devices`);
          
          // Update the webview with new device list
          if (this.currentPanel) {
            this.currentPanel.webview.postMessage({
              command: 'updateDevices',
              devices: this.connectedDevices
            });
          }
          
          // A connection that worked is what makes a device worth remembering.
          await this.rememberConnectedDevice(ip, port);

          // Show success message
          vscode.window.showInformationMessage(result);
          
          // Update webview with success message
          if (this.currentPanel) {
            this.currentPanel.webview.postMessage({
              command: 'addStatusMessage',
              message: `✅ ${result}`,
              type: 'success'
            });
          }
        } else {
          console.log(`ℹ️ FlutterPanelController: Device ${ip}:${port} already connected`);
          vscode.window.showInformationMessage(`Device ${ip}:${port} is already connected`);
        }
      } catch (adbError) {
        // Handle ADB not found or connection errors
        if (adbError instanceof Error && adbError.message.includes('ADB not found')) {
          const result = await vscode.window.showErrorMessage(
            'ADB not found. Do you want to set a custom ADB path?',
            'Set ADB Path',
            'Cancel'
          );
          
          if (result === 'Set ADB Path') {
            vscode.commands.executeCommand('airFlutter.setCustomADBPath');
          }
          
          throw new Error('ADB not found. Please install Android SDK or set a custom ADB path.');
        } else if (adbError instanceof Error && (adbError.message.includes('null') || adbError.message.includes('fingerprint'))) {
          // Show troubleshooting guide for device fingerprint issues
          this.showTroubleshootingGuide();
          throw new Error('ADB returned null value - Device fingerprint missing. Please follow the troubleshooting guide.');
        } else {
          throw adbError;
        }
      }
      
      console.log(`✅ FlutterPanelController: Device connection handled for ${ip}:${port}`);
      
      // Refresh device list to show actual connected devices
      await this.refreshConnectedDevices();
      
    } catch (error) {
      console.error(`❌ FlutterPanelController: Failed to handle connection for ${ip}:${port}:`, error)
      const errorMessage = error instanceof Error ? error.message : String(error)
      
      // Show troubleshooting guide for specific ADB errors
      if (errorMessage.includes('ADB returned null value') || errorMessage.includes('fingerprint')) {
        this.showTroubleshootingGuide();
      }
      
      this.showErrorMessage(`Failed to connect: ${errorMessage}`);
      
      // Update webview with error message
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `❌ Failed to connect: ${errorMessage}`,
          type: 'error'
        });
      }
    }
  }

  // Method removed - using direct terminal execution in handleFlutterCommand

  protected async handleDisconnectDevice(deviceId: string) {
    console.log(`❌ FlutterPanelController: handleDisconnectDevice called for device: ${deviceId}`)
    
    try {
      await this.localhostBridge.cleanupDevice(deviceId);
      await this.deviceManager.disconnectDevice(deviceId);
      
      // Remove the device from our list
      this.connectedDevices = this.connectedDevices.filter(d => d.id !== deviceId);
      
      // Update the UI
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'updateDevices',
          devices: this.connectedDevices
        });
        
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `✅ Disconnected device: ${deviceId}`,
          type: 'success'
        });
      }

      console.log(`✅ FlutterPanelController: Successfully disconnected device: ${deviceId}`)
      this.showSuccessMessage(`Disconnected device: ${deviceId}`);
      
      // Refresh device list to show actual connected devices
      await this.refreshConnectedDevices();
    } catch (error) {
      console.error(`❌ FlutterPanelController: Failed to disconnect device:`, error)
      const errorMessage = error instanceof Error ? error.message : String(error)
      this.showErrorMessage(`Failed to disconnect device: ${errorMessage}`);
      
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `❌ Failed to disconnect device: ${errorMessage}`,
          type: 'error'
        });
      }
    }
  }

  protected async refreshConnectedDevices() {
    console.log('🔄 FlutterPanelController: refreshConnectedDevices called')

    let adbNote = '';
    try {
      let deviceList: Awaited<ReturnType<typeof this.deviceManager.listDevices>> = [];
      try {
        deviceList = await this.deviceManager.listDevices();
      } catch (adbError) {
        // Discovery does not need adb: mDNS and ARP still describe the network.
        // A missing adb becomes a calm line in the section, not a dead refresh.
        // Calm and actionable: what is missing, and what to do. No stack noise.
        adbNote = 'adb was not found, so USB devices and connection state are unavailable. Install Android platform-tools or set the ADB path, then refresh.';
      }
      const discoveredDevices = await this.getDiscoverableNetworkDevices();
      this.usbDevices = deviceList
        .filter(device => device.transport === 'usb')
        .map(device => this.toPanelDevice(device));
      this.connectedDevices = deviceList
        .filter(device => device.transport !== 'usb')
        .map(device => this.toPanelDevice(device));
      // One active device: the one the user picked while it is still connected,
      // otherwise the only one there is. Stored so it survives a restart.
      const storedActive = this.context.globalState.get<string>(appStateKeys.activeDeviceSerial());
      const activeId =
        (storedActive && this.connectedDevices.some(device => device.id === storedActive)
          ? storedActive
          : this.connectedDevices[0]?.id) || undefined;
      if (activeId !== storedActive) {
        await this.context.globalState.update(appStateKeys.activeDeviceSerial(), activeId);
      }
      await this.refreshRememberedModels();
      const connectedHosts = new Set(
        this.connectedDevices.map(device => device.id.split(':')[0])
      );
      const rememberedNow = this.rememberedDeviceStore().read();
      const recordFor = (row: { identity?: string; mac?: string; ip?: string }) =>
        this.rememberedRecordFor(row, rememberedNow);
      // A connected phone shows its alias when it has one, else the model adb gave
      // us, never the mDNS instance name. The address stays on the row, so two phones
      // of the same model are still told apart.
      this.connectedDevices = this.connectedDevices.map(device => {
        const ip = device.id.includes(':') ? device.id.split(':')[0] : undefined;
        return this.withRememberedName(device, recordFor({ identity: device.id, ip }));
      });
      const seenOnNetwork = discoveredDevices
        .filter(device => !connectedHosts.has(device.endpoint.split(':')[0]))
        .map(device => this.withRememberedName(device, recordFor(device)));
      // A phone we have connected to before is worth showing even when the network is
      // quiet right now: that is the whole point of remembering it. Rows we already
      // have from discovery win, so nothing is listed twice.
      const seenIdentities = new Set(seenOnNetwork.map((device) => device.identity));
      const seenAddresses = new Set(seenOnNetwork.map((device) => device.ip).filter(Boolean));
      const rememberedRows: NetworkDevice[] = this.rememberedDeviceStore()
        .read()
        .filter((device) => !seenIdentities.has(device.identity))
        .filter((device) => !device.mac || !seenOnNetwork.some((seen) => seen.mac === device.mac))
        .filter((device) => !device.ip || !seenAddresses.has(device.ip))
        .filter((device) => !device.ip || !connectedHosts.has(device.ip))
        .map((device) => ({
          id: device.identity,
          identity: device.identity,
          name: displayNameFor(device),
          alias: device.alias,
          model: device.model,
          serial: device.serial,
          endpoint: device.ip ? `${device.ip}:${device.port ?? '5555'}` : '',
          ip: device.ip,
          port: device.port,
          mac: device.mac,
          vendor: device.vendor,
          remembered: true
        }));
      this.networkDevices = [...seenOnNetwork, ...rememberedRows];

      console.log(
        `📱 FlutterPanelController: Found ${this.usbDevices.length} USB and ${this.connectedDevices.length} connected devices`
      );

      // Update the webview with current device list
      if (this.currentPanel) {
        console.log('📝 FlutterPanelController: Updating webview with device list...');
        this.currentPanel.webview.postMessage({
          command: 'updateDevices',
          devices: this.connectedDevices,
          activeId
        });
        this.currentPanel.webview.postMessage({
          command: 'updateUsbDevices',
          devices: this.usbDevices
        });
        this.currentPanel.webview.postMessage({
          command: 'updateNetworkDevices',
          devices: this.networkDevices,
          note: adbNote,
          connectedCount: this.connectedDevices.length
        });
        // Same path that rewrites the list retires the pairing sentence, so the
        // panel never says "paired and answering" beside an empty Connected list.
        this.currentPanel.webview.postMessage({
          command: 'pairStatusSync',
          connected: this.connectedDevices.map(device => device.id)
        });
      }

      const onlineDeviceIds = deviceList
        .filter(device => device.state === 'device')
        .map(device => device.id);
      // The bridge needs adb too, but its state message is what the panel's first
      // paint waits for: push it whatever happens, or the loading gate never clears.
      try {
        await this.localhostBridge.refresh(onlineDeviceIds);
      } catch (bridgeError) {
        console.log('Localhost bridge refresh skipped:', bridgeError);
      }
      this.pushLocalhostBridgeState();
      
      console.log('✅ FlutterPanelController: Device list refreshed successfully');
    } catch (error) {
      console.error('❌ FlutterPanelController: Failed to refresh devices:', error);
      const errorMessage = error instanceof Error ? error.message : String(error)
      this.showErrorMessage(`Failed to refresh devices: ${errorMessage}`);
      
      // Fallback to empty device list
      this.connectedDevices = [];
      this.usbDevices = [];
      this.networkDevices = [];
      if (this.currentPanel) {
        this.currentPanel.webview.postMessage({
          command: 'updateDevices',
          devices: this.connectedDevices
        });
        this.currentPanel.webview.postMessage({
          command: 'updateUsbDevices',
          devices: this.usbDevices
        });
        this.currentPanel.webview.postMessage({
          command: 'updateNetworkDevices',
          devices: this.networkDevices,
          connectedCount: this.connectedDevices.length
        });
        this.currentPanel.webview.postMessage({
          command: 'addStatusMessage',
          message: `⚠️ ${errorMessage}`,
          type: 'warning'
        });
        this.currentPanel.webview.postMessage({
          command: 'pairStatusSync',
          connected: []
        });
      }
    }
  }

  /** The remembered record for a row: identity first, then MAC, then address. */
  protected rememberedRecordFor(
    row: { identity?: string; mac?: string; ip?: string },
    records: RememberedDevice[]
  ): RememberedDevice | undefined {
    return records.find(
      (record) =>
        (!!row.identity && record.identity === row.identity) ||
        (!!row.mac && !!record.mac && record.mac === row.mac) ||
        (!!row.ip && !!record.ip && record.ip === row.ip)
    );
  }

  /**
   * The name a row should carry: the alias the user gave it, then the model adb
   * reported, then whatever the row was already called. The alias and the identity
   * travel with the row so the panel can offer Rename and target the right record.
   */
  protected withRememberedName<T extends { name: string }>(
    row: T,
    record: RememberedDevice | undefined
  ): T & { name: string; identity?: string; alias?: string; model?: string } {
    if (!record) {
      return row;
    }
    return {
      ...row,
      name: record.alias || record.model || row.name,
      identity: record.identity,
      alias: record.alias,
      model: record.model
    };
  }

  /**
   * Give a remembered phone a name of its own. The key is whatever the row carried:
   * the record identity, or a bare serial. An empty alias clears it.
   */
  protected async handleRenameDevice(identity: string, alias: string) {
    const key = String(identity || '').trim();
    if (!key) {
      return;
    }
    try {
      await this.rememberedDeviceStore().rename(key, String(alias ?? ''));
    } catch (error) {
      console.log('Could not rename the device:', error);
      this.postStatus('Could not save that name. Try again.', 'error');
      return;
    }
    await this.refreshConnectedDevices();
  }

  /**
   * Keep the remembered model in step with what adb reports for a connected phone. The
   * model can only come from adb, so this is the only place it is ever learned.
   */
  protected async refreshRememberedModels() {
    try {
      const records = this.rememberedDeviceStore().read();
      for (const device of this.connectedDevices) {
        const ip = device.id.includes(':') ? device.id.split(':')[0] : undefined;
        const record = records.find(
          (entry) => entry.identity === device.id || (!!ip && entry.ip === ip)
        );
        if (!record) {
          continue;
        }
        const model = device.name && device.name !== device.id && device.name !== ip ? device.name : undefined;
        // A record remembered before this build has no serial. Learn it now, while
        // the phone is connected, and let rememberDevice fold it into one row.
        const serial = record.serial ?? (await this.deviceManager.getDeviceSerial(device.id));
        if ((!model || record.model === model) && (!serial || record.serial === serial)) {
          continue;
        }
        await this.rememberedDeviceStore().remember(
          {
            identity: serial ? `serial:${serial}` : record.identity,
            serial,
            name: record.name,
            ip: record.ip,
            port: record.port,
            mac: record.mac,
            vendor: record.vendor,
            model
          },
          record.lastConnectedAt
        );
      }
    } catch (error) {
      console.log('Could not refresh remembered models:', error);
    }
  }

  protected async getDiscoverableNetworkDevices(): Promise<NetworkDevice[]> {
    try {
      // The detailed list first: it knows the port adb is actually on, the MAC
      // and vendor, the adb state and which device was used last.
      const detailed = await this.deviceManager.discoverNetworkDevicesDetailed();
      if (detailed.notes.length > 0) {
        this.postStatus(`⚠️ ${detailed.notes.join(' ')}`, 'warning');
      }
      return detailed.devices.map((device) => ({
        id: device.identity,
        identity: device.identity,
        name: device.name,
        endpoint: device.endpoint,
        ip: device.ip,
        port: device.port,
        mac: device.mac,
        vendor: device.vendor,
        portOpen: device.portOpen,
        adbState: device.adbState,
        lastConnected: device.lastConnected
      }));
    } catch (error) {
      return await this.legacyDiscoverNetworkDevices(error);
    }
  }

  private async legacyDiscoverNetworkDevices(error: unknown): Promise<NetworkDevice[]> {
    try {
      return await this.deviceManager.discoverNetworkDevices();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.postStatus(`⚠️ Network discovery unavailable: ${errorMessage}`, 'warning');
      return [];
    }
  }

  protected async handleConnectUSBDevice(deviceId: string) {
    this.postStatus(`🔄 Enabling wireless ADB for ${deviceId}...`, 'info');

    try {
      const result = await this.deviceManager.connectUSBDevice(deviceId);
      await this.context.globalState.update(appStateKeys.lastUsedIP(), result.ipAddress);
      await this.context.globalState.update(appStateKeys.lastUsedPort(), result.port);
      // USB is how a phone first proves itself, so it earns a place in the list too.
      await this.rememberConnectedDevice(result.ipAddress, result.port);
      this.postStatus(`✅ ${result.message}. You can unplug the USB cable.`, 'success');
      vscode.window.showInformationMessage(
        `${result.message}. You can unplug the USB cable now.`
      );
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.postStatus(`❌ Wireless connection failed: ${errorMessage}`, 'error');
      this.showErrorMessage(`Wireless connection failed: ${errorMessage}`);
    } finally {
      await this.refreshConnectedDevices();
    }
  }

  /**
   * Try the one phone the user marked for auto-reconnect, once per start. A failure is
   * a line in the panel, never a toast. OncePerStart keeps a re-rendered panel or a
   * webview that announces itself twice from producing a second attempt.
   */
  protected async attemptAutoReconnectOnStart() {
    if (!this.autoReconnectOnce.shouldRun()) {
      return;
    }
    const device = pickAutoReconnect(this.rememberedDeviceStore().read());
    if (!device) {
      return;
    }
    const endpoint = rememberedEndpoint(device);
    if (!endpoint) {
      this.postStatus(`No saved address for ${device.name}, so it was not reconnected.`, 'info');
      return;
    }

    this.postStatus(`Reconnecting to ${device.name} at ${endpoint}...`, 'info');
    try {
      await this.deviceManager.connectNetworkDevice(endpoint);
      this.postStatus(autoReconnectSuccessLine(device.name), 'success');
      await this.rememberedDeviceStore().remember({
        identity: device.identity,
        name: device.name,
        ip: device.ip,
        port: device.port,
        mac: device.mac,
        vendor: device.vendor
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.postStatus(autoReconnectFailureLine(device.name, endpoint, reason), 'info');
    } finally {
      await this.refreshConnectedDevices();
    }
  }

  /**
   * Forget a remembered phone. Forgetting never drops a live connection: if the phone
   * is connected right now, say so and leave both the connection and the entry alone.
   */
  protected async handleForgetDevice(deviceId: string) {
    const remembered = this.rememberedDeviceStore().read();
    const entry = remembered.find((device) => device.identity === deviceId);
    if (!entry) {
      this.postStatus('That device is not in the remembered list.', 'info');
      return;
    }

    const live = this.connectedDevices.find(
      (device) => device.id === entry.identity || (!!entry.ip && device.id.split(':')[0] === entry.ip)
    );
    if (live) {
      this.postStatus(`${entry.name} is connected right now, so it was not forgotten. Disconnect it first if you meant to.`, 'info');
      return;
    }

    await this.rememberedDeviceStore().forget(entry.identity);
    this.postStatus(`Forgot ${entry.name}.`, 'info');
    await this.refreshConnectedDevices();
  }

  protected async handleConnectNetworkDevice(endpoint: string) {
    this.postStatus(`🔄 Connecting to discovered device ${endpoint}...`, 'info');
    try {
      await this.deviceManager.connectNetworkDevice(endpoint);
      const [ipAddress, port] = endpoint.split(':');
      await this.context.globalState.update(appStateKeys.lastUsedIP(), ipAddress);
      await this.context.globalState.update(appStateKeys.lastUsedPort(), port);
      // This is the Connect button on a discovered row, so it is the moment a phone
      // earns a place in the remembered list.
      await this.rememberConnectedDevice(ipAddress, port);
      this.postStatus(`✅ Connected wirelessly to ${endpoint}.`, 'success');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.postStatus(`❌ Network connection failed: ${errorMessage}`, 'error');
      this.showErrorMessage(`Network connection failed: ${errorMessage}`);
    } finally {
      await this.refreshConnectedDevices();
    }
  }

  /**
   * Pairing without a cable. Nothing here claims success until adb has paired,
   * connected, and answered a getprop on that exact serial — a device that only
   * "connected" is not proof that it is usable.
   */
  protected async handlePairDevice(
    host: string,
    port: string,
    code: string,
    connectPort?: string
  ) {
    this.postStatus(`🔄 Pairing with ${host}…`, 'info')
    try {
      await this.deviceManager.pairDevice(host, port, code)
      this.postStatus('🔗 Paired. Finding the debugging port…', 'info')
      this.currentPanel?.webview.postMessage({
        command: 'pairProgress',
        message: 'Paired. Finding the debugging port…'
      })
      const endpoint = await this.deviceManager.connectAfterPairing(host, connectPort || '5555')
      this.currentPanel?.webview.postMessage({
        command: 'pairProgress',
        message: `Paired. Connecting to ${endpoint} and asking the phone what it is…`
      })
      const model = await this.deviceManager.verifyPairedDevice(endpoint)
      const [ipAddress, debuggingPort] = endpoint.split(':')
      await this.context.globalState.update(appStateKeys.lastUsedIP(), ipAddress)
      await this.context.globalState.update(appStateKeys.lastUsedPort(), debuggingPort)
      await this.rememberConnectedDevice(ipAddress, debuggingPort)
      const message = `${model} is paired and answering adb at ${endpoint}.`
      this.postStatus(`✅ ${message}`, 'success')
      this.currentPanel?.webview.postMessage({
        command: 'pairResult',
        ok: true,
        model,
        endpoint,
        message
      })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      this.postStatus(`❌ Pairing failed: ${errorMessage}`, 'error')
      this.currentPanel?.webview.postMessage({
        command: 'pairResult',
        ok: false,
        message: errorMessage
      })
    } finally {
      await this.refreshConnectedDevices()
    }
  }

  /**
   * The active device is the one every command goes to. Switching while a mirror
   * is running needs the user's word first: the mirror would keep showing the old
   * phone while the buttons talked to the new one.
   */
  protected async handleSetActiveDevice(deviceId: string, force = false) {
    const device = this.connectedDevices.find(item => item.id === deviceId);
    if (!device) {
      this.postStatus('That phone is not connected any more. Refresh the list and pick another.', 'error');
      await this.refreshConnectedDevices();
      return;
    }
    const mirrored = this.screenMirrorManager.getActiveDeviceSerial();
    if (mirrored && mirrored !== deviceId && !force) {
      this.currentPanel?.webview.postMessage({
        command: 'confirmActiveDeviceSwitch',
        id: deviceId,
        name: device.name,
        mirroring: mirrored
      });
      return;
    }
    if (mirrored && mirrored !== deviceId) {
      // The user said yes to stopping the mirror: leaving it running would show one
      // phone while every button acted on another.
      await this.stopMirroring().catch(() => undefined);
    }
    await this.context.globalState.update(appStateKeys.activeDeviceSerial(), deviceId);
    this.postStatus(`✅ ${device.name} is the active device.`, 'success');
    this.currentPanel?.webview.postMessage({ command: 'activeDeviceChanged', id: deviceId });
    // Re-render the bridge select too, so it points at the phone the panel now talks to.
    this.pushLocalhostBridgeState();
  }

  protected async handleMirrorDevice(
    deviceId: string,
    options: MirrorOptions = {}
  ) {
    const device = this.connectedDevices.find(item => item.id === deviceId);
    if (!device) {
      this.showErrorMessage('Refresh the device list and select an online device.');
      return;
    }
    if (device.status !== 'online') {
      this.showErrorMessage(`${device.name} is ${device.status}.`);
      return;
    }

    try {
      const adbPath = await this.deviceManager.getADBExecutable();
      if (options.wirelessDisplay) {
        await this.screenMirrorManager.startWirelessDisplay(device.id, device.name, adbPath, options);
        this.postStatus(
          `✅ Mirroring ${device.name} into a virtual display. The phone panel stays off.`,
          'success'
        );
      } else {
        // Pass the whole options object: audioRoute and performanceProfile are
        // part of the launch contract — dropping them silences the session.
        await this.screenMirrorManager.start(device.id, device.name, adbPath, options);

        if (options.hardwareKeyboard) {
          this.postStatus(
            `✅ Mirroring ${device.name} with keyboard & screen off. Switch languages with Alt+Shift. 💡 Press Alt+Shift+O in mirror window or click Stop Mirroring to turn screen on.`,
            'success'
          );
          const choice = await vscode.window.showInformationMessage(
            'The phone now sees a physical keyboard. If Arabic types the wrong letters, set the keyboard layout on the phone once.',
            'Open keyboard layout'
          );
          if (choice === 'Open keyboard layout') {
            await this.screenMirrorManager.configureHardwareKeyboardLayout(adbPath, device.id);
          }
        } else {
          this.postStatus(
            options.displayOff
              ? `✅ Mirroring ${device.name} with the phone screen off. 💡 Press Alt+Shift+O in mirror window or click Stop Mirroring to wake screen.`
              : `✅ Low-latency screen mirroring started for ${device.name}.`,
            'success'
          );
        }
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.postStatus(`❌ Screen mirroring failed: ${errorMessage}`, 'error');
      const selection = await vscode.window.showErrorMessage(
        `Screen mirroring failed: ${errorMessage}`,
        'Select scrcpy'
      );
      if (selection === 'Select scrcpy') {
        await this.setScrcpyPath();
      }
    }
  }

  protected async selectDeviceToMirror(options: MirrorOptions = {}) {
    await this.refreshConnectedDevices();
    const onlineDevices = this.connectedDevices.filter(device => device.status === 'online');
    if (onlineDevices.length === 0) {
      vscode.window.showWarningMessage('No online wireless or emulator device was found.');
      return;
    }

    const selection = await vscode.window.showQuickPick(
      onlineDevices.map(device => ({
        label: `$(device-mobile) ${device.name}`,
        description: device.transport,
        detail: device.id,
        deviceId: device.id
      })),
      { placeHolder: 'Select a device to mirror', ignoreFocusOut: true }
    );

    if (selection) {
      await this.handleMirrorDevice(selection.deviceId, options);
    }
  }

  protected async setScrcpyPath() {
    try {
      const selectedPath = await this.screenMirrorManager.selectScrcpyExecutable();
      if (selectedPath) {
        this.postStatus(`✅ scrcpy configured: ${selectedPath}`, 'success');
        vscode.window.showInformationMessage(`scrcpy configured: ${selectedPath}`);
      }
    } catch (error) {
      this.showErrorMessage(
        `Invalid scrcpy executable: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  protected notifyMirroringState(state: MirroringState) {
    this.currentPanel?.webview.postMessage({
      command: 'mirroringState',
      ...state
    });
  }

  protected publishMirroringState(serial?: string): void {
    const activeSerial = serial && this.screenMirrorManager.isMirroring(serial)
      ? serial
      : this.screenMirrorManager.getActiveDeviceSerial();
    const state: MirroringState = {
      isMirroring: this.screenMirrorManager.isMirroring(),
      displayOff: activeSerial
        ? this.screenMirrorManager.wasPhysicalDisplayTurnedOff(activeSerial)
        : false,
      serial: activeSerial
    };
    this.notifyMirroringState(state);
    this._onMirroringStateChanged.fire(state);
  }

  protected async stopMirroring() {
    try {
      const mirroredSerial = this.screenMirrorManager.getActiveDeviceSerial();
      const stopped = await this.screenMirrorManager.stop();
      // Wake up phone screen if it was turned off during mirror
      const serial = mirroredSerial || this.getActiveDeviceSerial();
      if (serial) {
        try {
          const adbPath = await this.deviceManager.getADBExecutable();
          execFile(adbPath, ['-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { windowsHide: true }, () => {});
        } catch {
          // ignore
        }
      }

      this.publishMirroringState(mirroredSerial);
      if (stopped) {
        this.postStatus('⏹️ Screen mirroring stopped. Phone screen restored.', 'info');
        vscode.window.showInformationMessage('Screen mirroring stopped. Phone screen restored.');
      } else {
        this.postStatus('⏹️ Screen mirroring stopped.', 'info');
      }
    } catch (error) {
      this.showErrorMessage(error instanceof Error ? error.message : String(error));
      this.publishMirroringState();
    }
  }

  protected async wakeDeviceScreen(deviceId?: string): Promise<string> {
    const targetSerial = deviceId || this.screenMirrorManager.getActiveDeviceSerial() || this.getActiveDeviceSerial();
    if (!targetSerial) {
      throw new Error('No online phone or active mirror session was found.');
    }
    if (!/^[A-Za-z0-9._:-]+$/.test(targetSerial)) {
      throw new Error('Invalid Android device serial.');
    }

    const adbPath = await this.deviceManager.getADBExecutable();
    const preferredScrcpyRestore = this.screenMirrorManager.wasPhysicalDisplayTurnedOff(targetSerial);
    if (preferredScrcpyRestore) {
      this.postStatus(`🔄 Waking ${targetSerial}…`, 'info');
    }
    const finalState = await this.screenPower.wakeDisplay(adbPath, targetSerial, {
      preferScrcpyRestore: preferredScrcpyRestore
    });

    if (finalState === 'on' || (finalState === 'unknown' && preferredScrcpyRestore)) {
      this.screenMirrorManager.markPhysicalDisplayOn(targetSerial);
      this.publishMirroringState(targetSerial);
      this.postStatus(
        finalState === 'on' ? `✅ Screen woken for ${targetSerial}` : `✅ Wake keys sent to ${targetSerial}`,
        'success'
      );
      return targetSerial;
    }

    this.publishMirroringState(targetSerial);
    throw new Error(
      finalState === 'off'
        ? `The display of ${targetSerial} is still off after the wake attempts. Stop mirroring once and start it again if it stays dark.`
        : `Could not read the display state of ${targetSerial}; check the phone.`
    );
  }

  protected async toggleMirroredDisplay(requestedSerial?: string): Promise<MirroringState> {
    const serial = this.screenMirrorManager.getActiveDeviceSerial();
    if (!serial || !this.screenMirrorManager.isMirroring(serial)) {
      const awakenedSerial = await this.wakeDeviceScreen();
      return { isMirroring: false, displayOff: false, serial: awakenedSerial };
    }
    if (requestedSerial && requestedSerial !== serial) {
      throw new Error('The selected device is not the active mirroring session.');
    }

    const adbPath = await this.deviceManager.getADBExecutable();
    const actualState = await this.screenPower.getDisplayPowerState(adbPath, serial)
      .catch(() => 'unknown' as const);

    // Decide by the real device state; the remembered flag is only a fallback
    // for builds whose dumpsys cannot be parsed.
    let displayOff: boolean;
    if (actualState === 'off' || (actualState === 'unknown' && this.screenMirrorManager.wasPhysicalDisplayTurnedOff(serial))) {
      await this.wakeDeviceScreen(serial);
      displayOff = false;
    } else {
      displayOff = await this.turnDisplayOffForSession(adbPath, serial);
    }

    this.publishMirroringState(serial);
    this.postStatus(
      displayOff ? `✅ Physical display turned off for ${serial}` : `✅ Screen woken for ${serial}`,
      'success'
    );
    return { isMirroring: true, displayOff, serial };
  }

  /** Turns the panel off, verifying and falling back to scrcpy blanking. */
  protected async turnDisplayOffForSession(adbPath: string, serial: string): Promise<boolean> {
    try {
      const state = await this.screenPower.turnPhysicalDisplayOffVerified(adbPath, serial);
      if (state === 'off') {
        this.screenMirrorManager.markPhysicalDisplayOff(serial);
        return true;
      }
      if (state === 'on') {
        // The display service ignored the request; let scrcpy blank the panel.
        await this.screenMirrorManager.restartWithPhysicalDisplayOff(serial);
        this.screenMirrorManager.markPhysicalDisplayOff(serial);
        return true;
      }
      // Unreadable state: trust the successful power-off exit code.
      this.screenMirrorManager.markPhysicalDisplayOff(serial);
      return true;
    } catch {
      // `cmd display` is missing or failed on this build.
      await this.screenMirrorManager.restartWithPhysicalDisplayOff(serial);
      this.screenMirrorManager.markPhysicalDisplayOff(serial);
      return true;
    }
  }

  protected async installApkToDevice(deviceId?: string) {
    const targetSerial = deviceId || (this.connectedDevices.find(d => d.status === 'online')?.id);
    if (!targetSerial) {
      this.showErrorMessage('No online device connected.');
      return;
    }

    const files = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      openLabel: 'Install APK to device',
      filters: { 'Android Package': ['apk'] }
    });

    if (!files || !files[0]) {
      return;
    }

    const apkPath = files[0].fsPath;
    const apkName = path.basename(apkPath);
    this.postStatus(`📦 Installing ${apkName} to device…`, 'info');

    try {
      // DeviceToolsService pushes the APK and runs `pm install --user 0` so
      // clone/DUAL_APP profiles never receive a duplicate copy of the app.
      await this.deviceTools.installApk(targetSerial, apkPath);
      this.postStatus(`✅ ${apkName} installed successfully!`, 'success');
      vscode.window.showInformationMessage(`✅ ${apkName} installed successfully!`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.postStatus(`❌ APK install failed: ${msg}`, 'error');
      vscode.window.showErrorMessage(`APK install failed: ${msg}`);
    }
  }

  protected async sendTextToDevice(deviceId?: string) {
    const targetSerial = deviceId || (this.connectedDevices.find(d => d.status === 'online')?.id);
    if (!targetSerial) {
      this.showErrorMessage('No online device connected.');
      return;
    }

    const clipboardText = await vscode.env.clipboard.readText();
    const input = await vscode.window.showInputBox({
      prompt: 'Enter text to send to active field on phone (or press Enter to send clipboard)',
      value: clipboardText || '',
      placeHolder: 'Text to send to phone'
    });

    if (input === undefined) {
      return;
    }

    const textToSend = input || clipboardText;
    if (!textToSend) {
      this.showErrorMessage('No text provided.');
      return;
    }

    this.postStatus(`⌨️ Sending text to device…`, 'info');
    try {
      const escaped = textToSend
        .replace(/\\/g, '\\\\')
        .replace(/ /g, '%s')
        .replace(/"/g, '\\"')
        .replace(/'/g, "\\'")
        .replace(/([&<>;|()$`*?~!=])/g, '\\$1');

      const adbPath = await this.deviceManager.getADBExecutable();
      await new Promise<void>((resolve, reject) => {
        execFile(
          adbPath,
          ['-s', targetSerial, 'shell', 'input', 'text', escaped],
          { windowsHide: true, timeout: 15000 },
          (error, stdout, stderr) => {
            if (error) {
              reject(new Error(stderr || stdout || error.message));
            } else {
              resolve();
            }
          }
        );
      });
      this.postStatus(`✅ Text sent to phone input!`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.postStatus(`❌ Failed to send text: ${msg}`, 'error');
      vscode.window.showErrorMessage(`Failed to send text: ${msg}`);
    }
  }

  protected toPanelDevice(device: AndroidDevice): Device {
    return {
      id: device.id,
      name: device.name,
      status: device.state === 'device' ? 'online' : device.state,
      type: device.transport === 'emulator' ? 'emulator' : 'device',
      transport: device.transport
    };
  }

  protected async connectWirelessDevice() {
    console.log('📱 FlutterPanelController: connectWirelessDevice called')

    try {
      const devices = (await this.deviceManager.listDevices()).filter(
        device => device.transport === 'usb'
      );
      if (devices.length === 0) {
        vscode.window.showWarningMessage(
          'No USB phones found. Connect a phone, enable USB debugging, and authorize this computer.'
        );
        return;
      }

      const selectedDevice = await vscode.window.showQuickPick(
        devices.map(device => ({
          label: `$(device-mobile) ${device.name}`,
          description: device.state,
          detail: device.id,
          deviceId: device.id
        })),
        {
          ignoreFocusOut: true,
          placeHolder: 'Select the USB phone to connect wirelessly'
        }
      );

      if (selectedDevice) {
        await this.handleConnectUSBDevice(selectedDevice.deviceId);
      }
    } catch (error) {
      this.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }

  protected async showConnectedDevices() {
    console.log('🔍 FlutterPanelController: showConnectedDevices called')
    await this.refreshConnectedDevices();
    vscode.window.showInformationMessage(`Found ${this.connectedDevices.length} connected devices`);
  }
}
