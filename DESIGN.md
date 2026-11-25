---
name: Air Flutter
description: Signal Deck design system for the Air Flutter VS Code panel and sidebar — cool platinum / rack-face, one teal signal, machined rules, machine data in mono.
colors:
  paper: "#E9EDF1"
  surface-chalk: "#F6F8FA"
  surface-ash: "#DCE2E8"
  ink-iron: "#0C141A"
  ink-slate: "#33424C"
  ink-field: "#5B6B76"
  rule-hairline: "#CDD6DE"
  rule-heavy: "#A9B7C0"
  signal: "#0A7C8A"
  signal-ink: "#EAFBFD"
  signal-bright: "#37D2DF"
  signal-ink-dark: "#03181B"
  signal-ok: "#1B7F55"
  signal-warn: "#90650A"
  signal-err: "#BC3528"
  well: "#070C0E"
  well-ink: "#DCE7EA"
  well-muted: "#7F9299"
  well-rule: "#1A252A"
  well-info: "#6EC6D8"
  well-success: "#79D3A0"
  well-warn: "#E0BC6A"
  well-err: "#EE8B78"
  level-debug: "#6FA8D6"
typography:
  display:
    fontFamily: "Barlow Semi Condensed, Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Barlow Semi Condensed, Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  body-small:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "JetBrains Mono, Cascadia Mono, Consolas, monospace"
    fontSize: "10.5px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.02em"
  status:
    fontFamily: "JetBrains Mono, Cascadia Mono, Consolas, monospace"
    fontSize: "9.5px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.08em"
  machine-data:
    fontFamily: "JetBrains Mono, Cascadia Mono, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0.02em"
rounded:
  sharp: "1px"
  field: "3px"
  modal: "3px"
  mark: "3px"
  status: "10px"
  pill: "12px"
  gauge: "999px"
spacing:
  hair: "4px"
  tight: "6px"
  row: "8px"
  control: "12px"
  block: "14px"
  section: "22px"
  column: "24px"
  gutter: "28px"
components:
  button-default:
    backgroundColor: "transparent"
    textColor: "{colors.ink-iron}"
    rounded: "{rounded.sharp}"
    padding: "0 13px"
    height: "34px"
  button-default-hover:
    backgroundColor: "{colors.ink-iron}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sharp}"
    padding: "0 13px"
    height: "34px"
  button-primary:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.sharp}"
    padding: "0 13px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.ink-iron}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sharp}"
    padding: "0 13px"
    height: "34px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.sharp}"
    padding: "0 13px"
    height: "34px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink-slate}"
    rounded: "{rounded.sharp}"
    size: "28px"
  text-field:
    backgroundColor: "{colors.surface-chalk}"
    textColor: "{colors.ink-iron}"
    rounded: "{rounded.field}"
    padding: "8px 10px"
    typography: "{typography.machine-data}"
  modal-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-iron}"
    rounded: "{rounded.modal}"
    width: "620px"
  log-well:
    backgroundColor: "{colors.well}"
    textColor: "{colors.well-ink}"
    rounded: "2px"
    padding: "10px 12px"
  ruled-row:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-iron}"
    padding: "11px 0"
---

# Design System: Air Flutter

## Overview

**Creative North Star: "Signal Deck"**

The front panel of a radio set, kept beside a running terminal. The developer is at a
control surface reading a live link to a phone: brushed-platinum panels in light mode, a
deep blue-black rack face in dark, thin machined dividers, tabular mono readouts, and exactly
one **signal** colour — a cold teal — used the way an instrument uses an illuminated readout or
an armed switch. Nothing here is warm, nothing is paper, and nothing is a rounded card.

This system replaces the earlier "Terminal Ledger" identity (warm cream paper + ember oxide +
IBM Plex). It keeps that system's discipline — one accent, flat at rest, mono for anything a
machine produced — but changes the voice from a printed logbook to an instrument console,
because the product is *signal*: wireless ADB, screen mirroring, logcat telemetry, the
spectrum of device state.

**Key Characteristics:**
- Change of surface, not of rules: still one accent, still flat, still hairline structure.
- Cool palette both ways: platinum light, blue-black dark. Neither is an inversion of the other.
- One signal (teal) marks the active tool, the primary action, focus, and the hot edge of a row.
- Amber is warning-only; red is failure-only. Neither is ever decorative.
- Condensed signage heads (Barlow Semi Condensed) against plain body sans (Barlow) and mono
  machine data (JetBrains Mono) for every serial, endpoint, command, and timestamp.
- Sharp 1px corners as the default; rounding is reserved for status pills and gauges.

## Colors

### Primary
- **Signal Teal** (`--accent`, #0A7C8A light / #37D2DF dark): the only accent. Primary button
  fill, the 2px underline of the active tool, the 2px left rail of the hot row, focus ring,
  links. In dark mode it brightens so the same signal survives on blue-black.
- **Signal Ink** (`--accent-ink`, #EAFBFD light / #03181B dark): text placed on a signal fill.

### Neutral
- **Platinum** (`--paper`, #E9EDF1): the canvas in light mode — a cool metal panel.
- **Chalk Surface** (`--surface`, #F6F8FA): the one step up — modal heads/footers, input fills.
- **Ash Surface** (`--surface-2`, #DCE2E8): the recessed step — troughs, badges, inline code.
- **Iron Ink** (`--ink`, #0C141A): primary type and the heavy 2px rules that close a band.
- **Slate Ink** (`--ink-soft`, #33424C): secondary type.
- **Field Grey** (`--muted`, #5B6B76): mute metadata, captions, timestamps outside a well.
- **Ruled Line** (`--rule`, #CDD6DE) and **Heavy Rule** (`--rule-strong`, #A9B7C0).

### Signals
- **Ready Green** (`--ok`, #1B7F55): online device, passing build.
- **Amber** (`--warn`, #90650A): offline, unauthorized, warning, secrets notice.
- **Failure Red** (`--err`, #BC3528): errors, destructive actions, live recording state.

### The Well
- **Well Ink** (#DCE7EA) on **Well** (#070C0E), with **Well Muted** (#7F9299) and **Well Rule**
  (#1A252A). The well is the same near-black in both modes: machine output is a terminal, and a
  terminal does not get lighter in light mode. A single 1px highlight across its top edge makes
  it read as glass, not as a hole.
- Log levels are tinted against the well: **info** #6EC6D8, **success** #79D3A0, **warn**
  #E0BC6A, **err** #EE8B78. Same four meanings in the sidebar log, resolved on paper.

### Dark deck
Dark re-points the same semantic names: paper #0A1013, surface #10181C, surface-2 #172226,
ink #E4EDF0, ink-soft #B9C8CE, muted #8698A0, rule #1E2A2F, rule-strong #2C3B42,
accent #37D2DF, ok #48CE8B, warn #DDB257, err #F07A69, well #070C0E.

### Token map
All live in `media/css/theme.css` under `:root`, re-pointed on `html.dark-mode` / `body.dark-mode`.
The sidebar mirrors them in `media/css/sidebar/base.css` re-pointed on `body.vscode-dark`.

| Token | Variable |
|---|---|
| Platinum | `--paper` |
| Chalk / Ash Surface | `--surface` / `--surface-2` |
| Iron / Slate Ink | `--ink` / `--ink-soft` |
| Field Grey | `--muted` |
| Ruled Line / Heavy Rule | `--rule` / `--rule-strong` |
| Signal / Signal Ink | `--accent` / `--accent-ink` |
| Ready / Amber / Failure | `--ok` / `--warn` / `--err` |
| Well family | `--well` / `--well-ink` / `--well-muted` / `--well-rule` |
| Sans / Condensed / Mono stacks | `--font-sans` / `--font-cond` / `--font-mono` |
| Easing | `--ease` |

### Named Rules
**The One Signal Rule.** Teal covers less than 10% of any screen and never fills a large surface.
It is a readout: one active tool, one primary action, one focus ring, one hot edge.

**The Warning Rule.** Amber means a recoverable human-facing condition; red means failure or a
destructive action in progress. Neither ever appears as decoration or a second brand colour.

## Typography

**Display / heads:** Barlow Semi Condensed (fallback Barlow, Segoe UI, system-ui, sans-serif).
**Body / UI:** Barlow.
**Machine data:** JetBrains Mono (fallback Cascadia Mono, Consolas, monospace).

**Character:** A slightly condensed grotesque gives the panel a machined, signage silhouette
that a neutral UI sans cannot; the mono face is the visual proof that a value was not written by
a designer. Both stacks terminate in a system face, so the panel holds offline; web fonts load
through the existing non-blocking Google Fonts `media="print"` pattern.

### Hierarchy
- **Display** (600, 22px): the masthead wordmark only.
- **Title** (600, 18px): section heads — "Devices", "Flutter commands".
- **Body** (400–500, 13.5–14px): command titles, device names, prose.
- **Label** (500 mono, 10.5px, 0.02em, sentence case): field labels, notes, section notes.
- **Status** (500 mono, 9.5px, 0.08em, UPPERCASE): the only uppercase text outside tab-group
  names and log tags — `ONLINE`, `OFFLINE`, `LIVE`. Uppercase now *means* machine state.

### Named Rules
**The Machine Data Rule.** If a value came from a device, a CLI, or a clock — serial, IP, port,
command, timestamp, log line, version — it is mono with `tabular-nums`. If a human wrote it as
language, it is sans.

**The Quiet Caps Rule.** Uppercase is reserved for status words, log level tags, and tab-group
names. Labels and headings are sentence case. (This replaced the earlier system's habit of
uppercasing nearly every label.)

## Layout

Unchanged from the ledger grid — a three-column shell inside 1440px with 28px side padding and
24px gutters (`minmax(280px, 330px) / minmax(0, 1fr) / minmax(216px, 252px)`), columns divided by
a 1px rule, masthead and footer closed by a 2px ink rule. Vertical rhythm is ruled, not spaced.
Controls are 34px on the panel, 26–30px in the sidebar. Breakpoints are unchanged:
- **≤1180px** — the rail becomes a full-width band under the two columns.
- **≤860px** — single column; column boundaries become horizontal 2px ink rules.
- **≤340px** — the mirror-mode grid stacks to one column.

**The Ruled Column Rule.** A column is separated by a border on its leading edge and rows inside
it by hairlines. A dashed rule marks a *grouping*; a solid hairline marks a *row*.

## Elevation & Depth

Flat by default; structure comes from 1px/2px rules, the tonal steps, and the inverted well.
Two exceptions only: the modal lift (`0 16px 40px rgba(0,0,0,0.35)` over a blurred scrim) and
the sticky in-sidebar operation indicator.

## Shapes

Sharp-leaning: **1px** is the default corner (buttons, icon buttons, inputs, jump field, sidebar
controls). **2px** for log wells, toasts, and mirror tiles. **3px** for the modal card, modal
fields, and the brand mark. Rounding above that is a status signal, not a shape decision: 10px
status badges, 12px preset pills, `999px` gauges and dots. Borders are 1px, except the 2px ink
band rules, the 2px signal underline/rail, and the 3px signal left edge of an in-modal callout.

**The One-Pixel Rule.** Unless it is a modal field (3px), a mark (3px), or a status pill, the
corner is 1px.

## Components

### Buttons
1px radius, 1px border, 34px tall on the panel; hover inverts a labelled button to Ink fill with
paper label. Primary is Signal Teal; hover inverts to Ink. Quiet is Heavy-Rule border, Slate Ink,
400 weight. Danger is Failure Red. Focus is a 2px signal outline at 2px offset.

### Icon buttons
28px square (20–22px in sidebar subheads), Heavy-Rule border, 1px radius, Slate Ink glyph; hover
raises border and glyph to Ink. The destructive variant raises them to Failure Red.

### Inputs
Chalk fill, Heavy-Rule border, 3px radius, mono type. Sidebar variant: transparent fill on
platinum, `rule` border, 1px radius. Focus shifts the border to Signal Teal.

### Device card (signature)
A **status rail** — a 2px vertical line in the status colour down the leading edge — plus a 7px
status dot with a soft ring, the model in 13.5px/600 sans, the serial and `IP:port` in 10.5px
mono Field Grey, an uppercase mono state word in the matching signal colour, then mirror-mode
tiles on a three-up row.

### Log well (signature)
Well fill in both themes, 1px top-edge highlight, 2px radius, three-column mono grid
(62px time / 44px tag / 1fr text) with tabular timestamps and per-level tinted tags.

### Tabs
Tool names are sentence-case sans at 12.5px; the active tool is Signal Teal text with a 2px
signal underline. Group names ("Device", "Build", "Ship") stay uppercase mono.

### Modal
The one lifted object: paper fill, Heavy-Rule border with a **2px signal top edge**, 3px radius,
620px max width, Chalk head and foot, 18px body padding.

### Toasts
Well fill, 1px Well Rule, a 2px left edge in signal/ok/err by state, 2px radius, bottom-right.

## Do's and Don'ts

### Do:
- **Do** keep one signal: teal for active/primary/focus, amber for warning, red for failure.
- **Do** set every machine-derived value in JetBrains Mono with `tabular-nums`.
- **Do** separate bands with a 2px ink rule, rows with a 1px hairline, groups with a dashed rule.
- **Do** keep corners at 1px by default; reserve 3px for the modal and 10/12/999px for status.
- **Do** author both themes from the same semantic names — re-point, never re-invent.
- **Do** keep every font stack terminating in a system face.

### Don't:
- **Don't** use gradients, glass, glow, or blur on surfaces (the modal scrim is the one blur).
- **Don't** wash a large surface in teal, or introduce a second accent hue.
- **Don't** stack rounded cards where ruled rows belong.
- **Don't** uppercase labels or headings — caps are for machine state only.
- **Don't** rename element ids or message keys when restyling — markup and CSS are free, the
  host contract is not.
