# Context Pack: Full Visual & Color Redesign (ui-redesign)

## Executive Architectural Summary
- **Selected Path**: Path B (Existing UI) — presentation-only restyle.
- **Target State**: No state/logic change. Webview stays stateless; only CSS tokens/values, sheet
  contents, and additive markup changed.
- **Identity**: "Signal Deck" — cool platinum (light) / blue-black rack face (dark), one teal
  signal, amber warning, red failure.
- **Type**: Barlow Semi Condensed (heads) + Barlow (body) + JetBrains Mono (machine data).
- **Data Source**: N/A.

## Approved Changes & Contracts
- **Contract (frozen, verified)**: every element `id`, `data-*` hook, and `postMessage` key is
  byte-identical. No handler, command, or dependency touched.
- **Source of truth**: `media/css/theme.css` (panel) and `media/css/sidebar/base.css` (sidebar);
  `media/sidebar.css` regenerated from the six sidebar partials.
- **Sweep**: 68 legacy hexes remapped across 27 sheets; no legacy palette value remains outside
  the new palette (plus `#fff` on danger/accent fills, intentional).
- **Approved Packages**: None.
- **Native Permissions**: None.
- **Local DB Migrations**: None.

## Active Findings & Open Issues
- Gate 1 (direction) and the label-policy decision were approved by the human.
- Gate 2 (architecture) is trivially satisfied: no architectural change.
- Awaiting **human final acceptance**.
- Open follow-up question: extend the reduced-uppercase label policy into the per-feature sheets?
- Not measured: pixel diff (no visible desktop for the screenshot tool); `flutter analyze` (N/A —
  this repo is the TS extension, not a Flutter app).
