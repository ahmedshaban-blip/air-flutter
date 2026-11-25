/* Palette sweep: re-point legacy Terminal-Ledger hexes/rugba tints to the
   Signal Deck tokens. Applied to CSS files not fully rewritten. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const targets = [
  'media/air-flutter.css',
  'media/css/apk-size.css',
  'media/css/app-state.css',
  'media/css/asset-assistant.css',
  'media/css/build-runner.css',
  'media/css/code-cleanup.css',
  'media/css/compat.css',
  'media/css/debug-overlays.css',
  'media/css/deep-link-studio.css',
  'media/css/device-environment.css',
  'media/css/icon-splash.css',
  'media/css/localhost-bridge.css',
  'media/css/localization.css',
  'media/css/mcp-hub.css',
  'media/css/mock-gps.css',
  'media/css/modals.css',
  'media/css/permission-manager.css',
  'media/css/pub-health.css',
  'media/css/signing-key.css',
  'media/css/ssl-doctor.css',
  'media/css/stepper.css',
  'media/css/storage-inspector.css',
  'media/css/sidebar/device-card.css',
  'media/css/sidebar/tools.css',
  'media/css/sidebar/logcat.css',
  'media/css/sidebar/bridge.css',
  'media/css/sidebar/wipe.css'
];

const hexMap = {
  A3231C: 'BC3528', E03131: 'BC3528', E5533D: 'BC3528', B3261E: 'BC3528',
  '8B1E18': '9A2419',
  '2C6E49': '1B7F55',
  B23B16: '0A7C8A', E2552B: '0A7C8A', F06A3C: '37D2DF',
  FFF4EC: 'EAFBFD', '180C08': '03181B',
  '14150F': '0A1013', '0F110E': '0A1013', E9E5D8: 'E4EDF0',
  '171717': '10181C', F4F4F4: 'E4EDF0', '9A978E': '8698A0',
  '1A1A1A': '10181C', '1C1D18': '10181C', '171A24': '10181C',
  '23261F': '172226', A0A296: '8698A0', E7E3D6: 'DCE7EA', '83857A': '7F9299',
  '262A21': '1A252A', '0A0C09': '070C0E', '6E93B8': '6FA8D6',
  D9A94E: 'DDB257', '7FC08F': '79D3A0', E08575: 'EE8B78', '8FB6C9': '6EC6D8',
  D6B36A: 'E0BC6A', '63C286': '48CE8B', E57663: 'F07A69',
  F2EFE6: 'E9EDF1', D5D0BF: 'CDD6DE', B9B4A2: 'A9B7C0',
  '3C3F33': '33424C', C6C2B4: 'B9C8CE', '2A2E26': '1E2A2F', '3A3F35': '2C3B42',
  '565A4C': '5B6B76', E4DFD0: 'DCE2E8', '007ACC': '0A7C8A',
  DAD9D2: 'DCE2E8', '161812': '0C141A', '080A08': '070C0E'
};

const tints = [
  [/rgba\(\s*20\s*,\s*21\s*,\s*15\s*,\s*0?\.65\s*\)/g, 'rgba(4, 9, 11, 0.66)'],
  [/rgba\(\s*163\s*,\s*35\s*,\s*28\s*,\s*0?\.1\s*\)/g, 'color-mix(in srgb, var(--err) 12%, transparent)'],
  [/rgba\(\s*217\s*,\s*169\s*,\s*78\s*,\s*0?\.08\s*\)/g, 'color-mix(in srgb, var(--warn) 12%, transparent)'],
  [/rgba\(\s*214\s*,\s*76\s*,\s*42\s*,\s*0?\.06\s*\)/g, 'color-mix(in srgb, var(--accent) 6%, transparent)'],
  [/rgba\(\s*44\s*,\s*110\s*,\s*73\s*,\s*0?\.12\s*\)/g, 'color-mix(in srgb, var(--ok) 14%, transparent)'],
  [/rgba\(\s*178\s*,\s*59\s*,\s*22\s*,\s*0?\.05\s*\)/g, 'color-mix(in srgb, var(--accent) 6%, transparent)'],
  [/rgba\(\s*178\s*,\s*59\s*,\s*22\s*,\s*0?\.12\s*\)/g, 'color-mix(in srgb, var(--accent) 14%, transparent)'],
  [/rgba\(\s*224\s*,\s*49\s*,\s*49\s*,\s*0?\.4\s*\)/g, 'rgba(224, 81, 63, 0.4)'],
  [/var\(--primary\s*,\s*var\(--accent\s*,\s*#b23b16\)\)/gi, 'var(--accent)'],
  [/var\(--primary\s*,\s*#007acc\)/gi, 'var(--accent)'],
  [/var\(--danger\s*,\s*#b3261e\)/gi, 'var(--err)']
];

let totalHex = 0;
const report = [];
for (const rel of targets) {
  const file = path.join(root, rel);
  let text = fs.readFileSync(file, 'utf8');
  let hexHits = 0;
  text = text.replace(/#([0-9a-fA-F]{6})\b/g, (m, h) => {
    const key = h.toUpperCase();
    if (hexMap[key]) { hexHits++; return '#' + hexMap[key]; }
    return m;
  });
  let tintHits = 0;
  for (const [re, rep] of tints) {
    text = text.replace(re, () => { tintHits++; return rep; });
  }
  totalHex += hexHits;
  fs.writeFileSync(file, text);
  if (hexHits || tintHits) report.push(`${rel}: hex=${hexHits} tint=${tintHits}`);
}

console.log(report.join('\n'));
console.log('TOTAL hex remapped:', totalHex);

// Report any remaining non-white palette hexes so nothing legacy is left behind.
const leftovers = {};
const scan = [...targets, 'media/css/theme.css', 'media/css/components.css', 'media/css/panel-nav.css'];
for (const rel of scan) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const m of text.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
    const h = m[1].toUpperCase();
    if (['FFFFFF'].includes(h)) continue;
    leftovers[h] = (leftovers[h] || 0) + 1;
  }
}
console.log('remaining 6-digit hexes:', JSON.stringify(leftovers, null, 0));
