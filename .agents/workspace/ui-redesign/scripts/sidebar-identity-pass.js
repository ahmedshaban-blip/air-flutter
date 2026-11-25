/* Same as sidebar-identity-pass.js but CRLF-safe: the sidebar partials use CRLF,
   so multi-line anchors must be normalised before matching. */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', '..', '..', '..', 'media', 'css', 'sidebar');

function sub(file, pairs) {
  const p = path.join(dir, file);
  let raw = fs.readFileSync(p, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  let t = raw.split('\r\n').join('\n');
  let n = 0;
  for (const [a, b] of pairs) {
    const before = t;
    t = t.split(a).join(b);
    if (t !== before) n++;
  }
  fs.writeFileSync(p, eol === '\r\n' ? t.split('\n').join('\r\n') : t);
  console.log(`${file}: ${n} replacements applied`);
}

sub('tools.css', [
  ['    padding: 6px 26px 6px 9px;\n    border: 1px solid var(--rule-strong);\n    border-radius: 2px;',
   '    padding: 6px 26px 6px 9px;\n    border: 1px solid var(--rule-strong);\n    border-radius: 1px;'],
  ['    border: 0;\n    border-radius: 2px;\n    background: transparent;\n    color: var(--muted);\n    font-size: 10.5px;',
   '    border: 0;\n    border-radius: 1px;\n    background: transparent;\n    color: var(--muted);\n    font-size: 10.5px;'],
  ['.sf-tool-group {\n    border-bottom: 1px solid var(--rule-strong);\n}',
   '.sf-tool-group {\n    border-bottom: 1px dashed var(--rule-strong);\n}'],
  ['    border: 1px solid var(--rule-strong);\n    border-radius: 2px;\n    background: transparent;\n    text-align: left;',
   '    border: 1px solid var(--rule-strong);\n    border-radius: 1px;\n    background: transparent;\n    text-align: left;'],
  ['    border-left-color: var(--ok, #1B7F55);\n    border-radius: 2px;',
   '    border-left-color: var(--ok, #1B7F55);\n    border-radius: 1px;'],
  ['.sf-mirror-setup {\n    margin: 2px 0 12px;\n    padding: 12px 0 2px;\n    border-top: 1px solid var(--accent);',
   '.sf-mirror-setup {\n    margin: 2px 0 12px;\n    padding: 12px 0 2px;\n    border-top: 2px solid var(--accent);'],
  ['    border: 1px solid var(--accent);\n    border-radius: 2px;\n    background: var(--accent);\n    color: var(--accent-ink, #fff);',
   '    border: 1px solid var(--accent);\n    border-radius: 1px;\n    background: var(--accent);\n    color: var(--accent-ink, #fff);']
]);

sub('bridge.css', [
  ['    border: 1px solid var(--rule-strong);\n    border-radius: 2px;\n    background: transparent;\n    color: var(--ink-soft);',
   '    border: 1px solid var(--rule-strong);\n    border-radius: 1px;\n    background: transparent;\n    color: var(--ink-soft);'],
  ['    border: 1px solid var(--rule-strong);\n    border-radius: 2px;\n    background: transparent;\n    color: var(--ink);',
   '    border: 1px solid var(--rule-strong);\n    border-radius: 1px;\n    background: transparent;\n    color: var(--ink);']
]);

sub('logcat.css', [
  ['    border: 1px solid var(--rule);\n    border-radius: 2px;\n    background: transparent;\n    font-family: var(--font-mono);',
   '    border: 1px solid var(--rule);\n    border-radius: 1px;\n    background: transparent;\n    font-family: var(--font-mono);'],
  ['    border: 1px solid var(--rule);\n    border-radius: 2px;\n    background: transparent;\n    color: var(--ink);',
   '    border: 1px solid var(--rule);\n    border-radius: 1px;\n    background: transparent;\n    color: var(--ink);'],
  ['    border: 1px solid var(--rule-strong);\n    border-radius: 2px;\n    background: transparent;\n    cursor: pointer;',
   '    border: 1px solid var(--rule-strong);\n    border-radius: 1px;\n    background: transparent;\n    cursor: pointer;'],
  ['    border: 1px solid var(--rule);\n    border-radius: 2px;\n    background: rgba(128, 128, 128, 0.06);',
   '    border: 1px solid var(--rule);\n    border-radius: 1px;\n    background: var(--surface-2);'],
  ['body.vscode-dark .sf-log,\nbody.vscode-high-contrast .sf-log {\n    background: rgba(0, 0, 0, 0.32);\n}',
   'body.vscode-dark .sf-log,\nbody.vscode-high-contrast .sf-log {\n    background: var(--surface-2);\n}']
]);

sub('device-card.css', [
  ['    font-size: 9.5px;\n    letter-spacing: 0.06em;\n    text-transform: uppercase;\n    color: var(--muted);\n}\n\n.sf-rows dd {',
   '    font-size: 9.5px;\n    letter-spacing: 0.02em;\n    color: var(--muted);\n}\n\n.sf-rows dd {']
]);
