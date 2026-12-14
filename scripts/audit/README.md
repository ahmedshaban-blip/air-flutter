# Layout audit

Two scripts that measure the extension's real webviews instead of a rendered
copy of their HTML. They talk to a VS Code instance started with
`--remote-debugging-port`, find the webview, and measure the live DOM after the
panel's own JavaScript has populated it.

Use them whenever a section, tab, modal or sidebar change claims "nothing
overflows".

## Setup

    code --no-sandbox --remote-debugging-port=9222 \
         --user-data-dir /tmp/vsd --extensions-dir /tmp/vse <project>

Open the Air Flutter panel (or the sidebar view), then run:

    node scripts/audit/measure-panel.js measure     # every panel tab
    node scripts/audit/measure-webview.js .sf-masthead   # the sidebar

## What they report

Per tab or per document: elements whose content is wider than their own box,
elements crossing the frame, and nowrap text wider than its box. Excluded on
purpose: hidden tooltip bubbles (absolutely positioned pseudo-elements),
negative-margin scrollbar gutters, and content inside a horizontal scroller.

## Sizes and themes

The panel follows the editor width: a 1548px window gives a 900px panel and a
1348px window gives a 700px panel. The panel's own Light/Dark button switches
its theme; the sidebar follows the VS Code color theme instead.

## Trust a clean result only if you have seen it go red

Before reporting "clean", break the thing on purpose in the installed copy
(revert the fix you are protecting), reload, and confirm the check reports it.
A check that cannot fail is not evidence.
