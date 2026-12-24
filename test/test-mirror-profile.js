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

assert.deepStrictEqual(buildMirrorTuningArguments('speed'), [
  '--max-size=1024',
  '--max-fps=60',
  '--video-bit-rate=8M',
  '--video-buffer=30',
  '--hwdec=auto'
], 'fast must keep the 60 fps target, a 1024 px cap and a bitrate that feeds it');
assert.deepStrictEqual(buildMirrorTuningArguments('balanced'), [
  '--max-size=1600',
  '--max-fps=60',
  '--video-bit-rate=12M',
  '--video-buffer=30',
  '--hwdec=auto'
]);
assert.deepStrictEqual(buildMirrorTuningArguments('ultra'), [
  '--max-fps=120',
  '--video-bit-rate=20M',
  '--video-buffer=30',
  '--hwdec=auto'
], 'ultra must request native resolution, the highest bitrate and the highest FPS cap');

// Fast is the smooth profile: 60 fps is the target, not a lower number, and the
// size stays the smallest of the three so the link is never the limit.
const fast = buildMirrorTuningArguments('speed');
assert.ok(fast.includes('--max-fps=60'), 'fast must ask for 60 fps explicitly');
assert.ok(fast.includes('--video-buffer=30'), 'fast must absorb Wi-Fi jitter instead of showing it');
assert.ok(fast.includes('--hwdec=auto'), 'hardware decoding must be explicit, not implied');
assert.ok(fast.includes('--no-mipmaps') === false,
  'mipmaps are meaningless on hardware-decoded frames and only blur a software fallback');
assert.ok(fast.includes('--max-size=1024'), 'fast must not jump back to a native-resolution stream');
assert.ok(MIRROR_DISPLAY_BUFFER_MS > 0 && MIRROR_DISPLAY_BUFFER_MS <= 50,
  'the display buffer must stay in the tens of milliseconds, never hundreds');

// Every profile absorbs jitter: the zero buffer was one shared setting and it
// was the stutter in all three.
for (const profile of ['speed', 'balanced', 'ultra']) {
  assert.ok(
    buildMirrorTuningArguments(profile).includes(`--video-buffer=${MIRROR_DISPLAY_BUFFER_MS}`),
    `${profile} must use the shared display buffer`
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
