# Requirements Specification: Emulator Support Across Device Tools (emulator-support)

## 1. Executive Summary
Air Flutter's device tools currently target a physical phone over USB or wireless ADB.
This feature extends the same tools to a **running Android emulator on the host machine**,
so a developer can do the full loop (mirror, capture, inspect, mutate, debug) without a
physical phone. Tools whose semantics only exist for a physical, network-attached phone
(wireless-ADB connect/disconnect/heal, LAN discovery) stay phone-only and must never be
presented as applicable to an emulator.

## 2. Baseline (verified in code, not assumed)
- Emulators are already enumerated: `DeviceParser` maps `emulator-*` -> `transport: 'emulator'`.
- Emulators are already selectable: panel `getActiveDeviceSerial()` and sidebar
  `DeviceToolsService.listConnectedSerial()` prefer `transport !== 'usb'` (includes emulators).
- Already emulator-aware: `NetworkManager` (offline=hardware path; throttle via `adb emu network`),
  `MockGpsService` (`adb emu geo fix`), screen mirroring (targets `connectedDevices`),
  `LocalhostBridge` (`adb reverse`), `ScreenRecorder` (generic adb).
- Phone-only read paths that break on emulator: `DeviceToolsService.getDeviceInfo`
  (Wi-Fi SSID via `dumpsys wifi`, IP via `wlan0`, battery temperature), and the sidebar
  "Fix Wi-Fi" tool which reboots + restores wireless ADB.

## 3. User Stories
- **US-01**: As a Flutter developer, I want every device tool to work on a running emulator so that I can test without a physical phone.
- **US-02**: As a developer, I want the UI to clearly mark emulators and hide/relabel phone-only actions so that I am never misled or blocked.
- **US-03**: As a developer with a phone and an emulator connected at once, I want every command to target exactly the device I chose so that no cross-device action happens.

## 4. Acceptance Criteria
### Capture & diagnostics
- **[AC-01]** Given an emulator is the active device, when I take a screenshot, then `screencap` output is written as a PNG to the workspace.
- **[AC-02]** Given an emulator, when I start/stop screen recording, then a valid MP4 is pulled and the remote file removed.
- **[AC-03]** Given an emulator, when I start Logcat, then lines stream for the emulator serial and stop cleanly.
- **[AC-04]** Given an emulator, when I package a bug report, then it contains screenshot + filtered logcat + `getprop`/`dumpsys`/`wm size` output.

### App control & data
- **[AC-05]** Given an emulator, when I install an APK, then `adb install -r -d` succeeds against the emulator serial.
- **[AC-06]** Given an emulator, when I send text/clipboard, then `input text` injects into the active field.
- **[AC-07]** Given an emulator, when I Reset App State (cache/db/factory/all-data), then it uses `run-as` on debuggable builds and `pm clear` fallback otherwise.
- **[AC-08]** Given an emulator, when I open Storage Inspector, then SharedPreferences and SQLite are read/written via `run-as`.
- **[AC-09]** Given an emulator, when I grant/revoke a permission, then `pm grant`/`pm revoke` and `dumpsys package` return success.

### Network
- **[AC-10]** Given an emulator, when I set/clear Proxy, set/clear Private DNS, toggle Offline, or simulate an Error state, then `settings put global` applies and reads back.
- **[AC-11]** Given an emulator, when I apply a throttling preset, then `adb emu network speed/delay` runs and the result reports `appliedVia: 'emulator'`, with mock-proxy fallback if `adb emu` fails.
- **[AC-12]** Given an emulator, when I set mock GPS, then `adb emu geo fix` updates the location and reset returns to (0,0).
- **[AC-13]** Given an emulator, when I use Localhost Bridge, then `adb reverse` apply/list/remove succeed.

### Automation & sandbox
- **[AC-14]** Given an emulator, when I fire a Deep Link / push intent, then `am start` / `am broadcast` succeed.
- **[AC-15]** Given an emulator running a debug build, when I toggle a debug overlay, then the Flutter hotkey is delivered and state reflected.
- **[AC-16]** Given an emulator, when I Enable/Disable Firebase debug, then `setprop debug.firebase.analytics.app <pkg>/.none.` applies.
- **[AC-17]** Given an emulator, when I change Font scale / Dark mode / Battery sim / Locale / Density / Rotation, then the corresponding `settings`/`setprop`/`dumpsys battery` command applies and reads back.
- **[AC-18]** Given an emulator, when I Kill ADB Server, then it succeeds.

### Run/build & UI
- **[AC-19]** Given an emulator, when I Run/Build the Flutter app, then the emulator serial is a valid, selectable target (`flutter run -d <serial>`).
- **[AC-20]** Given an emulator, the Device Health Card shows model/Android/API/battery level/screen, and **hides** the Wi-Fi SSID, IP address, and battery-temperature fields.
- **[AC-21]** Given an emulator, the panel and sidebar device cards show an **Emulator** badge; the wireless-only "Fix Wi-Fi" action is hidden or relabeled (no wireless-ADB semantics on emulator).
- **[AC-22]** Given both a phone and an emulator online, every command targets exactly the selected serial; no command ever resolves to the other device.

### Non-functional
- **[AC-23]** All commands continue to pass `-s <serial>`; USB and wireless phone behavior is unchanged (no regression).

## 5. Edge Cases & Failure Modes
- **[EC-01]** No emulator running -> tools report "No online device connection" (no crash).
- **[EC-02]** Phone + emulator both online -> wrong-device action must be impossible.
- **[EC-03]** `run-as` denied (release build on emulator) -> graceful warning + `pm clear` fallback (existing behavior preserved).
- **[EC-04]** `adb emu` console command unavailable/fails -> fall back to mock proxy for throttling.
- **[EC-05]** Wi-Fi SSID / IP unreadable on emulator -> their UI rows are hidden (no crash).
- **[EC-06]** Battery temperature absent on emulator -> its UI field is hidden.
- **[EC-07]** Serial validation accepts `emulator-5554` (regex already `^[A-Za-z0-9._:-]+$`).
- **[EC-08]** Wireless-only tools invoked with an emulator serial -> rejected with a clear message (never attempt `tcpip`/`connect`).

## 6. Non-Functional & Environmental Requirements
- Single shared emulator-detection utility (no duplicated `startsWith('emulator-')` / regex across modules).
- No new runtime dependencies.
- `npm run compile` must exit 0 with zero TypeScript errors.
- Relevant test harnesses stay green (`node test/test-*.js`), plus new coverage for emulator detection and emulator device-info.

## 7. Decision Log
- **DEC-01**: Path B (extend existing tools) — approved by human.
- **DEC-02**: Execution without simulating the Flutter agent fleet; implement directly in TypeScript — approved by human.
- **DEC-03**: Wireless-only tools (Connect Wireless Device / Disconnect / Fix Wi-Fi / LAN discovery) are **out of scope** and remain phone-only.
- **DEC-04**: On an emulator, the Device Health Card **hides** the Wi-Fi SSID, IP address, and battery-temperature fields entirely (no virtual placeholder rows). (Revised at Gate 1 by human.)
- **DEC-05**: Active device = current behavior (first online non-USB, i.e., wireless or emulator); explicit device pickers remain the way to choose when several are online.

## 8. Assumptions & Open Questions
- **Assumptions**: The emulator is a Google/AVD image with ADB on the standard host ports; `adb emu` console is enabled by default (it is).
- **Open Questions**: None remaining (see Decision Log; any change will be raised at Gate 1).
