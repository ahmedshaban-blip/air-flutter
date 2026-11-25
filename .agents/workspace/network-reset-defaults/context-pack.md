# Context Pack: One-Click Network Defaults Restore (network-reset-defaults)

## Executive Architectural Summary
- **Selected Path**: Path B (existing Network & Screen State Lab + sidebar), direct TypeScript execution.
- **Target State**: one domain implementation (`NetworkManager.summarizeSimulation` +
  `NetworkManager.restoreDefaults`) feeding a state-aware restore control in the modal and the sidebar.
- **Data Source**: None — device-local `adb settings` / `adb emu network` commands.

## Approved Changes & Contracts
- **Key Files** (see `feature-files.json`): `src/domain/network-manager/index.ts`,
  `panelNetworkHandler.ts`, `proxyModalHtml.ts`, `media/modules/proxyModule.js`, `media/css/modals.css`,
  `sidebar-controller/index.ts`, `sidebarHtml.ts`, `media/sidebar.js`, `media/css/sidebar/tools.css`,
  `media/sidebar.css` (regenerated), `test/test-network-reset-defaults.js` (new),
  two existing tests (count maintenance), `package.json`.
- **Approved Packages**: None.
- **Native Permissions**: None. **Local DB Migrations**: None.

## Status
- All stages complete except human Final Acceptance.
- Gates: Gate 1 approved · Gate 2 approved · Final Acceptance awaiting human.
- Tests: compile 0 errors · `test:network-reset` pass · `test:mcp` pass · 6 regression suites pass.
- Refactor stage skipped (small, clean change set).

## Active Findings & Open Issues
- No open issues. All changes uncommitted (G1 respected).
- Not measured: live device/emulator UI walkthrough.
- Behaviour note: throttling replaces the device proxy with an internal mock proxy, so proxy + throttle
  count as one mode (documented + tested).
