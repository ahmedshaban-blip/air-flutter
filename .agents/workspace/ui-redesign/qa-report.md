# QA Report — ui-redesign

**Mode:** presentation-only change (CSS + static markup). No application logic touched.

## Commands run (real output)
| Command | Result | Notes |
|---|---|---|
| `npm run build:sidebar-css` | pass | `Built media\sidebar.css from 6 modules.` |
| `npm run compile` (`tsc -p ./`) | pass | 0 errors |
| `node test/test-theme-fouc.js` | pass | `All theme FOUC and synchronization tests passed!` |
| `node test/test-asset-sort-dropdown-colors.js` | pass | `All sort dropdown CSS tests passed!` |
| `node test/test-panel-loading-spinner-reduced-motion.js` | pass | spinner excluded from reduced-motion reset |
| `node test/test-asset-modal-dom.js` | pass | `All tests passed successfully!` |
| `npm run test:icon-splash` | pass | 22 suites incl. panel tab triggers |
| `npm run test:mcp` | pass | `All 11 faithful-parity checks passed` + stdio launch |
| `npm run test:workflow` | pass | generator + import + DOM + toolchain |
| `npm run test:network-reset` | pass | |
| `npm run test:pub-health` | pass | |
| `npm run test:emulator` | pass | |

Re-ran the CSS/DOM-sensitive suites **after** the final `modals.css` edits — all still green.

## Test-invariant checks (explicitly verified)
- `theme.css` keeps `[hidden] { display: none !important; }` ✔
- `html { background: var(--paper) }` ✔
- `html.dark-mode` root token support ✔
- `body.dark-mode { color-scheme: dark }` ✔
- reduced-motion reset still excludes `.panel-initial-loading-spinner`, `.af-spinner`,
  `.global-operation-spinner`, `.sf-operation-spinner` ✔
- `.ff-shell` present in embedded CSS ✔
- `air-flutter.css` keeps the infinite `af-spin` + 1400ms reduced-motion spinner contract ✔

## Palette sweep
68 legacy hex values remapped to the Signal Deck palette across 27 sheets; remaining 6-digit
hexes are only the new palette values plus `#fff` on danger/accent fills (intentional).

## Sidebar completion pass (second round)
The first pass gave the sidebar its tokens, fonts and masthead but left the tool/device/log
partials on the old geometry. A follow-up pass brought the partials in line:
`tools.css` (1px corners, dashed group rules, token error tints), `bridge.css` (1px corners,
sentence-case header), `logcat.css` (1px corners, recessed trough from `--surface-2`,
`--level-debug` token), `device-card.css` (readout keys no longer uppercase), `base.css`
(`--level-debug` added). `media/sidebar.css` regenerated; `test-sidebar-tool-filter.js` and
`test-new-tools-suite.js` re-run green, plus `test:mcp` DOM/loadorder re-run green.

## Not measured
- `flutter analyze` / `flutter test`: **NOT APPLICABLE** — this repository is the TypeScript VS
  Code extension, not a Flutter app.
- Visual pixel diff: **NOT MEASURED** — the browser screenshot tool requires a visible desktop
  window that this environment does not expose. A live HTML preview was rendered and shown to
  the human in the Review pane instead.

## Verdict
PASS — no regressions, no logic changed.
