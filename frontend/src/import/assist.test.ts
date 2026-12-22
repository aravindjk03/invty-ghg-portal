/**
 * The import assistant's answer is used only where the rules found nothing,
 * only with sources this page knows, and never changes a number it read.
 */
import { describe, expect, it } from 'vitest';
import type { ReportingPeriod } from '../report/reportingPeriod';
import { analyseUploads, helpRequestFor, UploadedFile, UploadHelp } from './autoImport';

const period: ReportingPeriod = { start: '2025-04', months: 12 };
const today = { year: 2026, month: 3, day: 15 };
const options = { today, period, withScope3: true, existing: [] };

/** Headings the rules cannot place, and quantity and unit in one cell. */
const odd: UploadedFile = {
  name: 'store.xlsx',
  sheets: [{ name: 'Issues', rows: [['x1', 'x2', 'x3'], ['A-1', 'HSD', '1200 ltr'], ['A-2', 'HSD', '800 ltr']] }],
};

/** Read fine, but the fuel name matches no source. */
const local: UploadedFile = {
  name: 'boiler.xlsx',
  sheets: [{
    name: 'Boiler',
    rows: [['Month', 'Particulars', 'Value', 'Remarks'],
      ['Apr-25', 'Furnace consumption of LSHS', 120, 'kl'],
      ['May-25', 'Furnace consumption of LSHS', 110, 'kl']],
  }],
};

describe('import assistant: what is asked', () => {
  it('asks about unread sheets and unmatched names only', () => {
    const files = [odd, local];
    const request = helpRequestFor(files, analyseUploads(files, options), true);
    expect(request?.sheets.map((sheet) => sheet.id)).toEqual(['0:0', '1:0']);
    expect(request?.sheets[0].rows[1]).toEqual(['A-1', 'HSD', '1200 ltr']);
    expect(request?.sheets[1].labels).toEqual(['Furnace consumption of LSHS']);
    expect(request?.candidates.some((c) => c.key === 'fuel.furnace_oil')).toBe(true);
  });

  it('asks nothing when the rules read everything', () => {
    const clear: UploadedFile = {
      name: 'dg.xlsx',
      sheets: [{ name: 'DG', rows: [['Date', 'Fuel', 'Qty (Ltrs)'], ['05/04/2025', 'HSD', 1200]] }],
    };
    expect(helpRequestFor([clear], analyseUploads([clear], options), true)).toBeUndefined();
  });

  it('sends at most 25 rows and 30 columns of a sheet', () => {
    const wide: UploadedFile = {
      name: 'w.xlsx',
      sheets: [{ name: 'W', rows: Array.from({ length: 60 }, (_, r) => Array.from({ length: 50 }, (_, c) => `q${r}-${c}`)) }],
    };
    const request = helpRequestFor([wide], analyseUploads([wide], options), true);
    expect(request?.sheets[0].rows).toHaveLength(25);
    expect(request?.sheets[0].rows[0]).toHaveLength(30);
  });
});

describe('import assistant: using the answer', () => {
  it('reads an unread sheet with the columns found, quantities from the cells', () => {
    const help: UploadHelp = new Map([['0:0', {
      headerRow: 0, columns: { notes: 0, source: 1, quantity: 2, unit: 2 }, labels: {},
    }]]);
    const result = analyseUploads([odd], { ...options, help });
    expect(result.sheets[0].read).toBe(true);
    expect(result.sheets[0].aiLayout?.mapping.quantity).toBe(2);
    // Undated readings of one fuel are combined, exactly as for any other sheet.
    expect(result.lines.reduce((sum, line) => sum + line.quantity, 0)).toBe(2000);
    expect(result.lines[0].unit).toBe('L');
    expect(result.lines.every((line) => line.ai === 'layout')).toBe(true);
  });

  it('places a recognised name as a best guess to check', () => {
    const help: UploadHelp = new Map([['0:0', {
      columns: {}, labels: { 'Furnace consumption of LSHS': 'fuel.furnace_oil' },
    }]]);
    const result = analyseUploads([local], { ...options, help });
    result.lines.forEach((line) => {
      expect(line.sourceKey).toBe('fuel.furnace_oil');
      expect(line.confidence).toBe('check');
      expect(line.ai).toBe('source');
    });
    expect(result.lines.map((line) => line.quantity)).toEqual([120, 110]);
  });

  it('ignores a source this page does not know', () => {
    const help: UploadHelp = new Map([['0:0', { columns: {}, labels: { 'Furnace consumption of LSHS': 'fuel.made_up' } }]]);
    const result = analyseUploads([local], { ...options, help });
    expect(result.lines.every((line) => !line.sourceKey && !line.ai)).toBe(true);
  });

  it('does not replace columns the rules already read', () => {
    const help: UploadHelp = new Map([['0:0', { headerRow: 0, columns: { quantity: 1 }, labels: {} }]]);
    const without = analyseUploads([local], options);
    const withHelp = analyseUploads([local], { ...options, help });
    expect(withHelp.lines.map((line) => line.quantity)).toEqual(without.lines.map((line) => line.quantity));
    expect(withHelp.sheets[0].aiLayout).toBeUndefined();
  });
});

describe('a quantity and its unit in one cell', () => {
  it('reads known units and refuses anything else', async () => {
    const { numberWithUnit } = await import('./buildLines');
    expect(numberWithUnit('1200 ltr')).toEqual({ value: 1200, unit: 'ltr' });
    expect(numberWithUnit('3,500 kWh')).toEqual({ value: 3500, unit: 'kWh' });
    expect(numberWithUnit('12 bananas')).toBeUndefined();
    expect(numberWithUnit('twelve hundred')).toBeUndefined();
    expect(numberWithUnit('A-1')).toBeUndefined();
  });
});
