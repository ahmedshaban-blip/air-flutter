const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const themeCss = fs.readFileSync(path.join(repoRoot, 'media', 'css', 'theme.css'), 'utf8');
const airCss = fs.readFileSync(path.join(repoRoot, 'media', 'air-flutter.css'), 'utf8');

console.log('🧪 Testing panel initial-loading spinner survives prefers-reduced-motion...');

// 1. The global reduced-motion reset in theme.css must EXCLUDE the panel spinner,
//    otherwise its animation is frozen to 0.01ms / 1 iteration and appears static.
assert.ok(
  /@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(themeCss),
  'theme.css must keep a prefers-reduced-motion block'
);
assert.ok(
  /:not\(\.panel-initial-loading-spinner\)/.test(themeCss),
  'FAIL: theme.css reduced-motion reset does not exclude .panel-initial-loading-spinner — the panel loader will appear frozen (bug).'
);

// 2. air-flutter.css must define the spinner animation and slow it (not stop it)
//    under reduced motion, matching the other spinners.
assert.ok(
  /\.panel-initial-loading-spinner\s*\{[^}]*animation:\s*af-spin[^}]*infinite/i.test(airCss),
  'FAIL: .panel-initial-loading-spinner must declare an infinite af-spin animation.'
);
const airReduced = airCss.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*$/);
assert.ok(airReduced, 'air-flutter.css must keep a prefers-reduced-motion block');
assert.ok(
  /\.panel-initial-loading-spinner\s*\{\s*animation-duration:\s*1400ms;/.test(airReduced[0]),
  'FAIL: air-flutter.css must slow .panel-initial-loading-spinner to 1400ms under reduced motion, not freeze it.'
);

// 3. Every spinner class exempted from the reset should also be slowed in air-flutter.css.
for (const cls of ['af-spinner', 'global-operation-spinner', 'panel-initial-loading-spinner']) {
  assert.ok(
    new RegExp(`\\.${cls}\\s*\\{\\s*animation-duration:\\s*1400ms;`).test(airReduced[0]),
    `FAIL: .${cls} is missing its 1400ms reduced-motion duration.`
  );
}

console.log('  ✓ panel spinner excluded from the reduced-motion reset');
console.log('  ✓ panel spinner animates infinitely and slows (not freezes) under reduced motion');
console.log('  ✓ all spinner classes share the reduced-motion duration');

console.log('\n✅ panel initial-loading spinner reduced-motion test passed');
