/**
 * The panel's Flutter command ids, in one place.
 *
 * "Build App Bundle (AAB)" in the command palette always answered "Unknown
 * command: buildAppBundle": the palette id was mapped to an id the dispatcher
 * did not have. These assertions hold the three lists together — the palette
 * registrations, the panel buttons, and the table the dispatcher reads — so the
 * same mismatch cannot come back quietly.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  PANEL_FLUTTER_COMMANDS,
  PANEL_PALETTE_COMMANDS,
  normalizeBuildMode,
  DEFAULT_BUILD_MODE
} = require('../out/controllers/flutter-panel-controller/panelFlutterCommands');

const repoRoot = path.join(__dirname, '..');
const controllerSource = fs.readFileSync(
  path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'FlutterPanelController.ts'),
  'utf8'
);
const panelHtmlSource = fs.readFileSync(
  path.join(repoRoot, 'src', 'controllers', 'flutter-panel-controller', 'views', 'panelHtml.ts'),
  'utf8'
);
const packageJson = require(path.join(repoRoot, 'package.json'));

// --- The panel's own buttons --------------------------------------------
// The panel dispatches from data-air-action/data-air-arg since the CSP change;
// the inline onclick form is still accepted so a half-migrated panel cannot slip
// through with no ids found at all.
const panelCommandIds = new Set(
  [...panelHtmlSource.matchAll(/executeFlutterCommand\('([^']+)'\)|data-air-action="executeFlutterCommand"\s+data-air-arg="([^"]+)"/g)]
    .map(match => match[1] || match[2])
);
assert.ok(panelCommandIds.size >= 9, 'the panel still has its Flutter command buttons');
for (const commandId of panelCommandIds) {
  assert.ok(
    Object.prototype.hasOwnProperty.call(PANEL_FLUTTER_COMMANDS, commandId),
    `panel button ${commandId} has no entry in PANEL_FLUTTER_COMMANDS`
  );
}

// --- The command palette ------------------------------------------------
const declaredCommands = new Set(packageJson.contributes.commands.map(entry => entry.command));
for (const [paletteId, panelCommandId] of Object.entries(PANEL_PALETTE_COMMANDS)) {
  assert.ok(declaredCommands.has(paletteId), `package.json must declare ${paletteId}, or the palette never shows it`);
  assert.ok(
    Object.prototype.hasOwnProperty.call(PANEL_FLUTTER_COMMANDS, panelCommandId),
    `${paletteId} dispatches ${panelCommandId}, which the dispatcher does not know`
  );
}
// The specific defect: the AAB palette entry must land on the id the panel
// button uses, not on a name of its own.
assert.strictEqual(PANEL_PALETTE_COMMANDS['airFlutter.buildAppBundle'], 'buildAppBundle');
// The panel button and the palette entry are two ids for the same build.
for (const id of ['buildAAB', 'buildAppBundle']) {
  assert.ok(PANEL_FLUTTER_COMMANDS[id], `${id} is dispatchable`);
  assert.strictEqual(PANEL_FLUTTER_COMMANDS[id].kind, 'task');
  assert.deepStrictEqual(PANEL_FLUTTER_COMMANDS[id].args, ['build', 'appbundle']);
}

// --- The controller's dispatch ids ------------------------------------
// Every id the controller names has to exist in PANEL_FLUTTER_COMMANDS, so an
// id can never drift away from the table the way `buildAppBundle` did.
const dispatchLiterals = [...controllerSource.matchAll(/handleFlutterCommand\('([^']+)'\)/g)].map(match => match[1]);
assert.ok(dispatchLiterals.length >= 7, 'the controller still dispatches panel commands');
for (const commandId of dispatchLiterals) {
  assert.ok(
    Object.prototype.hasOwnProperty.call(PANEL_FLUTTER_COMMANDS, commandId),
    `the controller dispatches ${commandId}, which is not in PANEL_FLUTTER_COMMANDS`
  );
}
// The palette registration for AAB must name the id the dispatcher knows.
const aabRegistration = controllerSource.slice(controllerSource.indexOf("registerCommand('airFlutter.buildAppBundle'"));
assert.ok(
  /handleFlutterCommand\('buildAppBundle'\)/.test(aabRegistration.slice(0, 300)),
  'the AAB palette command dispatches buildAppBundle'
);
// The switch that used to hold the ids is gone: the table is the only list.
assert.ok(
  !/switch \(commandId\)/.test(controllerSource),
  'handleFlutterCommand must dispatch from the table, not a parallel switch'
);

// --- Every dispatchable id is reachable, and every reachable id exists ---
const reachable = new Set([
  ...panelCommandIds,
  ...Object.values(PANEL_PALETTE_COMMANDS),
  ...dispatchLiterals
]);
for (const commandId of reachable) {
  assert.ok(
    Object.prototype.hasOwnProperty.call(PANEL_FLUTTER_COMMANDS, commandId),
    `${commandId} is dispatched but has no entry`
  );
}
for (const commandId of Object.keys(PANEL_FLUTTER_COMMANDS)) {
  assert.ok(
    reachable.has(commandId),
    `PANEL_FLUTTER_COMMANDS.${commandId} is never dispatched; either wire it up or drop it`
  );
}

// --- Build mode setting -------------------------------------------------
// A build with no setting stays release: an unset value must never turn
// Build APK into a debug artifact.
assert.strictEqual(DEFAULT_BUILD_MODE, 'release');
assert.strictEqual(normalizeBuildMode(undefined), 'release');
assert.strictEqual(normalizeBuildMode(''), 'release');
assert.strictEqual(normalizeBuildMode('release'), 'release');
assert.strictEqual(normalizeBuildMode(' profile '), 'profile');
assert.strictEqual(normalizeBuildMode('Release'), DEFAULT_BUILD_MODE, 'an unknown mode falls back, it is not passed through');

// --- The settings are actually read -------------------------------------
// airFlutter.flutterPath and airFlutter.defaultBuildMode were declared in
// package.json and read nowhere, so a configured SDK and a chosen mode did
// nothing. Both reads have to stay in the run/build path.
const properties = packageJson.contributes.configuration.properties;
assert.ok(properties['airFlutter.flutterPath'], 'flutterPath is still declared');
assert.ok(properties['airFlutter.defaultBuildMode'], 'defaultBuildMode is still declared');
assert.ok(
  /getConfiguration\('airFlutter'\)\.get<string>\('flutterPath'\)/.test(controllerSource),
  'the controller reads airFlutter.flutterPath'
);
assert.ok(
  /getConfiguration\('airFlutter'\)\.get<string>\('defaultBuildMode'\)/.test(controllerSource),
  'the controller reads airFlutter.defaultBuildMode'
);
assert.ok(
  /runVisibleTask\(spec\.name, formatShellCommandLine\(executable, args\)/.test(controllerSource),
  'the run/build path launches the resolved executable with its arguments'
);
const visibleTaskSource = fs.readFileSync(
  path.join(repoRoot, 'src', 'infra', 'vscode', 'run-visible-task.ts'),
  'utf8'
);
assert.ok(
  /export function formatShellCommandLine/.test(visibleTaskSource),
  'the command-line formatter is available for the run/build path'
);

console.log('Panel command id tests passed.');
