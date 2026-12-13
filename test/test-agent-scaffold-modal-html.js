/**
 * Pins src/controllers/flutter-panel-controller/views/modals/agentScaffoldModalHtml.ts before it is
 * split.
 *
 * The file is one 451-line HTML template returned by a single function, and no test named it. A
 * split by step means composing that string from several fragments, which is exactly the kind of
 * change that silently shifts whitespace, drops a line, or reorders a section. So the pin is the
 * whole string, byte for byte, plus the ids and step markers the modal's JavaScript depends on.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const {
  getAgentScaffoldModalHtml
} = require(path.join(
  repoRoot,
  'out',
  'controllers',
  'flutter-panel-controller',
  'views',
  'modals',
  'agentScaffoldModalHtml.js'
));

console.log('🧪 Testing the agent scaffold modal template...');

const html = getAgentScaffoldModalHtml();
const recorded = fs.readFileSync(path.join(repoRoot, '.refactor-agent-scaffold-modal.html'), 'utf8');

// 1. Byte for byte
if (html !== recorded) {
  const a = html.split('\n');
  const b = recorded.split('\n');
  let line = 0;
  while (line < a.length && line < b.length && a[line] === b[line]) {
    line += 1;
  }
  assert.fail(
    `the modal template changed: ${html.length} bytes vs ${recorded.length} recorded, ` +
      `first difference at line ${line + 1}\n  now:      ${JSON.stringify(a[line])}\n  recorded: ${JSON.stringify(b[line])}`
  );
}
console.log(`  ✓ ${recorded.length} bytes, ${recorded.split('\n').length} lines, identical to the snapshot`);

// 2. The anchors the modal's JavaScript and CSS look up
const REQUIRED_IDS = [
  'agentScaffoldModal',
  'agentScaffoldModalTitle',
  'closeAgentScaffoldModalBtn',
  'scaffoldExternalPathRow'
];
for (const id of REQUIRED_IDS) {
  assert.ok(html.includes(`id="${id}"`), `the modal lost id="${id}"`);
}
console.log(`  ✓ ${REQUIRED_IDS.length} required element ids present`);

// 3. The five stepper steps, in order
const steps = [...html.matchAll(/class="stepper-step[^"]*" data-step="(\d)"/g)].map((m) => Number(m[1]));
assert.deepStrictEqual(steps, [1, 2, 3, 4, 5], 'the stepper steps changed');
console.log(`  ✓ ${steps.length} stepper steps, in order`);

// 4. Every step section is still labelled, so a split cannot drop one quietly
const stepComments = [...html.matchAll(/<!-- STEP (\d):/g)].map((m) => Number(m[1]));
assert.deepStrictEqual(stepComments, [1, 2, 3, 4, 5], 'a step section is missing or reordered');
console.log(`  ✓ ${stepComments.length} step sections labelled`);

console.log('🎉 Agent scaffold modal template pin passed!');
