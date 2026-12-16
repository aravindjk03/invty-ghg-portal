/**
 * Reads an uploaded spreadsheet (.xlsx, .xls, .xlsm, .ods, .csv) into rows of
 * cells, one list per sheet. Read entirely in the browser; the file is not sent
 * anywhere.
 */
import * as XLSX from 'xlsx';

export interface SheetRows {
  name: string;
  rows: unknown[][];
}

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_ROWS = 50000;

export const ACCEPTED_FILES =
  '.xlsx,.xls,.xlsm,.ods,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv';

export class WorkbookError extends Error {}

/** Parses spreadsheet bytes. CSV text is kept as typed, so 12/04/2026 is not read the American way. */
export function parseWorkbook(data: ArrayBuffer, fileName: string): SheetRows[] {
  const isText = /\.(csv|txt)$/i.test(fileName);
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: 'array', cellDates: true, raw: isText, dense: true });
  } catch {
    throw new WorkbookError('This file could not be opened as a spreadsheet. Save it as .xlsx or .csv and try again.');
  }
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    // Blank rows are kept and the sheet's own starting row padded in, so a
    // row's position here is its row number in Excel, minus one. The notes on
    // each imported row cite it, and a wrong row number sends a reviewer to
    // the wrong line.
    const start = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r : 0;
    const body = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1, raw: true, defval: null, blankrows: true,
    });
    const rows = [...Array.from({ length: start }, () => [] as unknown[]), ...body].slice(0, MAX_ROWS);
    return { name: isText ? '' : name, rows };
  }).filter((sheet) => sheet.rows.some((row) => (row ?? []).some((cell) => cell !== null && cell !== '')));
  if (sheets.length === 0) throw new WorkbookError('This file has no data in it.');
  return sheets;
}

export async function readWorkbook(file: File): Promise<SheetRows[]> {
  if (file.size > MAX_FILE_BYTES) {
    throw new WorkbookError('This file is over 15 MB. Split it into smaller files, or remove sheets that are not needed.');
  }
  return parseWorkbook(await file.arrayBuffer(), file.name);
}
