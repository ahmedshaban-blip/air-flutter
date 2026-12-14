// Modal layout audit - opens every dialog in the LIVE panel and measures it.
//
// The panel composes all its modals at load and shows one by flipping the
// dialog's `hidden` attribute; the modal controller watches that attribute and
// runs the same open path the buttons use. This script flips it the same way,
// measures the dialog, and closes it again, so nothing is measured from a
// hand-built render.
//
//   node scripts/audit/measure-modals.js [--shots <dir>]
//
// Reports per modal: the dialog size, its card size, and any element whose
// content is wider than its box or that crosses the card or the frame.
const http = require('http');

function list() {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222/json/list', (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => res(JSON.parse(b))); }).on('error', rej);
  });
}

const EXPR = `
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const doc = document.querySelector('iframe') ? document.querySelector('iframe').contentDocument : document;
  const win = doc.defaultView;
  const gcs = (el) => win.getComputedStyle(el);
  const kill = doc.createElement('style');
  kill.textContent = '.is-opt-tip::after{content:none !important}';
  doc.head.appendChild(kill);
  const label = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = (el.className || '').toString().trim().split(/\\s+/).filter(Boolean).slice(0, 2); if (c.length) s += '.' + c.join('.'); return s; };
  const dialogs = Array.from(doc.querySelectorAll('.modal-backdrop, .asset-modal-overlay, .is-convert-backdrop'));
  const out = { width: win.innerWidth, theme: doc.body.className, modals: [] };
  for (const d of dialogs) {
    d.hidden = false;
    await sleep(220);
    let card = d.querySelector('.modal, .modal-card, .asset-modal, .is-convert-card') || d.firstElementChild;
    if (!card || card.getBoundingClientRect().width === 0) {
      // some overlays wrap the card in an extra div; take the first sized descendant
      const cand = Array.from(d.querySelectorAll('*')).find((el) => el.getBoundingClientRect().width > 40);
      if (cand) card = cand;
    }
    const cr = card.getBoundingClientRect();
    const fr = d.getBoundingClientRect();
    const rec = { id: d.id || label(d), cardW: Math.round(cr.width), cardH: Math.round(cr.height), frameW: Math.round(fr.width), overflowX: [], outside: [] };
    card.querySelectorAll('*').forEach((el) => {
      const cs = gcs(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (el.scrollWidth - el.clientWidth > 2 && el.clientWidth > 0 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
        rec.overflowX.push({ el: label(el), scrollW: el.scrollWidth, clientW: el.clientWidth, text: (el.textContent || '').trim().slice(0, 40) });
      }
      if (r.right > cr.right + 1 || r.left < cr.left - 1) {
        rec.outside.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right), card: Math.round(cr.right) });
      }
    });
    out.modals.push(rec);
    d.hidden = true;
    await sleep(120);
  }
  kill.remove();
  return JSON.stringify(out);
})()
`;

(async () => {
  const ts = await list();
  for (const t of ts.filter((x) => x.type === 'iframe')) {
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    try { await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); } catch { continue; }
    const out = await new Promise((resolve) => {
      const id = 1;
      const onMsg = (ev) => { const m = JSON.parse(ev.data); if (m.id === id) { ws.removeEventListener('message', onMsg); resolve(m); } };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: EXPR, awaitPromise: true, returnByValue: true } }));
    });
    const v = out.result && out.result.result && out.result.result.value;
    ws.close();
    if (v) {
      const j = JSON.parse(v);
      if (j.modals && j.modals.length) { console.log(v); process.exit(0); }
    }
  }
  console.log(JSON.stringify({ error: 'no panel webview with modals found' }));
  process.exit(1);
})();
