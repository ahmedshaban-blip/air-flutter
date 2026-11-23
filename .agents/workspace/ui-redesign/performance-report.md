# Performance Report — ui-redesign

**Verdict: PASS (no measurable regression expected; benefit in two places).**

- Zero JavaScript added. No new listeners, timers, or DOM nodes in the hot path.
- **Reduced** style cost: the status rail / glass edge / group rules are pure CSS pseudo-elements,
  not extra elements.
- Two font families replaced one superfamily + one accent colour swap. Barlow + Barlow Semi
  Condensed + JetBrains Mono are requested through the existing single non-blocking Google Fonts
  request (`media="print" onload`), so first paint is unaffected; offline falls back to system
  faces exactly as before.
- All gradients/glows were deliberately avoided; no `backdrop-filter` was added (the modal scrim
  blur was already present).

## Not measured
- Lighthouse / render timing on the real extension host: **NOT MEASURED** — the webview requires
  the VS Code host; the offline JSDOM harnesses do not measure paint. No claim is made about
  first-paint deltas.
