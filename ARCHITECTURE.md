# ARCHITECTURE.md

Target layering for Air Flutter, the measured gap between that target and the code at
`3b8fe9b`, and the split priority list the refactor will work through once this document
is approved.

Nothing has been split. Phase 3 starts only after the owner approves this list.

## 1. Target layering

The owner's structure, unchanged, with the enforcement rule for each row:

| Path | Holds | Rule enforced |
|---|---|---|
| `src/main.ts` | activation only; wires controllers | no logic beyond construction |
| `src/config/` | command registry, constants, global-state keys | data only, no imports from `controllers/` |
| `src/controllers/` | VS Code glue: register commands, own webview panels, translate host<->webview messages | **no domain logic**; delegate to `domain/` |
| `src/controllers/**/handlers/` | one class per message family | receives a context, returns via the panel |
| `src/controllers/**/views/` | HTML string builders | pure functions, no state, no `vscode` state reads |
| `src/domain/` | pure business logic | **no `vscode` import**, testable in plain Node |
| `src/features/` | cross-cutting engines (compatibility) | same as `domain/`: no `vscode` in the engine |
| `src/infra/` | adapters to fs, `vscode` API, memento | the only place `vscode` is wrapped |
| `src/mcp/` | catalog, adapters, writers, wizard | pure data + pure writers; no `vscode` in catalog/adapters |
| `media/modules/<feature>Module.js` | webview UI logic, one module per panel feature | UI state only; all machine work goes through `postMessage` |
| `media/air-flutter.js` | the webview bridge | dispatch only, no feature logic |
| `media/css/*` | source partials | `media/sidebar.css` is **generated**, never hand-edited |
| `test/` | Node and JSDOM suites | one suite per behaviour boundary |

Invariants from `AGENTS.md` and `PRODUCT.md` that this refactor must keep:

- Element IDs and `postMessage` command/payload keys are the contract. Move code, never
  rename these.
- `window.airFlutter` must be defined synchronously in the inline script before
  `DOMContentLoaded`; inline `onclick` attributes call `window.airFlutter.<method>()`
  explicitly so a lexical binding cannot shadow the bridge.
- Webviews hold only UI state. All state, CLI spawning (`adb`, `scrcpy`, `flutter`) and
  file I/O stay in the host.
- `media/sidebar.css` is regenerated only by `npm run build:sidebar-css`; `out/` only by
  `npm run compile`.
- New files that are not runtime code go into `.vscodeignore`.

## 2. Measured gap at the baseline commit

- **209** TypeScript, JavaScript and CSS files in `src/` and `media/`
  (69364 lines), excluding `node_modules`, `out/`, `dist/`, `.agents/`,
  `test-build/`, `screenshots/` and `bin/`.
- **73** files over 300 lines.
- Domain purity: **4 files import `vscode`** where they should not:
  `src/domain/screen-mirror/index.ts`, `src/features/compatibility/index.ts`,
  `src/features/compatibility/providers/compatibilityDiagnostics.ts`,
  `src/features/compatibility/providers/compatibilityCodeActions.ts`.
  The two providers are legitimately editor-facing (diagnostics and code actions); the
  other two are not.
- Layering direction is clean in the other direction: **0** files under `src/domain/` or
  `src/features/` import from `src/controllers/`.
- Generated artifact in sync: regenerating `media/sidebar.css` produces no diff.
- **2** of the files over 300 lines have no test that names them (list in section 4).

## 3. Priority split list

Built programmatically, not by hand. The brief's PowerShell becomes:

```bash
# every .ts/.js/.css under src/ and media/, excluding generated and vendor trees
find src media -type f \( -name '*.ts' -o -name '*.js' -o -name '*.css' \) \
  -not -path '*/node_modules/*' -not -path '*/out/*' -not -path '*/.agents/*' \
  -not -path '*/test-build/*' -not -path '*/dist/*' \
  -exec wc -l {} + | sort -nr | awk '$1 > 300'
```

Ranking = **size x coupling x blast radius**, computed by `analyze.py` in the task
workspace:

- `size` = physical lines.
- `coupling` = distinct local modules imported + distinct local files importing it. For
  webview scripts, which use no imports, it is the number of distinct
  `window.AirFlutter*` surfaces touched plus the files that reference it by name.
- `blast radius` = `package.json` reference (3) + tests pinning it (3 each, max 3) +
  registered in the webview script chain or mixed into the bridge (3 each) + other files
  referencing it by name (1 each, max 3).

`media/sidebar.css` is excluded from the ranking: it is a generated bundle of
`media/css/sidebar/{base,device-card,bridge,tools,logcat,wipe}.css`. Splitting it means
editing the partials, not the bundle.

| # | file | kind | lines | coupling | blast | score | tests pinning it |
|---|------|------|-------|----------|-------|-------|------------------|
| 1 | `src/controllers/flutter-panel-controller/FlutterPanelController.ts` | controller | 2361 | 51 | 12 | 1596036 | test-mcp-hub, test-mcp-regression, test-mirroring-ui |
| 2 | `media/air-flutter.js` | webview-bridge | 1107 | 29 | 18 | 630990 | test-android-permissions, test-app-identity-studio, test-app-state-wiper |
| 3 | `src/controllers/flutter-panel-controller/views/panelHtml.ts` | view-builder | 1131 | 21 | 10 | 273702 | test-app-identity-dom, test-css-fouc-diagnose, test-mcp-dom |
| 4 | `media/modules/iconSplashModule.js` | webview-module | 5212 | 1 | 13 | 145936 | test-icon-splash-appearance-dom, test-icon-splash-artwork-fit, test-icon-splash-config-target-dom |
| 5 | `src/domain/workflow-generator/index.ts` | domain | 1765 | 4 | 15 | 141200 | test-mcp-vsix, test-workflow-generator, test-workflow-import |
| 6 | `src/controllers/sidebar-controller/index.ts` | controller | 1125 | 10 | 10 | 136125 | test-css-fouc-diagnose, test-emulator-support, test-mcp-hub |
| 7 | `src/domain/icon-splash-studio/index.ts` | domain | 2182 | 2 | 10 | 72006 | test-icon-splash-appearance-assets, test-icon-splash-config, test-icon-splash-conflict-and-reuse |
| 8 | `src/features/compatibility/index.ts` | feature-engine | 397 | 10 | 15 | 69872 | test-compat, test-icon-splash-appearance-dom |
| 9 | `src/mcp/catalog.ts` | mcp | 1072 | 4 | 12 | 69680 | test-icon-splash-appearance-assets, test-icon-splash-appearance-dom, test-mcp-companion |
| 10 | `src/mcp/wizard.ts` | mcp | 720 | 7 | 9 | 57600 | test-mcp-dom, test-mcp-hub, test-mcp-panel-button |
| 11 | `src/mcp/types.ts` | mcp | 341 | 11 | 12 | 53196 | test-mcp-companion, test-mcp-dom, test-mcp-hub |
| 12 | `src/controllers/flutter-panel-controller/handlers/panelMcpHandler.ts` | controller-handler | 580 | 9 | 7 | 46400 | test-mcp-hub, test-mcp-vsix |
| 13 | `media/modules/mcpHubModule.js` | webview-module | 1066 | 2 | 13 | 44772 | test-mcp-dom, test-mcp-hub, test-mcp-regression |
| 14 | `src/domain/android-device-manager/index.ts` | domain | 393 | 14 | 6 | 41265 | test-emulator-support |
| 15 | `src/domain/app-identity-studio/index.ts` | domain | 971 | 3 | 8 | 34956 | test-app-identity-studio |
| 16 | `src/domain/asset-assistant/index.ts` | domain | 945 | 2 | 11 | 34020 | test-asset-assistant-pubspec-bug, test-asset-modal-dom, test-asset-sort-dropdown-colors |
| 17 | `media/modules/assetAssistantModule.js` | webview-module | 1112 | 1 | 13 | 31136 | test-asset-modal-dom, test-asset-preview-roots, test-panel-nav |
| 18 | `src/domain/app-state-wiper/index.ts` | domain | 492 | 8 | 6 | 30996 | test-app-state-wiper |
| 19 | `src/mcp/prerequisites.ts` | mcp | 491 | 5 | 9 | 29460 | test-mcp-dom, test-mcp-hub |
| 20 | `src/domain/network-manager/index.ts` | domain | 375 | 5 | 12 | 29250 | test-emulator-support, test-network-reset-defaults, test-network-state-and-permissions |
| 21 | `media/sidebar.js` | webview-script | 894 | 1 | 15 | 28608 | test-css-fouc-diagnose, test-emulator-support, test-mcp-hub |
| 22 | `src/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml.ts` | view-builder | 1216 | 1 | 10 | 26752 | test-icon-splash-appearance-dom, test-icon-splash-artwork-fit, test-icon-splash-config-target-dom |
| 23 | `media/css/icon-splash.css` | css | 1527 | 0 | 15 | 24432 | test-icon-splash-appearance-assets, test-icon-splash-config, test-icon-splash-conflict-and-reuse |
| 24 | `src/domain/android-permission-manager/index.ts` | domain | 499 | 3 | 10 | 21956 | test-android-permissions, test-ios-permissions, test-network-state-and-permissions |
| 25 | `src/domain/device-tools/index.ts` | domain | 388 | 7 | 6 | 21728 | test-emulator-support |
| 26 | `media/modules/workflowModule.js` | webview-module | 915 | 1 | 10 | 20130 | test-mcp-vsix, test-workflow-dom |
| 27 | `src/domain/android-permission-manager/permissionCatalog.ts` | domain | 890 | 1 | 9 | 17800 | test-non-flutter-workspace, test-permission-manager-dom |
| 28 | `src/controllers/flutter-panel-controller/handlers/panelNetworkHandler.ts` | controller-handler | 311 | 13 | 3 | 17416 | **none** |
| 29 | `src/mcp/companionPackage.ts` | mcp | 442 | 2 | 12 | 17238 | test-mcp-companion, test-mcp-dom, test-mcp-hub |
| 30 | `src/features/compatibility/services/compatibilityEngine.ts` | feature-engine | 335 | 4 | 9 | 16750 | test-compat |
| 31 | `src/domain/code-cleanup-assistant/index.ts` | domain | 484 | 2 | 10 | 15972 | test-assets, test-code-cleanup-packages, test-code-cleanup-production-scope |
| 32 | `src/controllers/sidebar-controller/sidebarHtml.ts` | controller | 444 | 2 | 10 | 14652 | test-css-fouc-diagnose, test-emulator-support, test-mcp-hub |
| 33 | `media/css/modals.css` | css | 1356 | 0 | 9 | 13560 | test-mcp-dom, test-mcp-hub, test-network-reset-defaults |
| 34 | `media/modules/permissionManagerModule.js` | webview-module | 596 | 1 | 10 | 13112 | test-network-state-and-permissions, test-permission-manager-dom |
| 35 | `media/modules/proxyModule.js` | webview-module | 440 | 1 | 13 | 12320 | test-network-reset-defaults, test-network-state-and-permissions, test-offline-mode-toggle |
| 36 | `src/mcp/configWriter.ts` | mcp | 352 | 4 | 6 | 12320 | test-mcp-hub |
| 37 | `src/controllers/flutter-panel-controller/handlers/panelAssetHandler.ts` | controller-handler | 332 | 3 | 7 | 10624 | test-asset-preview-roots, test-non-flutter-workspace |
| 38 | `src/controllers/flutter-panel-controller/views/modals/workflowModalHtml.ts` | view-builder | 613 | 1 | 7 | 9808 | test-workflow-dom, test-workflow-generator |
| 39 | `media/modules/pubHealthModule.js` | webview-module | 436 | 1 | 10 | 9592 | test-new-tools-dom, test-pub-health-dom |
| 40 | `src/controllers/flutter-panel-controller/handlers/panelIconSplashHandler.ts` | controller-handler | 794 | 5 | 1 | 9528 | **none** |
| 41 | `media/css/theme.css` | css | 704 | 0 | 12 | 9152 | test-asset-modal-dom, test-asset-sort-dropdown-colors, test-mcp-hub |
| 42 | `src/domain/workflow-generator/workflowImporter.ts` | domain | 507 | 2 | 5 | 9126 | test-workflow-import |
| 43 | `src/controllers/flutter-panel-controller/handlers/panelPermissionHandler.ts` | controller-handler | 357 | 4 | 4 | 8925 | test-non-flutter-workspace |
| 44 | `src/domain/logcat/index.ts` | domain | 317 | 3 | 6 | 8876 | test-bug-report-packager |
| 45 | `media/modules/panelNavModule.js` | webview-module | 385 | 1 | 10 | 8470 | test-icon-splash-modal-focus-return, test-panel-nav |
| 46 | `src/domain/agent-scaffolder/roles.ts` | domain | 526 | 3 | 3 | 8416 | test-scaffold |
| 47 | `media/modules/storageInspectorModule.js` | webview-module | 512 | 1 | 7 | 8192 | test-new-tools-dom |
| 48 | `src/domain/pub-health/index.ts` | domain | 352 | 1 | 9 | 7040 | test-pub-health |
| 49 | `media/css/asset-assistant.css` | css | 576 | 0 | 11 | 6912 | test-asset-assistant-pubspec-bug, test-asset-modal-dom, test-asset-sort-dropdown-colors |
| 50 | `media/css/sidebar/base.css` | css | 428 | 0 | 15 | 6848 | test-css-fouc-diagnose, test-emulator-support, test-mcp-hub |
| 51 | `src/mcp/adapters/specialAdapters.ts` | mcp | 779 | 3 | 1 | 6232 | **none** |
| 52 | `media/css/sidebar/tools.css` | css | 447 | 0 | 12 | 5811 | test-emulator-support, test-mcp-hub, test-new-tools-suite |
| 53 | `media/css/pub-health.css` | css | 559 | 0 | 9 | 5590 | test-pub-health |
| 54 | `media/css/app-identity.css` | css | 375 | 0 | 12 | 4875 | test-app-identity-dom, test-app-identity-studio |
| 55 | `media/css/mcp-hub.css` | css | 595 | 0 | 7 | 4760 | test-mcp-vsix |
| 56 | `media/css/components.css` | css | 662 | 0 | 6 | 4634 | test-css-fouc-diagnose |
| 57 | `media/css/permission-manager.css` | css | 373 | 0 | 11 | 4476 | test-android-permissions, test-ios-permissions, test-network-state-and-permissions |
| 58 | `src/domain/local-toolchain/index.ts` | domain | 361 | 1 | 5 | 4332 | test-local-toolchain |
| 59 | `media/modules/agentScaffoldModule.js` | webview-module | 428 | 1 | 4 | 4280 | **none** |
| 60 | `src/domain/storage-inspector/index.ts` | domain | 354 | 1 | 5 | 4248 | test-storage-inspector |
| 61 | `src/domain/code-cleanup-assistant/commentedCodeDetector.ts` | domain | 1043 | 1 | 1 | 4172 | **none** |
| 62 | `media/modules/appIdentityModule.js` | webview-module | 386 | 1 | 4 | 3860 | **none** |
| 63 | `media/modules/compat/compatConfigView.js` | webview-module | 353 | 1 | 4 | 3530 | **none** |
| 64 | `src/controllers/flutter-panel-controller/views/troubleshootingHtml.ts` | view-builder | 339 | 1 | 4 | 3390 | test-theme-fouc |
| 65 | `media/modules/compat/compatAuditView.js` | webview-module | 336 | 1 | 4 | 3360 | **none** |
| 66 | `src/controllers/flutter-panel-controller/handlers/panelCodeCleanupHandler.ts` | controller-handler | 418 | 3 | 1 | 3344 | **none** |
| 67 | `src/domain/screen-mirror/index.ts` | domain | 407 | 2 | 1 | 2442 | **none** |
| 68 | `src/controllers/flutter-panel-controller/handlers/panelAppStateHandler.ts` | controller-handler | 305 | 3 | 1 | 2440 | **none** |
| 69 | `media/css/storage-inspector.css` | css | 313 | 0 | 5 | 1878 | test-storage-inspector |
| 70 | `src/controllers/flutter-panel-controller/views/modals/agentScaffoldModalHtml.ts` | view-builder | 454 | 1 | 1 | 1816 | **none** |
| 71 | `media/css/signing-key.css` | css | 301 | 0 | 3 | 1204 | **none** |
| 72 | `src/config/command-registry.ts` | config | 318 | 0 | 0 | 318 | **none** |

### Seam hypothesis for the top of the list

Read from the code, not assumed. Line ranges are from the baseline commit and will drift.

| File | Seam | Confidence | Evidence in the code |
|---|---|---|---|
| `src/controllers/flutter-panel-controller/FlutterPanelController.ts` | `openFlutterPanel()` is one 673-line method (300-973) that builds the whole panel and wires its messages. Of the 108 methods in the file, most from 1767 on are 3-4 line delegators to a handler (`openXModal` -> `handler.open`), with four real bodies left (toggleScreenRecording 71, refreshConnectedDevices 77, handleConnectDevice 113, handleFlutterCommand 98). Extract the panel assembly and the message router; fold the delegators into their handlers as routes. | high | existing `handlers/` folder is the precedent |
| `media/air-flutter.js` | Device-list rendering 108-330, mirroring/status/toasts 335-540, the host->webview dispatch table `handleMessage` 542-888 (346 lines), operation-loading helpers 888-1038, `mixinModule` 1039. Split the dispatch table per feature; keep the bridge core. | high | `mixinModule` already loads one module per feature |
| `src/controllers/flutter-panel-controller/views/panelHtml.ts` | One builder that concatenates every modal/tab body plus the CSS and script tags. Split per region (head, panel body, tabs, modal block, script manifest) behind the same exported builder. | high | `views/modals/` and `views/tabs/` already hold the pieces |
| `media/modules/iconSplashModule.js` | Icon studio 2-1600 (inspection, transform, appearance), icon conversion modal 612-960, splash options/launcher config 1681-2118, splash preview drawing and geometry 2170-2640, splash dark mode 2725-2900, scale ceiling and transform platforms 3060-3100. Split per stage: preview, launcher, appearance, convert, config. | high | the brief's own suspicion, confirmed by the method ranges |
| `src/domain/workflow-generator/index.ts` | Per-platform generation branches (android 100-500, web/windows/linux 425-500, 821-1011) with embedded PowerShell and ISCC scripts (from 652). Split into per-platform generator modules plus one template module; the importer is already a separate file. | high | `workflowImporter.ts` already split out |
| `src/controllers/sidebar-controller/index.ts` | `switch (message.command)` at 190 plus one method per command through the file; the HTML is already in `sidebarHtml.ts`. Extract handler classes mirroring `flutter-panel-controller/handlers/`. | high | the panel controller already does exactly this |
| `src/domain/icon-splash-studio/index.ts` | Per-platform apply/merge (1079-1330), config read/write (1956-2141), density and asset validation (537-880). Split by platform (android / ios / desktop) plus a config module. | medium | per-platform option keys already branch in one method |
| `src/features/compatibility/index.ts` | This file imports `vscode` (see violations). Split the editor-facing surface from the pure engine, which already lives in `services/compatibilityEngine.ts`. | medium | providers/ and services/ already exist |
| `src/mcp/catalog.ts` | Mostly one data table (`MCP_CATALOG`) plus lookups from 1053. Split the data per category and keep the accessors in `index`/`catalog`. | medium | data vs. logic, nothing else |
| `src/mcp/wizard.ts` | Six wizard steps share one file. Split per step, keep the orchestrator. | medium | docs/mcp-workspace-paths-research.md describes the six steps |
| `src/mcp/types.ts` | Types only, 11 importers. **Low value to split**: every cut touches many importers for no behavioural gain. Ranked high by the formula because coupling is high; recommend keeping it whole or only splitting the transport types. | low | formula artefact, not a real seam |
| `src/controllers/flutter-panel-controller/handlers/panelMcpHandler.ts` | One case per MCP action. Split the adapter-write path from the catalog/wizard path. | medium | `src/mcp/` already separates adapters, catalog, wizard |
| `media/modules/mcpHubModule.js` | Per-view: agent picker, integration picker, scope, servers, configure, review. | medium | the wizard's six steps are the seam |
| `src/domain/android-device-manager/index.ts` | Parsing (`deviceParser.ts` already out) vs. network helpers (`networkUtils.ts` already out) vs. the manager itself. | medium | two sub-modules already extracted |
| `src/domain/app-identity-studio/index.ts` | Per-platform rewrite: android, ios/macos, windows, web. | medium | `docs/research/ios-macos-app-identity-reference.md` documents the per-platform shapes |

Everything below the top 15 is split the same way but with no special plan: the list
order is the work order, and each file gets its seam analysed when its turn comes.

### Where the formula and the code disagree

`src/mcp/types.ts` ranks 11th on the strength of 11 importers, but it is a types-only
file. Splitting it churns every importer for no behavioural gain, so it is marked low
confidence above and should be skipped unless a real seam appears. The same caution
applies to `src/config/command-registry.ts` (a data table) and `media/css/theme.css`
(design tokens): both are large but cohesive.

## 4. Test coverage of the split targets

The brief's Phase 1 asks for a real assertion-based test on every file about to be split.
These files are over 300 lines and have no test that pins them today:

- `src/controllers/flutter-panel-controller/views/modals/agentScaffoldModalHtml.ts` (454 lines)
- `src/config/command-registry.ts` (318 lines)

Phase 1 therefore has real work to do before Phase 3 touches these files. Every other
file in the list is named by at least one suite, listed here with the files that name it,
so nobody has to guess whether a pin is real. A name in `test-panel-html-surface.js` means
only that the file is in the script or stylesheet order, which proves it is loaded and
nothing about what it does; those still need a behavioural check when their file comes up.

- `media/air-flutter.js`: `test-android-permissions.js`, `test-app-identity-studio.js`, `test-app-state-wiper.js`
- `media/css/app-identity.css`: `test-app-identity-dom.js`, `test-app-identity-studio.js`, `test-panel-html-surface.js`
- `media/css/asset-assistant.css`: `test-asset-assistant-pubspec-bug.js`, `test-asset-modal-dom.js`, `test-asset-sort-dropdown-colors.js`
- `media/css/components.css`: `test-css-fouc-diagnose.js`, `test-panel-html-surface.js`
- `media/css/icon-splash.css`: `test-icon-splash-appearance-assets.js`, `test-icon-splash-appearance-dom.js`, `test-icon-splash-artwork-fit.js`
- `media/css/mcp-hub.css`: `test-mcp-hub.ts`, `test-mcp-vsix.js`, `test-panel-html-surface.js`
- `media/css/modals.css`: `test-mcp-dom.js`, `test-mcp-hub.ts`, `test-network-reset-defaults.js`
- `media/css/permission-manager.css`: `test-android-permissions.js`, `test-ios-permissions.js`, `test-network-state-and-permissions.js`
- `media/css/pub-health.css`: `test-panel-html-surface.js`, `test-panel-pub-health-handler-surface.js`, `test-pub-health-dom.js`
- `media/css/sidebar/base.css`: `test-apk-size-analyzer.js`, `test-app-identity-studio.js`, `test-asset-modal-dom.js`
- `media/css/sidebar/tools.css`: `test-emulator-support.js`, `test-mcp-hub.ts`, `test-new-tools-dom.js`
- `media/css/signing-key.css`: `test-panel-html-surface.js`
- `media/css/storage-inspector.css`: `test-panel-html-surface.js`, `test-panel-storage-inspector-handler-surface.js`, `test-storage-inspector.js`
- `media/css/theme.css`: `test-app-identity-studio.js`, `test-asset-modal-dom.js`, `test-asset-sort-dropdown-colors.js`
- `media/modules/agentScaffoldModule.js`: `test-panel-html-surface.js`
- `media/modules/appIdentityModule.js`: `test-panel-html-surface.js`
- `media/modules/assetAssistantModule.js`: `test-asset-modal-dom.js`, `test-asset-preview-roots.js`, `test-panel-html-surface.js`
- `media/modules/compat/compatAuditView.js`: `test-panel-html-surface.js`
- `media/modules/compat/compatConfigView.js`: `test-panel-html-surface.js`
- `media/modules/iconSplashModule.js`: `test-icon-splash-appearance-dom.js`, `test-icon-splash-artwork-fit.js`, `test-icon-splash-config-target-dom.js`
- `media/modules/mcpHubModule.js`: `test-mcp-dom.js`, `test-mcp-hub.ts`, `test-mcp-regression.js`
- `media/modules/panelNavModule.js`: `test-icon-splash-modal-focus-return.js`, `test-panel-html-surface.js`, `test-panel-nav.js`
- `media/modules/permissionManagerModule.js`: `test-network-state-and-permissions.js`, `test-panel-html-surface.js`, `test-permission-manager-dom.js`
- `media/modules/proxyModule.js`: `test-network-reset-defaults.js`, `test-network-state-and-permissions.js`, `test-offline-mode-toggle.js`
- `media/modules/pubHealthModule.js`: `test-new-tools-dom.js`, `test-panel-html-surface.js`, `test-pub-health-dom.js`
- `media/modules/storageInspectorModule.js`: `test-new-tools-dom.js`, `test-panel-html-surface.js`
- `media/modules/workflowModule.js`: `test-mcp-vsix.js`, `test-panel-html-surface.js`, `test-workflow-dom.js`
- `media/sidebar.js`: `test-css-fouc-diagnose.js`, `test-emulator-support.js`, `test-mcp-hub.ts`
- `src/controllers/flutter-panel-controller/FlutterPanelController.ts`: `test-mcp-hub.ts`, `test-mcp-regression.js`, `test-mirroring-ui.js`
- `src/controllers/flutter-panel-controller/handlers/panelAppStateHandler.ts`: `test-panel-app-state-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelAssetHandler.ts`: `test-asset-preview-roots.js`, `test-panel-asset-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelCodeCleanupHandler.ts`: `test-panel-code-cleanup-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelIconSplashHandler.ts`: `test-panel-icon-splash-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelMcpHandler.ts`: `test-mcp-vsix.js`, `test-panel-mcp-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelNetworkHandler.ts`: `test-panel-network-handler-surface.js`
- `src/controllers/flutter-panel-controller/handlers/panelPermissionHandler.ts`: `test-panel-permission-handler-surface.js`
- `src/controllers/flutter-panel-controller/views/modals/workflowModalHtml.ts`: `test-workflow-dom.js`, `test-workflow-generator.js`
- `src/controllers/flutter-panel-controller/views/panelHtml.ts`: `test-app-identity-dom.js`, `test-bridge-surface.js`, `test-css-fouc-diagnose.js`
- `src/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml.ts`: `test-icon-splash-appearance-dom.js`, `test-icon-splash-artwork-fit.js`, `test-icon-splash-config-target-dom.js`
- `src/controllers/flutter-panel-controller/views/troubleshootingHtml.ts`: `test-theme-fouc.js`
- `src/controllers/sidebar-controller/index.ts`: `test-css-fouc-diagnose.js`, `test-emulator-support.js`, `test-mcp-hub.ts`
- `src/controllers/sidebar-controller/sidebarHtml.ts`: `test-css-fouc-diagnose.js`, `test-emulator-support.js`, `test-mcp-hub.ts`
- `src/domain/agent-scaffolder/roles.ts`: `test-scaffold.ts`
- `src/domain/android-device-manager/index.ts`: `test-emulator-support.js`
- `src/domain/android-permission-manager/index.ts`: `test-android-permissions.js`, `test-ios-permissions.js`, `test-network-state-and-permissions.js`
- `src/domain/android-permission-manager/permissionCatalog.ts`: `test-bridge-surface.js`, `test-non-flutter-workspace.js`, `test-permission-manager-dom.js`
- `src/domain/app-identity-studio/index.ts`: `test-app-identity-studio.js`
- `src/domain/app-state-wiper/index.ts`: `test-app-state-wiper.js`
- `src/domain/asset-assistant/index.ts`: `test-asset-assistant-pubspec-bug.js`, `test-asset-modal-dom.js`, `test-asset-sort-dropdown-colors.js`
- `src/domain/code-cleanup-assistant/commentedCodeDetector.ts`: `test-commented-code-detector.js`
- `src/domain/code-cleanup-assistant/index.ts`: `test-assets.js`, `test-code-cleanup-packages.js`, `test-code-cleanup-production-scope.js`
- `src/domain/device-tools/index.ts`: `test-emulator-support.js`
- `src/domain/icon-splash-studio/index.ts`: `test-icon-splash-appearance-assets.js`, `test-icon-splash-config.js`, `test-icon-splash-conflict-and-reuse.js`
- `src/domain/local-toolchain/index.ts`: `test-local-toolchain.js`
- `src/domain/logcat/index.ts`: `test-bug-report-packager.js`
- `src/domain/network-manager/index.ts`: `test-emulator-support.js`, `test-network-reset-defaults.js`, `test-network-state-and-permissions.js`
- `src/domain/pub-health/index.ts`: `test-panel-html-surface.js`, `test-panel-pub-health-handler-surface.js`, `test-pub-health-dom.js`
- `src/domain/screen-mirror/index.ts`: `test-screen-mirror-surface.js`
- `src/domain/storage-inspector/index.ts`: `test-panel-html-surface.js`, `test-panel-storage-inspector-handler-surface.js`, `test-storage-inspector.js`
- `src/domain/workflow-generator/index.ts`: `test-mcp-vsix.js`, `test-workflow-generator.js`, `test-workflow-import.js`
- `src/domain/workflow-generator/workflowImporter.ts`: `test-workflow-import.js`
- `src/features/compatibility/index.ts`: `test-compat.js`, `test-compat.ts`, `test-icon-splash-appearance-dom.js`
- `src/features/compatibility/services/compatibilityEngine.ts`: `test-compat.js`, `test-compat.ts`
- `src/mcp/adapters/specialAdapters.ts`: `test-mcp-special-adapters.js`
- `src/mcp/catalog.ts`: `test-icon-splash-appearance-assets.js`, `test-icon-splash-appearance-dom.js`, `test-mcp-catalog-surface.js`
- `src/mcp/companionPackage.ts`: `test-mcp-companion.js`, `test-mcp-dom.js`, `test-mcp-hub.ts`
- `src/mcp/configWriter.ts`: `test-mcp-hub.ts`
- `src/mcp/prerequisites.ts`: `test-mcp-dom.js`, `test-mcp-hub.ts`, `test-mcp-wizard-flow.js`
- `src/mcp/types.ts`: `test-compat.ts`, `test-icon-splash-launcher-hydration-dom.js`, `test-icon-splash-launcher-options-dom.js`
- `src/mcp/wizard.ts`: `test-mcp-catalog-surface.js`, `test-mcp-dom.js`, `test-mcp-hub.ts`

## 5. Phase 3 shape (proposed, not started)

The owner asked for a team of 15 agents. Splitting one file per commit is sequential
within a file, but different files are independent, so the work fans out by
**non-overlapping file ownership**: one agent owns a set of files and never edits another
agent's files. Shared files - `panelHtml.ts`, `air-flutter.js`, `command-registry.ts` -
are owned by exactly one agent and land before the agents that depend on them.

| Wave | Workstream | Files | Why this order |
|---|---|---|---|
| 0 | Foundation | `panelHtml.ts`, `media/air-flutter.js` | everything else registers into these two; moving them first avoids rebasing everyone |
| 1 | Icon studio | `iconSplashModule.js`, `icon-splash-studio/index.ts`, `iconSplashViewHtml.ts`, `icon-splash.css` | the largest single feature, 4 files, 9 test suites already pin it |
| 2 | Panel controller | `FlutterPanelController.ts` + its `handlers/` | needs wave 0 done |
| 3 | Sidebar | `sidebar-controller/index.ts`, `sidebarHtml.ts`, sidebar CSS partials | independent of the panel |
| 4 | MCP hub | `catalog.ts`, `wizard.ts`, `panelMcpHandler.ts`, `mcpHubModule.js`, adapters | independent of the panel |
| 5 | Domain studios | `workflow-generator`, `app-identity-studio`, `asset-assistant`, `commentedCodeDetector`, `permissionCatalog` | pure Node, fastest to verify |
| 6 | Webview modules | `assetAssistantModule.js`, `mcpHubModule.js` (if not in 4), `sidebar.js`, remaining modules | UI-only, needs wave 0 |
| 7 | CSS | `icon-splash.css`, `modals.css`, `theme.css` and the rest, via partials | regenerates the bundle; do last so it bundles once |

Each step keeps the brief's gate: `npm run compile` at 0 errors, the file's own tests
green, the six scripted suites green, the full standalone sweep with no new failures
against REFACTOR-BASELINE.md, and an unchanged export/contract diff.

Two hard constraints on the team size:

- `npm run compile` and the JSDOM suites all run against the same `out/` tree, so
  parallel agents cannot each compile and test in the same working copy. Either each
  agent works in its own clone and lands one branch per file, or the compile+test gate
  runs serially on an integrator. The second is simpler and is what I recommend.
- Only one agent may touch `package.json` (new test files must be registered in the
  matching `test:*` script).

