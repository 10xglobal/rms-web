import type { Response } from 'express';
import { contentDisposition } from '../files/content-disposition';
import type { PdfImage } from './pdf-image';

/** Text lines that fit under the title on the first page, and on each following page. */
const FIRST_PAGE_LINES = 38;
const LETTERHEAD_FIRST_PAGE_LINES = 34;
const PAGE_LINES = 40;

/** Property header printed on every generated document (handover 6.2). */
export interface Letterhead {
  name: string;
  /** Address and contact lines under the name. */
  details: string[];
  logo: PdfImage | null;
}

/** Logo box in points, the image is scaled to fit and keeps its shape. */
const LOGO_BOX = 52;

/**
 * A minimal A4 PDF with a title and text lines (Helvetica, Latin-1), paged when the lines do not
 * fit on one page. With a letterhead the first page starts with the property logo, name and
 * contacts, and every page carries the property name in the footer. Enough for the invoice,
 * receipt, notice and report documents until the Puppeteer templates of handover 6.2 replace it.
 * Characters outside Latin-1 are replaced so the file always opens.
 */
export function simplePdf(title: string, lines: readonly string[], letterhead: Letterhead | null = null): Buffer {
  const clean = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  const esc = (s: string) => clean(s).replace(/[\\()]/g, (c) => `\\${c}`);
  const text = (font: 'F1' | 'F2', size: number, x: number, y: number, value: string) => `BT /${font} ${size} Tf ${x} ${y} Td (${esc(value)}) Tj ET`;
  const first = letterhead ? LETTERHEAD_FIRST_PAGE_LINES : FIRST_PAGE_LINES;
  const pages: string[][] = [[...lines.slice(0, first)]];
  for (let i = first; i < lines.length; i += PAGE_LINES) pages.push(lines.slice(i, i + PAGE_LINES));

  const logo = letterhead?.logo ?? null;
  const header: string[] = [];
  let titleY = 780;
  if (letterhead) {
    let x = 56;
    if (logo) {
      const scale = Math.min(LOGO_BOX / logo.width, LOGO_BOX / logo.height);
      const w = +(logo.width * scale).toFixed(2);
      const h = +(logo.height * scale).toFixed(2);
      header.push(`q ${w} 0 0 ${h} 56 ${+(800 - h + 12).toFixed(2)} cm /Im1 Do Q`);
      x = 56 + LOGO_BOX + 12;
    }
    header.push(`0.106 0.165 0.290 rg`, text('F2', 15, x, 796, letterhead.name), '0 0 0 rg');
    letterhead.details.slice(0, 2).forEach((line, i) => header.push(text('F1', 9, x, 781 - i * 12, line)));
    // Amber rule under the header (design brief palette).
    header.push('0.961 0.651 0.137 RG 1.5 w 56 744 m 539 744 l S 0 0 0 RG');
    titleY = 716;
  }
  const streams = pages.map((pageLines, p) => {
    const top = p === 0 ? titleY - 40 : 780;
    const head = p === 0 ? [...header, text('F2', 17, 56, titleY, title)] : [];
    const footer = [letterhead?.name, pages.length > 1 ? `Page ${p + 1} of ${pages.length}` : null].filter(Boolean).join('   ');
    const foot = footer ? [text('F1', 9, 56, 32, footer)] : [];
    return [...head, ...pageLines.map((line, i) => text('F1', 11, 56, top - i * 18, line)), ...foot].join('\n');
  });

  // Objects: 1 catalog, 2 pages, 3 and 4 fonts, the logo and its mask when present, then a page
  // and its content stream per page.
  const objects: (string | Buffer)[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '', // pages, filled in below once the page ids are known
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  let xobjects = '';
  if (logo) {
    const imageId = objects.length + 1;
    const maskId = logo.alpha ? imageId + 1 : null;
    const head = `/Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /BitsPerComponent 8`;
    objects.push(binaryStream(`<< ${head} /ColorSpace /${logo.colorSpace} /Filter /${logo.filter}${maskId ? ` /SMask ${maskId} 0 R` : ''}`, logo.data));
    if (logo.alpha) objects.push(binaryStream(`<< ${head} /ColorSpace /DeviceGray /Filter /FlateDecode`, logo.alpha));
    xobjects = ` /XObject << /Im1 ${imageId} 0 R >>`;
  }
  const pageIds: number[] = [];
  for (const content of streams) {
    const pageId = objects.length + 1;
    pageIds.push(pageId);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects} >> /Contents ${pageId + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let size = chunks[0].length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(size);
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), typeof body === 'string' ? Buffer.from(body, 'latin1') : body, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(chunk);
    size += chunk.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'latin1'));
  return Buffer.concat(chunks);
}

/** A stream object with binary data, given the dictionary without its closing `>>`. */
function binaryStream(dictionary: string, data: Buffer): Buffer {
  return Buffer.concat([Buffer.from(`${dictionary} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);
}

/** Sends PDF bytes as a download (handover 6.2: attachment with a filename). */
export function sendPdf(res: Response, bytes: Buffer, filename: string): void {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Content-Disposition', contentDisposition('attachment', filename));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(bytes);
}
