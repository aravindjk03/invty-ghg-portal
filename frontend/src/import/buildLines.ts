/**
 * Turns a detected sheet into the lines shown in the import preview, and the
 * confirmed lines into activity rows.
 *
 * Quantities are read and, when asked, added up per month. No emission figure
 * is produced here: each row carries its source and unit, and the engine
 * attaches the published factor and calculates it, as for a row typed by hand.
 */
import type { CatalogueSource } from '../data/catalogueData';
import { CATALOGUE_SOURCES } from '../data/catalogueData';
import { CATEGORY_TO_CATALOGUE, toEmissionFactor, unitsFor } from '../data/factorCatalogue';
import type { ReportingPeriod } from '../report/reportingPeriod';
import { isInPeriod, monthsOf } from '../report/reportingPeriod';
import type { ActivityEntry } from '../types/ghg';
import { dayKey, isAfter, LogDate, monthKey, parseLogDate } from './dates';
import { columnLetter, headerScore, normalise, SheetLayout, toNumber } from './detect';
import { Confidence, matchSource } from './matchSource';
import { canonicalUnit, unitForSource, unitInText } from './units';

export type Scope = 'scope-1' | 'scope-2' | 'scope-3';

export interface ImportContext {
  candidates: CatalogueSource[];
  today: LogDate;
  period: ReportingPeriod;
  fileName: string;
  sheetName: string;
  defaultFacility: string;
}

export interface RawRecord {
  row: number;                    // the sheet's own row number, from 1
  date?: LogDate;
  facility: string;
  sourceText: string;
  headerHint?: string;            // the quantity column's header, e.g. "Diesel (L)"
  quantity?: number;
  unitText: string;
  notes: string;
  problem?: string;
}

export type LineStatus =
  | 'ready' | 'check' | 'needs-source' | 'bad-unit' | 'outside-period' | 'future' | 'invalid';

export interface ImportLine {
  id: string;
  rows: number[];
  firstDate?: LogDate;
  lastDate?: LogDate;
  month?: string;
  facility: string;
  sourceText: string;
  headerHint?: string;
  sourceKey?: string;
  confidence: Confidence;
  quantity: number;
  unitText: string;
  unit?: string;
  unitAssumed: boolean;
  notes: string[];
  include: boolean;
  status: LineStatus;
  message?: string;
}

const text = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
};

/** Removes floating-point dust from a sum (0.1 + 0.2), not real digits. */
const tidy = (n: number): number => Number(n.toPrecision(12));

/** The year a bare month ("Apr") falls in, inside the reporting period. */
function yearInPeriod(period: ReportingPeriod, month: number): number {
  const found = monthsOf(period).find((key) => Number(key.slice(5, 7)) === month);
  return found ? Number(found.slice(0, 4)) : Number(period.start.slice(0, 4));
}

/** Reads every data row of a sheet into records, using the column layout. */
export function extractRecords(rows: unknown[][], layout: SheetLayout, ctx: ImportContext): RawRecord[] {
  const { mapping, headers, monthColumns } = layout;
  const cell = (row: unknown[], col?: number) => (col === undefined ? undefined : row[col]);
  const records: RawRecord[] = [];
  const quantityHeader = mapping.quantity !== undefined ? headers[mapping.quantity] : undefined;
  // A unit named in a title above the table: "Electricity consumption (kWh)".
  const titleUnit = rows.slice(0, Math.max(0, layout.headerRow))
    .map((row) => unitInText((row ?? []).map(text).join(' ')))
    .find(Boolean) ?? '';
  const costHeader = mapping.cost !== undefined ? headers[mapping.cost] : undefined;
  // Every reference-like column (bill no, vehicle no, remarks) is kept in the notes.
  const used = new Set(Object.values(mapping));
  const noteColumns = [
    ...(mapping.notes !== undefined ? [mapping.notes] : []),
    ...headers.map((header, col) => col)
      .filter((col) => !used.has(col) && headerScore(headers[col], 'notes') >= 2),
  ];

  rows.forEach((row, index) => {
    if (index <= layout.headerRow || !row) return;
    const filled = row.filter((value) => text(value) !== '');
    if (filled.length === 0) return;
    if (filled.some((value) => typeof value === 'string' && /^(grand\s*)?(sub\s*)?total\b/i.test(value.trim()))) return;

    const base = {
      row: index + 1,
      facility: text(cell(row, mapping.facility)) || ctx.defaultFacility,
      sourceText: text(cell(row, mapping.source)),
      notes: noteColumns.map((col) => text(row[col])).filter(Boolean).join(' · '),
    };
    const unitCell = text(cell(row, mapping.unit));

    if (monthColumns.length > 0) {
      monthColumns.forEach((column) => {
        const value = toNumber(row[column.col]);
        if (value === undefined || value === 0) return;
        records.push({
          ...base,
          date: { year: column.year ?? yearInPeriod(ctx.period, column.month), month: column.month },
          quantity: value,
          unitText: unitCell || unitInText(headers[column.col]) || titleUnit,
          problem: value < 0 ? 'The quantity is negative.' : undefined,
        });
      });
      return;
    }

    const dateCell = cell(row, mapping.date);
    const date = parseLogDate(dateCell, true);
    let quantity: number | undefined;
    let unitText = unitCell;
    let problem: string | undefined;

    if (mapping.quantity !== undefined) {
      quantity = toNumber(row[mapping.quantity]);
      if (quantity === undefined) {
        // "1200 ltr": the amount and its unit typed into one cell.
        const both = numberWithUnit(text(row[mapping.quantity]));
        if (both) {
          quantity = both.value;
          if (!unitText || mapping.unit === mapping.quantity) unitText = both.unit;
        }
      }
      unitText = unitText || unitInText(quantityHeader ?? '') || titleUnit;
    } else if (mapping.opening !== undefined && mapping.closing !== undefined) {
      const opening = toNumber(row[mapping.opening]);
      const closing = toNumber(row[mapping.closing]);
      if (opening !== undefined && closing !== undefined) {
        quantity = tidy(closing - opening);
        if (quantity < 0) problem = 'The closing reading is lower than the opening reading.';
      }
      unitText = unitText || unitInText(headers[mapping.closing]) || unitInText(headers[mapping.opening]) || titleUnit;
    } else if (mapping.cost !== undefined) {
      quantity = toNumber(row[mapping.cost]);
      const money = normalise(costHeader);
      unitText = unitText || (/\busd\b|\$/.test(money) ? 'USD' : /\beur\b|€/.test(money) ? 'EUR' : 'INR');
    }

    if (quantity === undefined) {
      // A row with nothing in the quantity cell is not a reading; one with text there is a mistake.
      const raw = mapping.quantity !== undefined ? text(row[mapping.quantity]) : '';
      if (!raw && !date) return;
      problem = raw ? `"${raw}" is not a number.` : 'There is no quantity on this row.';
    } else if (quantity < 0 && !problem) {
      problem = 'The quantity is negative.';
    }
    if (text(dateCell) && !date && !problem) problem = `"${text(dateCell)}" is not a date this import can read.`;

    records.push({ ...base, date, quantity, unitText, headerHint: quantityHeader, problem });
  });
  return records;
}

/** A number followed by a unit this import knows, in one cell: "1200 ltr", "3,500 kWh". */
export function numberWithUnit(raw: string): { value: number; unit: string } | undefined {
  const match = /^\s*([-+]?\d[\d,]*(?:\.\d+)?)\s*([^\d\s].*?)\s*$/.exec(raw);
  if (!match) return undefined;
  const value = toNumber(match[1]);
  if (value === undefined || !canonicalUnit(match[2])) return undefined;
  return { value, unit: match[2] };
}

/** Re-checks one line after anything on it changes. */
export function assessLine(line: ImportLine, ctx: ImportContext): ImportLine {
  const next = { ...line };
  if (line.status === 'invalid' || line.status === 'future') return next;

  if (!next.sourceKey) {
    next.status = 'needs-source';
    next.message = 'Choose what this line is.';
    next.include = false;
    return next;
  }
  const allowed = unitsFor(next.sourceKey);
  const source = CATALOGUE_SOURCES.find((item) => item.activity_key === next.sourceKey);
  if (next.unitText) {
    next.unit = unitForSource(next.unitText, allowed);
    next.unitAssumed = false;
  } else if (!next.unit || !allowed.includes(next.unit)) {
    next.unit = source?.default_unit;
    next.unitAssumed = true;
  }
  if (!next.unit || !allowed.includes(next.unit)) {
    next.status = 'bad-unit';
    next.message = `"${next.unitText}" is not a unit ${source?.display_name ?? 'this source'} is recorded in (${allowed.join(', ')}).`;
    next.include = false;
    return next;
  }
  if (next.month && !isInPeriod(ctx.period, next.month)) {
    next.status = 'outside-period';
    next.message = 'Outside the reporting period. Tick it to import it anyway.';
    return next;
  }
  if (next.confidence !== 'sure' || next.unitAssumed || !next.month) {
    next.status = 'check';
    next.message = [
      next.confidence !== 'sure' ? 'Check the source chosen.' : '',
      next.unitAssumed ? `No unit given; ${next.unit} assumed.` : '',
      !next.month ? 'No date on this line.' : '',
    ].filter(Boolean).join(' ');
    return next;
  }
  next.status = 'ready';
  next.message = undefined;
  return next;
}

/**
 * Groups records into preview lines. Combined, a month's readings for the same
 * site, source and unit become one line; otherwise every row is its own line.
 */
export function buildLines(records: RawRecord[], ctx: ImportContext, combineMonthly: boolean): ImportLine[] {
  const groups = new Map<string, RawRecord[]>();
  records.forEach((record, index) => {
    const key = record.problem || (record.date && isAfter(record.date, ctx.today)) || !combineMonthly
      ? `row-${index}`
      : [record.date ? monthKey(record.date) : '-', record.facility.toLowerCase(),
        record.sourceText.toLowerCase(), record.unitText.toLowerCase(), record.headerHint ?? ''].join('|');
    groups.set(key, [...(groups.get(key) ?? []), record]);
  });

  let counter = 0;
  return [...groups.values()].map((group) => {
    const first = group[0];
    const dated = group.filter((record) => record.date).map((record) => record.date as LogDate)
      .sort((a, b) => dayKey(a).localeCompare(dayKey(b)));
    const unitHint = canonicalUnit(first.unitText);
    const match = matchSource([first.sourceText, first.headerHint, ctx.sheetName, ctx.fileName.replace(/\.[a-z0-9]+$/i, '')],
      unitHint, ctx.candidates);
    const line: ImportLine = {
      id: `line-${counter++}`,
      rows: group.map((record) => record.row),
      firstDate: dated[0],
      lastDate: dated[dated.length - 1],
      month: first.date ? monthKey(first.date) : undefined,
      facility: first.facility,
      sourceText: first.sourceText || first.headerHint || '',
      headerHint: first.headerHint,
      sourceKey: match.key,
      confidence: match.confidence,
      quantity: tidy(group.reduce((sum, record) => sum + (record.quantity ?? 0), 0)),
      unitText: first.unitText,
      unitAssumed: false,
      notes: [...new Set(group.map((record) => record.notes).filter(Boolean))],
      include: true,
      status: 'ready',
    };
    if (first.problem) {
      return { ...line, status: 'invalid' as const, include: false, message: first.problem };
    }
    if (first.date && isAfter(first.date, ctx.today)) {
      return { ...line, status: 'future' as const, include: false,
        message: `Dated ${dayKey(first.date)}, after today (${dayKey(ctx.today)}).` };
    }
    const assessed = assessLine(line, ctx);
    return { ...assessed, include: assessed.status === 'ready' || assessed.status === 'check' };
  });
}

/** The row section a source belongs to, for an import that spans a whole scope. */
export function categoryKeyFor(scope: Scope, categoryName: string): string | undefined {
  const keys = Object.keys(CATEGORY_TO_CATALOGUE).filter((key) =>
    scope === 'scope-3' ? key.startsWith('cat')
      : scope === 'scope-2' ? key.startsWith('purchased_')
        : !key.startsWith('cat') && !key.startsWith('purchased_') && key !== 'market_instruments');
  return keys.find((key) => CATEGORY_TO_CATALOGUE[key].includes(categoryName));
}

const rowList = (rows: number[]): string => {
  if (rows.length <= 6) return rows.join(', ');
  return `${rows.slice(0, 5).join(', ')} and ${rows.length - 5} more`;
};

/** The confirmed lines as activity rows, ready for the page's own list. */
export function toEntries(
  lines: ImportLine[], scope: Scope, category: string | undefined, ctx: ImportContext,
): Partial<ActivityEntry>[] {
  return lines.filter((line) => line.include && line.sourceKey && line.unit).flatMap((line) => {
    const source = CATALOGUE_SOURCES.find((item) => item.activity_key === line.sourceKey);
    if (!source) return [];
    const factor = toEmissionFactor(source);
    const span = line.firstDate && line.lastDate && dayKey(line.firstDate) !== dayKey(line.lastDate)
      ? ` (${dayKey(line.firstDate)} to ${dayKey(line.lastDate)})` : '';
    const sheetRef = `${ctx.fileName}${ctx.sheetName ? ` › ${ctx.sheetName}` : ''}`;
    const notes = [
      `Imported from ${sheetRef}, row${line.rows.length > 1 ? 's' : ''} ${rowList(line.rows)}${span}.`,
      line.sourceText && line.sourceText !== source.display_name ? `Listed as "${line.sourceText}".` : '',
      ...line.notes,
    ].filter(Boolean).join(' ');
    return [{
      category: category ?? categoryKeyFor(scope, source.category_name),
      facility: line.facility,
      fuelOrSource: source.display_name,
      emissionFactor: factor,
      amount: line.quantity,
      unit: line.unit,
      periodMonth: line.month,
      notes,
    }];
  });
}

/** Columns named for a person reading the preview. */
export const columnName = (headers: string[], col: number): string =>
  `${columnLetter(col)} · ${headers[col] ?? ''}`;
