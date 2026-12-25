/**
 * A mirror that does not start is worse than a mirror with one tuning flag
 * missing: an older scrcpy exits with "unknown option" on a flag it does not
 * know, so every argument is checked against that binary's own --help first.
 */
const assert = require('assert');
const {
  buildMirrorTuningArguments,
  filterScrcpyArguments,
  parseScrcpyHelpOptions,
  SAFE_SCRCPY_TUNING_ARGUMENTS,
  scrcpyOptionOf
} = require('../out/domain/mirror-profile');

// --help text as scrcpy prints it: "  --max-fps=value" lines, some options
// with no value, some mentioned inside prose.
const HELP = `
Usage: scrcpy [options]

    --serial=serial             The device serial number
    --max-size=value            Limit both dimensions
    --max-fps=value             Limit the frame rate
    --video-bit-rate=value      Video bit rate
    --video-buffer=ms           Add a buffering delay
    --stay-awake                Keep the device awake
    --window-title=title        Window title
    --no-audio                  Do not forward audio
    --always-on-top             Keep the window above others
`;

const advertised = parseScrcpyHelpOptions(HELP);
assert.ok(advertised.has('--max-fps'), 'help options are parsed with the leading dashes');
assert.ok(!advertised.has('--hwdec'), 'an option the help does not list is not advertised');

// The real regression: a build without --hwdec must not be handed --hwdec, or
// scrcpy exits 1 and no mirror appears at all.
const fast = buildMirrorTuningArguments('speed', 60);
assert.ok(fast.includes('--hwdec=auto'), 'the builder still asks for hardware decoding');

const filtered = filterScrcpyArguments(fast, advertised);
assert.ok(!filtered.some(a => a.startsWith('--hwdec')),
  'a flag the probed help does not list must be dropped, not passed');
assert.ok(filtered.includes('--max-fps=60'), 'advertised flags survive the filter');
assert.ok(filtered.includes('--video-buffer=0'), 'the no-buffer flag survives when the binary knows it');

// Values are not mistaken for options, and the serial/title always stay: they
// decide which phone is mirrored and are in every supported release.
const full = filterScrcpyArguments(['--serial', '192.168.1.50:5555', '--window-title', 'Air Flutter', '--keyboard=uhid'], advertised);
assert.deepStrictEqual(full, ['--serial', '192.168.1.50:5555', '--window-title', 'Air Flutter'],
  'bare values stay, an unknown option goes');

// A probe that returns nothing (no --help, an unreadable binary) must fall back
// to the long-standing safe set rather than passing everything through.
// The fallback keeps the same shape Fast now uses: size, bitrate, no buffer.
const fallback = filterScrcpyArguments(buildMirrorTuningArguments('speed'), undefined);
assert.deepStrictEqual(fallback, SAFE_SCRCPY_TUNING_ARGUMENTS,
  'without a probe result only the known-safe tuning flags are used');
assert.ok(!fallback.some(a => a.startsWith('--hwdec')), 'the fallback never carries the risky flag');
assert.deepStrictEqual(filterScrcpyArguments(buildMirrorTuningArguments('speed'), new Set()), fallback,
  'an empty probe result is treated as no probe result');

assert.strictEqual(scrcpyOptionOf('--video-buffer=30'), '--video-buffer');
assert.strictEqual(scrcpyOptionOf('--stay-awake'), '--stay-awake');
assert.strictEqual(scrcpyOptionOf('192.168.1.50:5555'), undefined);

console.log('✅ scrcpy flag probing verified');

// The fps flag is old enough to be safe everywhere, and the diagnostics line
// needs it, so it must survive the no-probe fallback too.
const withStats = filterScrcpyArguments(['--max-fps=60', '--print-fps'], undefined);
assert.ok(withStats.includes('--print-fps'), 'the fps flag survives the fallback set');

// Silent omission is what made "is this flag even reaching the phone?"
// unanswerable, so the filter reports what it removed.
const { filterScrcpyArgumentsWithDropped } = require('../out/domain/mirror-profile');
const report = filterScrcpyArgumentsWithDropped(
  ['--max-size=1024', '--max-fps=90', '--video-bit-rate=8M', '--hwdec=auto'],
  new Set(['--max-size', '--video-bit-rate'])
);
assert.deepStrictEqual(report.args, ['--max-size=1024', '--video-bit-rate=8M']);
assert.deepStrictEqual(report.dropped, ['--max-fps=90', '--hwdec=auto'],
  'every removed flag is named, with its value, so the log can say what was not passed');
assert.deepStrictEqual(filterScrcpyArgumentsWithDropped(['--max-size=1024'], undefined).dropped, [],
  'the fallback set keeps everything it allows and reports nothing');
