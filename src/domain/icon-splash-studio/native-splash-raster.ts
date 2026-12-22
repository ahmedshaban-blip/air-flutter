import * as zlib from 'zlib';

/**
 * Minimal 8-bit PNG codec and resampler for the native splash writer.
 *
 * The studio's masters arrive as base64 PNGs at whatever size the panel baked, and
 * the platform files must be exactly `trunc(source * density / 4)` per axis (the
 * rule `flutter_native_splash` follows). Nothing else in this extension resizes
 * rasters, so the writer carries its own decoder instead of adding a dependency.
 */

export interface Raster {
  width: number;
  height: number;
  /** RGBA, 8 bits per channel, row-major. */
  rgba: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodePng(buffer: Buffer): Raster {
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Not a PNG file.');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Buffer[] = [];
  let palette: Buffer | undefined;
  let transparency: Buffer | undefined;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = Buffer.from(data);
    } else if (type === 'tRNS') {
      transparency = Buffer.from(data);
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data));
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (!width || !height) throw new Error('PNG has no IHDR.');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth ${bitDepth}: only 8-bit PNGs are supported.`);
  if (interlace !== 0) throw new Error('Interlaced PNGs are not supported.');
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : colorType === 3 ? 1 : 0;
  if (!channels) throw new Error(`Unsupported PNG colour type ${colorType}.`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  let previous = Buffer.alloc(stride);
  let cursor = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[cursor];
    cursor += 1;
    const line = Buffer.from(raw.subarray(cursor, cursor + stride));
    cursor += stride;
    unfilter(filter, line, previous, channels);
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      if (colorType === 6) {
        out[target] = line[x * 4];
        out[target + 1] = line[x * 4 + 1];
        out[target + 2] = line[x * 4 + 2];
        out[target + 3] = line[x * 4 + 3];
      } else if (colorType === 2) {
        out[target] = line[x * 3];
        out[target + 1] = line[x * 3 + 1];
        out[target + 2] = line[x * 3 + 2];
        out[target + 3] = 255;
      } else if (colorType === 4) {
        const grey = line[x * 2];
        out[target] = grey;
        out[target + 1] = grey;
        out[target + 2] = grey;
        out[target + 3] = line[x * 2 + 1];
      } else if (colorType === 0) {
        const grey = line[x];
        out[target] = grey;
        out[target + 1] = grey;
        out[target + 2] = grey;
        out[target + 3] = 255;
      } else {
        const index = line[x];
        const base = index * 3;
        out[target] = palette ? palette[base] : 0;
        out[target + 1] = palette ? palette[base + 1] : 0;
        out[target + 2] = palette ? palette[base + 2] : 0;
        out[target + 3] = transparency && index < transparency.length ? transparency[index] : 255;
      }
    }
    previous = line;
  }
  return { width, height, rgba: out };
}

function unfilter(filter: number, line: Buffer, previous: Buffer, bpp: number): void {
  for (let i = 0; i < line.length; i += 1) {
    const left = i >= bpp ? line[i - bpp] : 0;
    const up = previous[i] || 0;
    const upLeft = i >= bpp ? previous[i - bpp] || 0 : 0;
    switch (filter) {
      case 0: break;
      case 1: line[i] = (line[i] + left) & 0xff; break;
      case 2: line[i] = (line[i] + up) & 0xff; break;
      case 3: line[i] = (line[i] + ((left + up) >> 1)) & 0xff; break;
      case 4: line[i] = (line[i] + paeth(left, up, upLeft)) & 0xff; break;
      default: throw new Error(`Unsupported PNG filter ${filter}.`);
    }
  }
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function encodePng(raster: Raster): Buffer {
  const { width, height, rgba } = raster;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0, 0);
  return Buffer.concat([length, body, crc]);
}

let crcTable: Uint32Array | undefined;
function crc32(buffer: Buffer): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Area-average downscale, nearest-neighbour upscale. */
export function resize(source: Raster, width: number, height: number): Raster {
  if (source.width === width && source.height === height) return source;
  const out = new Uint8Array(width * height * 4);
  const xRatio = source.width / width;
  const yRatio = source.height / height;
  const downscale = xRatio > 1 || yRatio > 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      if (!downscale) {
        const sx = Math.min(source.width - 1, Math.floor(x * xRatio));
        const sy = Math.min(source.height - 1, Math.floor(y * yRatio));
        const from = (sy * source.width + sx) * 4;
        out[target] = source.rgba[from];
        out[target + 1] = source.rgba[from + 1];
        out[target + 2] = source.rgba[from + 2];
        out[target + 3] = source.rgba[from + 3];
        continue;
      }
      const x0 = Math.floor(x * xRatio);
      const x1 = Math.max(x0 + 1, Math.min(source.width, Math.floor((x + 1) * xRatio)));
      const y0 = Math.floor(y * yRatio);
      const y1 = Math.max(y0 + 1, Math.min(source.height, Math.floor((y + 1) * yRatio)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const from = (sy * source.width + sx) * 4;
          const alpha = source.rgba[from + 3] / 255;
          r += source.rgba[from] * alpha;
          g += source.rgba[from + 1] * alpha;
          b += source.rgba[from + 2] * alpha;
          a += source.rgba[from + 3];
          count += 1;
        }
      }
      const alphaAverage = a / count;
      const alphaScale = alphaAverage > 0 ? 255 / alphaAverage : 0;
      out[target] = Math.round((r / count) * alphaScale);
      out[target + 1] = Math.round((g / count) * alphaScale);
      out[target + 2] = Math.round((b / count) * alphaScale);
      out[target + 3] = Math.round(alphaAverage);
    }
  }
  return { width, height, rgba: out };
}

/** A 1x1 PNG of a solid colour, which is what the package uses for the launch background. */
export function solidPng(hex: string): Buffer {
  const value = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'FFFFFF';
  const rgba = new Uint8Array([
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
    255
  ]);
  return encodePng({ width: 1, height: 1, rgba });
}

/** `trunc(source * density / 4)` per axis: the package's density rule. */
export function densitySize(sourceWidth: number, sourceHeight: number, scale: number): { width: number; height: number } {
  return { width: Math.trunc((sourceWidth * scale) / 4), height: Math.trunc((sourceHeight * scale) / 4) };
}
