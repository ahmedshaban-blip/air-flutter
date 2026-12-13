export type AndroidDeviceState = 'device' | 'offline' | 'unauthorized';
export type AndroidDeviceTransport = 'usb' | 'wireless' | 'emulator';

export interface AndroidDevice {
  id: string;
  name: string;
  state: AndroidDeviceState;
  transport: AndroidDeviceTransport;
}

export interface WirelessConnectionResult {
  ipAddress: string;
  port: string;
  message: string;
}

export interface NetworkDevice {
  id: string;
  name: string;
  endpoint: string;
  /** Stable identity: mDNS service name, else adb serial, else ip:port. */
  identity?: string;
  ip?: string;
  port?: string;
  mac?: string;
  vendor?: string;
  /** Whether the legacy fixed port answered. Not the same as adb reachable. */
  portOpen?: boolean;
  adbState?: 'device' | 'unauthorized' | 'offline' | 'unknown';
  lastConnected?: boolean;
  /** Listed from the remembered list rather than seen on the network just now. */
  remembered?: boolean;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export interface StateStorage {
  get<T>(key: string, defaultValue?: T): T | undefined;
}

