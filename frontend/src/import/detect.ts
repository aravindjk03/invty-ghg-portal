/**
 * Finds the table in a sheet and works out what each column holds, without AI.
 *
 * Two signals, checked against each other:
 *  - the header: a list of the words people use for each kind of column
 *    ("Qty", "Consumption", "Litres", "Units" all mean the quantity);
 *  - the values: dates look like dates, quantities are numbers, units are
 *    units, a site name repeats.
 *
 * Nothing here calculates emissions. It only decides which cell is the date,
 * the quantity, the unit and so on; the engine does the arithmetic later.
 */
import { monthOfWord, parseLogDate } from './dates';
import { canonicalUnit } from './units';

export type Field =
  | 'date' | 'facility' | 'source' | 'quantity' | 'unit'
  | 'opening' | 'closing' | 'cost' | 'notes';

export const FIELDS: Field[] = [
  'date', 'facility', 'source', 'quantity', 'unit', 'opening', 'closing', 'cost', 'notes',
];

export const FIELD_LABELS: Record<Field, string> = {
  date: 'Date or month',
  facility: 'Site / facility',
  source: 'Fuel / activity',
  quantity: 'Quantity used',
  unit: 'Unit',
  opening: 'Opening meter reading',
  closing: 'Closing meter reading',
  cost: 'Amount spent',
  notes: 'Reference / notes',
};

export type ColumnMapping = Partial<Record<Field, number>>;
export type HowFound = 'header' | 'values' | 'memory' | 'you' | 'ai';

/** A column whose header names a month: a year laid out across the page. */
export interface MonthColumn {
  col: number;
  month: number;
  year?: number;
}

export interface SheetLayout {
  headerRow: number;              // index into the sheet's rows; -1 when there is none
  headers: string[];
  mapping: ColumnMapping;
  how: Partial<Record<Field, HowFound>>;
  monthColumns: MonthColumn[];
}

/** Header words for each field. Phrases are matched whole; single words as words. */
const SYNONYMS: Record<Field, string[]> = {
  date: [
    'date', 'day', 'month', 'period', 'bill date', 'billing date', 'billing month', 'bill month',
    'billing period', 'bill period', 'fill date', 'filling date', 'refill date', 'invoice date',
    'reading date', 'entry date', 'transaction date', 'travel date', 'purchase date', 'issue date',
    'date of filling', 'date of purchase', 'month year', 'year month', 'dated', 'dt',
  ],
  facility: [
    'facility', 'site', 'plant', 'location', 'branch', 'office', 'factory', 'building', 'premises',
    'warehouse', 'unit name', 'site name', 'plant name', 'department', 'dept', 'division', 'campus',
    'store', 'depot', 'establishment', 'consumer name', 'meter location', 'business unit',
  ],
  source: [
    'fuel', 'fuel type', 'fuel name', 'source', 'activity', 'item', 'description', 'material',
    'type', 'category', 'energy type', 'energy source', 'commodity', 'product', 'mode',
    'travel mode', 'vehicle type', 'equipment', 'refrigerant', 'gas', 'gas type', 'particulars',
    'waste type', 'emission source', 'item description', 'service', 'goods',
  ],
  quantity: [
    'quantity', 'qty', 'consumption', 'consumed', 'usage', 'used', 'volume', 'litres', 'liters',
    'ltrs', 'ltr', 'kwh', 'units consumed', 'units', 'energy', 'net consumption', 'total consumption',
    'distance', 'km', 'kms', 'weight', 'mass', 'issued', 'quantity issued', 'filled', 'fuel filled',
    'qty filled', 'dispensed', 'purchased', 'quantity purchased', 'received', 'nights', 'passengers km',
    'tonnes', 'kg', 'net units', 'billed units', 'kwh consumed', 'scm', 'm3', 'top up', 'topped up',
    'charged', 'leakage', 'refilled',
  ],
  unit: ['unit', 'uom', 'unit of measure', 'unit of measurement', 'measure', 'units of measure'],
  opening: [
    'opening', 'opening reading', 'previous reading', 'prev reading', 'start reading',
    'initial reading', 'old reading', 'last reading', 'from reading', 'opening meter',
    'opening stock', 'previous', 'past reading',
  ],
  closing: [
    'closing', 'closing reading', 'current reading', 'present reading', 'end reading',
    'final reading', 'new reading', 'to reading', 'closing meter', 'closing stock', 'present',
  ],
  cost: [
    'amount', 'cost', 'price', 'spend', 'spent', 'value', 'total amount', 'bill amount',
    'invoice amount', 'amount rs', 'amount inr', 'total cost', 'net amount', 'expense', 'expenditure',
  ],
  notes: [
    'remarks', 'remark', 'notes', 'note', 'comment', 'comments', 'reference', 'ref', 'invoice no',
    'invoice number', 'bill no', 'bill number', 'voucher', 'voucher no', 'vehicle no',
    'vehicle number', 'receipt', 'receipt no', 'po number', 'meter no', 'meter number',
    'consumer no', 'consumer number', 'account no', 'account number', 'ca no', 'service no',
    'service number', 'connection no', 'sc no', 'k no',
  ],
};

const SKIP_WORDS = /^(grand\s*)?(sub\s*)?total\b|^sum\b|^average\b|^avg\b/i;

/** Header text squashed to lowercase words. "Qty.(Ltrs)" → "qty ltrs". */
export const normalise = (text: unknown): string =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9₹$€]+/g, ' ')
    .trim();

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** How strongly a header says it is this field: 0 (not at all) to 3 (exactly). */
export function headerScore(header: unknown, field: Field): number {
  const text = normalise(header);
  if (!text) return 0;
  const words = text.split(' ');
  let best = 0;
  for (const synonym of SYNONYMS[field]) {
    if (text === synonym) return 3;
    const parts = synonym.split(' ');
    if (parts.length > 1) {
      if (` ${text} `.includes(` ${synonym} `)) best = Math.max(best, 2.5);
      continue;
    }
    if (words.includes(synonym)) best = Math.max(best, 2);
    else if (synonym.length >= 5 && words.some((word) => word.length >= 5 && editDistanceAtMostOne(word, synonym))) {
      best = Math.max(best, 1); // "Consumtion", "Quantitiy"
    }
  }
  return best;
}

interface Profile {
  filled: number;
  numeric: number;
  dates: number;
  units: number;
  text: number;
  /** "1200 ltr": an amount and its unit in one cell. */
  amounts: number;
  /** "A-1", "SL 12": reference numbers, not names. */
  codes: number;
  distinct: number;
}

export const toNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/[,\s₹$€]/g, '').replace(/^rs\.?/i, '');
  if (!/^-?\d*\.?\d+$/.test(cleaned)) return undefined;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : undefined;
};

/** A number followed by a unit this import knows, in one cell: "1200 ltr", "3,500 kWh". */
export function numberWithUnit(raw: string): { value: number; unit: string } | undefined {
  const match = /^\s*([-+]?\d[\d,]*(?:\.\d+)?)\s*([^\d\s].*?)\s*$/.exec(raw);
  if (!match) return undefined;
  const value = toNumber(match[1]);
  if (value === undefined || !canonicalUnit(match[2])) return undefined;
  return { value, unit: match[2] };
}

function profile(rows: unknown[][], col: number): Profile {
  let filled = 0, numeric = 0, dates = 0, units = 0, text = 0, amounts = 0, codes = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    const value = row[col];
    if (value === null || value === undefined || String(value).trim() === '') continue;
    filled++;
    seen.add(String(value).trim().toLowerCase());
    if (value instanceof Date || (typeof value === 'string' && parseLogDate(value))) dates++;
    else if (toNumber(value) !== undefined) numeric++;
    else {
      text++;
      if (canonicalUnit(value)) units++;
      if (numberWithUnit(String(value))) amounts++;
      if (/^[a-z]{0,4}[\s/-]?\d+$/i.test(String(value).trim())) codes++;
    }
  }
  const share = (n: number) => (filled ? n / filled : 0);
  return {
    filled,
    numeric: share(numeric),
    dates: share(dates),
    units: share(units),
    text: share(text),
    amounts: share(amounts),
    codes: share(codes),
    distinct: seen.size,
  };
}

/** Whether the values in a column can be this field at all. */
function valuesFit(field: Field, p: Profile): boolean {
  if (p.filled === 0) return false;
  switch (field) {
    case 'date': return p.dates >= 0.6;
    // A header that says "quantity" is trusted over a stray "N/A" or two.
    case 'quantity': case 'opening': case 'closing': case 'cost': return p.numeric >= 0.5;
    case 'unit': return p.units >= 0.6;
    case 'facility': case 'source': return p.text >= 0.5;
    case 'notes': return true;
  }
}

/** A header that names a month (Apr, April-25, Apr'26), for year-across-the-page sheets. */
export function monthHeader(header: unknown): { month: number; year?: number } | undefined {
  if (header instanceof Date) {
    const date = parseLogDate(header);
    return date ? { month: date.month, year: date.year } : undefined;
  }
  const text = String(header ?? '').trim();
  if (!text) return undefined;
  const alone = monthOfWord(text);
  if (alone) return { month: alone };
  const date = parseLogDate(text);
  return date && date.day === undefined ? { month: date.month, year: date.year } : undefined;
}

/** The row that holds the column headers: the one most of whose cells read like headers. */
export function findHeaderRow(rows: unknown[][]): number {
  let best = -1, bestScore = 0;
  const limit = Math.min(rows.length, 40);
  for (let r = 0; r < limit; r++) {
    const row = rows[r] ?? [];
    let score = 0, months = 0;
    row.forEach((cell) => {
      if (typeof cell === 'number') return;
      const top = Math.max(...FIELDS.map((field) => headerScore(cell, field)));
      if (top >= 2) score += 1;
      else if (top >= 1) score += 0.5;
      if (monthHeader(cell)) months++;
    });
    if (months >= 2) score += 2;
    // A header is followed by data, not by the end of the sheet.
    const next = rows.slice(r + 1, r + 6);
    if (!next.some((line) => (line ?? []).some((cell) => toNumber(cell) !== undefined || cell instanceof Date))) {
      score = 0;
    }
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return bestScore >= 1 ? best : -1;
}

/** The text of a header cell, borrowing from the row above when a header was merged across two rows. */
function headerTexts(rows: unknown[][], headerRow: number, width: number): string[] {
  const row = headerRow >= 0 ? rows[headerRow] ?? [] : [];
  const above = headerRow > 0 ? rows[headerRow - 1] ?? [] : [];
  return Array.from({ length: width }, (_, col) => {
    const own = row[col];
    if (own instanceof Date) return own.toISOString().slice(0, 7);
    const text = String(own ?? '').trim();
    if (text) return text;
    const fromAbove = String(above[col] ?? '').trim();
    return fromAbove || `Column ${columnLetter(col)}`;
  });
}

export const columnLetter = (col: number): string => {
  let name = '';
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
};

/** The data rows under the header, without blank and total rows. */
export function dataRows(rows: unknown[][], headerRow: number): { row: unknown[]; index: number }[] {
  const out: { row: unknown[]; index: number }[] = [];
  rows.forEach((row, index) => {
    if (index <= headerRow || !row) return;
    const cells = row.filter((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '');
    if (cells.length === 0) return;
    if (cells.some((cell) => typeof cell === 'string' && SKIP_WORDS.test(cell.trim()))) return;
    out.push({ row, index });
  });
  return out;
}

/** Works out the layout of one sheet. */
export function detectLayout(rows: unknown[][]): SheetLayout {
  const headerRow = findHeaderRow(rows);
  const width = Math.max(0, ...rows.slice(0, 200).map((row) => (row ?? []).length));
  const headers = headerTexts(rows, headerRow, width);
  const body = dataRows(rows, headerRow).slice(0, 500).map((item) => item.row);
  const profiles = headers.map((_, col) => profile(body, col));

  // Month columns (Apr, May, Jun ... across the page) with numbers under them.
  const monthColumns: MonthColumn[] = [];
  if (headerRow >= 0) {
    (rows[headerRow] ?? []).forEach((cell, col) => {
      const month = monthHeader(cell);
      if (month && profiles[col] && profiles[col].numeric >= 0.6) monthColumns.push({ col, ...month });
    });
  }
  // Two months side by side are already a year laid across the page.
  const wide = monthColumns.length >= 2;
  const taken = new Set<number>(wide ? monthColumns.map((m) => m.col) : []);

  // Every (field, column) pair that fits, strongest first; each column and field used once.
  const pairs: { field: Field; col: number; score: number; how: HowFound }[] = [];
  headers.forEach((header, col) => {
    if (taken.has(col)) return;
    FIELDS.forEach((field) => {
      if (wide && ['date', 'quantity', 'opening', 'closing'].includes(field)) return;
      const p = profiles[col];
      if (!valuesFit(field, p)) return;
      let score = headerRow >= 0 ? headerScore(header, field) : 0;
      // "Units" over numbers is the quantity; over "kWh", "L" it is the unit.
      if (field === 'quantity' && /\bunits?\b/i.test(header) && p.units >= 0.6) score = 0;
      // "Amount (Rs)" is money, not a quantity.
      if (field === 'quantity' && /(₹|\brs\b|\binr\b|\busd\b|amount|cost|price)/i.test(normalise(header))) score = 0;
      if (score > 0) pairs.push({ field, col, score, how: 'header' });
    });
  });
  pairs.sort((a, b) => b.score - a.score || a.col - b.col);

  const mapping: ColumnMapping = {};
  const how: Partial<Record<Field, HowFound>> = {};
  for (const pair of pairs) {
    if (mapping[pair.field] !== undefined || taken.has(pair.col)) continue;
    mapping[pair.field] = pair.col;
    how[pair.field] = pair.how;
    taken.add(pair.col);
  }

  // Fill the gaps from the values alone.
  const free = (col: number) => !taken.has(col);
  const pick = (field: Field, test: (p: Profile, col: number) => boolean) => {
    if (mapping[field] !== undefined) return;
    const col = profiles.findIndex((p, index) => free(index) && test(p, index));
    if (col >= 0) { mapping[field] = col; how[field] = 'values'; taken.add(col); }
  };
  if (!wide) pick('date', (p) => p.dates >= 0.8);
  pick('unit', (p) => p.units >= 0.8);
  if (!wide && mapping.opening === undefined && mapping.closing === undefined) {
    // The quantity is the last numeric column that is not money.
    if (mapping.quantity === undefined) {
      for (let col = profiles.length - 1; col >= 0; col--) {
        if (free(col) && profiles[col].numeric >= 0.8 && headerScore(headers[col], 'cost') < 2
          && !/\b(no|number|sl|sr|s no|serial|id|code|year)\b/.test(normalise(headers[col]))) {
          mapping.quantity = col; how.quantity = 'values'; taken.add(col);
          break;
        }
      }
    }
  }
  // No plain number column, but one whose cells read "1200 ltr": it holds both.
  if (!wide && mapping.quantity === undefined && mapping.opening === undefined && mapping.closing === undefined) {
    const col = profiles.findIndex((p, index) => free(index) && p.amounts >= 0.8);
    if (col >= 0) {
      mapping.quantity = col; how.quantity = 'values'; taken.add(col);
      if (mapping.unit === undefined) { mapping.unit = col; how.unit = 'values'; }
    }
  }
  pick('source', (p) => p.text >= 0.8 && p.units < 0.5 && p.amounts < 0.5 && p.codes < 0.5 && p.distinct >= 1);

  return { headerRow, headers, mapping, how, monthColumns: wide ? monthColumns : [] };
}

/**
 * A layout from a known header row and column choice (from the import
 * assistant, or remembered): the headers are re-read from that row.
 */
export function layoutWithMapping(rows: unknown[][], headerRow: number, mapping: ColumnMapping,
  how: HowFound): SheetLayout {
  const width = Math.max(0, ...rows.slice(0, 200).map((row) => (row ?? []).length));
  const found: Partial<Record<Field, HowFound>> = {};
  (Object.keys(mapping) as Field[]).forEach((field) => { found[field] = how; });
  return { headerRow, headers: headerTexts(rows, headerRow, width), mapping, how: found, monthColumns: [] };
}

/** Header names joined, to recognise the same layout next time. */
export const layoutSignature = (headers: string[]): string =>
  headers.map((header) => normalise(header)).join('|');
