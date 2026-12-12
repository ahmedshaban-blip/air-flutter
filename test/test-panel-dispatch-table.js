/**
 * Panel message dispatch - pins the routing table.
 *
 * Wave 3 replaces the 169-case switch inside openFlutterPanel with grouped dispatchers, one group
 * of cases at a time. This test reads the controller sources and proves, after every group, that:
 *
 *   1. every label from the baseline is still routed, exactly once, to the same handler;
 *   2. no label appeared that the baseline did not have;
 *   3. inside each `switch (message.command)`, the labels keep their baseline relative order.
 *
 * Point 3 is the one a normal surface pin cannot see: reordering cases can change behaviour where
 * arms fall through or share side effects, and no other test would notice.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = process.cwd();
const controllerDir = path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller');
const baselineFile = path.join(repoRoot, '.refactor-dispatch-before.tsv');

function controllerSources() {
  const files = [path.join(controllerDir, 'FlutterPanelController.ts')];
  for (const name of fs.readdirSync(controllerDir).sort()) {
    if (name.endsWith('.ts')) files.push(path.join(controllerDir, name));
  }
  return files;
}

function readBaseline() {
  return fs.readFileSync(baselineFile, 'utf8').trim().split('\n').map((line) => {
    const [index, label, handler] = line.split('\t');
    return { index: Number(index), label, handler };
  });
}

/**
 * Every `switch (message.command)` block, each as an ordered list of {label, handler}.
 *
 * Reads every `FlutterPanelController*.ts` in the controller folder, not just the main file, so the
 * pin keeps seeing the arms after they move into a sibling file. A sibling that the scanner missed
 * would make this test pass while proving nothing.
 */
function switchBlocks() {
  const blocks = [];
  const files = fs.readdirSync(controllerDir).sort()
    .filter((name) => /^FlutterPanelController.*\.ts$/.test(name))
    .map((name) => path.join(controllerDir, name));
  assert.ok(files.some((file) => file.endsWith('FlutterPanelController.ts')), 'the main controller file is missing');

  for (const file of files) {
    for (const rows of switchBlocksIn(file)) blocks.push({ file: path.basename(file), rows });
  }

  return blocks;
}

function switchBlocksIn(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const blocks = [];

  for (let scan = 0; scan < lines.length; scan++) {
    if (!/switch \(message\.command\)/.test(lines[scan])) continue;
    let depth = 0;
    let opened = false;
    let end = lines.length - 1;
    for (let i = scan; i < lines.length; i++) {
      depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
      if (lines[i].includes('{')) opened = true;
      if (opened && depth === 0) { end = i; break; }
    }

    const rows = [];
    let current = null;
    for (let i = scan; i <= end; i++) {
      const label = /^\s*case '([^']+)':\s*$/.exec(lines[i]);
      if (label) {
        if (current) rows.push(current);
        current = { label: label[1], handler: '' };
        continue;
      }
      if (current && !current.handler) {
        const call = /this\.([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\s*\(/.exec(lines[i]);
        if (call) current.handler = call[1];
      }
    }
    if (current) rows.push(current);
    blocks.push(rows);
    scan = end;
  }

  return blocks;
}

/**
 * Entries of a routing table, if one exists yet: `<label>: function (message) { ... }` or
 * `<label>: (message) => ...` inside an object literal. The handler is the first call in the body.
 */
function tableEntries() {
  const entries = [];
  for (const file of controllerSources()) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/^\s*'([A-Za-z]+)':\s*(?:function\s*)?\([^)]*\)\s*(?:=>)?\s*\{([\s\S]*?)\n\s*\},?\s*$/gm)) {
      const call = /this\.([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\s*\(/.exec(match[2]);
      entries.push({ label: match[1], handler: call ? call[1] : '(none)' });
    }
  }
  return entries;
}

console.log('🧪 Testing the panel message dispatch table...');

const baseline = readBaseline();
const baselineLabels = new Set(baseline.map((entry) => entry.label));
const allBlocks = switchBlocks();
const blocks = allBlocks.filter((block) => block.rows.some((entry) => baselineLabels.has(entry.label)));
const foreignBlocks = allBlocks.filter((block) => !block.rows.some((entry) => baselineLabels.has(entry.label)));
const inTable = tableEntries();

const routed = new Map();
const add = (entry, where) => {
  assert.ok(!routed.has(entry.label), `label "${entry.label}" is routed twice (again in ${where})`);
  routed.set(entry.label, { handler: entry.handler || '(none)', where });
};
blocks.forEach((block, i) => block.rows.forEach((entry) => add(entry, `switch ${i + 1}`)));
inTable.forEach((entry) => add(entry, 'table'));

const missing = baseline.filter((entry) => !routed.has(entry.label));
assert.deepStrictEqual(missing.map((e) => e.label), [], 'labels are no longer routed');

const added = [...routed.keys()].filter((label) => !baseline.some((entry) => entry.label === label));
assert.deepStrictEqual(added, [], 'labels appeared that the baseline did not have');

const changed = baseline.filter((entry) => routed.get(entry.label).handler !== entry.handler);
assert.deepStrictEqual(
  changed.map((e) => `${e.label}: ${e.handler} -> ${routed.get(e.label).handler}`),
  [],
  'a label now resolves to a different handler'
);

const baselineOrder = baseline.map((entry) => entry.label);
blocks.forEach((block, i) => {
  let cursor = 0;
  for (const entry of block.rows) {
    const at = baselineOrder.indexOf(entry.label, cursor);
    assert.ok(at >= 0, `case "${entry.label}" is out of its baseline order in switch ${i + 1}`);
    cursor = at + 1;
  }
});

const inSwitch = blocks.reduce((total, block) => total + block.rows.length, 0);
console.log(`  ✓ ${routed.size} labels routed: ${inSwitch} in ${blocks.length} switch block(s), ${inTable.length} in the table`);
for (const block of foreignBlocks) {
  console.log(`  · switch in ${block.file} routes no baseline label (${block.rows.length}: ${block.rows.map((e) => e.label).join(', ')}), not part of this pin`);
}
console.log('  ✓ every label resolves to its baseline handler, none added, order preserved inside each switch');
console.log('✅ Panel message dispatch table pinned');
