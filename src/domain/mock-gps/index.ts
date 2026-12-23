import { execFile } from 'child_process';
import { isEmulatorSerial, isWirelessSerial } from '../device-kind';
import { selectTargetDevice } from '../device-tools';
import { ProcessResult, adbFailure } from '../device-environment/adb-output';

export type { ProcessResult } from '../device-environment/adb-output';

export interface GpsLocation {
  latitude: number;
  longitude: number;
  altitude?: number;
  name?: string;
}

export interface GpsPreset extends GpsLocation {
  id: string;
  name: string;
  city: string;
  country: string;
}

export const GPS_PRESETS: readonly GpsPreset[] = [
  { id: 'cairo', name: 'Cairo, Egypt', city: 'Cairo', country: 'Egypt', latitude: 30.0444, longitude: 31.2357 },
  { id: 'riyadh', name: 'Riyadh, Saudi Arabia', city: 'Riyadh', country: 'Saudi Arabia', latitude: 24.7136, longitude: 46.6753 },
  { id: 'dubai', name: 'Dubai, UAE', city: 'Dubai', country: 'UAE', latitude: 25.2048, longitude: 55.2708 },
  { id: 'london', name: 'London, UK', city: 'London', country: 'UK', latitude: 51.5074, longitude: -0.1278 },
  { id: 'new_york', name: 'New York, USA', city: 'New York', country: 'USA', latitude: 40.7128, longitude: -74.0060 },
  { id: 'san_francisco', name: 'San Francisco, USA', city: 'San Francisco', country: 'USA', latitude: 37.7749, longitude: -122.4194 },
  { id: 'tokyo', name: 'Tokyo, Japan', city: 'Tokyo', country: 'Japan', latitude: 35.6762, longitude: 139.6503 },
  { id: 'berlin', name: 'Berlin, Germany', city: 'Berlin', country: 'Germany', latitude: 52.5200, longitude: 13.4050 }
];

export interface GpsDispatchResult {
  ok: boolean;
  latitude: number;
  longitude: number;
  altitude?: number;
  mode: 'emulator' | 'broadcast' | 'both';
  message: string;
}

/** A mock GPS command the device refused. */
export class MockGpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MockGpsError';
  }
}

const TEST_PROVIDERS = ['gps', 'fused', 'network'] as const;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class MockGpsService {
  private readonly heartbeats = new Map<string, NodeJS.Timeout>();
  private readonly activeSerials = new Set<string>();

  constructor(
    private readonly getADBExecutable: () => Promise<string>,
    private readonly runProcess: (
      executable: string,
      args: string[],
      timeout?: number
    ) => Promise<ProcessResult> = MockGpsService.executeProcess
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

  public static validateCoordinates(lat: number, lon: number): void {
    if (typeof lat !== 'number' || isNaN(lat) || lat < -90 || lat > 90) {
      throw new MockGpsError(`Latitude must be between -90 and 90. Got ${lat}`);
    }
    if (typeof lon !== 'number' || isNaN(lon) || lon < -180 || lon > 180) {
      throw new MockGpsError(`Longitude must be between -180 and 180. Got ${lon}`);
    }
  }

  /** Runs a device command and throws with the device's own words when it exits non-zero. */
  private async run(adb: string, args: string[], what: string, timeout = 5000): Promise<string> {
    const result = await this.runProcess(adb, args, timeout);
    const failure = adbFailure(result);
    if (failure) {
      throw new MockGpsError(`${what} failed: ${failure}`);
    }
    return (result.stdout || '').trim();
  }

  public stopHeartbeat(serial: string): void {
    const existing = this.heartbeats.get(serial);
    if (existing) {
      clearInterval(existing);
      this.heartbeats.delete(serial);
    }
  }

  /**
   * Stops the heartbeat pulse and hands the device's real GPS back: every test
   * provider this service registered is removed. The panel calls this when it
   * closes, otherwise mock coordinates outlive the panel.
   */
  public async dispose(): Promise<void> {
    const serials = Array.from(this.activeSerials);
    for (const [, timer] of this.heartbeats) {
      clearInterval(timer);
    }
    this.heartbeats.clear();
    for (const serial of serials) {
      try {
        await this.resetLocation(serial);
      } catch {
        // A device that went away needs no cleanup; never let dispose reject.
      }
    }
    this.activeSerials.clear();
  }

  /** Every serial `adb devices` lists as online, in adb's own order. */
  public async listAttachedSerials(): Promise<string[]> {
    try {
      const adb = await this.getADBExecutable();
      const res = await this.runProcess(adb, ['devices'], 5000);
      if (adbFailure(res)) {
        return [];
      }
      return (res.stdout || '')
        .split(/\r?\n/)
        .map(line => line.trim().split(/\s+/))
        .filter(parts => parts.length >= 2 && parts[1] === 'device')
        .map(parts => parts[0]);
    } catch {
      return [];
    }
  }

  /**
   * One phone, one target: the same selector DeviceToolsService uses, fed from
   * `adb devices` instead of the device manager. Two attached phones with no
   * preference resolve to nothing rather than to adb's first line.
   */
  public async getConnectedDeviceSerial(): Promise<string | undefined> {
    const attached = await this.listAttachedSerials();
    return selectTargetDevice(
      attached.map(serial => ({
        id: serial,
        state: 'device',
        transport: isWirelessSerial(serial) ? 'wireless' : 'usb'
      }))
    );
  }

  public async setLocation(
    serial: string,
    lat: number,
    lon: number,
    altitude = 0
  ): Promise<GpsDispatchResult> {
    MockGpsService.validateCoordinates(lat, lon);
    const adb = await this.getADBExecutable();
    const isEmulator = isEmulatorSerial(serial);

    // Stop any existing heartbeat for this device before updating
    this.stopHeartbeat(serial);

    if (isEmulator) {
      // adb emu geo fix <lon> <lat> [alt]
      await this.run(
        adb,
        ['-s', serial, 'emu', 'geo', 'fix', lon.toFixed(6), lat.toFixed(6), altitude.toFixed(1)],
        'Emulator geo fix',
        10000
      );
      this.activeSerials.add(serial);
      return {
        ok: true,
        latitude: lat,
        longitude: lon,
        altitude,
        mode: 'emulator',
        message: `Emulator location updated to (${lat}, ${lon})`
      };
    }

    // 1. Grant shell permission to inject mock locations
    await this.run(
      adb,
      ['-s', serial, 'shell', 'appops', 'set', 'com.android.shell', 'android:mock_location', 'allow'],
      'Granting the mock location permission'
    );
    // 2. Ensure master location is enabled
    await this.run(
      adb,
      ['-s', serial, 'shell', 'cmd', 'location', 'set-location-enabled', 'true'],
      'Enabling device location'
    );

    // 3. Register test providers and inject coordinates for gps, fused, and network
    const timestamp = Date.now();
    for (const provider of TEST_PROVIDERS) {
      await this.addTestProvider(adb, serial, provider);
      await this.run(
        adb,
        ['-s', serial, 'shell', 'cmd', 'location', 'providers', 'set-test-provider-enabled', provider, 'true'],
        `Enabling the ${provider} test provider`
      );
      await this.run(
        adb,
        [
          '-s', serial, 'shell', 'cmd', 'location', 'providers', 'set-test-provider-location', provider,
          '--location', `${lat.toFixed(6)},${lon.toFixed(6)}`,
          '--accuracy', '1.0',
          '--time', String(timestamp)
        ],
        `Injecting the ${provider} location`
      );
    }

    // 4. Complementary broadcast intent for mock location apps
    await this.run(
      adb,
      [
        '-s', serial, 'shell', 'am', 'broadcast',
        '-a', 'com.airflutter.MOCK_LOCATION',
        '--ef', 'lat', lat.toFixed(6),
        '--ef', 'lon', lon.toFixed(6),
        '--ef', 'alt', altitude.toFixed(1)
      ],
      'Broadcasting the mock location'
    );

    // 5. Continuous heartbeat pulse (every 2s) so streaming listeners (Google
    // Maps, Flutter Geolocator) receive fresh timestamps and keep the lock.
    const timer = setInterval(async () => {
      try {
        const exe = await this.getADBExecutable();
        const now = Date.now();
        for (const provider of TEST_PROVIDERS) {
          await this.runProcess(exe, [
            '-s', serial, 'shell', 'cmd', 'location', 'providers', 'set-test-provider-location', provider,
            '--location', `${lat.toFixed(6)},${lon.toFixed(6)}`,
            '--accuracy', '1.0',
            '--time', String(now)
          ], 3000);
        }
      } catch {
        // heartbeat pulse non-blocking
      }
    }, 2000);
    this.heartbeats.set(serial, timer);
    this.activeSerials.add(serial);

    return {
      ok: true,
      latitude: lat,
      longitude: lon,
      altitude,
      mode: 'broadcast',
      message: `Device mock GPS injected: (${lat}, ${lon})`
    };
  }

  /**
   * Registers a test provider. A provider left over from an earlier injection is
   * removed first, so a second injection works; a refused add is a real failure.
   */
  private async addTestProvider(adb: string, serial: string, provider: string): Promise<void> {
    const removal = await this.runProcess(
      adb,
      ['-s', serial, 'shell', 'cmd', 'location', 'providers', 'remove-test-provider', provider],
      5000
    );
    const removalFailure = adbFailure(removal);
    if (removalFailure && !/not found|no such|does not exist|unknown provider/i.test(removalFailure)) {
      throw new MockGpsError(`Replacing the ${provider} test provider failed: ${removalFailure}`);
    }
    await this.run(
      adb,
      ['-s', serial, 'shell', 'cmd', 'location', 'providers', 'add-test-provider', provider],
      `Registering the ${provider} test provider`
    );
  }

  public async resetLocation(serial: string): Promise<GpsDispatchResult> {
    const hadHeartbeat = this.heartbeats.has(serial);
    this.stopHeartbeat(serial);
    const adb = await this.getADBExecutable();
    const isEmulator = isEmulatorSerial(serial);

    if (isEmulator) {
      await this.run(
        adb,
        ['-s', serial, 'emu', 'geo', 'fix', '0', '0', '0'],
        'Emulator geo fix reset',
        10000
      );
      this.activeSerials.delete(serial);
      return {
        ok: true,
        latitude: 0,
        longitude: 0,
        altitude: 0,
        mode: 'emulator',
        message: 'Emulator mock GPS reset to default coordinates (0, 0).'
      };
    }

    let removed = 0;
    let firstFailure: string | null = null;
    for (const provider of TEST_PROVIDERS) {
      const result = await this.runProcess(
        adb,
        ['-s', serial, 'shell', 'cmd', 'location', 'providers', 'remove-test-provider', provider],
        5000
      );
      const failure = adbFailure(result);
      if (!failure) {
        removed += 1;
        continue;
      }
      if (/not found|no such|does not exist|unknown provider/i.test(failure)) {
        continue;
      }
      firstFailure = firstFailure ?? failure;
    }

    if (firstFailure) {
      throw new MockGpsError(`Removing the test providers failed: ${firstFailure}`);
    }

    this.activeSerials.delete(serial);

    if (removed === 0 && !hadHeartbeat) {
      return {
        ok: false,
        latitude: 0,
        longitude: 0,
        altitude: 0,
        mode: 'broadcast',
        message: 'No mock GPS was active on this device, so there was nothing to reset.'
      };
    }

    await this.run(
      adb,
      ['-s', serial, 'shell', 'am', 'broadcast', '-a', 'com.airflutter.MOCK_LOCATION_RESET'],
      'Broadcasting the mock GPS reset'
    );
    await this.run(
      adb,
      ['-s', serial, 'shell', 'cmd', 'location', 'set-location-enabled', 'true'],
      'Re-enabling device location'
    );

    return {
      ok: true,
      latitude: 0,
      longitude: 0,
      altitude: 0,
      mode: 'broadcast',
      message: `Mock GPS reset: removed ${removed} test provider${removed === 1 ? '' : 's'} and restored real location.`
    };
  }

  public static calculateWaypoints(
    startLat: number,
    startLon: number,
    endLat: number,
    endLon: number,
    steps: number
  ): GpsLocation[] {
    MockGpsService.validateCoordinates(startLat, startLon);
    MockGpsService.validateCoordinates(endLat, endLon);
    const clampedSteps = Math.max(2, Math.min(steps, 100));
    const waypoints: GpsLocation[] = [];

    for (let i = 0; i <= clampedSteps; i++) {
      const fraction = i / clampedSteps;
      const lat = startLat + (endLat - startLat) * fraction;
      const lon = startLon + (endLon - startLon) * fraction;
      waypoints.push({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6))
      });
    }

    return waypoints;
  }
}
