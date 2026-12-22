'use strict';
/**
 * Assertions for the native splash harness.
 *
 * Every failure names the artifact path and the numbers involved, so a broken
 * run says "android/.../drawable-xhdpi/splash.png: expected 512x512, got 1024x1024"
 * instead of exiting silently with a non-zero code.
 */
const fs = require('fs');
const path = require('path');
const png = require('./png');

const SAFE_ZONE_SHARE = 2 / 3; // Android 12+ visible circle as a share of the asset side
const SAFE_ZONE_TOLERANCE_PX = 2; // resampling softens the alpha edge by a pixel or two

function describe(expectation) {
  if (expectation.kind === 'png') {
    const parts = [`${expectation.width}x${expectation.height}`];
    if (expectation.safeZone) parts.push('inside the Android 12 circle');
    if (expectation.colorHex) parts.push(expectation.colorHex);
    if (expectation.sameBytesAs) parts.push(`byte-identical to ${expectation.sameBytesAs}`);
    return `PNG ${parts.join(', ')}`;
  }
  if (expectation.kind === 'xml') return `XML containing ${expectation.contains.join(' | ')}`;
  if (expectation.kind === 'json') return `JSON with ${expectation.entries.length} image entries`;
  return expectation.kind;
}

function readOrNull(file) {
  try {
    return fs.readFileSync(file);
  } catch (error) {
    return null;
  }
}

/**
 * @param {string} root   scratch project root
 * @param {Array} expectations  from expected.js
 * @param {object} options { sources: { name: Buffer } }
 */
function checkTree(root, expectations, options = {}) {
  const sources = options.sources || {};
  const failures = [];
  let passes = 0;
  const fail = (expectation, message) => failures.push({ path: expectation.path, message });

  for (const expectation of expectations) {
    const file = path.join(root, expectation.path);
    const bytes = readOrNull(file);
    if (!bytes) {
      fail(expectation, `missing file (expected ${describe(expectation)})`);
      continue;
    }
    if (expectation.kind === 'png') {
      let header;
      try {
        header = png.readPngHeader(bytes);
      } catch (error) {
        fail(expectation, `not a readable PNG: ${error.message}`);
        continue;
      }
      if (header.width !== expectation.width || header.height !== expectation.height) {
        fail(expectation, `expected ${expectation.width}x${expectation.height}, got ${header.width}x${header.height}`);
        continue;
      }
      if (expectation.sameBytesAs) {
        const source = sources[expectation.sameBytesAs];
        if (!source) {
          fail(expectation, `harness bug: no source registered as ${expectation.sameBytesAs}`);
          continue;
        }
        if (!bytes.equals(source)) {
          fail(expectation, `expected a byte copy of ${expectation.sameBytesAs} (${source.length} bytes), got ${bytes.length} bytes of different content`);
          continue;
        }
      }
      if (expectation.colorHex) {
        let decoded;
        try {
          decoded = png.decodePng(bytes);
        } catch (error) {
          fail(expectation, `cannot decode pixels: ${error.message}`);
          continue;
        }
        const [r, g, b] = png.parseHex(expectation.colorHex);
        const average = png.averageColor(decoded);
        const off = Math.max(Math.abs(average[0] - r), Math.abs(average[1] - g), Math.abs(average[2] - b));
        if (off > 2) {
          fail(expectation, `expected the colour ${expectation.colorHex}, got rgb(${average[0]}, ${average[1]}, ${average[2]})`);
          continue;
        }
      }
      if (expectation.safeZone) {
        let decoded;
        try {
          decoded = png.decodePng(bytes);
        } catch (error) {
          fail(expectation, `cannot decode pixels for the safe-zone check: ${error.message}`);
          continue;
        }
        const limit = (header.width * SAFE_ZONE_SHARE) / 2 + SAFE_ZONE_TOLERANCE_PX;
        const reached = png.opaqueRadius(decoded);
        if (reached > limit) {
          fail(
            expectation,
            `artwork leaves the Android 12 circle: opaque pixel ${reached.toFixed(1)} px from centre, allowed ${limit.toFixed(1)} px ` +
              `(${header.width} px asset, ${(SAFE_ZONE_SHARE * 100).toFixed(1)}% circle)`
          );
          continue;
        }
      }
      passes += 1;
      continue;
    }
    if (expectation.kind === 'xml') {
      const text = bytes.toString('utf8');
      const missing = expectation.contains.filter(snippet => !text.includes(snippet));
      if (missing.length) {
        fail(expectation, `missing ${missing.map(snippet => JSON.stringify(snippet)).join(', ')}`);
        continue;
      }
      passes += 1;
      continue;
    }
    if (expectation.kind === 'json') {
      let parsed;
      try {
        parsed = JSON.parse(bytes.toString('utf8'));
      } catch (error) {
        fail(expectation, `invalid JSON: ${error.message}`);
        continue;
      }
      const images = Array.isArray(parsed.images) ? parsed.images : [];
      const missing = [];
      for (const entry of expectation.entries) {
        const match = images.find(image => {
          if (entry.filename && image.filename !== entry.filename) return false;
          if (entry.scale && image.scale !== entry.scale) return false;
          const dark = Array.isArray(image.appearances) && image.appearances.some(appearance => appearance.appearance === 'luminosity' && appearance.value === 'dark');
          return dark === entry.dark;
        });
        if (!match) missing.push(`${entry.filename || 'background.png'} @${entry.scale || 'any'}${entry.dark ? ' (dark)' : ''}`);
      }
      if (missing.length) {
        fail(expectation, `catalogue is missing ${missing.join(', ')}; entries present: ${images.map(image => `${image.filename || '(none)'}@${image.scale || '?'}`).join(', ') || 'none'}`);
        continue;
      }
      passes += 1;
      continue;
    }
    fail(expectation, `unknown expectation kind ${expectation.kind}`);
  }
  return { failures, passes, total: expectations.length };
}

/**
 * Writes a tree that satisfies `expectations` exactly. Used by the harness
 * self-test to prove the assertions accept a correct tree and reject a wrong
 * one; it is a test double, never production output.
 */
function materializeExpectations(root, expectations, options = {}) {
  const sources = options.sources || {};
  for (const expectation of expectations) {
    const file = path.join(root, expectation.path);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (expectation.kind === 'png') {
      if (expectation.sameBytesAs) {
        const source = sources[expectation.sameBytesAs];
        if (!source) throw new Error(`materialize: no source ${expectation.sameBytesAs}`);
        fs.writeFileSync(file, source);
      } else if (expectation.colorHex) {
        fs.writeFileSync(file, png.solidPng(expectation.width, expectation.height, expectation.colorHex));
      } else if (expectation.safeZone) {
        const diameter = Math.max(2, Math.floor(expectation.width * SAFE_ZONE_SHARE) - 4);
        fs.writeFileSync(file, png.discPng(expectation.width, expectation.height, '#2563EB', diameter));
      } else {
        fs.writeFileSync(file, png.discPng(expectation.width, expectation.height, '#2563EB', Math.floor(expectation.width * 0.8)));
      }
      continue;
    }
    if (expectation.kind === 'xml') {
      fs.writeFileSync(file, `<?xml version="1.0" encoding="utf-8"?>\n<root>\n${expectation.contains.map(snippet => `  <!-- ${snippet} -->`).join('\n')}\n</root>\n`);
      continue;
    }
    if (expectation.kind === 'json') {
      const images = expectation.entries.map(entry => {
        const image = { filename: entry.filename, idiom: 'universal' };
        if (entry.scale) image.scale = entry.scale;
        if (entry.dark) image.appearances = [{ appearance: 'luminosity', value: 'dark' }];
        return image;
      });
      fs.writeFileSync(file, `${JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
      continue;
    }
  }
}

module.exports = { checkTree, materializeExpectations, describe, SAFE_ZONE_SHARE, SAFE_ZONE_TOLERANCE_PX };
