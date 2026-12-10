import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { pdfImage } from './pdf-image';
import { simplePdf } from './simple-pdf';

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A PNG whose rows use the given filter types, built from raw (unfiltered) pixel rows. */
function png(width: number, colorType: number, rows: number[][], filters: number[], extra: Buffer[] = []): Buffer {
  const bpp = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType]!;
  const encoded = rows.map((row, y) => {
    const out = [filters[y]];
    row.forEach((value, x) => {
      const left = x >= bpp ? row[x - bpp] : 0;
      const up = y > 0 ? rows[y - 1][x] : 0;
      out.push(filters[y] === 1 ? (value - left) & 0xff : filters[y] === 2 ? (value - up) & 0xff : value);
    });
    return Buffer.from(out);
  });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(rows.length, 4);
  header[8] = 8;
  header[9] = colorType;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...extra,
    chunk('IDAT', deflateSync(Buffer.concat(encoded))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('pdfImage', () => {
  it('decodes an RGBA PNG with Sub and Up filters into colour and a soft mask', () => {
    const rows = [
      [10, 20, 30, 255, 40, 50, 60, 128],
      [70, 80, 90, 0, 100, 110, 120, 255],
    ];
    const image = pdfImage(png(2, 6, rows, [1, 2]), 'image/png')!;
    expect(image).toMatchObject({ width: 2, height: 2, colorSpace: 'DeviceRGB', filter: 'FlateDecode' });
    expect([...inflateSync(image.data)]).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
    expect([...inflateSync(image.alpha!)]).toEqual([255, 128, 0, 255]);
  });

  it('expands a palette PNG and drops the mask when everything is opaque', () => {
    const palette = chunk('PLTE', Buffer.from([255, 0, 0, 0, 0, 255]));
    const image = pdfImage(png(2, 3, [[0, 1]], [0], [palette]), 'image/png')!;
    expect([...inflateSync(image.data)]).toEqual([255, 0, 0, 0, 0, 255]);
    expect(image.alpha).toBeNull();
  });

  it('reads the size of a JPEG and embeds it as is', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x30, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(pdfImage(jpeg, 'image/jpeg')).toMatchObject({ width: 64, height: 48, colorSpace: 'DeviceRGB', filter: 'DCTDecode', alpha: null });
  });

  it('returns null for SVG and broken files, so the header prints the name only', () => {
    expect(pdfImage(Buffer.from('<svg/>'), 'image/svg+xml')).toBeNull();
    expect(pdfImage(Buffer.from('not a png'), 'image/png')).toBeNull();
  });
});

describe('simplePdf with a letterhead', () => {
  const logo = pdfImage(png(2, 6, [[1, 2, 3, 0, 4, 5, 6, 255]], [0]), 'image/png');
  const pdf = simplePdf('Invoice INV-2026-000001', ['Rent Dec 2026   Rs. 125,000.00'], {
    name: 'Lakeview Residencies',
    details: ['48/2 Kotte Road, Rajagiriya', 'Tel +94 11 288 0044   office@example.lk'],
    logo,
  });
  const text = pdf.toString('latin1');

  it('prints the logo, the name and the contacts above the title', () => {
    expect(text).toContain('/Im1 Do');
    expect(text).toContain('/SMask 6 0 R');
    expect(text).toContain('(Lakeview Residencies) Tj');
    expect(text).toContain('(48/2 Kotte Road, Rajagiriya) Tj');
    expect(text).toContain('(Invoice INV-2026-000001) Tj');
  });

  it('writes exact cross reference offsets', () => {
    const xref = text.slice(text.lastIndexOf('\nxref\n'));
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    // catalog, pages, two fonts, logo, its mask, one page and its content.
    expect(offsets).toHaveLength(8);
    offsets.forEach((offset, i) => expect(text.startsWith(`${i + 1} 0 obj`, offset)).toBe(true));
    const startxref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.startsWith('xref', startxref)).toBe(true);
  });

  it('keeps the plain layout without a letterhead', () => {
    const plain = simplePdf('Title', ['line']).toString('latin1');
    expect(plain).not.toContain('/Im1');
    expect(plain).toContain('BT /F2 17 Tf 56 780 Td (Title) Tj ET');
  });
});
