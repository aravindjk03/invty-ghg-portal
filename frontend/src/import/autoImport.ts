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
import { ColumnMapping, detectLayout, Field, layoutSignature, layoutWithMapping, SheetLayout } from './detect';
import { recallLayout } from './layoutMemory';
import type { SheetRows } from './readWorkbook';

/** What the import assistant said about one sheet: columns, and names it recognised. */
export interface SheetHelp {
  headerRow?: number;
  columns: ColumnMapping;
  labels: Record<string, string>;
}

/** Help per sheet, by `sheetId`. */
export type UploadHelp = Map<string, SheetHelp>;

/** Identifies a sheet within one upload. */
export const sheetId = (fileIndex: number, sheetIndex: number) => `${fileIndex}:${sheetIndex}`;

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
  /** The sheet it came from, within this upload. */
  sheetId: string;
  /** The import assistant read this line's sheet, or named its source. */
  ai?: 'layout' | 'source';
}

export interface SheetSummary {
  id: string;
  file: string;
  sheet: string;
  lines: number;
  read: boolean;          // false: no readings could be found on it
  /** The layout the import assistant found, to remember for next time. */
  aiLayout?: SheetLayout;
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
  options: {
    today: LogDate; period: ReportingPeriod; withScope3: boolean; existing: ActivityEntry[];
    /** The import assistant's answer, applied only where the rules found nothing. */
    help?: UploadHelp;
  },
): AutoResult {
  const candidates = allCandidates(options.withScope3);
  const known = new Set(candidates.map((source) => source.activity_key));
  const already = new Set(options.existing.map((entry) =>
    fingerprint(entry.emissionFactor?.id, entry.periodMonth, entry.facility, entry.amount, entry.unit)));
  const lines: AutoLine[] = [];
  const sheets: SheetSummary[] = [];
  let counter = 0;

  files.forEach((file, fileIndex) => file.sheets.forEach((sheet, sheetIndex) => {
    const id = sheetId(fileIndex, sheetIndex);
    const help = options.help?.get(id);
    const ctx: ImportContext = {
      candidates,
      today: options.today,
      period: options.period,
      fileName: file.name,
      sheetName: sheet.name,
      defaultFacility: 'Main Plant Facility',
    };
    let found = buildLines(extractRecords(sheet.rows, layoutOf(sheet.rows), ctx), ctx, true);
    let aiLayout: SheetLayout | undefined;

    // The rules read nothing here: use the columns the assistant found, if it found a quantity.
    if (!found.some((line) => line.status !== 'invalid') && help?.columns.quantity !== undefined) {
      const layout = layoutWithMapping(sheet.rows, help.headerRow ?? -1, help.columns, 'ai');
      const read = buildLines(extractRecords(sheet.rows, layout, ctx), ctx, true);
      if (read.some((line) => line.status !== 'invalid')) {
        found = read;
        aiLayout = layout;
      }
    }

    const usable = found.filter((line) => line.status !== 'invalid');
    sheets.push({ id, file: file.name, sheet: sheet.name, lines: usable.length, read: usable.length > 0, aiLayout });
    if (usable.length === 0) return;   // a cover page, a chart or a notes sheet: nothing to read

    found.forEach((rawLine) => {
      let line: ImportLine = rawLine;
      let ai: AutoLine['ai'] = aiLayout ? 'layout' : undefined;
      // A name the rules could not place, which the assistant matched to a catalogue source.
      const named = !line.sourceKey && line.status === 'needs-source' ? help?.labels[line.sourceText] : undefined;
      if (named && known.has(named)) {
        line = assessLine({ ...line, sourceKey: named, confidence: 'check' }, ctx);
        ai = 'source';
      }
      const scope = scopeOfSource(line.sourceKey);
      const duplicate = Boolean(line.sourceKey) && already.has(
        fingerprint(line.sourceKey, line.month, line.facility, line.quantity, line.unit));
      lines.push({
        ...line,
        id: `auto-${counter++}`,
        ctx,
        scope,
        duplicate,
        sheetId: id,
        ai,
        include: (ai === 'source' ? line.status === 'ready' || line.status === 'check' : line.include) && !duplicate,
      });
    });
  }));
  return { lines, sheets };
}

/** Rows sent to the import assistant per sheet, and how many names at most. */
export const HELP_ROWS = 25;
export const HELP_COLUMNS = 30;
export const HELP_NAMES = 60;
export const HELP_SHEETS = 5;

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).replace(/\s+/g, ' ').trim().slice(0, 80);
};

export interface HelpRequest {
  sheets: { id: string; rows: string[][]; labels: string[] }[];
  candidates: { key: string; name: string }[];
}

/**
 * What to ask the import assistant about, or nothing when the rules managed:
 * sheets with no readings, and names no source was found for. Only the first
 * rows of a sheet and those names are sent, never a whole file.
 */
export function helpRequestFor(files: UploadedFile[], result: AutoResult, withScope3: boolean): HelpRequest | undefined {
  const unread = new Set(result.sheets.filter((sheet) => !sheet.read).map((sheet) => sheet.id));
  const names = new Map<string, Set<string>>();
  result.lines.forEach((line) => {
    if (line.status !== 'needs-source' || line.duplicate || !line.sourceText.trim()) return;
    const set = names.get(line.sheetId) ?? new Set<string>();
    set.add(line.sourceText.trim().slice(0, 80));
    names.set(line.sheetId, set);
  });
  const ids = [...unread, ...[...names.keys()].filter((id) => !unread.has(id))
    .sort((a, b) => (names.get(b)?.size ?? 0) - (names.get(a)?.size ?? 0))].slice(0, HELP_SHEETS);
  if (ids.length === 0) return undefined;

  const sheets = ids.map((id) => {
    const [fileIndex, sheetIndex] = id.split(':').map(Number);
    const rows = files[fileIndex]?.sheets[sheetIndex]?.rows ?? [];
    return {
      id,
      rows: rows.slice(0, HELP_ROWS).map((row) => (row ?? []).slice(0, HELP_COLUMNS).map(cellText)),
      labels: [...(names.get(id) ?? [])].slice(0, HELP_NAMES),
    };
  }).filter((sheet) => sheet.rows.some((row) => row.some(Boolean)));
  if (sheets.length === 0) return undefined;

  return {
    sheets,
    candidates: allCandidates(withScope3)
      .filter((source) => source.default_unit !== 'auto')
      .map((source) => ({ key: source.activity_key, name: source.display_name.slice(0, 120) })),
  };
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
