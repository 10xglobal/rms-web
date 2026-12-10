import { deflateSync, inflateSync } from 'node:zlib';

/** An image ready to be written as a PDF XObject. */
export interface PdfImage {
  width: number;
  height: number;
  colorSpace: 'DeviceRGB' | 'DeviceGray';
  filter: 'DCTDecode' | 'FlateDecode';
  data: Buffer;
  /** Alpha channel as an 8 bit DeviceGray image (Flate), when the source had transparency. */
  alpha: Buffer | null;
}

/**
 * Turns an uploaded logo into a PDF image. JPEG is embedded as is. PNG is decoded (8 bit, not
 * interlaced, gray, RGB, palette, with or without alpha) and re-compressed, with transparency kept
 * as a soft mask. Anything else (SVG, 16 bit, interlaced) returns null and the header prints the
 * property name only.
 */
export function pdfImage(bytes: Buffer, contentType: string): PdfImage | null {
  try {
    if (contentType === 'image/jpeg') return jpeg(bytes);
    if (contentType === 'image/png') return png(bytes);
  } catch {
    return null;
  }
  return null;
}

function jpeg(bytes: Buffer): PdfImage | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    // SOF0 to SOF15 carry the size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = bytes.readUInt16BE(at + 5);
      const width = bytes.readUInt16BE(at + 7);
      const components = bytes[at + 9];
      if (components !== 1 && components !== 3) return null;
      return { width, height, colorSpace: components === 1 ? 'DeviceGray' : 'DeviceRGB', filter: 'DCTDecode', data: bytes, alpha: null };
    }
    at += 2 + length;
  }
  return null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function png(bytes: Buffer): PdfImage | null {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let transparency: Buffer | null = null;
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('ascii', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels || depth !== 8 || interlace !== 0 || width === 0 || height === 0) return null;
  if (colorType === 3 && !palette) return null;

  const pixels = unfilter(inflateSync(Buffer.concat(idat)), width, height, channels);
  const gray = colorType === 0 || colorType === 4;
  const outChannels = gray ? 1 : 3;
  const color = Buffer.alloc(width * height * outChannels);
  const alpha = Buffer.alloc(width * height, 255);
  let hasAlpha = false;
  for (let i = 0; i < width * height; i++) {
    const p = i * channels;
    if (colorType === 3) {
      const index = pixels[p];
      palette!.copy(color, i * 3, index * 3, index * 3 + 3);
      if (transparency && index < transparency.length) alpha[i] = transparency[index];
    } else {
      for (let c = 0; c < outChannels; c++) color[i * outChannels + c] = pixels[p + c];
      if (colorType === 4 || colorType === 6) alpha[i] = pixels[p + channels - 1];
    }
    if (alpha[i] !== 255) hasAlpha = true;
  }
  return {
    width,
    height,
    colorSpace: gray ? 'DeviceGray' : 'DeviceRGB',
    filter: 'FlateDecode',
    data: deflateSync(color),
    alpha: hasAlpha ? deflateSync(alpha) : null,
  };
}

/** Reverses the per row PNG filters (None, Sub, Up, Average, Paeth). */
function unfilter(raw: Buffer, width: number, height: number, bpp: number): Buffer {
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? out[y * stride + x - bpp] : 0;
      const up = y > 0 ? out[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? out[(y - 1) * stride + x - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else if (filter !== 0) throw new Error(`Unknown PNG filter ${filter}`);
      out[y * stride + x] = (raw[row + x] + predictor) & 0xff;
    }
  }
  return out;
}
