// Panel layout audit - measures the LIVE panel webview through the CDP port.
//
// Why this exists: a static render of the panel HTML cannot see anything the
// panel's own JavaScript puts on screen, and that gap once let a column grow
// 586px past the frame while every static check passed.
//
// Setup: start VS Code with a debugging port and the extension installed:
//   code --remote-debugging-port=9222 --user-data-dir /tmp/vsd \
//        --extensions-dir /tmp/vse --no-sandbox <project>
//   open the Air Flutter panel, then:
//   node scripts/audit/measure-panel.js measure [width]
//
// It clicks every tab, waits for the panel to render, and reports per tab:
// content wider than its own box, elements crossing the shell frame, and
// nowrap text wider than its box. Excluded on purpose: hidden tooltip bubbles
// (absolutely positioned pseudo-elements) and negative-margin scrollbar
// gutters, plus anything inside a horizontal scroller.
//
// Width: the panel follows the editor width. Pass a width to try CDP device
// emulation (it does not resize a webview, so usually omit it and size the
// window instead: 1548px window gives a 900px panel, 1348px gives 700px).
//
// Verify the check is live before trusting a clean result: revert a known fix
// in the installed copy, reload, and confirm it goes red.

// Measure the LIVE Air Flutter panel through the CDP debugging port.
// Reads the real webview target, clicks the real tabs, and measures the real DOM
// after the panel's own JS has populated it.
const http = require('http');

function list() {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222/json/list', (r) => {
      let b = '';
      r.on('data', (d) => (b += d));
      r.on('end', () => res(JSON.parse(b)));
    }).on('error', rej);
  });
}

const MEASURE = `
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const doc = document.querySelector('iframe').contentDocument;
  const win = doc.defaultView;
  const gcs = (el) => win.getComputedStyle(el);
  const shell = doc.querySelector('.ff-shell');
  if (!shell) return JSON.stringify({ error: 'no .ff-shell' });
  const shellRect = shell.getBoundingClientRect();
  const label = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (el.className || '').toString().trim().split(/\\s+/).filter(Boolean).slice(0, 3);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  };
  // Hidden tooltip bubbles are absolutely positioned pseudo-elements; they add
  // scrollable overflow but nothing visible. Neutralise them for the measurement.
  const kill = doc.createElement('style');
  kill.textContent = '.is-opt-tip::after{content:none !important}';
  doc.head.appendChild(kill);
  const inScroller = (el) => {
    let p = el.parentElement;
    while (p && p !== doc.body) {
      const o = gcs(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
      p = p.parentElement;
    }
    return false;
  };
  const measureView = (view) => {
    const res = { view: view.getAttribute('data-panel-view'), elements: 0, overflowX: [], outside: [], clipped: [] };
    const all = view.querySelectorAll('*');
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
        res.overflowX.push({ el: label(el), scrollW: el.scrollWidth, clientW: el.clientWidth, text: (el.textContent || '').trim().slice(0, 50) });
      }
      if (!inScroller(el) && (r.right > shellRect.right + 1 || r.left < shellRect.left - 1)) {
        res.outside.push({ el: label(el), right: Math.round(r.right), left: Math.round(r.left) });
      }
      if (el.children.length === 0 && el.textContent.trim().length > 3 && cs.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 2) {
        res.clipped.push({ el: label(el), text: el.textContent.trim().slice(0, 40) });
      }
    });
    return res;
  };
  const out = { width: win.innerWidth, theme: doc.body.className, tabs: [], page: {} };
  const tabs = Array.from(doc.querySelectorAll('[data-panel-tab]'));
  for (const tab of tabs) {
    tab.click();
    await sleep(350);
    const name = tab.getAttribute('data-panel-tab');
    const view = doc.querySelector('[data-panel-view="' + name + '"]');
    if (!view || view.hidden) { out.tabs.push({ view: name, skipped: true }); continue; }
    const m = measureView(view);
    m.populated = view.querySelectorAll('[class*="chip"], [class*="perm"], li, tr, .device, .card').length;
    out.tabs.push(m);
  }
  kill.remove();
  out.page.scrollW = doc.documentElement.scrollWidth;
  out.page.clientW = doc.documentElement.clientWidth;
  return JSON.stringify(out);
})()
`;

const THEME = `
(async () => {
  const doc = document.querySelector('iframe').contentDocument;
  const b = doc.getElementById('darkModeToggle');
  if (!b) return 'no toggle';
  b.click();
  await new Promise((r) => setTimeout(r, 900));
  return doc.body.className;
})()
`;

function send(ws, method, params) {
  return new Promise((resolve) => {
    const id = Math.floor(Math.random() * 1e6);
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === id) { ws.removeEventListener('message', onMsg); resolve(m); }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(ws, expression) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e6);
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === id) {
        ws.removeEventListener('message', onMsg);
        if (m.error) return reject(new Error(JSON.stringify(m.error)));
        if (m.result && m.result.exceptionDetails) return reject(new Error(m.result.exceptionDetails.text + ' ' + (m.result.exceptionDetails.exception || {}).description));
        resolve(m.result.result.value);
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
}

(async () => {
  const targets = await list();
  // The panel is the webview whose document holds .ff-shell; other webviews
  // (the sidebar) may be listed first.
  let target = null;
  for (const x of targets.filter((c) => c.type === 'iframe')) {
    const ws0 = new WebSocket(x.webSocketDebuggerUrl);
    try { await new Promise((r, j) => { ws0.onopen = r; ws0.onerror = j; }); } catch { continue; }
    const probe = await new Promise((resolve) => {
      const id = 99;
      const onMsg = (ev) => { const m = JSON.parse(ev.data); if (m.id === id) { ws0.removeEventListener('message', onMsg); resolve(m); } };
      ws0.addEventListener('message', onMsg);
      ws0.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: "(function(){var d=document.querySelector('iframe')?document.querySelector('iframe').contentDocument:document;return !!d.querySelector('.ff-shell')})()", returnByValue: true } }));
    });
    ws0.close();
    const has = probe && probe.result && probe.result.result && probe.result.result.value;
    if (has) { target = x; break; }
  }
  if (!target) { console.log(JSON.stringify({ error: 'panel webview not found (is the panel open?)' })); process.exit(1); } console.error('chose', target.url.slice(0,60));
  if (!target) { console.log(JSON.stringify({ error: 'no webview target', targets: targets.map((x) => x.type) })); process.exit(1); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const cmd = process.argv[2] || 'measure';
  const wantW = parseInt(process.argv[3] || '0', 10);
  if (wantW) {
    const r = await send(ws, 'Emulation.setDeviceMetricsOverride', { width: wantW, height: 900, deviceScaleFactor: 1, mobile: false });
    if (r && r.error) console.error('emulation error', JSON.stringify(r.error));
    await new Promise((res) => setTimeout(res, 700));
  }
  if (cmd === 'theme') {
    console.log(await evaluate(ws, THEME));
  } else {
    const raw = await evaluate(ws, MEASURE);
    if (!raw) console.log(JSON.stringify({empty:true, raw:String(raw)})); else console.log(raw);
  }
  ws.close();
})();
