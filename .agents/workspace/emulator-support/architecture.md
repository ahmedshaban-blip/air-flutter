# Architecture Specification: Emulator Support Across Device Tools (emulator-support)

> Adapted to this repository's actual stack (TypeScript VS Code extension). The stock
> Flutter fleet layers are re-mapped: `data` -> domain services, `domain-state` -> controllers/handlers,
> `ui-builder`/`ui-binding` -> webview views under `src/controllers/**/views/` + `media/**`.

## 1. System Overview & Pattern Alignment
- **Path**: Path B (extend existing tools).
- **Pattern**: Keep the extension's existing separation — domain services (pure `adb` orchestration)
  -> controllers/handlers (VS Code glue) -> webview (`media/*.js`) — with a single shared
  device-kind utility as the one source of truth.
- **Approved Packages**: None new. Existing only (`vscode`, `child_process`, `jsdom` for tests).
- **Non-goals**: wireless-ADB connect/disconnect/heal and LAN discovery stay phone-only.

## 2. Layer Design & File Contracts

### 2.1 Domain layer (`src/domain/`)
- **NEW** `src/domain/device-kind/index.ts`
  ```ts
  export type DeviceKind = 'emulator' | 'wireless' | 'usb'
  export function isEmulatorSerial(serial: string): boolean   // /^emulator-\d+/i
  export function isWirelessSerial(serial: string): boolean   // /:\d+$/
  export function deviceKindOf(serial: string): DeviceKind
  ```
- `src/domain/device-tools/index.ts`
  - `DeviceInfoSnapshot` gains `isEmulator: boolean`.
  - `getDeviceInfo(serial)`: compute `isEmulator`; on emulator **skip** the Wi-Fi SSID
    (`dumpsys wifi`) and IP (`wlan0`) reads (leave `''`); battery temperature stays `null`.
  - `healWifi(serial, onProgress)`: if `isEmulatorSerial(serial)` -> reboot, wait-for-online,
    return serial with `onProgress('Emulator restarted.')`; never run `tcpip`/`connect`.
- `src/domain/network-manager/index.ts` — `isEmulator`/`isWirelessDevice` delegate to the shared util
  (public static API unchanged).
- `src/domain/mock-gps/index.ts` — replace `serial.startsWith('emulator-')` with `isEmulatorSerial`.

### 2.2 Controller / handler layer (`src/controllers/`)
- `src/controllers/sidebar-controller/index.ts`
  - `runFixWifi()`: guard — if the active serial is an emulator, post a clear "not applicable on
    emulator" result (defense in depth even though the button is hidden).
  - `pollDeviceInfo()` already forwards the whole snapshot; `isEmulator` travels automatically.

### 2.3 Webview layer (`src/controllers/**/views/`, `media/`)
- `src/controllers/sidebar-controller/sidebarHtml.ts`: add `<span id="devKindBadge" hidden>Emulator</span>`
  in the device card head area.
- `media/sidebar.js` `renderInfo(info)`:
  - if `info.isEmulator`: show `devKindBadge`, hide the Address row (`devIp` container),
    hide `battTemp`, and render the Network row as network type only (drop the SSID).
  - hide the `toolWifi` button (`style.display='none'`) and update the tools count hint.
- `media/air-flutter.js` `updateConnectedDevicesList`: add an "Emulator" badge when
  `device.transport === 'emulator'` (disconnect is already disabled for non-wireless).

### 2.4 Tests (`test/`)
- **NEW** `test/test-emulator-support.js` (node, requires `../out/...`):
  - `device-kind` unit tests (emulator-5554, emulator-5556, 192.168.1.5:5555, R58M12345, usb).
  - `DeviceParser` transport for `emulator-5554` -> `'emulator'`.
  - `NetworkManager.isEmulator` / `isWirelessDevice` boundaries.
  - `DeviceToolsService.getDeviceInfo('emulator-5554')` -> `isEmulator === true` and no
    `dumpsys wifi`/`wlan0` calls (fake exec).
  - JSDOM: `sidebar.js renderInfo({ serial:'emulator-5554', isEmulator:true, ... })` hides
    Address row + battery temp and shows the badge.
  - JSDOM: `air-flutter.js` device card shows the Emulator badge for `transport:'emulator'`.
- `package.json`: add `"test:emulator": "tsc -p ./ && node test/test-emulator-support.js"`.

## 3. Ordered Task DAG
| id | agent | title | files | depends_on | AC refs |
|----|-------|-------|-------|-----------|---------|
| TASK-01 | domain | Shared device-kind utility | `src/domain/device-kind/index.ts` | - | AC-23 |
| TASK-02 | domain | Emulator-aware device tools + heal guard | `src/domain/device-tools/index.ts` | TASK-01 | AC-20, EC-05, EC-06, EC-08 |
| TASK-03 | domain | Delegate network/gps emulator checks to util | `src/domain/network-manager/index.ts`, `src/domain/mock-gps/index.ts` | TASK-01 | AC-11, AC-12 |
| TASK-04 | controller | Sidebar: badge, hidden fields, Fix-Wi-Fi gate | `src/controllers/sidebar-controller/index.ts`, `src/controllers/sidebar-controller/sidebarHtml.ts`, `media/sidebar.js` | TASK-02 | AC-20, AC-21, EC-08 |
| TASK-05 | webview | Panel device cards: Emulator badge | `media/air-flutter.js` | - | AC-21 |
| TASK-06 | tests | Emulator support test suite + script | `test/test-emulator-support.js`, `package.json` | TASK-01..05 | all |

## 4. Verified-no-change items (emulator already supported)
Screen mirroring, screenshot, screen recording, logcat, bug report packager, install APK,
send text, app-state wiper, storage inspector, permissions, proxy/private-DNS/offline/error,
localhost bridge, deep link/intent, debug overlays, Firebase debug, device sandbox
(font/dark/battery/locale/density/rotation), Kill ADB Server, `flutter run/build`
(`flutter run` already lists and targets AVDs; no `-d` injection needed).

## 5. Risks & Mitigations
- **Risk**: Hiding sidebar rows via `hidden` overridden by CSS flex. **Mitigation**: set `style.display='none'`.
- **Risk**: Tool-filter count drifts when a tool is hidden. **Mitigation**: re-run the existing
  filter/count routine after toggling visibility.
- **Risk**: Refactoring NetworkManager/MockGps detection changes behavior. **Mitigation**:
  delegate to a util with identical regexes; existing tests (`test-mock-gps.js`,
  `test-network-state-and-permissions.js`, `test-offline-mode-toggle.js`) must stay green.

## 6. Verification Plan
- `npm run compile` -> 0 errors.
- `node test/test-emulator-support.js` -> pass.
- Regression: `test-mock-gps.js`, `test-network-state-and-permissions.js`,
  `test-offline-mode-toggle.js`, `test-app-state-wiper.js`, `test-storage-inspector.js`,
  `test-localhost-bridge.js`, `test-screen-power.js`, `test-new-tools-dom.js`, `test-mirroring-ui.js`.
- `npm run test:mcp` (uses `tsc -p ./`) to confirm the extension still builds/loads.
