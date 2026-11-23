# Security Report — ui-redesign

**Verdict: N/A (no security surface changed).**

This feature is presentation-only. Concretely:

- No `postMessage` payloads, command ids, or element ids changed — the host↔webview contract is
  byte-identical (verified by `npm run test:mcp`, `npm run test:workflow`, and the icon-splash
  DOM suites, all of which exercise the real panel markup).
- No CLI spawning, file I/O, credential handling, or MCP config writing was touched.
- No new dependency was added, so no supply-chain surface change.
- The CSP in `sidebarHtml.ts` / `panelHtml.ts` is unchanged; only the Google Fonts *family list*
  inside the already-allowlisted `fonts.googleapis.com` URL changed. No new remote origin.
- No new inline script was introduced.

Nothing to remediate.
