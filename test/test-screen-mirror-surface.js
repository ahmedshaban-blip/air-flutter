/**
 * Pins src/domain/screen-mirror/index.ts before it is split.
 *
 * The file had no test that named it, which is exactly the state the brief's Phase 1 forbids
 * before a split: a move could drop a public method or change how the manager tracks its own
 * state and nothing would notice. So this checks two things - the surface (every public method,
 * with its arity) and the behaviour that needs no adb and no scrcpy (serial validation, the
 * mirroring flag, and the physical-display bookkeeping).
 */
const assert = require('assert');
const path = require('path');
const Module = require('module');
const fs = require('fs');
const os = require('os');

const repoRoot = path.join(__dirname, '..');

// Minimal vscode stub: the module only needs an EventEmitter at import time.
const stubPath = path.join(os.tmpdir(), '__screen_mirror_vscode_stub.js');
fs.writeFileSync(
  stubPath,
  `class EventEmitter {
     constructor() { this.listeners = new Set(); this.event = (fn) => { this.listeners.add(fn); return { dispose: () => this.listeners.delete(fn) }; }; }
     fire(value) { for (const fn of this.listeners) fn(value); }
     dispose() { this.listeners.clear(); }
   }
   module.exports = { EventEmitter, window: { showErrorMessage: () => {}, showInformationMessage: () => {} } };`
);
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'vscode') return stubPath;
  return originalResolve.call(this, request, ...rest);
};

const modulePath = path.join(repoRoot, 'out', 'domain', 'screen-mirror', 'index.js');
const mirror = require(modulePath);

console.log('🧪 Testing the screen mirror surface...');

// 1. Exports
assert.deepStrictEqual(
  Object.keys(mirror).sort(),
  ['ScreenMirrorManager'],
  'the module must export ScreenMirrorManager and nothing else'
);
assert.strictEqual(typeof mirror.ScreenMirrorManager, 'function', 'ScreenMirrorManager must be a class');
console.log('  ✓ exports: ScreenMirrorManager');

// 2. Public surface, with arity
const EXPECTED_METHODS = [
  ['start', 3],
  ['startWirelessDisplay', 3],
  ['configureHardwareKeyboardLayout', 2],
  ['stop', 1],
  ['isMirroring', 1],
  ['getActiveDeviceSerial', 0],
  ['wasPhysicalDisplayTurnedOff', 1],
  ['markPhysicalDisplayOn', 1],
  ['markPhysicalDisplayOff', 1],
  ['restartWithPhysicalDisplayOff', 1],
  ['selectScrcpyExecutable', 0]
];
for (const [name, arity] of EXPECTED_METHODS) {
  const fn = mirror.ScreenMirrorManager.prototype[name];
  assert.strictEqual(typeof fn, 'function', `ScreenMirrorManager.${name} must stay a method`);
  assert.strictEqual(fn.length, arity, `ScreenMirrorManager.${name} must keep ${arity} parameter(s)`);
}
assert.strictEqual(
  typeof mirror.ScreenMirrorManager.prototype.startWirelessDisplay,
  'function',
  'the wireless-display entry point must stay'
);
console.log(`  ✓ ${EXPECTED_METHODS.length} public methods still resolve with their arity`);

// 3. Behaviour that needs no device
(async () => {
  const context = { globalState: { get: () => undefined, update: () => Promise.resolve() }, extensionPath: repoRoot };
  const manager = new mirror.ScreenMirrorManager(context);

  assert.strictEqual(manager.isMirroring(), false, 'a fresh manager is not mirroring');
  assert.strictEqual(manager.getActiveDeviceSerial(), undefined, 'a fresh manager has no active device');

  let rejected = null;
  try {
    await manager.start('bad serial!', 'phone', '/usr/bin/adb', {});
  } catch (error) {
    rejected = error;
  }
  assert.ok(rejected, 'an invalid serial must reject');
  assert.strictEqual(rejected.message, 'Invalid Android device serial.', 'the serial guard message must stay');

  assert.strictEqual(manager.wasPhysicalDisplayTurnedOff('SERIAL1'), false, 'display starts on');
  manager.markPhysicalDisplayOff('SERIAL1');
  assert.strictEqual(manager.wasPhysicalDisplayTurnedOff('SERIAL1'), true, 'marking off must be remembered');
  manager.markPhysicalDisplayOn('SERIAL1');
  assert.strictEqual(manager.wasPhysicalDisplayTurnedOff('SERIAL1'), false, 'marking on must clear it');
  assert.strictEqual(
    manager.wasPhysicalDisplayTurnedOff('SERIAL2'),
    false,
    'the bookkeeping is per device'
  );
  console.log('  ✓ serial guard and physical-display bookkeeping behave as before');

  console.log('✅ Screen mirror surface pinned');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
