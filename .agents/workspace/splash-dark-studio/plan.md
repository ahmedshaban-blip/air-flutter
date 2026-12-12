# Splash Dark Studio — Implementation Plan

Status: **awaiting user approval — no code written yet.**
Feature: Give the splash studio's **Dark** mode the same rich editing surface the **Light** mode already has (background image, artwork upload, artwork scale, corners), instead of the raw pubspec `_dark` path text fields it has today.

## Decisions (locked via grilling Q1–Q19)

| # | Decision |
|---|----------|
| Q1 | No new tab. Everything stays inside the existing `icon-splash` tab, inside the splash section. Label unchanged. |
| Q2 | Dark is **light-first with overrides**: any dark value left unset falls back to light (matches `flutter_native_splash`). |
| Q3 | Promote the existing **Preview theme** Light/Dark radio to drive the **whole editing pane**, not just the previews. |
| Q4 | "Size" = artwork **scale slider** (20–100%) + **corner controls** (Original / Uniform / Custom %-grid), same as light. |
| Q5 | Dark uses a **single transform for all platforms** (no per-platform split). |
| Q6 | Move `color_dark` / `background_image_dark` / `image_dark` out of the "All splash options → Dark mode" drawer into the **main splash control column**. One editor per value — no duplicates. |
| Q7 | Dark gets real **upload buttons** for background image and logo (not just path text). Values still written to `background_image_dark` / `image_dark`. |
| Q8 | State mirrors with a `splashDark*` prefix (flat), no nested restructure. |
| Q9 | Unset dark controls show an **"Inherited from light"** hint + a **Reset to light** action; leaving untouched keeps the pubspec `_dark` key omitted. |
| Q10 | Dark artwork gets exactly light's scale + corner controls, applied to the dark source image. |
| Q11 | **Do not fix** the pre-existing dead light `splashPlatformTransforms` wire payload (separate bug). |
| Q12 | Dark is **fully baked**: a real dark PNG is generated (per platform), so `SplashAssetRecord` + handler record gain dark transform fields. Not preview-only. |
| Q13 | If no dark logo is uploaded, bake the **light logo with the dark transform** into `image_dark`, so the dark slider is never a no-op. |
| Q14 | Keep `data-splash-key` / `data-splash-for` attributes on relocated fields; update the two affected tests' scope assertions; add new assertions for inline dark controls. No duplicated editors. |
| Q15 | No new tab, no new sidebar entry. Confirmed in-place. |
| Q16 | Host storage: **flat** `splashDarkScale / splashDarkCornerMode / splashDarkUniformRadius / splashDarkCornerRadii` alongside the light fields. |
| Q17 | Leave the dead light `splashPlatformTransforms` behavior untouched; add a one-line `shortcut:` comment at the send site marking it dead-on-the-wire. |
| Q18 | Gate: `npm run compile` = 0, `npm run test:icon-splash` green incl. the two edited suites. No `build:sidebar-css` (panel CSS only). |
| Q19 | Write this plan, stop for review, then implement. |

## Facts established (from code inspection)

- **Dark fields are generic option fields today.** `color_dark`, `background_image_dark`, `image_dark`, `branding_dark` exist only as `[data-splash-key]` DOM fields rendered by `splashOptionField(...)` in `src/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml.ts` (Dark-mode group ~L641-657). `collectSplashConfig()` (`media/modules/iconSplashModule.js:1522`) serializes any touched `[data-splash-key]` verbatim — there is **no key-specific code and no state** for the `_dark` variants.
- **No upload handler for dark.** Splash file inputs: `#splashFileInput` → `commitIconStudioSource('splash', …)` (`iconSplashModule.js:524-526`); `#splashBackgroundFileInput` → `commitIconStudioSource('splash-background', …)` (`:527-538`). Both single-slot, light only.
- **Transform model is webview-only for per-platform.** `iconStudioState.splashScale/splashCornerMode/splashUniformRadius/splashCornerRadii` + `splashPlatformTransforms` (`:43-53`); `resolveSplashTransform(platform)` `:2557`, `setSplashTransform` `:2590`, `syncSplashTransformControls` `:2713`.
- **Wire payload** `applySplashStudio` (`iconSplashModule.js:2914-2934`) sends `record: { useAppIcon, splashScale, splashCornerMode, splashUniformRadius, splashCornerRadii, splashPlatformTransforms, artworkBase64 }`. `splashPlatformTransforms` is **dropped** by the host.
- **Host side.** `persistSplashRecord` (`src/controllers/flutter-panel-controller/handlers/panelIconSplashHandler.ts:347-381`) types/writes only the flat light fields. `SplashAssetRecord` (`src/domain/icon-splash-studio/index.ts:395-417`) has one flat transform, no theme dimension. Pubspec writer `serializeSplashConfig` (`index.ts:1420-1470`) already emits all `_dark` keys; dark-colour mirroring defaults at `index.ts:1586-1590`.
- **Preview already understands dark reads.** `getSplashPreviewConfig` (`iconSplashModule.js:2100-2154`) picks `color_dark` / `android_12.color_dark` / `icon_background_color_dark` / `branding_dark` from DOM. Only `splashPreviewTheme` (`:58`) is theme state.

## Files to change

### 1. `src/controllers/flutter-panel-controller/views/tabs/iconSplashViewHtml.ts`
- Main splash control column: add a **dark control block** shown when Preview theme = Dark, containing: Splash background (dark) color row, Background image (dark) upload + fit, artwork upload (dark logo), artwork scale slider, corner controls. All carry `data-splash-key` / `data-splash-for` ids so existing config serialization still works.
- Add per-control **"Inherited from light"** hint + **Reset to light** button.
- Remove `color_dark`, `background_image_dark`, `image_dark` from the Dark-mode option group `splashOptGeneral` (keep `branding_dark` there — branding is out of scope for this pass). Update the group's `detail` copy.
- Wire the Light/Dark `splashPreviewTheme` radios to toggle the new dark block vs the light block.

### 2. `media/modules/iconSplashModule.js`
- `iconStudioState` defaults (`:43-58`): add `splashDarkScale`, `splashDarkCornerMode`, `splashDarkUniformRadius`, `splashDarkCornerRadii`, `splashDarkArtwork`, `splashDarkBackgroundImage`, `splashDarkBackgroundFit`, plus raw `color_dark`/`image_dark`/`background_image_dark` path holders.
- New `resolveSplashDarkTransform()` (single transform, all platforms); dark counterparts of `setSplashTransform` logic and control sync.
- Upload handlers routing to dark artwork / dark background via `commitIconStudioSource('splash-dark', …)` / `('splash-background-dark', …)`.
- `getSplashPreviewConfig` (`:2100-2154`): read the new state values for dark instead of only DOM path fields (keep DOM field as the published-path writer, kept in sync).
- `syncSplashPreviewTheme` (`:2346`): also toggle the dark control block visibility.
- `collectSplashBakedAssets` (`:2460-2466`): bake the dark asset (dark logo, or light logo + dark transform when no dark logo — Q13) per platform; add `darkLegacyIos` / `darkAndroid12` outputs.
- `applySplashStudio` payload (`:2914-2934`): add `darkImageBase64`, `darkAndroid12ImageBase64`, `darkAndroid12ImageSize`, `splashDarkBackgroundImageBase64`, and `record.splashDark*` transform fields.
- One-line `shortcut:` comment at `:2931` marking `splashPlatformTransforms` dead on the wire (Q17).
- Ensure the dark `image_dark` / `background_image_dark` DOM path fields receive the generated path when an upload is used.

### 3. `src/controllers/flutter-panel-controller/handlers/panelIconSplashHandler.ts`
- `persistSplashRecord` record type (`:350-357`): add `splashDarkScale?`, `splashDarkCornerMode?`, `splashDarkUniformRadius?`, `splashDarkCornerRadii?`, `darkArtworkBase64?`.
- Build `assetRecord.splashDark*` (flat, Q16); pass `darkArtworkBase64` + dark background into `saveSplashRecord`.

### 4. `src/domain/icon-splash-studio/index.ts`
- `SplashAssetRecord` (`:395-417`): add flat `splashDarkScale / splashDarkCornerMode / splashDarkUniformRadius / splashDarkCornerRadii` (all optional).
- `saveSplashRecord` upload options: accept dark artwork + dark background base64, persisted alongside the light pair.
- Ensure generated dark PNGs are written and their paths flow into the `image_dark` / `background_image_dark` pubspec keys (already supported by `serializeSplashConfig` `:1420-1470`).

### 5. Tests
- **Edit** `test/test-icon-splash-options-dom.js`: `expected` key list (`:48-59`) and group assertions (`:35-38`) no longer find the three moved keys in `#splashOptionsPanel`; re-point the scope / drop the moved keys from that panel's expectations.
- **Edit** `test/test-icon-splash-preview-geometry.js` (§9 `:262-318`): `color_dark` / `android_12.color_dark` / `branding_dark` lookups still valid via `data-splash-for`/`data-splash-key`; adjust any `#splashOptionsPanel`-scoped lookup.
- **Add** `test/test-icon-splash-dark-studio.js`: dark control block visibility follows the theme radio; dark scale/corners state mirror; dark asset baked from dark logo **and** from light logo when no dark logo (Q13); reset-to-light clears the value and omits the pubspec key; inheritance hint present.
- Register the new test in the `test:icon-splash` script in `package.json`.

## Verification gates
1. `npm run compile` exits 0, zero TS errors.
2. `npm run test:icon-splash` green, including the two edited suites and the new dark-studio suite.
3. No `npm run build:sidebar-css` needed (panel CSS, not a sidebar partial). If `media/css/icon-splash.css` is edited, plain edit only.

## Out of scope (named, not built)
- Fixing the dead light `splashPlatformTransforms` persistence (pre-existing bug, Q11).
- Per-platform dark transform split (Q5: single transform).
- `branding_dark` upload UI (stays a raw option field).
- Any new tab, sidebar entry, or command contribution.
- Full-width dark **background image** fit beyond what light offers (reuses light's fit model).

## Risks
- Relocating the three fields touches two existing DOM tests; if their scope assumptions run deeper than the key list, additional assertions may need re-pointing.
- Dark asset generation doubles baked PNG work on apply; acceptable (canvas bake is cached per artwork+transform).
- `SplashAssetRecord` gains fields — old saved records lack them; all new fields optional and default to light/inherited so old records hydrate unchanged.
