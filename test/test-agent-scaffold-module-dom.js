/**
 * Pins media/modules/agentScaffoldModule.js before it is split.
 *
 * The module is one ~400-line initAgentScaffoldModal() that wires the whole agent-scaffold modal,
 * and no test drove it: test-panel-html-surface.js only checks that the file is in the script order.
 * This renders the real modal markup, loads the real module, mixes it into a webview class the way
 * air-flutter.js does, and drives the wiring a user drives - stepper, location type, mode switch,
 * and the team-mode guard.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const repoRoot = path.join(__dirname, '..');
let failures = 0;
let passes = 0;

function ok(label, condition, detail) {
  if (condition) {
    passes++;
    console.log(`  ✅ ${label}`);
  } else {
    failures++;
    console.error(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const { getAgentScaffoldModalHtml } = require(path.join(
  repoRoot,
  'out',
  'controllers',
  'flutter-panel-controller',
  'views',
  'modals',
  'agentScaffoldModalHtml.js'
));

const dom = new JSDOM(`<!DOCTYPE html><html><body>${getAgentScaffoldModalHtml()}</body></html>`, {
  runScripts: 'outside-only',
  pretendToBeVisual: true
});
const { window } = dom;
const posted = [];
const toasts = [];

window.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} });
window.console = console;
window.eval(fs.readFileSync(path.join(repoRoot, 'media', 'modules', 'agentScaffoldModule.js'), 'utf8'));
window.eval(`
  window.AirFlutterWebview = class AirFlutterWebview {
    sendMessage(command, data) { window.__posted.push(Object.assign({ command }, data || {})); }
    showToast(message, type) { window.__toasts.push({ message, type }); }
    refreshToolsStepUI() { window.__toolsRefreshed = (window.__toolsRefreshed || 0) + 1; }
  };
  (function () {
    const mod = window.AirFlutterAgentScaffoldModule;
    for (const prop of Object.getOwnPropertyNames(mod.prototype)) {
      if (prop !== 'constructor') window.AirFlutterWebview.prototype[prop] = mod.prototype[prop];
    }
  })();
`);
window.__posted = posted;
window.__toasts = toasts;

const app = new window.AirFlutterWebview();
const doc = window.document;
const modal = doc.getElementById('agentScaffoldModal');

console.log('🧪 Running the agent scaffold module DOM test...');

// --- 1. Initialisation -------------------------------------------------------------------------
app.pipelineOrder = [];
app.initAgentScaffoldModal();

// initAgentScaffoldModal assigns its own refreshToolsStepUI on the instance, so the counter has to
// wrap the real one rather than replace it in the prototype.
let toolsRefreshed = 0;
const realRefreshTools = app.refreshToolsStepUI;
app.refreshToolsStepUI = function (...args) {
  toolsRefreshed += 1;
  return realRefreshTools.apply(this, args);
};

ok('the modal exists in the real markup', !!modal);
ok('the stepper starts on step 1', app.scaffoldCurrentStep === 1, `got ${app.scaffoldCurrentStep}`);
const stepOne = modal.querySelector('.stepper-step[data-step="1"]');
ok('step 1 is marked active', stepOne.classList.contains('is-active'));

// --- 2. Stepper forward and back ---------------------------------------------------------------
modal.querySelector('[data-stepper-next]').click();
ok('next moves to step 2', app.scaffoldCurrentStep === 2, `got ${app.scaffoldCurrentStep}`);
ok('step 1 is marked completed', stepOne.classList.contains('is-completed'));
ok(
  'the step 2 pane is the active pane',
  modal.querySelector('.stepper-pane[data-step="2"]').classList.contains('is-active')
);

modal.querySelector('[data-stepper-back]').click();
ok('back returns to step 1', app.scaffoldCurrentStep === 1, `got ${app.scaffoldCurrentStep}`);

// --- 3. Team mode with too few roles is refused, with a toast -----------------------------------
const genModeInput = doc.getElementById('scaffoldGenModeInput');
const nextBtn = modal.querySelector('[data-stepper-next]');
nextBtn.click(); // to step 2
genModeInput.value = 'team';
app.pipelineOrder = [];
toasts.length = 0;
nextBtn.click();
ok('team mode with fewer than 2 roles does not advance', app.scaffoldCurrentStep === 2, `got ${app.scaffoldCurrentStep}`);
ok('team mode with fewer than 2 roles shows an error toast', toasts.length === 1 && toasts[0].type === 'error');

app.pipelineOrder = ['planner', 'developer'];
toasts.length = 0;
nextBtn.click();
ok('team mode with 2 roles advances to step 3', app.scaffoldCurrentStep === 3, `got ${app.scaffoldCurrentStep}`);
ok('no toast when the team is valid', toasts.length === 0);

// --- 4. Reaching step 4 refreshes the tools UI -------------------------------------------------
app.scaffoldCurrentStep = 3;
toolsRefreshed = 0;
nextBtn.click();
ok('step 4 refreshes the tools UI', app.scaffoldCurrentStep === 4 && toolsRefreshed === 1, `step ${app.scaffoldCurrentStep}, refreshed ${toolsRefreshed}`);

// --- 5. Location type reveals the external path row --------------------------------------------
const pathRow = doc.getElementById('scaffoldExternalPathRow');
const externalRadio = modal.querySelector('input[name="scaffoldLocation"][value="external"]');
const workspaceRadio = modal.querySelector('input[name="scaffoldLocation"][value="workspace"]');
if (externalRadio) {
  pathRow.hidden = true;
  externalRadio.checked = true;
  externalRadio.dispatchEvent(new window.Event('change'));
  ok('choosing external reveals the path row', pathRow.hidden === false);
  if (workspaceRadio) {
    workspaceRadio.checked = true;
    workspaceRadio.dispatchEvent(new window.Event('change'));
    ok('choosing workspace hides the path row again', pathRow.hidden === true);
  }
} else {
  ok('the location radios exist in the markup', false, 'no input[name="scaffoldLocation"][value="external"]');
}

// --- 6. The browse button asks the host for a folder -------------------------------------------
posted.length = 0;
const browseBtn = doc.getElementById('browseScaffoldProjectBtn');
if (browseBtn) {
  browseBtn.click();
  ok(
    'browse posts selectAgentScaffoldProject',
    posted.length === 1 && posted[0].command === 'selectAgentScaffoldProject',
    JSON.stringify(posted)
  );
} else {
  ok('the browse button exists in the markup', false);
}

// --- 7. Close hides the modal ------------------------------------------------------------------
const closeBtn = doc.getElementById('closeAgentScaffoldModalBtn');
if (closeBtn) {
  modal.hidden = false;
  closeBtn.click();
  ok('close hides the modal', modal.hidden === true);
} else {
  ok('the close button exists in the markup', false);
}

console.log(`\n${failures === 0 ? '🎉' : '❌'} agent scaffold module: ${passes} passed, ${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
