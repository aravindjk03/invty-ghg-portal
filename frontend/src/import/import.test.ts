/**
 * Spreadsheet import: logs in the layouts people actually send, read without AI.
 *
 * Each test builds a sheet the way it would come out of Excel (title rows,
 * merged headers, totals, Indian dates) and checks what the preview would show
 * and what rows would be added. No test expects an emission figure: the import
 * never produces one, the engine does.
 */
import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { sourcesFor } from '../data/factorCatalogue';
import type { ReportingPeriod } from '../report/reportingPeriod';
import { buildLines, categoryKeyFor, extractRecords, ImportContext, toEntries } from './buildLines';
import { isAfter, parseLogDate } from './dates';
import { detectLayout, findHeaderRow, headerScore, layoutSignature } from './detect';
import { recallLayout, rememberLayout } from './layoutMemory';
import { matchSource } from './matchSource';
import { parseWorkbook } from './readWorkbook';
import { healthUrl } from './serverTime';
import { canonicalUnit, unitForSource, unitInText } from './units';

const FY: ReportingPeriod = { start: '2025-04', months: 12 };

function context(scope: string, category: string, overrides: Partial<ImportContext> = {}): ImportContext {
  return {
    candidates: sourcesFor(scope, category),
    today: { year: 2026, month: 3, day: 15 },
    period: FY,
    fileName: 'log.xlsx',
    sheetName: 'Sheet1',
    defaultFacility: 'Main Plant',
    ...overrides,
  };
}

function run(rows: unknown[][], ctx: ImportContext, combine = true) {
  const layout = detectLayout(rows);
  const records = extractRecords(rows, layout, ctx);
  return { layout, records, lines: buildLines(records, ctx, combine) };
}

describe('units', () => {
  it('reads the spellings logs use', () => {
    expect(canonicalUnit('Ltrs')).toBe('L');
    expect(canonicalUnit('litres')).toBe('L');
    expect(canonicalUnit('KWH')).toBe('kWh');
    expect(canonicalUnit('Units')).toBe('kWh');
    expect(canonicalUnit('MT')).toBe('t');
    expect(canonicalUnit('Kgs.')).toBe('kg');
    expect(canonicalUnit('SCM')).toBe('scm');
    expect(canonicalUnit('banana')).toBeUndefined();
  });

  it('keeps "units" where the source lists it, and kWh elsewhere', () => {
    expect(unitForSource('Units', ['kWh', 'MWh', 'GWh', 'units'])).toBe('units');
    expect(unitForSource('Units', ['kWh', 'MWh'])).toBe('kWh');
    expect(unitForSource('kg', ['L', 'kL'])).toBeUndefined();
  });

  it('finds the unit written in a header', () => {
    expect(unitInText('HSD Filled (Ltrs)')).toBe('L');
    expect(unitInText('Consumption [kWh]')).toBe('kWh');
    expect(unitInText('Diesel in litres')).toBe('L');
    expect(unitInText('Quantity')).toBeUndefined();
  });
});

describe('dates', () => {
  it('reads Indian day-first dates and the other common forms', () => {
    expect(parseLogDate('05/04/2025')).toEqual({ year: 2025, month: 4, day: 5 });
    expect(parseLogDate('5-4-25')).toEqual({ year: 2025, month: 4, day: 5 });
    expect(parseLogDate('04/25/2025')).toEqual({ year: 2025, month: 4, day: 25 }); // cannot be day-first
    expect(parseLogDate('2025-04-05')).toEqual({ year: 2025, month: 4, day: 5 });
    expect(parseLogDate('Apr-2025')).toEqual({ year: 2025, month: 4 });
    expect(parseLogDate("Apr'25")).toEqual({ year: 2025, month: 4 });
    expect(parseLogDate('April 2025')).toEqual({ year: 2025, month: 4 });
    expect(parseLogDate('12th April 2025')).toEqual({ year: 2025, month: 4, day: 12 });
    expect(parseLogDate('Apr 12, 2025')).toEqual({ year: 2025, month: 4, day: 12 });
  });

  it('reads spreadsheet serial numbers only where a date is expected', () => {
    expect(parseLogDate(45752, true)).toEqual({ year: 2025, month: 4, day: 5 });
    expect(parseLogDate(45752)).toBeUndefined();
  });

  it('refuses what is not a date', () => {
    expect(parseLogDate('31/02/2025')).toBeUndefined();
    expect(parseLogDate('DG-1')).toBeUndefined();
    expect(parseLogDate('')).toBeUndefined();
  });

  it('treats a month as future only once it has not begun', () => {
    const today = { year: 2026, month: 3, day: 15 };
    expect(isAfter({ year: 2026, month: 3 }, today)).toBe(false);
    expect(isAfter({ year: 2026, month: 3, day: 16 }, today)).toBe(true);
    expect(isAfter({ year: 2026, month: 4 }, today)).toBe(true);
  });
});

describe('header recognition', () => {
  it('scores the words people use for each column', () => {
    expect(headerScore('Qty', 'quantity')).toBeGreaterThanOrEqual(2);
    expect(headerScore('Units Consumed', 'quantity')).toBeGreaterThanOrEqual(2);
    expect(headerScore('Bill Month', 'date')).toBeGreaterThanOrEqual(2);
    expect(headerScore('Plant Location', 'facility')).toBeGreaterThanOrEqual(2);
    expect(headerScore('Consumtion', 'quantity')).toBe(1); // a typo still counts, weakly
    expect(headerScore('Remarks', 'quantity')).toBe(0);
  });

  it('finds the header row under a title block', () => {
    const rows = [
      ['ACME STEEL PVT LTD'], ['Diesel consumption register FY 2025-26'], [],
      ['Sl No', 'Date', 'Equipment', 'Qty (Ltrs)', 'Remarks'],
      [1, '05/04/2025', 'DG-1', 120, ''],
    ];
    expect(findHeaderRow(rows)).toBe(3);
  });
});

describe('a diesel log with a title, serial numbers, a total and remarks', () => {
  const rows = [
    ['ACME STEEL PVT LTD — Unit 2'],
    ['HSD Issue Register'],
    ['S.No', 'Date of Filling', 'Equipment', 'HSD Filled (Ltrs)', 'Vehicle / Ref', 'Remarks'],
    [1, '05/04/2025', 'DG Set 1', '1,200', 'TKT-881', ''],
    [2, '19/04/2025', 'DG Set 1', 800, 'TKT-902', 'monthly top-up'],
    [3, '03/05/2025', 'DG Set 1', 950.5, 'TKT-955', ''],
    [null, 'Total', null, 2950.5, null, null],
  ];

  it('maps the columns from their headers', () => {
    const { layout } = run(rows, context('scope-1', 'stationary_combustion'));
    expect(layout.headerRow).toBe(2);
    expect(layout.mapping.date).toBe(1);
    expect(layout.mapping.quantity).toBe(3);
    expect(layout.mapping.notes).toBe(5);
    expect(layout.how.quantity).toBe('header');
  });

  it('adds up each month, reads the unit from the header and matches diesel', () => {
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'));
    expect(lines).toHaveLength(2);
    const april = lines.find((line) => line.month === '2025-04')!;
    expect(april.quantity).toBe(2000);
    expect(april.unit).toBe('L');
    expect(april.sourceKey).toBe('fuel.diesel.stationary');
    expect(april.rows).toEqual([4, 5]);
    expect(april.include).toBe(true);
    expect(lines.find((line) => line.month === '2025-05')!.quantity).toBe(950.5);
  });

  it('keeps every line apart when not combining', () => {
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'), false);
    expect(lines).toHaveLength(3);
  });

  it('turns confirmed lines into rows with the source, unit, month and where they came from — and no emission figure', () => {
    const ctx = context('scope-1', 'stationary_combustion');
    const { lines } = run(rows, ctx);
    const entries = toEntries(lines, 'scope-1', 'stationary_combustion', ctx);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      category: 'stationary_combustion',
      amount: 2000,
      unit: 'L',
      periodMonth: '2025-04',
      facility: 'Main Plant',
    });
    expect(entries[0].emissionFactor?.id).toBe('fuel.diesel.stationary');
    expect(entries[0].notes).toContain('rows 4, 5');
    expect(entries[0].notes).toContain('TKT-881');
    expect(entries[0]).not.toHaveProperty('calculatedTco2e');
    expect(entries[0]).not.toHaveProperty('customFactorOverride');
  });
});

describe('dates against today and the reporting period', () => {
  const rows = [
    ['Date', 'Fuel', 'Quantity', 'Unit'],
    ['10/03/2026', 'Diesel', 100, 'L'],   // inside FY 2025-26, before today
    ['20/03/2026', 'Diesel', 50, 'L'],    // after today (15 March 2026)
    ['10/02/2025', 'Diesel', 70, 'L'],    // before the reporting period
  ];

  it('rejects lines dated after today and leaves out lines outside the period unless ticked', () => {
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'));
    const future = lines.find((line) => line.status === 'future')!;
    expect(future.quantity).toBe(50);
    expect(future.include).toBe(false);
    const outside = lines.find((line) => line.status === 'outside-period')!;
    expect(outside.month).toBe('2025-02');
    expect(outside.include).toBe(false);
    const ready = lines.find((line) => line.month === '2026-03' && line.status !== 'future')!;
    expect(ready.quantity).toBe(100);
    expect(ready.include).toBe(true);
  });
});

describe('an electricity sheet with a year across the page', () => {
  const rows = [
    ['Electricity consumption FY 2025-26 (kWh)'],
    ['Site', 'Consumer No', 'Apr', 'May', 'Jun', 'Total'],
    ['Chennai Plant', 'TN-0091', 41000, 39500, 42210, 122710],
    ['Pune Office', 'MH-7781', 3200, 3100, null, 6300],
  ];

  it('reads each month column as a dated line in the reporting period', () => {
    const ctx = context('scope-2', 'purchased_electricity', { sheetName: 'EB bills' });
    const { layout, lines } = run(rows, ctx);
    expect(layout.monthColumns.map((m) => m.month)).toEqual([4, 5, 6]);
    expect(lines).toHaveLength(5); // the empty June cell and the Total column are not lines
    const chennaiApril = lines.find((line) => line.facility === 'Chennai Plant' && line.month === '2025-04')!;
    expect(chennaiApril.quantity).toBe(41000);
    expect(chennaiApril.sourceKey).toBe('elec.grid.location');
    expect(chennaiApril.unit).toBe('kWh');          // from the title row
    expect(chennaiApril.unitAssumed).toBe(false);
    expect(chennaiApril.notes).toEqual(['TN-0091']); // the consumer number is a reference, not a fuel
  });
});

describe('meter readings', () => {
  const rows = [
    ['Month', 'Meter', 'Opening Reading', 'Closing Reading', 'UOM'],
    ['Apr-2025', 'Main incomer', 120500, 161500, 'kWh'],
    ['May-2025', 'Main incomer', 161500, 160000, 'kWh'],
  ];

  it('works out use as closing minus opening, and refuses a reading that went backwards', () => {
    const { lines } = run(rows, context('scope-2', 'purchased_electricity', { fileName: 'electricity.xlsx' }));
    const april = lines.find((line) => line.month === '2025-04')!;
    expect(april.quantity).toBe(41000);
    expect(april.unit).toBe('kWh');
    const may = lines.find((line) => line.month === '2025-05')!;
    expect(may.status).toBe('invalid');
    expect(may.include).toBe(false);
  });
});

describe('source matching', () => {
  const scope1 = sourcesFor('scope-1', 'anything');

  it('expands the abbreviations Indian logs use', () => {
    expect(matchSource(['HSD'], 'L', sourcesFor('scope-1', 'stationary_combustion')).key).toBe('fuel.diesel.stationary');
    expect(matchSource(['R-134a top up'], 'kg', scope1).key).toBe('fugitive.refrigerant.r134a');
    expect(matchSource(['EB bill'], 'kWh', sourcesFor('scope-2', 'purchased_electricity')).key).toBe('elec.grid.location');
  });

  it('marks an uneven choice for checking instead of passing it as sure', () => {
    const match = matchSource(['Diesel'], 'L', scope1);
    expect(match.key).toBe('fuel.diesel.stationary');
    expect(match.confidence).toBe('check');
  });

  it('leaves a line it cannot place for the person to choose', () => {
    expect(matchSource(['Misc expense'], 'L', scope1)).toEqual({ confidence: 'none' });
  });

  it('prefers a source that takes the unit given', () => {
    expect(matchSource(['LPG'], 'kg', scope1).key).not.toBe(undefined);
    const key = matchSource(['LPG'], 'kg', scope1).key!;
    expect(['fuel.lpg.stationary', 'mobile.lpg_auto', 'mobile.forklift_lpg']).toContain(key);
  });
});

describe('a log that names no unit', () => {
  it('assumes the source\u2019s usual unit and asks for a check', () => {
    const rows = [['Date', 'Fuel', 'Qty'], ['05/04/2025', 'Diesel', 300]];
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'));
    expect(lines[0].unit).toBe('L');
    expect(lines[0].unitAssumed).toBe(true);
    expect(lines[0].status).toBe('check');
    expect(lines[0].include).toBe(true);
  });

  it('refuses a unit the source is not recorded in', () => {
    const rows = [['Date', 'Fuel', 'Qty', 'Unit'], ['05/04/2025', 'Diesel', 300, 'km']];
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'));
    expect(lines[0].status).toBe('bad-unit');
    expect(lines[0].include).toBe(false);
  });
});

describe('rows that are not readings', () => {
  it('reports text in the quantity column and skips blank lines', () => {
    const rows = [['Date', 'Fuel', 'Quantity', 'Unit'], ['05/04/2025', 'Diesel', 'N/A', 'L'], [], ['06/04/2025', 'Diesel', 10, 'L']];
    const { lines } = run(rows, context('scope-1', 'stationary_combustion'));
    expect(lines.filter((line) => line.status === 'invalid')).toHaveLength(1);
    expect(lines.filter((line) => line.include)).toHaveLength(1);
  });
});

describe('a whole-scope import', () => {
  it('files each line under the section its source belongs to', () => {
    expect(categoryKeyFor('scope-1', 'Mobile combustion')).toBe('mobile_combustion');
    expect(categoryKeyFor('scope-1', 'Montreal Protocol gas')).toBe('fugitive_emissions');
    expect(categoryKeyFor('scope-2', 'Purchased electricity')).toBe('purchased_electricity');
    expect(categoryKeyFor('scope-3', 'Business travel')).toBe('cat6_business_travel');
  });

  it('places mixed Scope 3 lines in their categories', () => {
    const ctx = context('scope-3', '');
    const rows = [
      ['Date', 'Particulars', 'Quantity', 'Unit'],
      ['10/05/2025', 'Hotel stay Delhi', 3, 'nights'],
    ];
    const { lines } = run(rows, ctx);
    const entries = toEntries(lines, 'scope-3', undefined, ctx);
    expect(entries[0].category).toBe('cat6_business_travel');
    expect(entries[0].unit).toBe('night');
  });
});

describe('reading real files', () => {
  it('reads an .xlsx workbook, keeping dates as dates', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Diesel log'],
      [],
      ['Date', 'Fuel', 'Litres'],
      [new Date(2025, 3, 5), 'Diesel', 200],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Diesel');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const [first] = parseWorkbook(bytes, 'diesel.xlsx');
    expect(first.name).toBe('Diesel');
    const ctx = context('scope-1', 'stationary_combustion', { sheetName: first.name });
    const { lines } = run(first.rows, ctx);
    expect(lines[0].month).toBe('2025-04');
    expect(lines[0].quantity).toBe(200);
    expect(lines[0].unit).toBe('L');
    expect(lines[0].rows).toEqual([4]); // its row number in Excel, blank row counted
  });

  it('reads a CSV without turning 05/04/2025 into the 4th of May', () => {
    const csv = new TextEncoder().encode('Date,Fuel,Qty,Unit\n05/04/2025,Diesel,10,L\n').buffer;
    const [first] = parseWorkbook(csv, 'log.csv');
    const { lines } = run(first.rows, context('scope-1', 'stationary_combustion'));
    expect(lines[0].month).toBe('2025-04');
    expect(lines[0].firstDate).toEqual({ year: 2025, month: 4, day: 5 });
  });
});

describe('remembering a layout', () => {
  it('recalls a mapping for the same headers', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    });
    const signature = layoutSignature(['Date', 'Fuel', 'Qty (L)']);
    rememberLayout(signature, { date: 0, source: 1, quantity: 2 });
    expect(recallLayout(signature)).toEqual({ date: 0, source: 1, quantity: 2 });
    expect(recallLayout(layoutSignature(['Something', 'Else']))).toBeUndefined();
  });
});

describe('today from the server', () => {
  it('asks the API health check, not a page', () => {
    expect(healthUrl('/api/v1')).toBe('/api/health');
    expect(healthUrl('https://api.example.com/api/v1/')).toBe('https://api.example.com/api/health');
  });
});
