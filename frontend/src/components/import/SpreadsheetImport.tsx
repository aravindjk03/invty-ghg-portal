/**
 * "Import from Excel": upload a consumption log in whatever layout it is kept
 * in, check what was read, and add it as rows.
 *
 * The file is read in this browser and nothing is sent anywhere. Columns are
 * worked out from their headers and values (no AI). Each line gets a source and
 * a unit; the engine then attaches the published factor and calculates it,
 * exactly as for a row typed by hand. Nothing is added until Import is pressed.
 */
import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Modal } from '../ui/Modal';
import { useGHG } from '../../context/GHGContext';
import { sourcesFor, unitsFor } from '../../data/factorCatalogue';
import type { CatalogueSource } from '../../data/catalogueData';
import { periodLabel } from '../../report/reportingPeriod';
import {
  assessLine, buildLines, columnName, extractRecords, ImportContext, ImportLine, LineStatus, Scope, toEntries,
} from '../../import/buildLines';
import { dayKey } from '../../import/dates';
import {
  ColumnMapping, detectLayout, Field, FIELD_LABELS, FIELDS, HowFound, layoutSignature, SheetLayout,
} from '../../import/detect';
import { recallLayout, rememberLayout } from '../../import/layoutMemory';
import { ACCEPTED_FILES, readWorkbook, SheetRows, WorkbookError } from '../../import/readWorkbook';
import { fetchToday, Today } from '../../import/serverTime';

interface Props {
  scope: Scope;
  /** One section only (e.g. stationary_combustion); omitted, lines go to the section their source belongs to. */
  category?: string;
  /** What the card calls the data, e.g. "diesel, fuel or refrigerant log". */
  what: string;
  className?: string;
}

const STATUS_TEXT: Record<LineStatus, string> = {
  ready: 'Ready',
  check: 'Check',
  'needs-source': 'Choose source',
  'bad-unit': 'Unit not accepted',
  'outside-period': 'Outside period',
  future: 'Future date',
  invalid: 'Skipped',
};

const STATUS_STYLE: Record<LineStatus, string> = {
  ready: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  check: 'bg-amber-50 text-amber-900 border-amber-200',
  'needs-source': 'bg-amber-50 text-amber-900 border-amber-200',
  'bad-unit': 'bg-red-50 text-red-800 border-red-200',
  'outside-period': 'bg-slate-50 text-slate-700 border-slate-200',
  future: 'bg-red-50 text-red-800 border-red-200',
  invalid: 'bg-red-50 text-red-800 border-red-200',
};

const HOW_TEXT: Record<HowFound, string> = {
  header: 'from its header',
  values: 'from its values',
  memory: 'remembered',
  you: 'set by you',
};

const MAX_SHOWN = 300;

interface Loaded {
  fileName: string;
  sheets: SheetRows[];
  today: Today;
}

const selectClass =
  'w-full min-w-0 rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-brand-heading focus-visible:outline-2 focus-visible:outline-blue-600';

export const SpreadsheetImport: React.FC<Props> = ({ scope, category, what, className = '' }) => {
  const { addBatchEntries, period } = useGHG();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [sheetIndex, setSheetIndex] = useState(0);
  const [layout, setLayout] = useState<SheetLayout>();
  const [combine, setCombine] = useState(true);
  const [lines, setLines] = useState<ImportLine[]>([]);

  const candidates = useMemo(() => sourcesFor(scope, category ?? ''), [scope, category]);

  const contextFor = (data: Loaded, index: number): ImportContext => ({
    candidates,
    today: data.today.date,
    period,
    fileName: data.fileName,
    sheetName: data.sheets[index]?.name ?? '',
    defaultFacility: 'Main Plant Facility',
  });

  const linesFor = (data: Loaded, index: number, sheetLayout: SheetLayout, together: boolean) => {
    const ctx = contextFor(data, index);
    return buildLines(extractRecords(data.sheets[index].rows, sheetLayout, ctx), ctx, together);
  };

  /** The layout of a sheet, with a remembered mapping for the same headers applied over the guess. */
  const layoutOf = (rows: unknown[][]): SheetLayout => {
    const guessed = detectLayout(rows);
    const remembered = recallLayout(layoutSignature(guessed.headers));
    if (!remembered) return guessed;
    const how: SheetLayout['how'] = {};
    (Object.keys(remembered) as Field[]).forEach((field) => { how[field] = 'memory'; });
    return { ...guessed, mapping: remembered, how };
  };

  const open = async (file: File) => {
    setBusy(true);
    setError(undefined);
    try {
      const [sheets, today] = await Promise.all([readWorkbook(file), fetchToday()]);
      const data: Loaded = { fileName: file.name, sheets, today };
      // Start on the sheet with the most usable lines.
      let bestIndex = 0, bestCount = -1, bestLayout: SheetLayout | undefined, bestLines: ImportLine[] = [];
      sheets.forEach((sheet, index) => {
        const sheetLayout = layoutOf(sheet.rows);
        const found = linesFor(data, index, sheetLayout, true);
        const usable = found.filter((line) => line.status !== 'invalid').length;
        if (usable > bestCount) {
          bestIndex = index; bestCount = usable; bestLayout = sheetLayout; bestLines = found;
        }
      });
      setLoaded(data);
      setSheetIndex(bestIndex);
      setLayout(bestLayout);
      setCombine(true);
      setLines(bestLines);
    } catch (err) {
      setError(err instanceof WorkbookError ? err.message : 'This file could not be read. Save it as .xlsx or .csv and try again.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const close = () => { setLoaded(undefined); setLayout(undefined); setLines([]); };

  const chooseSheet = (index: number) => {
    if (!loaded) return;
    const sheetLayout = layoutOf(loaded.sheets[index].rows);
    setSheetIndex(index);
    setLayout(sheetLayout);
    setLines(linesFor(loaded, index, sheetLayout, combine));
  };

  const setColumn = (field: Field, value: string) => {
    if (!loaded || !layout) return;
    const mapping: ColumnMapping = { ...layout.mapping };
    const col = value === '' ? undefined : Number(value);
    // A column holds one thing: taking it for this field frees it from any other.
    (Object.keys(mapping) as Field[]).forEach((other) => {
      if (col !== undefined && mapping[other] === col) delete mapping[other];
    });
    if (col === undefined) delete mapping[field]; else mapping[field] = col;
    const next: SheetLayout = { ...layout, mapping, how: { ...layout.how, [field]: 'you' } };
    setLayout(next);
    setLines(linesFor(loaded, sheetIndex, next, combine));
  };

  const setTogether = (together: boolean) => {
    if (!loaded || !layout) return;
    setCombine(together);
    setLines(linesFor(loaded, sheetIndex, layout, together));
  };

  const editLine = (id: string, change: Partial<ImportLine>) => {
    if (!loaded) return;
    const ctx = contextFor(loaded, sheetIndex);
    setLines((all) => all.map((line) => {
      if (line.id !== id) return line;
      const touched = 'sourceKey' in change || 'unitText' in change;
      const updated = { ...line, ...change, ...(('sourceKey' in change) ? { confidence: 'sure' as const } : {}) };
      if (!touched) return updated;
      const assessed = assessLine(updated, ctx);
      return { ...assessed, include: assessed.status === 'ready' || assessed.status === 'check' };
    }));
  };

  const confirm = () => {
    if (!loaded || !layout) return;
    const ctx = contextFor(loaded, sheetIndex);
    const entries = toEntries(lines, scope, category, ctx);
    if (entries.length === 0) return;
    addBatchEntries(scope, entries);
    rememberLayout(layoutSignature(layout.headers), layout.mapping);
    close();
  };

  const counts = useMemo(() => ({
    importing: lines.filter((line) => line.include).length,
    check: lines.filter((line) => line.include && line.status === 'check').length,
    needSource: lines.filter((line) => line.status === 'needs-source' || line.status === 'bad-unit').length,
    skipped: lines.filter((line) => line.status === 'invalid' || line.status === 'future').length,
    outside: lines.filter((line) => line.status === 'outside-period' && !line.include).length,
  }), [lines]);

  const groupedCandidates = useMemo(() => {
    const groups = new Map<string, CatalogueSource[]>();
    candidates.forEach((source) => {
      const key = category ? source.group || 'Other' : source.category_name;
      groups.set(key, [...(groups.get(key) ?? []), source]);
    });
    return [...groups.entries()];
  }, [candidates, category]);

  const headers = layout?.headers ?? [];
  const wide = (layout?.monthColumns.length ?? 0) > 0;
  const shownFields = FIELDS.filter((field) => !(wide && ['date', 'quantity', 'opening', 'closing'].includes(field)));

  return (
    <>
      <Card className={`p-6 border-2 border-dashed border-border text-center ${className}`}>
        <div className="max-w-lg mx-auto">
          <div className="w-10 h-10 rounded-full bg-blue-50 text-brand-primary flex items-center justify-center mx-auto mb-2">
            <FileSpreadsheet size={20} />
          </div>
          <h4 className="text-sm font-bold text-brand-heading mb-1">Import your {what}</h4>
          <p className="text-xs text-brand-muted mb-4">
            Excel or CSV, in any layout. The columns are worked out for you and shown for checking
            before anything is added. The file stays on this computer.
          </p>
          <label className={`inline-flex items-center gap-2 px-4 py-2 bg-brand-primary text-white text-xs font-semibold rounded-md cursor-pointer hover:bg-blue-700 transition-colors ${busy ? 'opacity-70 pointer-events-none' : ''}`}>
            <Upload size={14} />
            <span>{busy ? 'Reading the file…' : 'Choose Excel or CSV file'}</span>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED_FILES}
              onChange={(event) => { const file = event.target.files?.[0]; if (file) void open(file); }}
              disabled={busy}
              className="sr-only"
            />
          </label>
          {error && (
            <p role="alert" className="mt-3 p-2.5 bg-red-50 text-xs text-red-700 rounded text-left">{error}</p>
          )}
        </div>
      </Card>

      <Modal
        isOpen={Boolean(loaded && layout)}
        onClose={close}
        size="wide"
        title={`Check the import from ${loaded?.fileName ?? ''}`}
        description="Nothing is added until you press Import. Emissions are then calculated by the engine, as for rows typed by hand."
        footer={(
          <>
            <Button variant="secondary" size="sm" onClick={close}>Cancel</Button>
            <Button size="sm" onClick={confirm} disabled={counts.importing === 0}>
              Import {counts.importing} row{counts.importing === 1 ? '' : 's'}
            </Button>
          </>
        )}
      >
        {loaded && layout && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:items-center text-xs">
              {loaded.sheets.length > 1 && (
                <label className="flex items-center gap-2">
                  <span className="font-semibold text-brand-heading">Sheet</span>
                  <select className={selectClass} value={sheetIndex} onChange={(event) => chooseSheet(Number(event.target.value))}>
                    {loaded.sheets.map((sheet, index) => (
                      <option key={sheet.name || index} value={index}>{sheet.name || `Sheet ${index + 1}`}</option>
                    ))}
                  </select>
                </label>
              )}
              <span className="text-brand-muted">
                Reporting period: <strong className="text-brand-heading">{periodLabel(period)}</strong>
              </span>
              <span className={loaded.today.fromServer ? 'text-brand-muted' : 'text-amber-800'}>
                Today: <strong>{dayKey(loaded.today.date)}</strong>{' '}
                {loaded.today.fromServer ? '(server clock)' : '(this computer\u2019s clock: the server could not be reached)'}
              </span>
            </div>

            <section aria-labelledby="import-columns">
              <h4 id="import-columns" className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-2">
                Columns found {wide && <span className="normal-case font-normal">· one column per month ({layout.monthColumns.length} months)</span>}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {shownFields.map((field) => (
                  <label key={field} className="block text-xs">
                    <span className="flex justify-between gap-2 mb-1">
                      <span className="font-semibold text-brand-heading">{FIELD_LABELS[field]}</span>
                      {layout.how[field] && layout.mapping[field] !== undefined && (
                        <span className="text-brand-muted">{HOW_TEXT[layout.how[field] as HowFound]}</span>
                      )}
                    </span>
                    <select
                      className={selectClass}
                      value={layout.mapping[field] ?? ''}
                      onChange={(event) => setColumn(field, event.target.value)}
                    >
                      <option value="">Not in this file</option>
                      {headers.map((_, col) => (
                        wide && layout.monthColumns.some((m) => m.col === col) ? null : (
                          <option key={col} value={col}>{columnName(headers, col)}</option>
                        )
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <label className="mt-3 inline-flex items-center gap-2 text-xs text-brand-body">
                <input type="checkbox" checked={combine} onChange={(event) => setTogether(event.target.checked)} />
                Add up each month into one row per site, source and unit
              </label>
            </section>

            <div className="flex flex-wrap gap-2 text-xs" aria-live="polite">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded border bg-emerald-50 border-emerald-200 text-emerald-800">
                <CheckCircle2 size={12} /> {counts.importing} to import
              </span>
              {counts.check > 0 && <span className="px-2 py-1 rounded border bg-amber-50 border-amber-200 text-amber-900">{counts.check} to check</span>}
              {counts.needSource > 0 && <span className="px-2 py-1 rounded border bg-amber-50 border-amber-200 text-amber-900">{counts.needSource} need a source or unit</span>}
              {counts.outside > 0 && <span className="px-2 py-1 rounded border bg-slate-50 border-slate-200 text-slate-700">{counts.outside} outside the period</span>}
              {counts.skipped > 0 && <span className="px-2 py-1 rounded border bg-red-50 border-red-200 text-red-800">{counts.skipped} skipped</span>}
            </div>

            {lines.length === 0 ? (
              <p className="flex items-start gap-2 p-3 rounded bg-amber-50 text-xs text-amber-900">
                <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
                No readings were found with these columns. Choose the quantity column (or the opening and closing readings) above.
              </p>
            ) : (
              <div className="overflow-x-auto border border-border rounded-lg">
                <table className="w-full min-w-[860px] text-xs">
                  <thead className="bg-surface-raised text-brand-muted">
                    <tr className="text-left">
                      <th className="p-2 w-8"><span className="sr-only">Import</span></th>
                      <th className="p-2">Date</th>
                      <th className="p-2">Site</th>
                      <th className="p-2">In the file</th>
                      <th className="p-2 w-64">Source</th>
                      <th className="p-2 text-right">Quantity</th>
                      <th className="p-2 w-24">Unit</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.slice(0, MAX_SHOWN).map((line) => {
                      const locked = line.status === 'invalid' || line.status === 'future'
                        || line.status === 'needs-source' || line.status === 'bad-unit';
                      const units = line.sourceKey ? unitsFor(line.sourceKey) : [];
                      const when = line.firstDate && line.lastDate && dayKey(line.firstDate) !== dayKey(line.lastDate)
                        ? `${dayKey(line.firstDate)} – ${dayKey(line.lastDate)}`
                        : line.firstDate ? dayKey(line.firstDate) : '—';
                      return (
                        <tr key={line.id} className="border-t border-border align-top">
                          <td className="p-2">
                            <input
                              type="checkbox"
                              aria-label={`Import line from row ${line.rows[0]}`}
                              checked={line.include}
                              disabled={locked}
                              onChange={(event) => editLine(line.id, { include: event.target.checked })}
                            />
                          </td>
                          <td className="p-2 whitespace-nowrap font-mono">
                            {when}
                            {line.rows.length > 1 && <div className="text-brand-muted font-sans">{line.rows.length} rows</div>}
                          </td>
                          <td className="p-2">{line.facility}</td>
                          <td className="p-2 text-brand-muted">{line.sourceText || '—'}</td>
                          <td className="p-2">
                            {line.status === 'invalid' || line.status === 'future' ? '—' : (
                              <select
                                className={selectClass}
                                aria-label={`Source for row ${line.rows[0]}`}
                                value={line.sourceKey ?? ''}
                                onChange={(event) => editLine(line.id, { sourceKey: event.target.value || undefined })}
                              >
                                <option value="">Choose…</option>
                                {groupedCandidates.map(([group, sources]) => (
                                  <optgroup key={group} label={group}>
                                    {sources.map((source) => (
                                      <option key={source.activity_key} value={source.activity_key}>{source.display_name}</option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="p-2 text-right font-mono tabular-nums">{line.quantity.toLocaleString('en-IN')}</td>
                          <td className="p-2">
                            {units.length > 0 && line.status !== 'invalid' && line.status !== 'future' ? (
                              <select
                                className={selectClass}
                                aria-label={`Unit for row ${line.rows[0]}`}
                                value={line.unit && units.includes(line.unit) ? line.unit : ''}
                                onChange={(event) => editLine(line.id, { unitText: event.target.value })}
                              >
                                {!(line.unit && units.includes(line.unit)) && <option value="">{line.unitText || '—'}</option>}
                                {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                              </select>
                            ) : (line.unitText || '—')}
                          </td>
                          <td className="p-2">
                            <span className={`inline-block px-1.5 py-0.5 rounded border ${STATUS_STYLE[line.status]}`}>
                              {STATUS_TEXT[line.status]}
                            </span>
                            {line.message && <div className="mt-1 text-brand-muted">{line.message}</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {lines.length > MAX_SHOWN && (
                  <p className="p-2 text-xs text-brand-muted border-t border-border">
                    Showing the first {MAX_SHOWN} of {lines.length} lines. All {counts.importing} ticked lines are imported.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
};
