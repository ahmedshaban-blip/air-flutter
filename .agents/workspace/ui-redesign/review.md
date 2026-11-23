# Code Review — ui-redesign

## Scope reviewed
All changed CSS sheets, the three HTML-generating TS files (font loader + anti-FOUC fallbacks),
`DESIGN.md`, and the regenerated `media/sidebar.css`.

## Findings

### Blockers / Majors
None.

### Minors (accepted)
1. **Feature sheets keep their small uppercase labels.** The approved label policy (reduce
   uppercase) was applied to the shared sheets (`theme.css`, `components.css`, `panel-nav.css`,
   `modals.css`) and `sidebar/base.css`, where the "eyebrow on everything" texture lived. The
   per-feature sheets keep their dense uppercase field labels because they are functional at
   ~9.5–11px and changing them in bulk carried more regression risk than visual gain. Left as a
   deliberate, documented scope boundary.
2. **`color-mix()`** is used for a handful of hover/tint values (device rail glow, option tint,
   section washes). It is supported by the Chromium engine VS Code webviews ship; the previous
   code already used `color-mix()` in `modals.css`, so this is not a new dependency.
3. **`.device::before` rail** is decorative; it duplicates the semantic meaning already carried
   by `.dot` and `.device-state`, so no information is lost if it fails to render.

### Verified
- All host-contract identifiers unchanged.
- Both themes authored from the same semantic token names.
- Reduced-motion and `[hidden]` invariants intact.
- No stray legacy hex remains outside the new palette.

## Verdict
Approved — no Blocker or Major findings; no fix loop required.
