/**
 * The Build Runner cockpit's webview half.
 *
 * What used to be wrong here: stderr was appended like stdout (so errors were
 * invisible), every chunk re-serialized the whole pane (`textContent +=`, which
 * is quadratic on a long build), a failed build went straight back to IDLE with
 * no word about it, the "VS Code Terminal" button always asked for build mode
 * (never watch), and the --delete-conflicting-outputs checkbox was ignored on
 * that path.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { getBuildRunnerViewHtml } = require('../out/controllers/flutter-panel-controller/views/tabs/buildRunnerViewHtml');

const dom = new JSDOM(`<body>${getBuildRunnerViewHtml()}</body>`, { runScripts: 'outside-only' });
const { window } = dom;
window.eval(fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'buildRunnerModule.js'), 'utf8'));

const cockpit = new window.AirFlutterBuildRunnerModule();
const messages = [];
const toasts = [];
cockpit.sendMessage = (command, payload) => messages.push({ command, payload });
cockpit.showToast = (message, type) => toasts.push({ message, type });
cockpit.initBuildRunner();

const byId = id => window.document.getElementById(id);
const lastMessage = () => messages.at(-1);

// --- Buttons send what the form says -------------------------------------
byId('brRunBuildBtn').click();
assert.strictEqual(lastMessage().command, 'startBuildRunner');
// The payload comes from the JSDOM realm, so compare fields, not prototypes.
assert.strictEqual(lastMessage().payload.watch, false);
assert.strictEqual(lastMessage().payload.deleteConflictingOutputs, true);
assert.strictEqual(lastMessage().payload.buildFilter, '');

byId('brRunWatchBtn').click();
assert.strictEqual(lastMessage().payload.watch, true);

byId('brFilterInput').value = '  lib/**.dart  ';
byId('brRunBuildBtn').click();
assert.strictEqual(lastMessage().payload.buildFilter, 'lib/**.dart', 'the filter is trimmed, not dropped');

byId('brDeleteConflictsCheckbox').checked = false;
byId('brRunBuildBtn').click();
assert.strictEqual(lastMessage().payload.deleteConflictingOutputs, false, 'the checkbox is honoured');

// The terminal button used to hardcode watch: false, so watch mode was unreachable there.
byId('brOpenTerminalWatchBtn').click();
assert.strictEqual(lastMessage().command, 'openBuildRunnerTerminal');
assert.strictEqual(lastMessage().payload.watch, true, 'the terminal can open in watch mode');
assert.strictEqual(lastMessage().payload.deleteConflictingOutputs, false);
assert.strictEqual(lastMessage().payload.buildFilter, 'lib/**.dart');

byId('brOpenTerminalBtn').click();
assert.strictEqual(lastMessage().payload.watch, false);

// --- Output: errors are marked, appending is linear ----------------------
const log = byId('brOutputLog');
assert.match(log.textContent, /Ready\. Click/, 'the placeholder is there before the first chunk');

cockpit.handleBuildRunnerLog('stdout line\n', false);
assert.strictEqual(log.textContent, 'stdout line\n', 'the first chunk replaces the placeholder');

cockpit.handleBuildRunnerLog('stderr line\n', true);
assert.strictEqual(log.textContent, 'stdout line\nstderr line\n');
const errorSpans = log.querySelectorAll('span.br-log-error');
assert.strictEqual(errorSpans.length, 1, 'stderr is wrapped so it reads differently');
assert.strictEqual(errorSpans[0].textContent, 'stderr line\n');

// One node per chunk: a concatenation would keep a single text node.
const nodesBefore = log.childNodes.length;
cockpit.handleBuildRunnerLog('a', false);
cockpit.handleBuildRunnerLog('b', false);
assert.strictEqual(log.childNodes.length, nodesBefore + 2, 'each chunk is its own node');
assert.strictEqual(log.textContent.endsWith('ab'), true);

// The pane stays bounded on a very long build.
for (let index = 0; index < 4200; index += 1) {
  cockpit.handleBuildRunnerLog('x', false);
}
assert.ok(log.childNodes.length <= 4000, `the pane is capped (${log.childNodes.length} nodes)`);

// The source must not go back to textContent concatenation.
const moduleSource = fs.readFileSync(path.join(__dirname, '..', 'media', 'modules', 'buildRunnerModule.js'), 'utf8');
assert.ok(!/textContent\s*\+=/.test(moduleSource), 'no chunk is appended with textContent +=');

// --- Status: running, failed, idle --------------------------------------
cockpit.handleBuildRunnerStatus({ isRunning: true, isWatching: false });
assert.strictEqual(byId('brStatusBadge').textContent, 'BUILDING');
assert.strictEqual(byId('brStatusBadge').className, 'status-badge is-active');
assert.strictEqual(byId('brRunBuildBtn').disabled, true);
assert.strictEqual(byId('brStopBtn').disabled, false);

cockpit.handleBuildRunnerStatus({ isRunning: true, isWatching: true });
assert.strictEqual(byId('brStatusBadge').textContent, 'WATCHING');

const toastsBeforeFailure = toasts.length;
cockpit.handleBuildRunnerStatus({ isRunning: false, lastRunFailed: true, lastExitCode: 1 });
assert.strictEqual(byId('brStatusBadge').textContent, 'FAILED', 'a failed build does not read as IDLE');
assert.strictEqual(byId('brStatusBadge').className, 'status-badge is-error');
assert.strictEqual(byId('brStopBtn').disabled, true);
assert.strictEqual(byId('brRunBuildBtn').disabled, false);
assert.strictEqual(toasts.length, toastsBeforeFailure + 1, 'the failure is said out loud');
assert.match(toasts.at(-1).message, /failed with code 1/);
assert.strictEqual(toasts.at(-1).type, 'error');

// A reopened panel replays the failure without toasting it again.
cockpit.handleBuildRunnerStatus({ isRunning: false, lastRunFailed: true, lastExitCode: 1 });
assert.strictEqual(toasts.length, toastsBeforeFailure + 1, 'a replayed failure does not toast twice');
assert.strictEqual(byId('brStatusBadge').textContent, 'FAILED');

cockpit.handleBuildRunnerStatus({ isRunning: false, lastRunFailed: false, lastExitCode: 0 });
assert.strictEqual(byId('brStatusBadge').textContent, 'IDLE');
assert.strictEqual(byId('brStatusBadge').className, 'status-badge is-disabled');
assert.strictEqual(byId('brRunBuildBtn').disabled, false);
assert.strictEqual(byId('brStopBtn').disabled, true);

// --- Clear output -------------------------------------------------------
byId('brClearLogBtn').click();
assert.strictEqual(log.textContent, 'Output cleared.\n');
assert.strictEqual(log.childNodes.length, 1);
cockpit.handleBuildRunnerLog('after clear\n', false);
assert.strictEqual(log.textContent, 'after clear\n', 'the placeholder does not come back after a clear');

console.log('Build runner cockpit DOM tests passed.');
