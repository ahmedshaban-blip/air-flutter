# REFACTOR-NOTES.md

Running record for the Air Flutter refactor: deliberate pre-refactor fixes, bugs found
but intentionally not fixed, splits skipped, and follow-ups.

## 1. Pre-refactor fix: the stale Android 12 splash-ceiling test

**Commit:** `test(icon-splash): pin the content-aware Android 12 ceiling (no behaviour change)`
**File touched:** `test/test-icon-splash-artwork-fit.js` (test only - no product code)
**Baseline before:** `3b8fe9b`

### Before

`test/test-icon-splash-artwork-fit.js` asserted that the artwork at `splashScaleCeiling('android12')`
fits the circle's inscribed square. `splashScaleCeiling()` returns 100, so the assertion
failed at HEAD:

```
AssertionError: android12: artwork at the 100% ceiling must fit the circle's inscribed
square (drawn 1024.0px of a 724.1px limit)
```

### Why the test, not the implementation

Git history settles which side is stale:

- `test/test-icon-splash-artwork-fit.js` was last written in `8bd4a54`, Nov 23 2026 21:35.
- Commit `ed12908`, Nov 24 2026 00:02, "fix(icon-splash): content-aware Android 12 splash
  clip warning and per-platform guidance", **deliberately** replaced the hard `100/√2`
  ceiling. Its own comment on `splashScaleCeiling()` says the inscribed square is a
  "full-square worst case: a crest or round mark can be larger and still never be clipped.
  The real limit is content-aware and surfaced through `splashArtworkOverflow` / the
  warning, so the slider itself keeps the full range on every platform."
- The same commit updated two other suites to assert the new design:
  `test/test-icon-splash-preview-geometry.js:190` and
  `test/test-icon-splash-visible-window.js:47-48` both assert
  `splashScaleCeiling('android12') === 100`, "the slider keeps the full range".

So the shipped design is: the slider keeps 20-100% everywhere, and clipping is handled by a
content-aware measurement plus a "Fit to N%" button. `artwork-fit` was simply left behind.
Changing `splashScaleCeiling()` back to 70 would have reverted a deliberate product decision,
changed what the slider allows on Android 12, and broken three assertions in two other
suites - a behaviour change, which this refactor forbids.

### After

The test now pins the behaviour that actually ships, for both halves of the rule:

| Case | Fixture | Assertion |
|---|---|---|
| Crest, empty corners | visible bounds 25-75% of the canvas | `splashScaleCeiling('android12') === 100`; `splashArtworkOverflow(100)` reports `overflowing: false`; its visible artwork sits inside the inscribed square |
| Full-bleed square | visible bounds 0-100% | `splashArtworkOverflow(100)` reports `overflowing: true` and offers `safeScale: 70`; at 70% the drawn artwork is 716.8px against the 724.1px limit, and `splashArtworkOverflow(70)` reports `overflowing: false` |

Everything the file asserted before about the asset canvas (20/45/70/100% all stay inside
1024px, a square logo fills the expected size, artwork never starts outside the canvas) is
unchanged.

### Verification

- `node test/test-icon-splash-artwork-fit.js` - pass
- `node test/test-icon-splash-preview-geometry.js` - pass (its `=== 100` assertions untouched)
- `node test/test-icon-splash-visible-window.js` - pass (same)
- `npm run test:icon-splash` - pass

No product code was touched, so no pixel, resource or generated file changed.

## 2. Bugs found but not fixed

- **Duplicate element id `splashOpt_branding_dark`** in the icon & splash view
  (`getIconSplashViewHtml` emits it twice, 262 ids / 261 unique). The panel document has
  the same duplicate. Pre-existing, harmless today, but two elements sharing an id means
  `getElementById` reaches only the first. Pinned as-is by
  `test-icon-splash-view-surface.js`; not fixed here because fixing it changes the DOM.

## 3. Splits skipped, then authorized and completed

Three splits were recorded here as skipped during waves 2 and 3, because each would have
changed a method body rather than moved a contiguous block. The user authorized all three on
the night of 12-13 December. All three are done, each method group through the full gate. What
the pins now prove, and what they do not, is written out below so nobody reads more into them
than is there.

### `media/modules/iconSplashModule.js`: 5212 -> 193 lines

`initIconSplash` went from 472 lines to 119 in four named bind groups, one commit each. The
four bind methods then moved out into `media/modules/iconSplash/iconSplashBindModule.js`
(`AirFlutterIconSplashBindModule`, 382 lines). The module keeps the studio lifecycle:
`initIconSplash`, `renderIconStudio`, `generateDensityIcons` and `ICON_APPEARANCES`. Seventeen
stage modules sit under `media/modules/iconSplash/`.

What the pins prove: the icon-splash module surface pin records 224 methods across 18 files
and fails on any method it does not record. Regenerating that list from the code in one pass,
with no hand edits, matches the recorded list exactly in both directions: nothing in the code
is unrecorded, nothing recorded is missing.

What the move needed: the bind module had to be registered in three places in the same commit -
`views/panel/panelScriptTags.ts` (uri plus script tag), the `media/air-flutter.js` mixin list,
and `EXPECTED_SCRIPT_ORDER` in `test/test-panel-html-surface.js`. Nineteen test harnesses also
load the icon-splash modules by name and mix them in; six of them used a differently named
`mixin` helper and were missed on the first pass, which the suite caught.

### `src/domain/icon-splash-studio/index.ts`: 2182 -> 17 lines

`applyIconStudio`, `prepareSplashStudio` and `launcherIconsOptionsFor` moved to
`src/domain/icon-splash-studio/apply.ts` (315 lines) as `IconSplashStudioApply`. The index keeps
the re-exports. The chain is Service -> Apply -> Backups -> Native -> Config -> State -> Base.
One supporting change: `ReusableIconPaths` is now exported from `native-writers.ts`.

What the pins prove: the domain surface pin records 31 exported names, 66 service members and
9 files; every exported name and every service member the baseline had still resolves.

### The dispatch: `FlutterPanelController.ts` 2361 -> 819 lines

The message switch went from 160 cases in one block to 26 grouped dispatchers, one method group
per commit, each with the full gate. The last step moved those 26 methods into
`FlutterPanelControllerDispatch.ts` (971 lines): a class that takes the handler instances and
the controller's own bound methods under their current names, so every arm still reads
`this.mcpHandler.handleX(...)` and the pin reads the same text it read before the move.

Ten labels stay in the main switch because they are the panel's own lifecycle or the localhost
bridge: `panelReady`, `selectTab`, `installApk`, `sendText`, `toggleScreenRecording`,
`disconnectDevice`, the four localhost bridge commands, and `showTroubleshootingGuide`. The
separate nine-case command-registration switch was never part of this work.

What the pins prove: `test/test-panel-dispatch-table.js` reads every `FlutterPanelController*.ts`
and, for each label in the baseline table, proves it is routed exactly once, to the same handler,
with the baseline relative order kept inside its switch block. It prints 160 labels routed, 160
in 27 switch blocks, 0 in the table. `test/test-panel-controller-surface.js` still pins all 169
command labels.

What the pins do not prove, stated plainly:

- Order is compared inside each switch block, not across blocks. Moving a group into its own
  dispatcher keeps that group's internal order, which is what fall-through depends on; the
  relative order of two different groups is not pinned.
- A switch in the same file family that routes none of the baseline labels is reported on every
  run but not asserted. Today that is `FlutterPanelControllerHelpers.ts` with `backToPanel` and
  `testConnection`, a separate router outside this split's scope.
- The dispatch pin proves routing, not that a handler still does what it did. That is what the
  feature suites and the full sweep are for.

## 4. Follow-ups

- `splashScaleCeiling(kind)` still ignores its `kind` argument (`void kind; return 100;`).
  That is intentional per `ed12908`, but the signature now misleads readers; worth a rename
  or a doc comment in a later, separately-approved change.
- `test/test-mcp-hub.ts` and `test/test-mcp-workspace-scope` assert `path.isAbsolute()` on
  Windows-only fixture paths, so they fail on any POSIX checkout. Not touched here; a
  cross-platform fixture would fix both.
- The brief's Phase 0 should run `npm run package` before `npm run test:vsix`: both vsix
  suites read a packaged `.vsix` from the repo root, and `*.vsix` is gitignored, so a fresh
  clone has none.

## 5. Gate procedure learned during wave 0

- **Always `rm -rf out` before `npm run compile` in the gate.** `tsc -p ./` left a
  stale `out/` behind after files were added or moved, and a stale build renders a stale
  panel: the pinning test caught it twice. A clean build is the only trustworthy one.
- `test-panel-html-surface.js` pins the script order, the stylesheet order, the 855 element
  ids and the document head. It deliberately does **not** hash the whole document: the
  modal builders and the embedded CSS bundle belong to other suites, and hashing them made
  the test depend on state outside the file it pins.
- The wave-0 split was verified byte-identical against the pre-split build: both trees
  render the same 570144-byte document with the same sha256, and the extracted head and
  script blocks compare equal to the originals character for character.
- **A sweep can leave `out/` unfit for the panel tests.** In wave 1, four entries
  (`test-mcp-panel-button`, `test-mcp-loadorder`, `test-app-identity-dom`,
  `test-panel-initial-loading-dom`) failed inside the sweep with jsdom's
  `SyntaxError: Unexpected end of input` at the panel document, then passed after
  `rm -rf out && npm run compile` with no source change. The same four failed the same way
  once earlier. Treat that error as a build-state symptom, not a code failure: recompile,
  re-run the single entry, and only then believe it. This is why the gate recompiles before
  each sweep batch and why ARCHITECTURE.md now carries the rule in the inherited checklist.
- **A split module's class name has to match the surface pin's pattern.** The pin collects
  every `window.AirFlutterIconSplash*Module` class, so a module named
  `AirFlutterIconStudioTransformModule` loads and mixes correctly but is invisible to the
  pin, which then reports the moved members as disappeared. Every new module in this
  feature is named `AirFlutterIconSplash<Stage>Module`.
- **A static getter other members reference by class name stays on the parent.** Moving
  `ICON_APPEARANCES` with its cluster left `AirFlutterIconSplashModule.ICON_APPEARANCES`
  undefined for the moved `normalizeIconAppearance`, and three DOM suites failed with
  "Cannot read properties of undefined (reading 'includes')". Shared static constants stay
  in `iconSplashModule.js`; the extracted members keep referring to the parent class.
- **`test/test-new-tools-suite.js` builds the studio class directly.** It calls
  `new window.AirFlutterIconSplashModule()` and needs every stage class mixed into that
  prototype, not just the conversion module it originally copied. When a new stage module
  appears, add it to the `stageClasses` list there or the suite fails with
  "<member> is not a function". This is the only harness that instantiates the class instead
  of mixing into its own fake, so it is the one that breaks last and loudest.
- **Member maps miss `async` methods.** A regex anchored on `^    name(` skips
  `async name(`, so a cluster scan can under-report what an extraction range contains.
  Always list the members of the new file after a split and use that list in the commit
  message rather than the pre-split map.
- **Grep harnesses for `AirFlutterIconSplashModule.prototype.<member>`.** A test that
  reaches for a method through the parent class's prototype (test-icon-splash-corners-dom.js
  did, for `createSplashAssetCanvas`) gets `undefined` once that method moves to a stage
  module, and the failure shows up later as "is not a function" on the assigned property
  rather than at the assignment. Point such references at the stage class that now owns the
  member.
- **The export snapshot is path-keyed, so a file split shows false losses.** After the
  domain types moved to types.ts, the path-keyed comparison against
  `.refactor-exports-before.txt` reported 30 lost exports while the package compiled and the
  domain surface pin passed. Compare exported *names* instead
  (`git grep -hE "export (declare )?(type|interface|class|function|const|enum) " -- 'src/**/*.ts'`
  with the name extracted, against the same extraction from the snapshot): that shows 0 lost.
  Untracked files are invisible to `git grep`, so run the comparison after staging, or expect
  a full false-positive set.
- Suites chain with `&&`, so `npm run test:mcp` reporting FAIL on `test-mcp-hub` says
  nothing about `test-mcp-panel-button` or `test-mcp-loadorder`: they never ran. The sweep
  is the only place those entries are actually exercised.

## 6. Wave 3 outcome: the sidebar controller

`src/controllers/sidebar-controller/index.ts` was 1125 lines when wave 3 started and is 258 now.
Five files carry the work it used to hold, each with the same shape: a runner class whose
constructor receives the controller's services, its already-bound helpers and its cached fields
as accessors, so the moved bodies keep reading `this.deviceTools`, `this.post` and
`this.lastInfoJson` unchanged. The controller keeps a lazy getter per runner, so nothing is built
until a command needs it.

| file | lines | holds |
| --- | --- | --- |
| `index.ts` | 258 | class skeleton, four lazy getters, webview plumbing, panel handoff |
| `sidebarControllerBase.ts` | 200 | shared state, polling, log/mirroring/wipe pushes, `post` |
| `sidebarToolRunner.ts` | 373 | the nine one-shot tools (screenshot, wake, power, mirror, apk, text, wifi, network) |
| `sidebarWipeTools.ts` | 230 | cache, databases, factory reset, app data, package resolution |
| `sidebarMessageHandler.ts` | 351 | the 50-command message switch and the message shape |
| `sidebarLocalhostBridgeTools.ts` | 90 | inspect, apply, refresh, remove, remove all |
| `sidebarLogcatTools.ts` | 92 | start and restore the logcat stream |

What the pin proves: `test/test-sidebar-controller-surface.js` records 5 public methods and 50
commands across all 8 files in the folder. It reads the folder, not one file, so a command that
moves between files is still counted, and a command that disappears is caught. The message
handler move was additionally checked line by line: the 183-line `handleMessage` body compared
against the pre-move version showed 0 differing lines, with only the `private` modifier dropped
from its signature.

What the pin does not prove: it counts commands and public methods, not what each arm does. The
behavioural cover for the arms is the feature suites and the 107-entry sweep, and the sweep is
where a moved arm that stopped calling its handler would show up.

What was deliberately left in `index.ts`: `register`, `dispose` and `resolve`. They are public or
pinned API, so moving them would need delegation stubs of nearly their own size, and the webview
plumbing is the one place that legitimately has to see the panel, the timer and the message
handler together. Splitting it would have made the file shorter without making it clearer.

One test change came out of this wave: `test-mcp-hub.ts` read `sidebar-controller/index.ts` by
name to find the `mcpHub` arm, and failed once that arm moved to the message handler file. It now
reads every `.ts` in the folder. This is the second time a single-file grep went blind during a
split (the first was on the panel side, same night), so the rule is now: before splitting a file,
grep `test/` for its path.

## 7. Wave 5: the workflow generator

`src/domain/workflow-generator/index.ts` was 1765 lines and is 896. It is the one file in this
wave with a real behavioural pin: `test/test-workflow-generator.js`, 748 lines and 258 assertions,
which is why it was taken before larger files that only had smoke cover. Every step below was
verified by that suite, by `test/test-workflow-import.js` and by the shipped-VSIX checks, and each
landed as its own commit with the full gate.

| file | lines | holds |
| --- | --- | --- |
| `index.ts` | 896 | `generateWorkflowYaml` (the orchestrator), the small option getters, the delegates |
| `platformWorkflows.ts` | 260 | the platform entry point, its build steps, the quality workflow, the web base-href rule |
| `windowsPackagingSteps.ts` | 200 | Windows signing, packaging, the Inno helper and script |
| `releaseMetadataStep.ts` | 149 | the release name, version and tag templates |
| `diagnosticsSteps.ts` | 128 | the diagnostics setup script and the failure-reporting steps |
| `macosSigningSteps.ts` | 125 | macOS certificate import, post-build signing, notarization |
| `platformArtifactSteps.ts` | 120 | the per-platform artifact upload step |
| `options.ts` | 33 | `getFlutterSdkConfig` and `getIntegerOption`, shared by the orchestrator and the steps |
| `text.ts` | 8 | `capitalize` and `yamlSingleQuoted` |

Two shapes were used and both keep the pin's view of the code honest:

- A step class whose static methods are the moved bodies, with the generator keeping a private
  static delegate of the same name, so no call site in the generator changed. `this.` inside a
  moved body becomes the class name, which is the only textual difference.
- A shared helper module (`text.ts`, `options.ts`) when two or more blocks needed the same helper,
  rather than copying it into each. Its call sites in the generator use the import.

What stays, and why: `generateWorkflowYaml` is the orchestrator that decides which steps run and in
what order; it is the file's reason to exist. The small getters (`getReleaseConfig`, `getJavaVersion`,
`getNdkVersion`, `getCmakeVersion`, `getGradleCacheProvider`, `getAndroidToolsConfig`,
`shouldMakeLatestRelease`, `validateReleaseTemplate`, `configureCiNdkVersion`) are 5-30 lines each and
are read by the orchestrator and by `platformWorkflows.ts`; moving them would mean a host object
with a dozen entries and no clearer structure.

One test change came out of this wave, the third of the same kind in one night: `test-mcp-vsix.js`
read the shipped `out/domain/workflow-generator/index.js` to prove the diagnostics strings ship in
the package, and went red when those strings moved to a sibling. It now reads every `.js` in that
shipped folder. The rule to carry forward: before splitting a file, grep `test/` for its path **and**
for the built path under `out/`, because a test can read the packaged copy rather than the source.
## 8. Wave 4: the MCP catalog table

`src/mcp/catalog.ts` was 1072 lines: two validation helpers, a 21-entry declarative data table and
three lookup functions. The table was one contiguous block per category, so it split cleanly.

| file | lines | what moved |
| --- | --- | --- |
| `catalog.ts` | 72 | the file doc comment, the barrel that reassembles `MCP_CATALOG`, `findServerById`, `getCatalogCategories`, `getRequiredRuntimes` |
| `catalog/flutterDartCore.ts` | 117 | 3 entries |
| `catalog/backendDatabase.ts` | 261 | 5 entries |
| `catalog/designUi.ts` | 71 | 1 entry |
| `catalog/deviceQa.ts` | 183 | 3 entries |
| `catalog/apiNetwork.ts` | 115 | 3 entries |
| `catalog/devOpsObservability.ts` | 209 | 4 entries |
| `catalog/knowledgeResearch.ts` | 59 | 1 entry |
| `catalog/agentMemory.ts` | 65 | 1 entry |
| `catalog/validation.ts` | 15 | `required` and `isHttpUrl`, referenced by entries as `validate:` |

Two decisions worth recording.

`catalog.ts` stays a file rather than becoming a directory index. `test-mcp-vsix.js` asserts that
`out/mcp/catalog.js` ships in the package, and TypeScript resolves `./catalog` to the file, so
keeping the barrel at that path left every import specifier and the shipped path untouched.

Order is contract here: the array order drives prerequisite grouping and the wizard's listing order
within each category. The barrel spreads the category arrays in the same order the single table
had, and the pin compares the reassembled array to the snapshot entry by entry.

What the pin proves: `test/test-mcp-catalog-surface.js` records the export set, all 21 entries with
every field, the derived category order, and both lookups. Function-valued fields are recorded as
`function:<name>` markers, because a raw JSON snapshot silently drops the ten `validate` callbacks
and a split that lost one would have passed. The first run of the pin failed on exactly that,
before the split, which is how the gap was found.

One test change: `test-mcp-regression.js` probes 4 and 5 mutate catalog text (`-y` on the mobile
server, the marionette package name). Those entries now live in `catalog/deviceQa.ts`, so the probes
point there. Same entries, same expected detection, both still catch the breakage. This is the
fourth instance of the same rule: grep `test/` for a file's path and for its built path under `out/`
before splitting it, and check what the regression probes mutate as well.

## 9. Wave 4: the MCP wizard

`src/mcp/wizard.ts` was 720 lines: a `run()` orchestrator and twelve private step methods sharing
`this.output` and `this.context`.

| file | lines | what moved |
| --- | --- | --- |
| `wizard.ts` | 76 | the file doc comment, `McpWizard` with `run()`, the `McpCategory` re-export |
| `wizardSteps.ts` | 659 | `McpWizardSteps`: the twelve steps verbatim, the output channel, the three QuickPick item interfaces, the secret-notice key |

The split uses inheritance rather than delegation: `McpWizard extends McpWizardSteps`, so every step
keeps its name and arity and there is no forwarding stub. `run()` is unchanged and still the only
entry point. The alternative - a sibling class plus twelve one-line delegates - would have been a
dozen stubs that exist only to keep the pin happy, which is the pattern the brief rules out.

What the pin proves: `test/test-mcp-wizard-flow.js` drives the real `run()` with scripted answers in
a temp workspace (copilot adapter, workspace scope, pubdev-mcp, instructions skipped, gitignore
skipped) and compares the install summary, the exact `.mcp.json` written, every prompt asked, and the
method surface. The surface walk follows the prototype chain, which is what makes moving steps onto
a base class allowed while losing one is not.

Recording the snapshot caught the same trap as the catalog pin, in two more forms: JSON drops
`undefined` (so `backupPath` vanished from the summary) and drops functions. Both are recorded as
markers now. The general rule for snapshot pins in this repo: normalize what JSON cannot represent,
or the pin silently stops covering it.
## 10. Wave 4: the `mcpServers` adapters

`src/mcp/adapters/mcpServersAdapters.ts` was 189 lines: five adapters that differ only in where
their config file lives, plus one shared payload builder.

| file | lines | what moved |
| --- | --- | --- |
| `mcpServersAdapters.ts` | 17 | the barrel, re-exporting the five |
| `adapters/servers/payload.ts` | 20 | `buildMcpServersPayload`, now exported for the adapters |
| `adapters/servers/cursor.ts` | 30 | Cursor |
| `adapters/servers/cline.ts` | 30 | Cline |
| `adapters/servers/rooCode.ts` | 29 | Roo Code |
| `adapters/servers/windsurf.ts` | 34 | Windsurf / Cascade |
| `adapters/servers/antigravity.ts` | 66 | Anti-Gravity, with its two-scope comment intact |

Each file imports only the `shared.ts` helpers its own body uses, so nothing is carried along.

No new pin was needed here, and that is worth stating rather than skipping silently:
`test-mcp-hub.ts` already pins all 22 adapters - the id set and count, `resolveTarget` for both
scopes on every adapter, and `buildConfigPayload` for every adapter that has one, against a fixed
server pair. That is a stronger pin than a new surface snapshot would have been, so the rule
"pin first" was satisfied by an existing test, not waived.
## 11. Wave 4: the MCP Hub modal

`media/modules/mcpHubModule.js` was 1066 lines: 43 methods mixed onto the webview class, covering
the modal shell, the agent/server pickers, the config review, the prerequisite check and the
companion-package flow.

First slice taken: the companion flow.

| file | lines | what moved |
| --- | --- | --- |
| `mcpHubModule.js` | 915 | everything else, unchanged |
| `mcpHubCompanionModule.js` | 163 | `renderCompanionBanner`, `requestCompanionStatus`, `onCompanionStatus`, `openCompanionGuide`, `closeCompanionGuide`, `installCompanionPackage`, `saveCompanionGuideFile`, `onCompanionDone` |

The new file is a second mixin (`window.AirFlutterMcpCompanionModule`) on the same webview class, so
the methods keep their names and their `this.` call sites. Wiring is two lines: a script tag in
`panelScriptTags.ts` and a `mixinModule` call in `air-flutter.js`. No stubs, no forwarding.

Two test changes came with it, and they are the interesting part:

- `test-mcp-dom.js` loads modules by an explicit list and mixes `window.AirFlutterMcpModule` only.
  Both now include the companion module, so the DOM suite still drives the companion flow through
  the real mixin path. Without that, the suite would have failed loudly - which it did, on the first
  run, with `this.renderCompanionBanner is not a function`.
- `test-mcp-hub.ts` read `mcpHubModule.js` alone for the commands the modal sends, the stepper class
  it uses and the companion command strings. Those checks now read every `media/modules/mcpHub*.js`,
  because the strings they look for moved with the code.

Remaining in this file: the config review block (`collectConfig`, `validateConfig`, `renderReview`)
and the wizard stepper plus prerequisite check (`goToStep`, `next`, `prev`, `updateFoot`,
`checkPrerequisites`, `showPrerequisiteResult`, `submit`, `onWriteDone`) are the next two slices,
~250 lines together. Each needs the same three-line wiring and the same two test-list edits.

Second slice, same session:

| file | lines | what moved |
| --- | --- | --- |
| `mcpHubModule.js` | 612 | the modal shell, the pickers, the renderers, and the shared helpers `sendMessage`, `showToast`, `escape` |
| `mcpHubCompanionModule.js` | 163 | the companion flow |
| `mcpHubWizardModule.js` | 314 | `collectConfig`, `validateConfig`, `renderReview`, `goToStep`, `next`, `prev`, `updateFoot`, `checkPrerequisites`, `showPrerequisiteResult`, `submit`, `onWriteDone` |

`sendMessage`, `showToast` and `escape` stay in the core file on purpose: they are the modal's
shared utilities, not part of any one flow, and every mixin uses them through `this`.

The whole modal is now three mixin modules and one wiring point each. Total 1066 -> 1089 across
three files, which is the honest number: a split adds import headers and class wrappers, it does not
shrink the code. What it buys is that no single file carries three unrelated flows.

Wave 4 is complete: catalog, wizard, adapters, modal.
## 12. Wave 6 opening: a corrected coverage list, and a dead file

Wave 6's queue comes from ARCHITECTURE section 4, the list of files over 300 lines with no test
pinning them. That list was wrong, and the way it was wrong matters.

The generator matched a source file's stem as a raw substring of each test file's text. A file pinned
by a test named `test-commented-code-detector.js` (25 assertions on the detector's real behaviour)
never contains the literal string `commentedCodeDetector`, so it was listed as unpinned. The matcher
now also normalizes the test's file name, so the hyphenated name matches while prose does not: an
intermediate version that normalized the whole file text matched the words "command registry" in a
comment and wrongly credited `command-registry.ts` with a pin.

Corrected list of files over 300 lines with no test that pins them:

- `src/controllers/flutter-panel-controller/views/modals/agentScaffoldModalHtml.ts` (454 lines)
- `src/config/command-registry.ts` (318 lines)

The second one is dead code. `command-registry.ts` exports `FLUTTER_FLY_COMMANDS`,
`AirFlutterCommand`, `getCommandsByCategory`, `getAllCommandIds` and `findCommandById`, and nothing
in `src/`, `media/`, `test/` or `scripts/` imports the file or references any of those names. It
compiles to `out/config/command-registry.js` and ships inside the vsix.

It is not split, and it is not deleted. Splitting dead code is work with no behaviour to preserve,
and deleting a shipped module is a change the brief reserves for the user's decision. Logged here
and reported, with the decision left open: delete it, or keep it as a catalogue for a command
palette that was planned and never wired up.
## 13. Wave 6: the agent scaffold modal markup

`src/controllers/flutter-panel-controller/views/modals/agentScaffoldModalHtml.ts` was 454 lines: one
template literal returned by `getAgentScaffoldModalHtml()`, named by no test.

| file | lines | what it holds |
| --- | --- | --- |
| `agentScaffoldModalHtml.ts` | 27 | the composition: shell + five steps, in order |
| `agentScaffold/shell.ts` | 45 | backdrop, header, stepper bar, body wrapper |
| `agentScaffold/stepOne.ts` | 51 | target location and scope |
| `agentScaffold/stepTwo.ts` | 200 | generation mode, role archetype, pipeline ordering, custom agent builder |
| `agentScaffold/stepThree.ts` | 39 | target framework |
| `agentScaffold/stepFour.ts` | 123 | per-agent tools selection |
| `agentScaffold/stepFive.ts` | 40 | content scaffolding mode, stepper nav, closing wrappers |
| `agentScaffold/steps.ts` | 19 | the barrel |

This is the one split in the whole refactor where byte equality is the right contract, because the
output is a string a browser parses. The fragments are the original template's own lines, cut at its
`<!-- STEP n: -->` boundaries, and the pin compares the assembled result with the pre-split snapshot
byte for byte - 33,699 bytes, 451 lines.

That pin earned its keep twice during the split. The first assembly added one newline, because the
original literal begins with an empty line; the second had a fragment boundary that swallowed the
next section's comment. Both were caught by the byte comparison before anything was committed, and
neither would have been caught by a "does it contain the right ids" check.

Two commits, because the first pass produced a 430-line `steps.ts` that was barely smaller than the
file it replaced. One file per step brings the largest fragment to 200 lines.
## 14. Wave 6: files that stay whole, and why

Not every file over 300 lines has a seam in it. This section records the ones that do not, so the
next person does not re-open the question, and so a line count is never mistaken for a reason.

`media/modules/agentScaffoldModule.js` (428 lines) stays one file. It is a class with exactly two
methods, and the first - `initAgentScaffoldModal` - is about 400 lines of wiring inside one function
body: `ROLE_METADATA`, `setStep`, `updateCustomBuilderVisibility`, `renderPipeline` and the tools
state are all locals in that body, and the click handlers close over them. Extracting a group would
mean turning those locals into parameters or a state object, which is a rewrite of the code rather
than a move of it. The brief allows splits that preserve behaviour exactly; this one could not be
done that way.

What it gets instead is a pin, `test/test-agent-scaffold-module-dom.js`, 16 checks that drive the
real markup and the real module: the stepper forward and back, the team-mode guard refusing to
advance below two roles and showing its error toast, the step-4 tools refresh, the location radio
revealing the path row, browse posting to the host, and close. Before it, the only thing any test
said about this file was that it appears in the script order. Anyone who does want to split it later
now has something to prove the split safe against.

The standard this section sets for the rest of wave 6: split where a seam exists, document where it
does not, and never manufacture a seam to lower a line count.
## 15. Wave 6: the app identity modal

`media/modules/appIdentityModule.js` was 386 lines and 16 methods: the modal wiring, a render half,
and a plan-and-apply half.

| file | lines | what moved |
| --- | --- | --- |
| `appIdentityModule.js` | 256 | init, open, the render half, `bindClick` |
| `appIdentityApplyModule.js` | 140 | `requestPlan`, `renderPlan`, `setAllSelected`, `applyIdentity`, `renderApplied`, `renderEditsError` |

The seam was real: the apply half reads the two inputs, posts `planAppIdentity`, renders the plan
list and posts `applyAppIdentity`, and it shares no locals with the render half. The module-level
`PLATFORM_ORDER` and `PLATFORM_LABELS` stay with the render half, which is the only part that uses
them.

No new pin was needed. `test-app-identity-dom.js` renders the real panel HTML, inlines every script
the panel emits in order, and drives the modal - it already asserted "typing posts planAppIdentity",
"plan carries the selected platforms", "plan count reflects changes" and "Apply posts
applyAppIdentity". Because it loads the panel's own script tags, adding the mixin to
`panelScriptTags.ts` put the moved code under that test with no test edit at all. This is the
cleanest coverage pattern in the repo and worth copying for any media module split.
## 16. Wave 6: the modal stylesheet

`media/css/modals.css` was 1356 lines: the modal dialog and form controls, the network and screen
state lab, the agent scaffold UI, and the mirroring setup modal.

| file | lines | what it holds |
| --- | --- | --- |
| `modals.css` | 901 | dialog, form controls, workflow import, local machine reference, proxy lab |
| `modals-components.css` | 455 | the agent scaffold UI and the mirroring setup modal |

CSS has a hazard that a source split does not: cascade order. Two rules of equal specificity are
decided by which sheet comes later, so moving rules to a new file can change rendering without
changing a single declaration. Two things make this split safe, and both are checkable:

- The moved block is the original file's **tail**, so loading the new sheet immediately after
  `modals.css` reproduces the original order exactly. Head and tail concatenate to the original file
  byte for byte, and the script asserts that.
- Each half is brace-balanced on its own, checked before writing, so no rule was cut in two.

The panel head pin caught the change and refused it, which is what it is for. Before updating its
hash I proved the difference was exactly the new `<link>`: removing that one line from the generated
head reproduces the previous hash, `d62c7c91...`, exactly. That is the standard for touching a
recorded hash - show that the diff is the intended one, then record it.

### The wiring mistake this split exposed

`modals-components.css` was committed wired into the panel's `<link>` tags but **not** into
`panelCssFiles`, the list the panel also concatenates into `<style id="air-flutter-bundled-css">`.
That matters more than it sounds: the DOM suites (`test-app-identity-dom.js`, `test-mcp-dom.js`)
strip every `<link rel="stylesheet">` before running, so the bundle is the only stylesheet path they
exercise. The moved rules were present for a real browser through the link and absent from every DOM
test, and no test noticed because none of them asserts a computed style from that block.

Both split stylesheets are now in the bundle list as well as the link list, each immediately after
its parent file. The general rule, added to the gate checklist: when a CSS file is split, wire the
new file into **both** load paths, and confirm by reading the generated bundle, not just the head.

`media/css/icon-splash.css` then split the same way: 1527 -> 1060, with the 467-line tail in
`icon-splash-assets.css`. Tail split again, so the cascade order is unchanged, and the head-and-tail
concatenation is byte-identical to the original file.

### The two compat views stay whole

`media/modules/compat/compatAuditView.js` (336 lines) and `media/modules/compat/compatConfigView.js`
(353 lines) are the last wave-6 media files that only the panel order pin named. Neither has a seam:

- `compatAuditView.js` is a class whose work happens inside one `initCompatDoctorModal()` body. The
  tab wiring, the diff preview modal, the configurator listeners, the apply-diff handler, the cards
  and the issue list all close over the same element lookups. Extracting a group means turning those
  lookups into parameters.
- `compatConfigView.js` is one `populateVersionConfigurator(report, availableVersions, rules)`: it
  fills five selects, then computes a diff per ecosystem, then renders. The phases share the selected
  values and the report; splitting them means a state object threaded through, which is a rewrite.

Both stay, and the reason is written here rather than left to be rediscovered. They are the same
class of file as `agentScaffoldModule.js`: long single functions where the line count comes from
wiring, not from separable concerns.

## 17. The panel had to carry its stylesheets again

**File touched:** `src/controllers/flutter-panel-controller/views/panel/panelDocumentHead.ts`,
`src/controllers/flutter-panel-controller/views/panel/panelCssBundle.ts` (new),
`src/controllers/webview/inlineCss.ts` (new), `scripts/build-panel-css.js` (new),
`src/controllers/flutter-panel-controller/views/troubleshootingHtml.ts`,
`src/controllers/sidebar-controller/sidebarHtml.ts`

### The symptom

Opening the panel in the Antigravity IDE painted half a panel: the frame, the
masthead and the tab strip were there, but the buttons were browser defaults,
the icons were missing, the headings were at their default sizes, and the
"Loading Air Flutter" line sat in the text flow at the top of the panel instead
of over it.

### The cause

Every one of those symptoms is a rule the panel did not have:

| what was missing | where the rule lives |
| --- | --- |
| `.link-btn`, `.icon-btn` | `media/css/theme.css` |
| `.panel-initial-loading` (the overlay) | `media/air-flutter.css` |
| `.ff-section-head h2` (the heading size) | `media/css/theme.css` |
| the icon classes | `media/vendor/fontawesome/css/all.min.css` |

The rules that were present - the frame, the gradient masthead, the tab strip -
are exactly the ones the **inline critical block** carries (`media/css/critical.css`,
built by `tools/build-critical-css.js`). So the panel was painting with the
inline block and nothing else: the thirty `<link rel="stylesheet">` tags in the
head were being ignored.

The head changed shape during this refactor. Before it, the panel concatenated
every sheet into `<style id="air-flutter-bundled-css">` and linked them as
well, so a host that served no stylesheet still painted the whole design. The
refactor replaced that with "inline the 22 KB critical subset, link the other
thirty sheets", which is a fine trade in a host that serves them and a broken
panel in a host that does not.

A host that does not serve them is not exotic. A `.css` request answered with
`text/plain` is downloaded and then ignored by Chromium in standards mode
(`cssRules.length === 0`), and a webview resource answered with 401/404 is
ignored as well. Both are host-side conditions the extension cannot see, and
both look exactly like this: the inline rules paint, the linked ones do not.

The panel head also declared no content security policy, so it inherited
whatever the host applies by default. The sidebar declared one all along
(`style-src ${webview.cspSource} 'unsafe-inline'`), which is why the sidebar
kept its design while the panel lost it.

### The fix

- `scripts/build-panel-css.js` generates `media/css/panel.bundle.css`: the
  thirty sheets in cascade order, copied verbatim, with the relative font paths
  rewritten to the bundle's own folder. `npm run build:panel-css` regenerates
  it, and `vscode:prepublish` runs it.
- The panel head inlines that bundle and links no stylesheet at all. The
  critical block stays in front of it: it is the first-paint subset and the
  safety net for an install whose bundle file is missing.
- The font paths in an inlined sheet resolve against the document, not against
  `media/css`, so `src/controllers/webview/inlineCss.ts` rewrites them to
  absolute webview URIs.
- The panel, the guide and the sidebar each declare a content security policy,
  so the host is never left to apply one of its own.
- The guide carries its vendored grid and icon font in the document for the
  same reason, and the sidebar carries the brand faces with its own stylesheet.

### The gate this adds

`test/test-panel-self-styled.js` renders the panel document with **no network
at all** and asserts the design is there: the loading overlay is `position:
fixed`, `.link-btn` is 10.5px with no border, `.icon-btn` is an inline flex
control, the section heading is 18px, the empty-state copy is 12px, the
masthead paints the brand gradient, and the icon classes and `@font-face` rules
travel with the document. It also fails when the committed bundle no longer
matches its sources.

The rule this leaves behind: **a webview that must look the same everywhere
carries its stylesheets in the document.** A linked stylesheet is a dependency
on the host, and the host is not ours to fix.
