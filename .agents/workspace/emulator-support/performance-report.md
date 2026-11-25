# Performance Report: Emulator Support Across Device Tools (emulator-support)

## Analysis
- **Device info polling**: the sidebar polls `getDeviceInfo` on a timer. On an emulator the
  change **removes** two `adb shell` round-trips (`dumpsys wifi`, `ip ... wlan0`), so polling
  is marginally *faster* and lighter on the AVD.
- **Rendering**: `renderInfo` toggles `style.display` on two elements and re-runs the existing
  tool-filter count pass once per info change (already debounced by `lastInfoJson` diffing).
  Cost is O(tools) ~ 27 nodes — negligible.
- **New code paths**: `isEmulatorSerial` is a single anchored regex; `deviceKindOf` is two
  calls. No allocation hot spots, no N+1, no new listeners or timers.
- **Bundle**: +2 CSS rules, +1 badge node; no new JS dependency.

## Metrics
| Metric | Value |
|--------|-------|
| Added adb round-trips per poll | -2 on emulator |
| New timers/listeners | 0 |
| New dependencies | 0 |
| `npm run compile` wall time | NOT MEASURED (not instrumented) |

## Findings
None.

## Verdict
**PASS — no regression; slight improvement on emulator.**
