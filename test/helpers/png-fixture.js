/**
 * A tiny real PNG codec for tests.
 *
 * The icon writers validate PNG dimensions and copy the payload through, so the
 * tests need genuine PNG bytes rather than a faked IHDR header: they decode what
 * was written, compare pixels, and prove that changing the source changes the
 * output. Node's zlib is all it takes.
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
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/** Encodes an RGBA buffer (width × height × 4) as an 8-bit true-colour PNG. */
function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) {
    throw new Error(`encodePng: expected ${width * height * 4} bytes, got ${rgba.length}`);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(6, 9); // colour type: truecolour with alpha
  header.writeUInt8(0, 10); // deflate
  header.writeUInt8(0, 11); // adaptive filtering
  header.writeUInt8(0, 12); // no interlace
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/** A solid-colour square PNG, as a data URL the studio payloads accept. */
function solidPngDataUrl(size, [r, g, b, a = 255]) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = a;
  }
  return `data:image/png;base64,${encodePng(size, size, rgba).toString('base64')}`;
}

/** A square PNG with one distinctly coloured corner, so a resize/crop is visible. */
function cornerMarkedPngDataUrl(size, [r, g, b]) {
  const rgba = Buffer.alloc(size * size * 4);
  const mark = Math.max(1, Math.floor(size / 4));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const inMark = x < mark && y < mark;
      rgba[i] = inMark ? r : 0;
      rgba[i + 1] = inMark ? g : 0;
      rgba[i + 2] = inMark ? b : 0;
      rgba[i + 3] = inMark ? 255 : 0;
    }
  }
  return `data:image/png;base64,${encodePng(size, size, rgba).toString('base64')}`;
}

function readPngSize(buffer) {
  const png = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer, 'base64');
  if (png.length < 24 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
    throw new Error('not a PNG');
  }
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Decodes an 8-bit RGBA PNG (all five filter types) back to pixels. */
function decodePng(buffer) {
  const png = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer, 'base64');
  const { width, height } = readPngSize(png);
  const bitDepth = png.readUInt8(24);
  const colourType = png.readUInt8(25);
  if (bitDepth !== 8 || colourType !== 6) {
    throw new Error(`decodePng only handles 8-bit RGBA, got depth ${bitDepth} type ${colourType}`);
  }
  const idat = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rgba.subarray(y * stride, (y + 1) * stride);
    const prior = y > 0 ? rgba.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? out[x - 4] : 0;
      const up = prior[x];
      const upLeft = x >= 4 ? prior[x - 4] : 0;
      let value = line[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      out[x] = value & 0xff;
    }
  }
  return { width, height, rgba };
}

/** The RGBA of one pixel, as an array. */
function pixelAt(decoded, x, y) {
  const i = (y * decoded.width + x) * 4;
  return [decoded.rgba[i], decoded.rgba[i + 1], decoded.rgba[i + 2], decoded.rgba[i + 3]];
}

module.exports = { encodePng, decodePng, readPngSize, solidPngDataUrl, cornerMarkedPngDataUrl, pixelAt };
