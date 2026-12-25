/**
 * The mirror diagnostics line is the answer to "why is it lagging": it has to
 * name the frame rate, the adb pressure the extension itself is adding, and the
 * slowest call, in one readable line. Pure formatting and bookkeeping, tested
 * without a device.
 */
const assert = require('assert');
const { AdbMetrics, adbCallLabel } = require('../out/domain/diagnostics/adb-metrics');
const { formatDiagnosticsLine } = require('../out/domain/diagnostics/mirror-diagnostics');

// Labels name the thing the user would recognise, never the serial.
assert.strictEqual(adbCallLabel(['-s', '192.168.1.50:5555', 'shell', 'dumpsys', 'battery']), 'dumpsys battery');
assert.strictEqual(adbCallLabel(['devices', '-l']), 'devices -l');
assert.strictEqual(adbCallLabel(['-s', 'X', 'shell']), 'shell');
assert.ok(
  adbCallLabel(['-s', 'X', 'shell', 'echo __MARK__; getprop; dumpsys battery; dumpsys power']).length <= 41,
  'a long shell command is cut so the line stays readable'
);

// The window maths: 3 calls in 5 s is 0.6/s, and the slowest is named.
let clock = 0;
const metrics = new AdbMetrics(() => clock);
clock = 1000;
metrics.record('getprop', 40);
metrics.record('dumpsys connectivity', 210);
clock = 2000;
metrics.record('devices -l', 15);

const snapshot = metrics.consume(5000);
assert.strictEqual(snapshot.count, 3);
assert.strictEqual(snapshot.perSecond, 0.6);
assert.deepStrictEqual(snapshot.slowest, { label: 'dumpsys connectivity', durationMs: 210 });

// A consumed window does not leak into the next one.
assert.strictEqual(metrics.consume(5000).count, 0, 'a second read of the same window reports nothing new');

// Calls older than the window are not counted.
clock = 20000;
metrics.record('late call', 5);
assert.strictEqual(metrics.consume(5000).count, 1);
assert.strictEqual(metrics.consume(5000).count, 0);

// The line itself.
const line = formatDiagnosticsLine({
  serial: '192.168.1.50:5555',
  stats: { fps: 59, skippedFrames: 0, width: 460, height: 1024 },
  adb: { count: 3, perSecond: 0.6, slowest: { label: 'dumpsys connectivity', durationMs: 210 } },
  windowMs: 5000
});
assert.strictEqual(
  line,
  'mirror diag 192.168.1.50:5555: 59 fps (screen-driven) | no drops | 460x1024 | adb 0.6/s (3 calls) | slowest adb 210 ms (dumpsys connectivity)'
);

// A starved stream and a software decoder both have to be visible.
const bad = formatDiagnosticsLine({
  serial: 'phone',
  stats: { fps: 41, skippedFrames: 12, softwareDecoding: true },
  adb: { count: 0, perSecond: 0, slowest: undefined },
  windowMs: 5000
});
assert.ok(bad.includes('41 fps') && bad.includes('12 DROPPED'), 'a starved stream shows fps and shouts the drops');
assert.ok(bad.includes('software decode'), 'a software decode fallback is named');
assert.ok(bad.includes('adb 0/s (0 calls)'), 'an idle extension says so');

// No scrcpy counter yet (an old binary, or the first second of a session).
const unknown = formatDiagnosticsLine({
  serial: 'phone',
  stats: {},
  adb: { count: 1, perSecond: 0.2, slowest: { label: 'getprop', durationMs: 30 } },
  windowMs: 5000
});
assert.ok(unknown.includes('fps n/a'), 'an unreported frame rate is said plainly, never guessed');
assert.ok(unknown.includes('1 call'), 'one call is singular');

console.log('✅ Mirror diagnostics line verified');

// Why the frame rate is missing has to be said, not left as a bare n/a: an old
// scrcpy with no fps flag is a different problem from a session that has not
// printed its first counter line yet.
const noCounter = formatDiagnosticsLine({
  serial: 'phone',
  stats: {},
  adb: { count: 0, perSecond: 0, slowest: undefined },
  windowMs: 5000,
  statsAvailable: false
});
assert.ok(noCounter.includes('no fps counter'), 'a binary without the flag is named as the reason');

const waiting = formatDiagnosticsLine({
  serial: 'phone',
  stats: {},
  adb: { count: 0, perSecond: 0, slowest: undefined },
  windowMs: 5000,
  statsAvailable: true
});
assert.ok(waiting.includes('not reported yet'), 'a session that has not printed yet says exactly that');
assert.ok(!waiting.includes('no fps counter'), 'and does not blame the binary');

// The frame rate is only meaningful next to the panel's own rate.
const withPanel = formatDiagnosticsLine({
  serial: 'phone',
  stats: { fps: 38, skippedFrames: 0, width: 472, height: 1024 },
  adb: { count: 0, perSecond: 0, slowest: undefined },
  windowMs: 5000,
  panelHz: 60.000004
});
assert.ok(withPanel.includes('38 fps') && withPanel.includes('no drops'), 'a steady low rate with no drops is shown as such');
assert.ok(withPanel.includes('panel 60Hz'), 'the panel rate is rounded and named');
assert.ok(!formatDiagnosticsLine({ serial: 'p', stats: { fps: 60 }, adb: { count: 0, perSecond: 0 }, windowMs: 5000 }).includes('panel'),
  'an unreadable panel rate is left out rather than guessed');

// The panel rate has to be found whichever way the device names it.
const { parsePanelRefreshRate } = require('../out/domain/diagnostics/mirror-diagnostics');
assert.strictEqual(parsePanelRefreshRate('fps=60.0'), 60, 'the active display mode names it fps=');
assert.strictEqual(parsePanelRefreshRate('mRefreshRate=120.000004'), 120, 'older builds name it mRefreshRate=');
assert.strictEqual(parsePanelRefreshRate('refresh-rate 90'), 90, 'SurfaceFlinger names it refresh-rate');
assert.strictEqual(parsePanelRefreshRate('null'), undefined, 'a null setting is not a rate');
assert.strictEqual(parsePanelRefreshRate(''), undefined, 'nothing read means nothing shown');
assert.strictEqual(parsePanelRefreshRate('5'), undefined, 'a number outside any panel range is ignored');
