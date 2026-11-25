# Context Pack: Emulator Support Across Device Tools (emulator-support)

## Executive Architectural Summary
- **Selected Path**: Path B (existing tools) — execution done directly in TypeScript (no Flutter agent fleet simulated, per human decision at intake).
- **Target State**: A single `device-kind` utility + emulator-aware device services + emulator badge/labels in the panel and sidebar.
- **Data Source**: None — local host tooling over `adb`.

## Approved Changes & Contracts
- **Key Files** (see `feature-files.json`): `src/domain/device-kind/index.ts` (new),
  `src/domain/device-tools/index.ts`, `src/domain/network-manager/index.ts`,
  `src/domain/mock-gps/index.ts`, `src/controllers/sidebar-controller/{index,sidebarHtml}.ts`,
  `media/sidebar.js`, `media/air-flutter.js`, sidebar/component CSS, `media/sidebar.css` (regenerated),
  `test/test-emulator-support.js` (new), `package.json`.
- **Approved Packages**: None.
- **Native Permissions**: None.
- **Local DB Migrations**: None.

## Status
- All stages complete except human Final Acceptance.
- Gates: Gate 1 approved · Gate 2 approved · Final Acceptance awaiting human.
- Tests: `npm run compile` 0 errors · `test-emulator-support.js` pass · `npm run test:mcp` pass ·
  11 regression suites pass.
- Refactor stage skipped (change set small and already clean).

## Active Findings & Open Issues
- No open issues. All changes uncommitted in the working tree (G1 respected).
- Not measured: live AVD end-to-end run.
- Out of scope and unchanged: wireless-ADB Connect/Disconnect/Fix-Wi-Fi and LAN discovery stay phone-only.
