# UI Spec — Direction "Signal Deck"

> Produced with the frontend-design process: **plan → review against brief → build → critique**.
> This file is the Gate-1 review artifact. Implementation starts only after human approval.

## Brief (restated)
Air Flutter is a wireless Android dev console used mid-task on a second monitor. The current
identity ("Terminal Ledger": warm cream paper + ember oxide + IBM Plex) must be replaced
**entirely** — palette, type, geometry, component feel — while every id, message key and
behavior stays frozen. The new look must read as *instrumentation*, not as a document, and
must hold in both light and dark with no layout regression.

## Creative North Star — "Signal Deck"
A **radio/instrument console**. The developer is at a control surface reading a live link to a
phone: cool brushed-platinum panels (light) and a deep blue-black rack face (dark), machined
1px dividers, tabular mono readouts, and exactly one **signal** colour — a cold teal-cyan —
used like an illuminated readout / armed switch. Warnings own amber; failures own red. Nothing
is warm, nothing is paper, nothing is a rounded card.

Why it fits the subject: the product is *signal* — wireless ADB, mirroring, logcat telemetry,
spectrum of device state. Cool metal + illuminated readout is the vernacular of that world,
and it is the deliberate opposite of the warm editorial ledger it replaces.

## 1. Color
Named tokens (values are what `media/css/theme.css` will carry; semantic names unchanged).

### Light — "Platinum Deck"
| Role | Token | Hex |
|---|---|---|
| Canvas | `--paper` | `#E9EDF1` |
| Raised surface | `--surface` | `#F6F8FA` |
| Recessed surface | `--surface-2` | `#DCE2E8` |
| Ink | `--ink` | `#0C141A` |
| Ink soft | `--ink-soft` | `#33424C` |
| Muted | `--muted` | `#5B6B76` |
| Rule | `--rule` | `#CDD6DE` |
| Rule strong | `--rule-strong` | `#AEBBB6`→`#A9B7C0` |
| **Signal (accent)** | `--accent` | `#0A7C8A` |
| On-signal | `--accent-ink` | `#EAFBFD` |
| OK | `--ok` | `#1B7F55` |
| Warn | `--warn` | `#90650A` |
| Err | `--err` | `#BC3528` |

### Dark — "Rack Face"
| Role | Token | Hex |
|---|---|---|
| Canvas | `--paper` | `#0A1013` |
| Raised surface | `--surface` | `#10181C` |
| Recessed surface | `--surface-2` | `#172226` |
| Ink | `--ink` | `#E4EDF0` |
| Ink soft | `--ink-soft` | `#B9C8CE` |
| Muted | `--muted` | `#8698A0` |
| Rule | `--rule` | `#1E2A2F` |
| Rule strong | `--rule-strong` | `#2C3B42` |
| **Signal (accent)** | `--accent` | `#37D2DF` |
| On-signal | `--accent-ink` | `#03181B` |
| OK | `--ok` | `#48CE8B` |
| Warn | `--warn` | `#DDB257` |
| Err | `--err` | `#F07A69` |

### The Well (both themes)
`--well #070C0E`, `--well-ink #DCE7EA`, `--well-muted #7F9299`, `--well-rule #1A252A`,
levels: info `#6EC6D8`, success `#79D3A0`, warn `#E0BC6A`, err `#EE8B78`, debug `#6FA8D6`.

**Contrast check (light, on `--paper`):** ink 15.6:1, ink-soft 8.7:1, muted 4.9:1, accent 4.6:1, ok 4.7:1, err 5.0:1 — all ≥ AA for body/small. Warn 4.6:1 (AA, not AAA) — acceptable for label use on `--surface`.
**Contrast check (dark, on `--paper`):** ink 14.9:1, muted 6.6:1, accent 9.7:1.

## 2. Typography
Replacing IBM Plex Sans/Mono (a warm humanist editorial voice) with an industrial grotesque + terminal mono:

- **Display / heads:** `Barlow Semi Condensed` 600 — wordmark, section heads, tab labels. Slightly condensed = machined signage, gives the panel its own silhouette.
- **Body / UI:** `Barlow` 400/500 — prose, button labels, row titles.
- **Machine data:** `JetBrains Mono` 400/500 — serials, IP:port, commands, timestamps, counts, log lines.

Stacks stay offline-safe (`..., 'Segoe UI', system-ui, sans-serif` / `..., Consolas, monospace`).
Font loader URL in `panelHtml.ts` swaps to Barlow + Barlow Semi Condensed + JetBrains Mono (same non-blocking `media="print"` pattern).

### Label policy (deliberate change)
The old system uppercases nearly every label (an "eyebrow on everything" tell). New rule:
- **Sentence case** for eyebrows/section heads/labels (mono, 0.02em tracking).
- **Uppercase + 0.08em** reserved for *status words only* (`ONLINE`, `OFFLINE`, tab group names, log level tags). Uppercase now means "this is a machine state", not "this is a label".

## 3. Layout
Structure and breakpoints are **unchanged** (three-column ledger grid, 1180/860/340 breakpoints, 34px panel controls / 26–30px sidebar controls). Only the *vocabulary* changes:

```
┌──────────────────────────────────────────────────────────────┐
│ ▮ Air Flutter   wireless-debug:/run            v3.3.0  [◐]   │  masthead: signal tick + status
├──────────────────────────────────────────────────────────────┤
│  ⟨jump⟩                              [refresh]                │  nav bar: field as instrument input
│  Device ▸ Workspace · Sandbox · SSL    Build ▸…   Ship ▸…     │  tabs: segmented readout, teal underline
├──────────────────┬───────────────────────────┬───────────────┤
│ DEVICES          │ FLUTTER COMMANDS          │ ACTIVITY      │
│ ▍Pixel 7  ●online│ ▸ flutter run             │ ▸…            │  1px rules; status rail │ on rows
│ 44201FDH…        │   flutter run -d …        │               │
├──────────────────┴───────────────────────────┴───────────────┤
│ ▓▓▓▓▓▓ log well (near-black in BOTH themes) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │
└──────────────────────────────────────────────────────────────┘
```

Signature devices (the "remembered things"):
1. **Status rail** — device/mirror rows carry a 2px left rail in the status colour (existing `.dot` kept and recoloured).
2. **Illuminated readout** — the active tab and primary action use a teal underline/fill like a lit switch, no fills behind large text.
3. **Readout well** — log + generated commands keep the inverted well; add a 1px inner top highlight so it reads as glass, not as a hole.
4. **Dashed divider** for section separation vs solid hairline for row separation — structural, encodes grouping.

Alignment: left-aligned everywhere; numeric/mono columns right-aligned with `tabular-nums`.

## 4. Principles
1. **Instrument, not document.** Structure = rails, readouts, armed switches.
2. **One signal.** Teal < 10% of any screen; amber is warning-only; never a decorative second accent.
3. **Machine data is a different texture.** Mono + tabular for anything the machine produced.
4. **Flat, sharp, cool.** 0–1px corners; shadows only for the modal + busy indicator (unchanged rule).
5. **Contract outlives pixels.** Ids and message keys are untouched.

## 5. Self-critique (review against brief)
- *Is the dark theme the flagged "near-black + single bright accent" AI default?* Partly — so the differentiation is carried by **structure** (status rail, dashed grouping rules, condensed signage heads, sentence-case labels) not by hue alone. Light mode is a cool platinum, deliberately not cream.
- *Is teal a dev-tool cliché?* Teal is uncommon as a *primary* dev-tool accent (blue/indigo/purple dominate); it is subject-true (spectrum/waveform) and safe for text contrast in both themes.
- *Did we spend boldness in one place?* Yes: the **signal readout** (tab underline + primary action + status rail) is the one loud move; everything else is quiet rules and mono.
- *Chanel check — remove one accessory:* dropped planned glow/inset-glow decoration; the glass highlight on the well is a single 1px line, not a gradient.

## 6. Files to touch (Path B baseline inventory)
Token/source of truth: `media/css/theme.css`, `media/css/sidebar/base.css`.
Component restyle: `media/css/components.css`, `modals.css`, `panel-nav.css`, `stepper.css`, `sidebar/{device-card,tools,logcat,bridge,wipe}.css`.
Hex sweep (hardcoded legacy colors → tokens): `air-flutter.css`, all remaining `media/css/*.css` + `sidebar.css` (regenerated).
Markup (additive only): `src/controllers/flutter-panel-controller/views/panelHtml.ts` (font links + optional signal tick span, **no id changes**).
Docs: `DESIGN.md` rewritten to the new system.
