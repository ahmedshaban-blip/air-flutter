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

## 3. Splits skipped

- **`media/modules/iconSplashModule.js` stops at 557 lines on purpose.** After sixteen
  splits it holds `initIconSplash` (a single 472-line method that wires every control in
  the icon and splash studio), `renderIconStudio` (its render counterpart),
  `generateDensityIcons` and the `ICON_APPEARANCES` constant. What is left is the studio's
  lifecycle, not a bundle of concerns, so the file is finished: 557 lines, 89% below its
  5212-line baseline, with thirteen stage modules under `media/modules/iconSplash/`
  (icon conversion, splash options, icon transforms and appearance, splash preview, dark
  mode, icon inspection, icon source, splash transform and bake, icon preview drawing,
  gradient editor, icon export, record hydration, splash studio, icon paint, studio apply,
  splash source). Breaking `initIconSplash` up would mean rewriting one method body into
  named bind groups rather than moving a contiguous block: still behaviour-preserving in
  principle, but a different class of change that needs its own approval, and the Definition
  of Done allows a documented skip. If it is ever done, do it group by group with the same
  gate.

- **`src/domain/icon-splash-studio/index.ts` stops at 321 lines on purpose.** After six
  splits it holds only the orchestration that has to see the whole operation at once:
  `applyIconStudio`, `prepareSplashStudio` and `validateConvertedIcon`. Everything they call
  now lives in sibling files - types.ts 490, config-writers.ts 529, native-writers.ts 342,
  discovery.ts 288, state.ts 204, backups.ts 131, constants.ts 28 - reachable through the
  chain Service -> Backups -> Native -> Config -> State -> Base. The public class and every
  method name are unchanged, which is what the domain surface pin checks. Splitting the
  orchestration further would mean rewriting one method body into call sequences, the same
  class of change that was declined for `initIconSplash`.

- **`FlutterPanelController.ts` stops at 1204 lines on purpose.** After three splits it keeps
  the webview lifecycle and `openFlutterPanel`, a 674-line method whose body is the 169-case
  message dispatch, plus the small command registration around it. The three bases under it
  hold the focused concerns: FlutterPanelControllerDelegates 231 (38 handler delegates and the
  23 handler fields), FlutterPanelControllerHelpers 374 (localhost bridge, flutter CLI
  wrappers, status reporting, recording) and FlutterPanelControllerDeviceOps 713 (connect,
  disconnect, refresh, mirroring). The dispatch stays because splitting it means turning the
  switch into a routing table and moving each case body into a named method - a method-body
  rewrite rather than a block move, on the one path every webview command goes through. It is
  left for the user to decide, with `test/test-panel-controller-surface.js` pinning all 169
  command labels so a future split can prove nothing was dropped.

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
