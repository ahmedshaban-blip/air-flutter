# Requirements — UI Redesign (ui-redesign)

## Goal
Redesign the entire visual layer of the Air Flutter extension — **colors, typography, geometry, and component styling** — across both webview surfaces:

1. **Panel webview** (`src/controllers/flutter-panel-controller/views/**` markup + `media/css/*.css`)
2. **Sidebar webview** (`media/sidebar.js` markup + `media/css/sidebar/*.css` → generated `media/sidebar.css`)

## Hard Constraints (LOCKED)
- **Zero logic change.** No edits to `src/**/*.ts` behavior: no command ids, no `postMessage` keys/payloads, no element `id`s, no handler logic, no controller flow.
- **Host–Webview contract preserved:** every element `id` and message key stays byte-identical. Markup may only gain classes/attributes/static wrapper elements — never lose or rename ids/classes that JS or tests query.
- **Both themes first-class:** light + dark, driven by `html.dark-mode` / `body.dark-mode` (panel) and `body.vscode-dark` (sidebar). Keep those selectors.
- **Offline-safe:** every font stack terminates in a system face; fonts load via the existing non-blocking Google Fonts `media="print"` pattern.
- **Generated artifact discipline:** `media/sidebar.css` is generated from `media/css/sidebar/*.css`; edit partials and run `npm run build:sidebar-css`.
- **Test-invariant CSS must survive** (verified in `test/`):
  - `theme.css` contains `[hidden] { display: none !important; }`
  - `html { background: var(--paper) }`
  - `html.dark-mode` supported; `body.dark-mode` declares `color-scheme: dark`
  - reduced-motion block excludes `.panel-initial-loading-spinner`
  - `.ff-shell` present in embedded CSS
- Preserve token **names** (`--paper`, `--ink`, `--accent`, `--ok/--warn/--err`, `--well*`, `--font-sans`, `--font-mono`, `--ease`, `--rule`, `--rule-strong`, `--muted`, `--ink-soft`, `--surface`, `--surface-2`) — only their **values** change, plus additive tokens.

## Out of Scope
- Any `.ts` logic, command registry, MCP adapters, domain services.
- README/CHANGELOG. `DESIGN.md` will be updated to document the new system (doc, not logic).
- Functionality, layout density targets, or responsiveness breakpoints (kept as-is).

## Success Criteria
- `npm run compile` → 0 errors.
- `npm run build:sidebar-css` regenerates bundle.
- Targeted CSS/DOM test suites stay green (`test:icon-splash`, `test:mcp` DOM, `test:workflow` DOM, theme/FOUC/spinner tests).
- No hardcoded legacy-palette hex remains outside the token files (swept and replaced).
- Both themes readable: body text ≥ WCAG AA on `--paper`.
