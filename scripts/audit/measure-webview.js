// Webview layout audit - same measurement as measure-panel.js, for any Air
// Flutter webview that is not the panel (the sidebar today, any other
// webview view later).
//
//   node scripts/audit/measure-webview.js <selector-in-that-webview>
//   node scripts/audit/measure-webview.js .sf-masthead      # the sidebar
//
// It finds the webview target whose document contains the selector, then
// measures the whole document: content wider than its own box, anything
// crossing the frame, nowrap text cut off. Same exclusions as the panel tool.
//
// The sidebar follows the workbench theme, not the panel's own toggle, so for
// "both themes" switch the VS Code color theme and re-run. Its width is set by
// dragging the sidebar sash, not by the window size.

// Generic live measurement for any Air Flutter webview (sidebar, modals, panel).
// usage: node cdp2.js <selector-to-identify-target> [label]
const http = require('http');
function list() {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222/json/list', (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => res(JSON.parse(b))); }).on('error', rej);
  });
}
const probeSel = process.argv[2] || '.sf-masthead';
// Optional forced viewport: the webview target is not a top-level target, so
// CDP device emulation is refused. Sizing the wrapper's iframe gives the inner
// document a real viewport of that width instead, which is what media queries
// and percentage layout read.
const forceW = parseInt(process.argv[3] || '0', 10);

const EXPR = (sel, forceW) => `
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const wrapperFrame = document.querySelector('iframe');
  if (${forceW} && wrapperFrame) {
    wrapperFrame.style.width = ${forceW} + 'px';
    wrapperFrame.style.height = '900px';
    await sleep(400);
  }
  let doc = document;
  if (document.querySelector('iframe')) doc = document.querySelector('iframe').contentDocument;
  if (!doc.querySelector(${JSON.stringify(sel)})) return JSON.stringify({ error: 'selector not in this doc', has: !!doc.body });
  const win = doc.defaultView;
  const gcs = (el) => win.getComputedStyle(el);
  const kill = doc.createElement('style');
  kill.textContent = '.is-opt-tip::after{content:none !important}';
  doc.head.appendChild(kill);
  const body = doc.body;
  const frame = body.getBoundingClientRect();
  const inScroller = (el) => { let p = el.parentElement; while (p && p !== body) { const o = gcs(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; p = p.parentElement; } return false; };
  const label = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = (el.className || '').toString().trim().split(/\\s+/).filter(Boolean).slice(0, 3); if (c.length) s += '.' + c.join('.'); return s; };
  const res = { width: win.innerWidth, theme: body.className, elements: 0, overflowX: [], outside: [], clipped: [], sections: [] };
  const all = body.querySelectorAll('*');
  res.elements = all.length;
  all.forEach((el) => {
    const cs = gcs(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    let abs = false;
    el.querySelectorAll('*').forEach((c) => { if (gcs(c).position === 'absolute') abs = true; });
    let gutter = (parseFloat(cs.marginRight) || 0) < -4;
    if (!gutter) el.querySelectorAll('*').forEach((c) => { if ((parseFloat(gcs(c).marginRight) || 0) < -4) gutter = true; });
    if (!abs && !gutter && el.scrollWidth - el.clientWidth > 2 && el.clientWidth > 0 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
      res.overflowX.push({ el: label(el), scrollW: el.scrollWidth, clientW: el.clientWidth, text: (el.textContent || '').trim().slice(0, 45) });
    }
    if (!inScroller(el) && (r.right > frame.right + 1 || r.left < frame.left - 1)) {
      res.outside.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right), frame: Math.round(frame.right) });
    }
    if (el.children.length === 0 && el.textContent.trim().length > 3 && cs.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 2) {
      res.clipped.push({ el: label(el), text: el.textContent.trim().slice(0, 40) });
    }
  });
  // per-section summary so a report can name what was measured
  ['.sf-masthead', '#deviceCard', '.sf-bridge', '.sf-tools', '#wipeCard', '.sf-log-section', '.modal', '.modal-card', '.modal-body'].forEach((s) => {
    const el = doc.querySelector(s);
    if (el) { const r = el.getBoundingClientRect(); res.sections.push({ sel: s, w: Math.round(r.width), right: Math.round(r.right) }); }
  });
  res.page = { scrollW: doc.documentElement.scrollWidth, clientW: doc.documentElement.clientWidth };
  kill.remove();
  return JSON.stringify(res);
})()
`;

(async () => {
  const ts = await list();
  const cands = ts.filter((x) => x.type === 'iframe');
  for (const t of cands) {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    try {
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    } catch { continue; }
    const out = await new Promise((resolve) => {
      const id = 1;
      const onMsg = (ev) => { const m = JSON.parse(ev.data); if (m.id === id) { ws.removeEventListener('message', onMsg); resolve(m); } };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: EXPR(probeSel, forceW), awaitPromise: true, returnByValue: true } }));
    });
    const v = out.result && out.result.result && out.result.result.value;
    ws.close();
    if (v && !JSON.parse(v).error) { console.log(v); process.exit(0); }
  }
  console.log(JSON.stringify({ error: 'no webview matched', probeSel }));
  process.exit(1);
})();
