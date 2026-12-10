import type { Response } from 'express';
import { contentDisposition } from '../files/content-disposition';

/** Text lines that fit under the title on the first page, and on each following page. */
const FIRST_PAGE_LINES = 38;
const PAGE_LINES = 40;

/**
 * A minimal A4 PDF with a title and text lines (Helvetica, Latin-1), paged when the lines do not
 * fit on one page. Enough for the invoice, receipt, notice and report documents until the Puppeteer
 * templates of handover 6.2 replace it. Characters outside Latin-1 are replaced so the file always opens.
 */
export function simplePdf(title: string, lines: readonly string[]): Buffer {
  const clean = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  const esc = (s: string) => clean(s).replace(/[\\()]/g, (c) => `\\${c}`);
  const pages: string[][] = [[...lines.slice(0, FIRST_PAGE_LINES)]];
  for (let i = FIRST_PAGE_LINES; i < lines.length; i += PAGE_LINES) pages.push(lines.slice(i, i + PAGE_LINES));
  const streams = pages.map((pageLines, p) => {
    const top = p === 0 ? 740 : 780;
    const head = p === 0 ? [`BT /F1 18 Tf 56 780 Td (${esc(title)}) Tj ET`] : [];
    const foot = pages.length > 1 ? [`BT /F1 9 Tf 56 32 Td (${esc(`Page ${p + 1} of ${pages.length}`)}) Tj ET`] : [];
    return [...head, ...pageLines.map((line, i) => `BT /F1 11 Tf 56 ${top - i * 18} Td (${esc(line)}) Tj ET`), ...foot].join('\n');
  });
  // Objects: 1 catalog, 2 pages, 3 font, then a page and its content stream per page.
  const pageIds = streams.map((_, i) => 4 + i * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${streams.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ...streams.flatMap((text, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`,
    ]),
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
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
