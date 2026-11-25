# Requirements Specification: One-Click Network Defaults Restore (network-reset-defaults)

## 1. Executive Summary
Every network-controlling mode in the extension (Offline, Slow/throttle, Error simulation,
HTTP proxy, Private DNS) currently has its own individual "off" path, and a full reset exists
but only as a small quiet button buried in one card head inside the Network & Screen State Lab.
This feature makes a **single authoritative "Restore defaults" control** that is always easy to
reach, is **state-aware** (tells you the network is modified and how many modes are active), and
works on **both a physical phone and an emulator**. It is available in the modal **and** the sidebar.

## 2. Baseline (verified in code, not assumed)
- `PanelNetworkHandler.handleResetNetworkSimulation()` already resets proxy + offline + throttle
  (incl. `adb emu network`) + error simulation.
- `media/.../proxyModalHtml.ts` already has `resetNetworkSimulationBtn` ("Reset to Normal"), quiet, in
  the "Screen State Testing" card head — easy to miss.
- Sidebar has `toolToggleOffline`, `toolSlowNetwork`, `toolProxy` but **no restore control**.
- The modal already knows all active modes; the sidebar only receives one boolean (`offlineState`).

## 3. User Stories
- **US-01**: As a developer testing network states, I want one obvious control that restores the device's network to defaults, so I can recover without hunting through screens.
- **US-02**: As a developer, I want that control to tell me when the network is modified and how many modes are active, so I know whether a reset is needed.
- **US-03**: As a developer, I want the same restore from the modal and the sidebar, on a phone and an emulator.

## 4. Acceptance Criteria
- **[AC-01]** The Network & Screen State Lab exposes a single **Restore defaults** control in its live state overview area.
- **[AC-02]** The control is state-aware: at rest it is disabled and reads "Network at defaults"; with ≥1 active mode it is enabled and shows the active count.
- **[AC-03]** Active modes counted: Offline active, Throttle ≠ normal, Error simulation active, HTTP proxy set, Private DNS set.
- **[AC-04]** Activating it performs the full reset: HTTP proxy cleared, Offline off, Throttle normal (incl. `adb emu network speed full` / `delay none`), Error simulation cleared, Private DNS off, Wi-Fi + mobile data restored, airplane mode off.
- **[AC-05]** After a reset the displayed state refreshes and the control returns to its resting (disabled) presentation.
- **[AC-06]** The sidebar "Network & automation" group contains a **Restore network** tool.
- **[AC-07]** The sidebar tool is state-aware: disabled + "at defaults" at rest; enabled + "N active" when modified.
- **[AC-08]** Both surfaces call one shared implementation (`NetworkManager.restoreDefaults(adbPath, serial)`); no duplicated reset logic.
- **[AC-09]** Works on a physical phone and on an emulator.
- **[AC-10]** The reset always targets the active device serial (`adb -s <serial>`); switching phone ↔ emulator updates the control state.
- **[AC-11]** Success and failure are reported clearly; a partial failure names which step failed while still attempting the rest.
- **[AC-12]** Existing individual controls (offline / throttle / error / proxy / DNS) keep working unchanged.

## 5. Edge Cases & Failure Modes
- **[EC-01]** No device connected -> control disabled and reads "No device".
- **[EC-02]** A reset sub-step fails -> report which step failed; keep going with the remaining steps.
- **[EC-03]** Emulator without an `adb emu` console -> throttle reset still stops the mock proxy; `emu` failures are non-fatal.
- **[EC-04]** Nothing active -> the control cannot be triggered (disabled).
- **[EC-05]** Rapid double-activation -> the control disables and shows a spinner while in flight.
- **[EC-06]** Reset while in hardware-offline -> radios come back and the ADB link stays intact.

## 6. Design Plan (frontend-design)
**Subject/audience/job**: a device-testing control panel for Flutter/Android developers; the audience is
a developer mid-test who has deliberately broken the network and needs a trustworthy way back. The
control's job is to be found instantly and to state honestly whether the network is modified.

**Color** (existing product tokens, night/day aware):
`--accent #B23B16` (ember, the action) · `--ok #2C6E49` (resting/at-defaults) · `--err #A3231C` (modified) ·
`--muted #5E6152` / `#93958A` (quiet text) · `--rule #D5D0BF` / `--rule-strong`, `--surface-2`.

**Type**: `--font-sans` (IBM Plex Sans) for the status sentence; `--font-mono` (IBM Plex Mono) for the
count and the control label — matching the product's established "mono for machine values" ritual.

**Layout (modal)**: a full-width strip directly beneath `state-lab-status-grid`:
```
┌────────────────────────────────────────────────────────────┐
│ ●  3 test modes active                    [ Restore defaults ]│
└────────────────────────────────────────────────────────────┘
```
Left: status dot + one sentence. Right: the action. At rest the dot is `--ok`, sentence muted,
button disabled. When modified the dot is `--err`, the row gains an ember left rule, button enabled.

**Layout (sidebar)**: one full-width tool in "Network & automation":
```
┌──────────────────────────────────┐
│ Restore network         3 active  │
└──────────────────────────────────┘
```
At rest: disabled, note "at defaults".

**Alignment**: left-aligned text, action right-aligned; matches the existing lab grid.

**Principles**: one authoritative control (not a new card kit); honest labels derived from real state;
calm at rest, ember when modified; a single deliberate motion moment when it settles back to defaults.
Deliberately avoided: an ALL-CAPS eyebrow, middle-dot meta strings, a "→" on the label, and restyling
the lab's existing cards.

**Self-critique / restraint**: spend the boldness only on the state-aware strip; leave every existing
card, pill, and badge untouched. Remove the now-duplicate small "Reset to Normal" button so there is
exactly one restore affordance in the modal.

## 7. Decision Log
- **DEC-01**: Path B (extend the existing Lab + sidebar) — approved by human.
- **DEC-02**: Direct TypeScript execution (no Flutter agent fleet) — approved by human.
- **DEC-03**: The restore control lives in **both** the modal and the sidebar — approved by human.
- **DEC-04**: One shared implementation `NetworkManager.restoreDefaults` is the single source of truth.
- **DEC-05**: The existing small "Reset to Normal" button is replaced by the new control (no duplicate).

## 8. Assumptions & Open Questions
- **Assumptions**: the "defaults" to restore are the device's own defaults for proxy/DNS/radios; no
  user-authored presets are touched.
- **Open Questions**: None remaining.
