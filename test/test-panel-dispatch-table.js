/**
 * Panel message dispatch - pins the routing table.
 *
 * Wave 3 replaces the 169-case switch inside openFlutterPanel with a routing table, one group of
 * cases at a time. This test reads the controller sources and proves, after every group, that:
 *
 *   1. every label from the baseline is still routed, exactly once, to the same handler;
 *   2. no label appeared that the baseline did not have;
 *   3. the labels still in the switch keep their original relative order.
 *
 * Point 3 is the one a normal surface pin cannot see: reordering cases can change behaviour
 * where arms fall through or share side effects, and no other test would notice.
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

/** Case arms in the switch, in source order. */
function switchCases() {
  const lines = fs.readFileSync(path.join(controllerDir, 'FlutterPanelController.ts'), 'utf8').split('\n');
  const start = lines.findIndex((line) => /switch \(message\.command\)/.test(line));
  if (start < 0) return [];
  let depth = 0;
  let opened = false;
  let end = lines.length - 1;
  for (let i = start; i < lines.length; i++) {
    depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
    if (lines[i].includes('{')) opened = true;
    if (opened && depth === 0) { end = i; break; }
  }

  const rows = [];
  let current = null;
  for (let i = start; i <= end; i++) {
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
  return rows;
}

/**
 * Entries of the routing table, if one exists yet: `<label>: function (message) { ... }` or
 * `<label>: (message) => ...` inside an object or Map literal. The handler is the first call the
 * body makes.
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
const inSwitch = switchCases();
const inTable = tableEntries();

const routed = new Map();
const add = (entry, where) => {
  assert.ok(!routed.has(entry.label), `label "${entry.label}" is routed twice (again in ${where})`);
  routed.set(entry.label, { handler: entry.handler || '(none)', where });
};
for (const entry of inSwitch) add(entry, 'switch');
for (const entry of inTable) add(entry, 'table');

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
const switchOrder = inSwitch.map((entry) => entry.label);
let cursor = 0;
for (const label of switchOrder) {
  const at = baselineOrder.indexOf(label, cursor);
  assert.ok(at >= 0, `case "${label}" moved out of its original order in the switch`);
  cursor = at + 1;
}

console.log(`  ✓ ${routed.size} labels routed: ${inSwitch.length} in the switch, ${inTable.length} in the table`);
console.log('  ✓ every label resolves to its baseline handler, none added, switch order preserved');
console.log('✅ Panel message dispatch table pinned');
