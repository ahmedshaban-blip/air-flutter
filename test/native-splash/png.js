'use strict';
/**
 * Minimal PNG reader/writer for the native-splash harness.
 *
 * Deliberately dependency-free: the harness has to run before `npm install`
 * finishes in CI, and it must read real bytes rather than trust a filename.
 * Supports 8-bit greyscale / RGB / grey+alpha / RGBA, non-interlaced, which is
 * everything Flutter's `image` package and the studio's canvases emit.
 */
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** Encode 8-bit RGBA pixels into a PNG buffer. */
function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) {
    throw new Error(`encodePng: expected ${width * height * 4} bytes, got ${rgba.length}`);
  }
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPng(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 8 && buffer.slice(0, 8).equals(SIGNATURE);
}

/** Read IHDR only: enough to assert dimensions and colour type. */
function readPngHeader(buffer) {
  if (!isPng(buffer)) throw new Error('not a PNG (bad signature)');
  if (buffer.slice(12, 16).toString('ascii') !== 'IHDR') throw new Error('not a PNG (no IHDR)');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
    interlace: buffer[28]
  };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Decode to 8-bit RGBA. Throws with a readable reason for unsupported files. */
function decodePng(buffer) {
  const header = readPngHeader(buffer);
  if (header.bitDepth !== 8) throw new Error(`unsupported bit depth ${header.bitDepth}`);
  if (header.interlace !== 0) throw new Error('interlaced PNGs are not supported');
  const channelsByType = { 0: 1, 2: 3, 4: 2, 6: 4 };
  const channels = channelsByType[header.colorType];
  if (!channels) throw new Error(`unsupported colour type ${header.colorType} (palette PNGs are not supported)`);
  let offset = 8;
  let width = header.width;
  let height = header.height;
  const idat = [];
  let palette = null;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.slice(offset + 4, offset + 8).toString('ascii');
    const data = buffer.slice(offset + 8, offset + 8 + length);
    if (type === 'PLTE') palette = data;
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (palette) throw new Error('palette PNGs are not supported');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 4);
  const previous = Buffer.alloc(stride);
  const current = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    raw.copy(current, 0, rowStart + 1, rowStart + 1 + stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? current[x - channels] : 0;
      const b = previous[x];
      const c = x >= channels ? previous[x - channels] : 0;
      let value = current[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) value += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`bad PNG row filter ${filter}`);
      current[x] = value & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      if (channels === 4) {
        out[dst] = current[src];
        out[dst + 1] = current[src + 1];
        out[dst + 2] = current[src + 2];
        out[dst + 3] = current[src + 3];
      } else if (channels === 3) {
        out[dst] = current[src];
        out[dst + 1] = current[src + 1];
        out[dst + 2] = current[src + 2];
        out[dst + 3] = 255;
      } else if (channels === 2) {
        out[dst] = current[src];
        out[dst + 1] = current[src];
        out[dst + 2] = current[src];
        out[dst + 3] = current[src + 1];
      } else {
        out[dst] = current[src];
        out[dst + 1] = current[src];
        out[dst + 2] = current[src];
        out[dst + 3] = 255;
      }
    }
    current.copy(previous);
  }
  return { width, height, rgba: out };
}

function parseHex(hex) {
  const clean = String(hex).replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) throw new Error(`bad hex colour ${hex}`);
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

/** Solid-colour PNG, transparent when alpha is 0. */
function solidPng(width, height, hex, alpha = 255) {
  const [r, g, b] = parseHex(hex);
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = alpha;
  }
  return encodePng(width, height, rgba);
}

/**
 * A splash master: transparent square with a filled disc of `diameter` pixels
 * centred in it. Disc-shaped artwork is what makes the Android 12 safe-zone
 * assertion meaningful, and it gives every density a non-trivial alpha edge.
 */
function discPng(width, height, hex, diameter) {
  const [r, g, b] = parseHex(hex);
  const rgba = Buffer.alloc(width * height * 4);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = diameter / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const inside = Math.sqrt(dx * dx + dy * dy) <= radius;
      const i = (y * width + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = inside ? 255 : 0;
    }
  }
  return encodePng(width, height, rgba);
}

/** Bounding circle of every pixel with alpha >= `floor`. */
function opaqueBounds(png, floor = 8) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.rgba[(y * png.width + x) * 4 + 3] >= floor) {
        count += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY, count };
}

/** Largest distance from the centre to any opaque pixel, in pixels. */
function opaqueRadius(png, floor = 8) {
  const cx = (png.width - 1) / 2;
  const cy = (png.height - 1) / 2;
  let worst = 0;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.rgba[(y * png.width + x) * 4 + 3] < floor) continue;
      const dx = x - cx;
      const dy = y - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > worst) worst = distance;
    }
  }
  return worst;
}

function averageColor(png) {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let weight = 0;
  for (let i = 0; i < png.width * png.height; i += 1) {
    const alpha = png.rgba[i * 4 + 3];
    if (alpha === 0) continue;
    r += png.rgba[i * 4] * alpha;
    g += png.rgba[i * 4 + 1] * alpha;
    b += png.rgba[i * 4 + 2] * alpha;
    a += alpha;
    weight += alpha;
  }
  if (!weight) return [0, 0, 0, 0];
  return [Math.round(r / weight), Math.round(g / weight), Math.round(b / weight), Math.round(a / weight)];
}

module.exports = {
  encodePng,
  decodePng,
  readPngHeader,
  isPng,
  solidPng,
  discPng,
  opaqueBounds,
  opaqueRadius,
  averageColor,
  parseHex
};
