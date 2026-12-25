const assert = require('assert');
const {
  buildMirrorAudioArguments,
  buildMirrorStatsArguments,
  buildMirrorTuningArguments,
  isMirrorAudioRoute,
  isMirrorPerformanceProfile,
  MIRROR_DISPLAY_BUFFER_MS
} = require('../out/domain/mirror-profile');

assert.deepStrictEqual(buildMirrorAudioArguments('computer'), ['--audio-source=output']);
assert.deepStrictEqual(buildMirrorAudioArguments('phone'), ['--no-audio']);

// No panel rate known: the frame cap is left out and the encoder follows the
// phone, rather than being pinned to a number nobody measured.
assert.deepStrictEqual(buildMirrorTuningArguments('speed'), [
  '--max-size=1024',
  '--video-bit-rate=8M',
  '--video-buffer=0',
  '--hwdec=auto'
], 'fast keeps its 1024 px cap and bitrate, with no buffering and no invented fps cap');

// A 90 Hz phone is capped at 90, not at 60.
assert.deepStrictEqual(buildMirrorTuningArguments('speed', 90), [
  '--max-size=1024',
  '--max-fps=90',
  '--video-bit-rate=8M',
  '--video-buffer=0',
  '--hwdec=auto'
], 'the cap follows the panel rate');

assert.deepStrictEqual(buildMirrorTuningArguments('balanced', 90), [
  '--max-size=1600',
  '--max-fps=90',
  '--video-bit-rate=12M',
  '--video-buffer=0',
  '--hwdec=auto'
]);
assert.deepStrictEqual(buildMirrorTuningArguments('ultra', 90), [
  '--max-fps=120',
  '--video-bit-rate=20M',
  '--video-buffer=0',
  '--hwdec=auto'
], 'ultra keeps its own cap, native resolution and highest bitrate');

// Fast is the smooth profile: 60 fps is the target, not a lower number, and the
// size stays the smallest of the three so the link is never the limit.
const fast = buildMirrorTuningArguments('speed', 60);
assert.ok(fast.includes('--max-fps=60'), 'a known panel rate becomes the cap');
assert.ok(fast.includes('--video-buffer=0'),
  'no display buffer: his log showed zero drops, so the buffer was pure latency');
assert.ok(fast.includes('--hwdec=auto'), 'hardware decoding must be explicit, not implied');
assert.ok(fast.includes('--no-mipmaps') === false,
  'mipmaps are meaningless on hardware-decoded frames and only blur a software fallback');
assert.ok(fast.includes('--max-size=1024'), 'fast must not jump back to a native-resolution stream');
assert.strictEqual(MIRROR_DISPLAY_BUFFER_MS, 0,
  'nothing is buffered: a frame is shown as soon as it is decoded');

// Every profile absorbs jitter: the zero buffer was one shared setting and it
// was the stutter in all three.
for (const profile of ['speed', 'balanced', 'ultra']) {
  assert.ok(
    buildMirrorTuningArguments(profile, 90).includes(`--video-buffer=${MIRROR_DISPLAY_BUFFER_MS}`),
    `${profile} must state its display buffer explicitly`
  );
}

assert.deepStrictEqual(buildMirrorStatsArguments(true), ['--print-fps']);
assert.deepStrictEqual(buildMirrorStatsArguments(false), [], 'the readout must be opt-in');

assert.strictEqual(isMirrorAudioRoute('computer'), true);
assert.strictEqual(isMirrorAudioRoute('both'), false);
assert.strictEqual(isMirrorPerformanceProfile('ultra'), true);
assert.strictEqual(isMirrorPerformanceProfile('quality'), true, 'legacy saved profiles must stay valid');
assert.strictEqual(isMirrorPerformanceProfile('fastest'), false);

console.log('✅ Mirroring audio and performance profiles verified');
