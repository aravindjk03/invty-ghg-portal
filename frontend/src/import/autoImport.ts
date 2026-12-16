/**
 * One-step upload: every sheet of every file is read, each line is placed in
 * the scope and section its source belongs to, and the lines that are clear
 * enough are added at once. Only lines that cannot be placed wait for a person.
 *
 * As with the detailed import, only source, unit, quantity, month and site are
 * filled in. The engine calculates every row, as for one typed by hand.
 */
import { CATALOGUE_SOURCES } from '../data/catalogueData';
import { sourcesFor } from '../data/factorCatalogue';
import type { ReportingPeriod } from '../report/reportingPeriod';
import type { ActivityEntry } from '../types/ghg';
import {
  assessLine, buildLines, extractRecords, ImportContext, ImportLine, Scope, toEntries,
} from './buildLines';
import type { LogDate } from './dates';
import { detectLayout, Field, layoutSignature, SheetLayout } from './detect';
import { recallLayout } from './layoutMemory';
import type { SheetRows } from './readWorkbook';

export interface UploadedFile {
  name: string;
  sheets: SheetRows[];
}

/** A preview line, with the sheet it came from and the scope its source puts it in. */
export interface AutoLine extends ImportLine {
  ctx: ImportContext;
  scope?: Scope;
  duplicate?: boolean;
  /** The person chose its source in the upload box: it stays there until they press Add. */
  picked?: boolean;
}

export interface SheetSummary {
  file: string;
  sheet: string;
  lines: number;
  read: boolean;          // false: no readings could be found on it
}

export interface AutoResult {
  lines: AutoLine[];
  sheets: SheetSummary[];
}

const SCOPE_OF: Record<string, Scope> = { '1': 'scope-1', '2': 'scope-2', '3': 'scope-3' };

export const scopeOfSource = (key?: string): Scope | undefined =>
  SCOPE_OF[CATALOGUE_SOURCES.find((source) => source.activity_key === key)?.scope ?? ''];

/** Every source a line may be matched to: Scope 1 and 2, and Scope 3 when the plan allows it. */
export const allCandidates = (withScope3: boolean) => [
  ...sourcesFor('scope-1', ''),
  ...sourcesFor('scope-2', ''),
  ...(withScope3 ? sourcesFor('scope-3', '') : []),
];

function layoutOf(rows: unknown[][]): SheetLayout {
  const guessed = detectLayout(rows);
  const remembered = recallLayout(layoutSignature(guessed.headers));
  if (!remembered) return guessed;
  const how: SheetLayout['how'] = {};
  (Object.keys(remembered) as Field[]).forEach((field) => { how[field] = 'memory'; });
  return { ...guessed, mapping: remembered, how };
}

/** The same reading already in the inventory: same source, month, site, quantity and unit. */
const fingerprint = (key: string | undefined, month: string | undefined, facility: string,
  amount: number, unit: string | undefined) =>
  [key ?? '', month ?? '', facility.trim().toLowerCase(), String(amount), (unit ?? '').toLowerCase()].join('|');

export function analyseUploads(
  files: UploadedFile[],
  options: { today: LogDate; period: ReportingPeriod; withScope3: boolean; existing: ActivityEntry[] },
): AutoResult {
  const candidates = allCandidates(options.withScope3);
  const already = new Set(options.existing.map((entry) =>
    fingerprint(entry.emissionFactor?.id, entry.periodMonth, entry.facility, entry.amount, entry.unit)));
  const lines: AutoLine[] = [];
  const sheets: SheetSummary[] = [];
  let counter = 0;

  files.forEach((file) => file.sheets.forEach((sheet) => {
    const ctx: ImportContext = {
      candidates,
      today: options.today,
      period: options.period,
      fileName: file.name,
      sheetName: sheet.name,
      defaultFacility: 'Main Plant Facility',
    };
    const layout = layoutOf(sheet.rows);
    const found = buildLines(extractRecords(sheet.rows, layout, ctx), ctx, true);
    const usable = found.filter((line) => line.status !== 'invalid');
    sheets.push({ file: file.name, sheet: sheet.name, lines: usable.length, read: usable.length > 0 });
    if (usable.length === 0) return;   // a cover page, a chart or a notes sheet: nothing to read

    found.forEach((line) => {
      const scope = scopeOfSource(line.sourceKey);
      const duplicate = Boolean(line.sourceKey) && already.has(
        fingerprint(line.sourceKey, line.month, line.facility, line.quantity, line.unit));
      lines.push({
        ...line,
        id: `auto-${counter++}`,
        ctx,
        scope,
        duplicate,
        include: line.include && !duplicate,
      });
    });
  }));
  return { lines, sheets };
}

/** Re-checks a line after its source or unit is chosen by hand. */
export function reassess(line: AutoLine, change: Partial<ImportLine>): AutoLine {
  const updated = { ...line, ...change, ...('sourceKey' in change ? { confidence: 'sure' as const } : {}) };
  const assessed = assessLine(updated, line.ctx);
  return {
    ...line,
    ...assessed,
    scope: scopeOfSource(assessed.sourceKey),
    include: assessed.status === 'ready' || assessed.status === 'check',
  };
}

/** Rows to add, grouped by scope; each line keeps its own file and sheet in its notes. */
export function entriesByScope(lines: AutoLine[]): Map<Scope, Partial<ActivityEntry>[]> {
  const out = new Map<Scope, Partial<ActivityEntry>[]>();
  lines.forEach((line) => {
    if (!line.include || !line.scope) return;
    const entries = toEntries([line], line.scope, undefined, line.ctx);
    out.set(line.scope, [...(out.get(line.scope) ?? []), ...entries]);
  });
  return out;
}
