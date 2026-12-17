/**
 * One-step upload: a whole workbook goes in, each reading lands in its own
 * scope and section, nothing is added twice, and Scope 3 follows the plan.
 */
import { describe, expect, it } from 'vitest';
import type { ReportingPeriod } from '../report/reportingPeriod';
import type { ActivityEntry } from '../types/ghg';
import { analyseUploads, entriesByScope, reassess, UploadedFile } from './autoImport';

const period: ReportingPeriod = { start: '2025-04', months: 12 };
const today = { year: 2026, month: 3, day: 15 };

const workbook: UploadedFile = {
  name: 'Plant data FY26.xlsx',
  sheets: [
    { name: 'Cover', rows: [['ACME Steel'], ['Energy data pack'], ['Prepared by: Plant team']] },
    {
      name: 'DG Diesel',
      rows: [
        ['Date', 'Qty (Ltrs)', 'Remarks'],
        ['05/04/2025', 1200, ''],
        ['19/04/2025', 800, ''],
        ['03/05/2025', 950, ''],
      ],
    },
    {
      name: 'EB',
      rows: [
        ['Electricity (kWh)'],
        ['Site', 'Apr', 'May'],
        ['Chennai Plant', 41000, 39500],
      ],
    },
    {
      name: 'Travel',
      rows: [
        ['Date', 'Particulars', 'Quantity', 'Unit'],
        ['10/05/2025', 'Hotel stay Delhi', 3, 'nights'],
        ['11/05/2025', 'Misc expense', 2, 'L'],
      ],
    },
  ],
};

const run = (withScope3: boolean, existing: ActivityEntry[] = []) =>
  analyseUploads([workbook], { today, period, withScope3, existing });

describe('one-step upload', () => {
  it('reads every sheet and skips the ones with nothing to read', () => {
    const { sheets } = run(true);
    expect(sheets.find((sheet) => sheet.sheet === 'Cover')?.read).toBe(false);
    expect(sheets.filter((sheet) => sheet.read).map((sheet) => sheet.sheet)).toEqual(['DG Diesel', 'EB', 'Travel']);
  });

  it('places each reading in its own scope, using the sheet name when the rows name nothing', () => {
    const { lines } = run(true);
    const diesel = lines.filter((line) => line.ctx.sheetName === 'DG Diesel');
    expect(diesel.map((line) => [line.month, line.quantity, line.unit, line.scope, line.sourceKey])).toEqual([
      ['2025-04', 2000, 'L', 'scope-1', 'fuel.diesel.stationary'],
      ['2025-05', 950, 'L', 'scope-1', 'fuel.diesel.stationary'],
    ]);
    const electricity = lines.filter((line) => line.ctx.sheetName === 'EB');
    expect(electricity.every((line) => line.scope === 'scope-2' && line.unit === 'kWh' && line.include)).toBe(true);
    const hotel = lines.find((line) => line.sourceText === 'Hotel stay Delhi')!;
    expect(hotel.scope).toBe('scope-3');
  });

  it('files the rows under the right section and keeps where each came from', () => {
    const grouped = entriesByScope(run(true).lines);
    const scope1 = grouped.get('scope-1')!;
    expect(scope1).toHaveLength(2);
    expect(scope1[0]).toMatchObject({ category: 'stationary_combustion', amount: 2000, unit: 'L', periodMonth: '2025-04' });
    expect(scope1[0].notes).toContain('Plant data FY26.xlsx › DG Diesel');
    expect(grouped.get('scope-2')!.every((entry) => entry.category === 'purchased_electricity')).toBe(true);
    expect(grouped.get('scope-3')![0].category).toBe('cat6_business_travel');
    // No emission figure is ever produced by the upload.
    [...grouped.values()].flat().forEach((entry) => expect(entry).not.toHaveProperty('calculatedTco2e'));
  });

  it('leaves a line it cannot place waiting, and adds it once a source is chosen', () => {
    const { lines } = run(true);
    const misc = lines.find((line) => line.sourceText === 'Misc expense')!;
    expect(misc.include).toBe(false);
    expect(misc.status).toBe('needs-source');
    const fixed = reassess(misc, { sourceKey: 'fuel.diesel.stationary' });
    expect(fixed.include).toBe(true);
    expect(fixed.scope).toBe('scope-1');
  });

  it('does not match on a word as general as "gas"', () => {
    const odd: UploadedFile = { name: 'f.xlsx', sheets: [{ name: 'Refrigerant', rows: [
      ['Month', 'Gas', 'Top-up (kg)'], ['Jul-2025', 'R-134a', 12], ['Aug-2025', 'Mystery gas X', 3],
    ] }] };
    const { lines } = analyseUploads([odd], { today, period, withScope3: true, existing: [] });
    expect(lines.find((line) => line.sourceText === 'R-134a')?.sourceKey).toBe('fugitive.refrigerant.r134a');
    const mystery = lines.find((line) => line.sourceText === 'Mystery gas X')!;
    expect(mystery.sourceKey).toBeUndefined();
    expect(mystery.include).toBe(false);
  });

  it('keeps Scope 3 out on a plan where it is read-only', () => {
    const { lines } = run(false);
    expect(lines.some((line) => line.scope === 'scope-3')).toBe(false);
    expect(entriesByScope(lines).has('scope-3')).toBe(false);
  });

  it('does not add a reading that is already in the inventory', () => {
    const first = entriesByScope(run(true).lines).get('scope-1')!;
    const existing = first.map((entry, index) => ({ ...entry, id: `e${index}` }) as ActivityEntry);
    const again = run(true, existing).lines.filter((line) => line.ctx.sheetName === 'DG Diesel');
    expect(again.every((line) => line.duplicate && !line.include)).toBe(true);
    expect(entriesByScope(again).size).toBe(0);
  });
});
