'use strict';
/**
 * Runs every device-truth regression file and prints one summary table.
 *
 * Run: npm run compile && node test/run-regression-device-truth.js
 * Single area: node test/test-regression-<area>-truth.js
 */
const path = require('path');
const { spawnSync } = require('child_process');

const AREAS = [
  ['device environment', 'test-regression-device-environment-truth.js'],
  ['mock GPS', 'test-regression-mock-gps-truth.js'],
  ['debug overlays', 'test-regression-debug-overlays-truth.js'],
  ['firebase', 'test-regression-firebase-channel-truth.js'],
  ['network', 'test-regression-network-truth.js'],
  ['device selection', 'test-regression-device-selection-truth.js']
];

const root = path.join(__dirname, '..');
const results = [];

for (const [area, file] of AREAS) {
  console.log(`\n===== ${area} (${file}) =====`);
  const run = spawnSync(process.execPath, [path.join(__dirname, file)], {
    cwd: root,
    stdio: 'inherit',
    timeout: 120000
  });
  results.push({ area, file, ok: run.status === 0 });
}

console.log('\n===== device-truth summary =====');
for (const result of results) {
  console.log(`  ${result.ok ? 'PASS' : 'FAIL'}  ${result.area.padEnd(20)} ${result.file}`);
}
const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} areas pass`);
if (failed.length) process.exitCode = 1;
