# Architecture Specification: One-Click Network Defaults Restore (network-reset-defaults)

> Adapted to this repository's stack (TypeScript VS Code extension). Flutter fleet layers re-mapped:
> `data` -> domain services, `domain-state` -> controllers/handlers, `ui-builder`/`ui-binding` -> views + `media/**`.

## 1. System Overview & Pattern Alignment
- **Path**: Path B (extend the existing Network & Screen State Lab + sidebar).
- **Pattern**: one domain implementation -> two thin controller call sites -> two webview surfaces sharing
  one counting helper and one reset helper.
- **Approved Packages**: None new. Existing only (`vscode`, `child_process`, `jsdom` for tests).
- **Non-goals**: no changes to the individual offline / throttle / error / proxy / DNS controls.

## 2. Layer Design & File Contracts

### 2.1 Domain (`src/domain/network-manager/index.ts`)
```ts
export interface NetworkSimulationSummary {
  count: number
  items: string[]   // human labels of active modes
}

/** Single source of truth for "what counts as an active network modification". */
public static summarizeSimulation(state: NetworkConfigState): NetworkSimulationSummary
// counts: isOffline, activeThrottle, activeErrorSimulation, proxy set, private DNS (mode hostname + specifier)

/** Single source of truth for restoring device network defaults. */
public static async restoreDefaults(
  adbPath: string,
  serial: string
): Promise<{ failedSteps: string[] }>
// steps: clearHttpProxy, setOfflineMode(false), setNetworkThrottle('normal'),
//        simulateErrorState('none'), clearPrivateDns
// each step is attempted; a failure is recorded by name and does NOT abort the rest (EC-02)
```
`setNetworkThrottle('normal')` already resets `adb emu network speed full` + `delay none` on an emulator
and stops the mock proxy — so the emulator path is covered (AC-09 / EC-03).

### 2.2 Controller / handler (`src/controllers/`)
- `flutter-panel-controller/handlers/panelNetworkHandler.ts`
  - `handleGetNetworkState()`: add `simulationSummary: NetworkManager.summarizeSimulation(state)` to the
    posted `networkState` payload (both the success path and the fallback path).
  - `handleResetNetworkSimulation()`: delegate to `NetworkManager.restoreDefaults`; report `failedSteps`
    (success when empty, warning naming the failed steps otherwise).
- `sidebar-controller/index.ts`
  - replace the boolean-only offline watcher with `refreshNetworkSimState(serial)`: reads
    `NetworkManager.getNetworkState`, posts `{ command: 'networkSimState', data: { isOffline, summary } }`
    (JSON-diffed), and keeps the existing `offlineState` post intact.
  - new message case `'resetNetworkDefaults'` -> `runResetNetworkDefaults()`:
    resolve serial -> `NetworkManager.restoreDefaults` -> re-read state -> `toolBusy`/`toolResult`.

### 2.3 Webview / views
- `flutter-panel-controller/views/modals/proxyModalHtml.ts`
  - remove the small `resetNetworkSimulationBtn` and add a state-aware strip under `state-lab-status-grid`:
    `#networkRestoreBar` > `#networkRestoreDot` + `#networkRestoreText` + `#networkRestoreBtn`.
- `media/modules/proxyModule.js`
  - `renderNetworkState(data)`: read `data.simulationSummary`; enable/disable `#networkRestoreBtn`,
    set the dot color, and set the text ("Network at defaults" / "N test modes active" / "No device").
  - wire `#networkRestoreBtn` -> `sendMessage('resetNetworkSimulation', {})`; spinner while in flight.
  - remove the old `resetNetworkSimulationBtn` wiring.
- `media/css/modals.css`: `.state-lab-restore` strip + `.state-lab-restore-dot` (idle ok / active err).
- `sidebar-controller/sidebarHtml.ts`: add `#toolRestoreNetwork[data-tool="restoreNetwork"]` to the
  "Network & automation" group.
- `media/sidebar.js`: handle the `networkSimState` message -> toggle the tool's disabled/accent state and
  its count note; wire click -> `postMessage({ command: 'resetNetworkDefaults' })`.
- `media/css/sidebar/tools.css`: `.sf-tool-restore` states (+ regenerate `media/sidebar.css`).

### 2.4 Tests (`test/`)
- **NEW** `test/test-network-reset-defaults.js`:
  - `summarizeSimulation` counts each mode and combinations (incl. private DNS + proxy).
  - `restoreDefaults` issues the exact expected `adb -s <serial> shell settings ...` sequence for a phone,
    and `adb emu network speed full` + `delay none` for `emulator-5554`, using a stubbed `execFile`.
  - `restoreDefaults` reports `failedSteps` when one step throws but still runs the rest (EC-02).
  - JSDOM: `proxyModule.renderNetworkState` enables the strip and shows the count when a summary is
    present, and disables it at rest.
  - JSDOM/sidebar: the `networkSimState` message toggles `#toolRestoreNetwork` between idle and active.
- `package.json`: add `"test:network-reset": "tsc -p ./ && node test/test-network-reset-defaults.js"`.

## 3. Ordered Task DAG
| id | agent | title | files | depends_on | AC refs |
|----|-------|-------|-------|-----------|---------|
| TASK-01 | domain | `summarizeSimulation` + `restoreDefaults` | `src/domain/network-manager/index.ts` | - | AC-03, AC-04, AC-08, AC-09, EC-02, EC-03 |
| TASK-02 | controller | Panel handler: summary + reset via domain | `.../handlers/panelNetworkHandler.ts` | TASK-01 | AC-02, AC-05, AC-11 |
| TASK-03 | webview | Modal strip + CSS | `.../modals/proxyModalHtml.ts`, `media/modules/proxyModule.js`, `media/css/modals.css` | TASK-01, TASK-02 | AC-01, AC-02, AC-05, EC-04, EC-05 |
| TASK-04 | controller | Sidebar sim-state push + reset handler | `src/controllers/sidebar-controller/index.ts` | TASK-01 | AC-07, AC-10, EC-01 |
| TASK-05 | webview | Sidebar tool + CSS | `.../sidebarHtml.ts`, `media/sidebar.js`, `media/css/sidebar/tools.css`, `media/sidebar.css` | TASK-04 | AC-06, AC-07 |
| TASK-06 | tests | Reset/restore test suite + script | `test/test-network-reset-defaults.js`, `package.json` | TASK-01..05 | all |

## 4. Compatibility constraints (must not break)
- `test-offline-mode-toggle.js` relies on `toolToggleOffline` + the `offlineState` message — keep both.
- `test-network-state-and-permissions.js` builds its own DOM including `resetNetworkSimulationBtn`;
  `initProxyModal` must not throw when that element is absent (guard every lookup).
- All individual controls keep their current ids and message names.

## 5. Risks & Mitigations
- **Risk**: two reset paths (modal + sidebar) drift. **Mitigation**: both call `restoreDefaults`; the
  modal message handler still funnels through `handleResetNetworkSimulation`.
- **Risk**: the sidebar only knew `isOffline`. **Mitigation**: add a non-breaking `networkSimState` message
  alongside `offlineState`.
- **Risk**: tool count/labels drift when the restore tool changes state. **Mitigation**: reuse the existing
  tool-count refresh path; do not add/remove tools dynamically, only restyle.

## 6. Verification Plan
- `npm run compile` -> 0 errors; `npm run build:sidebar-css` -> regenerated.
- `node test/test-network-reset-defaults.js` -> pass.
- Regression: `test-offline-mode-toggle.js`, `test-network-state-and-permissions.js`,
  `test-sidebar-tool-filter.js`, `test-new-tools-dom.js`, `test-emulator-support.js`.
- `npm run test:mcp` to confirm the extension still builds and loads.
