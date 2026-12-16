/**
 * Dates as they appear in logs and bills: real spreadsheet dates, Excel serial
 * numbers, 12/04/2026 (read day first, as written in India), 2026-04-12,
 * "Apr-2026", "April 2026", "Apr'26", "12 Apr 2026".
 */

export interface LogDate {
  year: number;
  month: number;      // 1-12
  day?: number;       // absent when only a month was written
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};

/** The month a word names, for "Apr", "April" and similar. */
export const monthOfWord = (word: string): number | undefined =>
  MONTHS[word.trim().toLowerCase().replace(/[.']/g, '')];

const valid = (year: number, month: number, day?: number): LogDate | undefined => {
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return undefined;
  if (!Number.isInteger(month) || month < 1 || month > 12) return undefined;
  if (day !== undefined) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (!Number.isInteger(day) || day < 1 || day > last) return undefined;
  }
  return day === undefined ? { year, month } : { year, month, day };
};

const fullYear = (year: number): number => (year < 100 ? 2000 + year : year);

/** Days since 1899-12-30, the spreadsheet epoch, as a date. */
function fromSerial(serial: number): LogDate | undefined {
  if (serial < 32874 || serial > 73051) return undefined; // 1990..2100
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
  return valid(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/**
 * The date a cell holds, or undefined. Numbers are read as spreadsheet serials
 * only when `serials` is set: a quantity of 45,000 litres is not a date.
 */
export function parseLogDate(value: unknown, serials = false): LogDate | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    // SheetJS builds dates at local midnight; adding 12 hours keeps the day
    // the same in every time zone.
    const noon = new Date(value.getTime() + 12 * 3600000);
    return valid(noon.getFullYear(), noon.getMonth() + 1, noon.getDate());
  }
  if (typeof value === 'number') return serials ? fromSerial(value) : undefined;

  const text = String(value).trim();
  let m: RegExpMatchArray | null;

  // 2026-04-12, 2026/04/12, 2026-04
  if ((m = text.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[ T].*)?$/))) {
    return valid(+m[1], +m[2], m[3] ? +m[3] : undefined);
  }
  // 12/04/2026, 12-04-26, 12.04.2026 — day first unless that cannot be right
  if ((m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/))) {
    const a = +m[1], b = +m[2], year = fullYear(+m[3]);
    return a > 12 || b <= 12 ? valid(year, b, a) : valid(year, a, b);
  }
  // 12 Apr 2026, 12-Apr-26, 12th April 2026
  if ((m = text.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([A-Za-z]+)[\s\-/.,']+(\d{2}|\d{4})$/))) {
    const month = monthOfWord(m[2]);
    return month ? valid(fullYear(+m[3]), month, +m[1]) : undefined;
  }
  // Apr 12, 2026
  if ((m = text.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/))) {
    const month = monthOfWord(m[1]);
    return month ? valid(+m[3], month, +m[2]) : undefined;
  }
  // Apr-2026, April 2026, Apr'26, Apr 26
  if ((m = text.match(/^([A-Za-z]+)\.?[\s\-/.,']*(\d{2}|\d{4})$/))) {
    const month = monthOfWord(m[1]);
    return month ? valid(fullYear(+m[2]), month) : undefined;
  }
  // A serial number typed as text
  if (serials && /^\d{5}(\.\d+)?$/.test(text)) return fromSerial(+text);
  return undefined;
}

export const monthKey = (date: LogDate): string =>
  `${date.year}-${String(date.month).padStart(2, '0')}`;

export const dayKey = (date: LogDate): string =>
  date.day === undefined ? monthKey(date) : `${monthKey(date)}-${String(date.day).padStart(2, '0')}`;

/** Whether a log date falls after today. A month counts as future only once it has not begun. */
export function isAfter(date: LogDate, today: LogDate): boolean {
  if (date.year !== today.year) return date.year > today.year;
  if (date.month !== today.month) return date.month > today.month;
  return date.day !== undefined && today.day !== undefined && date.day > today.day;
}
