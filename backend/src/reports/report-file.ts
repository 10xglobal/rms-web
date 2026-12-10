import { StreamableFile } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { contentDisposition } from '../files/content-disposition';

export type Cell = string | number | null;

export interface SheetColumn {
  header: string;
  /** Money in cents: written as rupees with two decimals. */
  money?: boolean;
  width?: number;
}

export interface ReportSheet {
  name: string;
  columns: SheetColumn[];
  rows: Cell[][];
}

/** One report in both file shapes: text lines for the PDF, typed sheets for Excel. */
export interface ReportDocument {
  title: string;
  /** Without extension, for example "statement-A-101". */
  filename: string;
  lines: string[];
  sheets: ReportSheet[];
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A real .xlsx: a bold header row, money columns as numbers in rupees with a 2 decimal format. */
export async function toXlsx(doc: ReportDocument): Promise<Buffer> {
  const book = new Workbook();
  book.creator = 'RMS';
  for (const sheet of doc.sheets) {
    const ws = book.addWorksheet(sheet.name.slice(0, 31));
    ws.columns = sheet.columns.map((c) => ({ header: c.header, width: c.width ?? (c.money ? 16 : 14) }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    for (const row of sheet.rows) {
      // Cents become rupees only here, for display. The figures stay exact integers until this point.
      ws.addRow(row.map((cell, i) => (sheet.columns[i]?.money && typeof cell === 'number' ? cell / 100 : cell)));
    }
    sheet.columns.forEach((c, i) => {
      if (c.money) ws.getColumn(i + 1).numFmt = '#,##0.00';
    });
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** The report as a download (attachment with a filename, never cached). */
export async function reportFile(
  format: 'pdf' | 'xlsx',
  doc: ReportDocument,
  pdf: (title: string, lines: readonly string[]) => Promise<Buffer>,
): Promise<StreamableFile> {
  const bytes = format === 'pdf' ? await pdf(doc.title, doc.lines) : await toXlsx(doc);
  return new StreamableFile(bytes, {
    type: format === 'pdf' ? 'application/pdf' : XLSX_TYPE,
    disposition: contentDisposition('attachment', `${doc.filename}.${format}`),
    length: bytes.length,
  });
}
