/**
 * The mirror readout is only useful if it reads scrcpy's own lines correctly,
 * so the parser is tested on the shapes scrcpy actually prints.
 */
const assert = require('assert');
const { MirrorStatsParser, parseMirrorStatsLine } = require('../out/domain/mirror-stats');

// A plain second from scrcpy's fps counter.
assert.deepStrictEqual(parseMirrorStatsLine('INFO: 60 fps'), { fps: 60, skippedFrames: 0 });

// Frames the client had to skip: the number that says the link is starving.
assert.deepStrictEqual(parseMirrorStatsLine('INFO: 43 fps (+17 frames skipped)'), {
  fps: 43,
  skippedFrames: 17
});

// The stream size scrcpy negotiated, when it logs one.
assert.deepStrictEqual(parseMirrorStatsLine('INFO: Texture: 460x1024'), {
  width: 460,
  height: 1024
});

// Software decoding means the computer is the bottleneck, not the Wi-Fi.
assert.deepStrictEqual(
  parseMirrorStatsLine('INFO: Hardware decoding unavailable; using software decoding'),
  { softwareDecoding: true }
);

// Lines with nothing to say are ignored rather than turned into zeroes.
assert.strictEqual(parseMirrorStatsLine('INFO: Renderer: opengl'), undefined);
assert.strictEqual(parseMirrorStatsLine(''), undefined);

// Chunks arrive split anywhere, so a line broken across two reads must still
// be read once it completes, and only then.
const parser = new MirrorStatsParser(() => 1000);
assert.strictEqual(parser.feed('INFO: 5'), undefined, 'half a line says nothing yet');
const update = parser.feed('9 fps (+2 frames skipped)\n');
assert.deepStrictEqual(update, { fps: 59, skippedFrames: 2, at: 1000 });

// Fields accumulate across lines: a later size line keeps the last fps.
const merged = parser.feed('INFO: Texture: 460x1024\n');
assert.deepStrictEqual(merged, { width: 460, height: 1024, at: 1000 });
assert.deepStrictEqual(parser.current, { fps: 59, skippedFrames: 2, width: 460, height: 1024 });

// A quiet chunk (a startup banner, say) produces no update at all.
assert.strictEqual(parser.feed('INFO: ADB device found:\n'), undefined);

// Two counters in one chunk collapse into one update, newest value wins.
const burst = parser.feed('INFO: 58 fps\nINFO: 57 fps (+1 frames skipped)\n');
assert.deepStrictEqual(burst, { fps: 57, skippedFrames: 1, at: 1000 });

console.log('✅ Mirror stats parsing verified');
