/**
 * "Upload your data": drop one or more Excel or CSV files and the readings are
 * added to the right scope and section, with no columns or sections to choose.
 *
 * The files are read in this browser by fixed rules. Only when a sheet cannot be
 * read, or a fuel name matches nothing, are that sheet's first rows and those
 * names sent to the import assistant on the IINVTY server, which answers with
 * column positions and catalogue sources only (never a number), using the
 * server's own key: nobody uploading needs one. Lines that are clear enough are
 * added straight away and can be undone in one click. A line that cannot be
 * placed asks one question. Emissions are calculated by the engine afterwards,
 * exactly as for rows typed by hand.
 */
import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, FileSpreadsheet, Sparkles, Undo2, Upload, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useGHG } from '../../context/GHGContext';
import { usePlan } from '../../context/PlanContext';
import { CATALOGUE_SOURCES } from '../../data/catalogueData';
import { unitsFor } from '../../data/factorCatalogue';
import type { Scope } from '../../import/buildLines';
import { dayKey } from '../../import/dates';
import {
  allCandidates, analyseUploads, AutoLine, AutoResult, entriesByScope, helpRequestFor, reassess, UploadedFile,
} from '../../import/autoImport';
import { layoutSignature } from '../../import/detect';
import { rememberLayout } from '../../import/layoutMemory';
import { askImportAssist, assistAvailable, UNAVAILABLE_TEXT } from '../../services/importAssist';
import { ACCEPTED_FILES, readWorkbook, WorkbookError } from '../../import/readWorkbook';
import { fetchToday } from '../../import/serverTime';

const SCOPE_NAME: Record<Scope, string> = { 'scope-1': 'Scope 1', 'scope-2': 'Scope 2', 'scope-3': 'Scope 3' };

const selectClass =
  'w-full min-w-0 rounded-md border border-border bg-surface px-2 py-1.5 text-xs text-brand-heading focus-visible:outline-2 focus-visible:outline-blue-600';

interface Outcome {
  result: AutoResult;
  added: string[];                 // row ids, for undo
  addedLines: AutoLine[];
  failedFiles: string[];
  todayFromServer: boolean;
  /** What the import assistant did: lines it read or named, or why it could not help. */
  assist?: { lines: number } | { note: string };
}

/** Marks a line the import assistant read or named. */
const AiBadge: React.FC<{ line: AutoLine }> = ({ line }) => (line.ai ? (
  <span
    className="inline-flex items-center gap-0.5 mr-1 px-1.5 py-px rounded border border-blue-200 bg-blue-50 text-[10px] font-semibold text-blue-800 align-middle"
    title={line.ai === 'source' ? 'The AI recognised what this is. Check it.' : 'The AI found the columns on this sheet. Check it.'}
  >
    <Sparkles size={10} aria-hidden /> AI
  </span>
) : null);

const nameOf = (key?: string) => CATALOGUE_SOURCES.find((source) => source.activity_key === key)?.display_name ?? '';

const when = (line: AutoLine) => (line.firstDate && line.lastDate && dayKey(line.firstDate) !== dayKey(line.lastDate)
  ? `${dayKey(line.firstDate)} – ${dayKey(line.lastDate)}`
  : line.firstDate ? dayKey(line.firstDate) : 'no date');

export const QuickUpload: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { addBatchEntries, removeEntries, period, scope1Entries, scope2Entries, scope3Entries, addToast } = useGHG();
  const { can } = usePlan();
  const withScope3 = can('scope3');
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<false | 'reading' | 'ai'>(false);
  const [dragging, setDragging] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();

  const candidates = useMemo(() => allCandidates(withScope3), [withScope3]);
  const groups = useMemo(() => {
    const map = new Map<string, typeof candidates>();
    candidates.forEach((source) => {
      const key = `Scope ${source.scope} · ${source.category_name}`;
      map.set(key, [...(map.get(key) ?? []), source]);
    });
    return [...map.entries()];
  }, [candidates]);

  /** Adds lines to the inventory and returns the new row ids. */
  const add = (lines: AutoLine[]): string[] => {
    const ids: string[] = [];
    entriesByScope(lines).forEach((entries, scope) => {
      if (entries.length > 0) ids.push(...addBatchEntries(scope, entries, { quiet: true }));
    });
    return ids;
  };

  const upload = async (list: FileList | File[]) => {
    const files = [...list];
    if (files.length === 0) return;
    setBusy('reading');
    try {
      const [today, ...read] = await Promise.all([
        fetchToday(),
        ...files.map(async (file) => {
          try {
            return { name: file.name, sheets: (await readWorkbook(file)).filter((sheet) => sheet.rows.length > 0) };
          } catch (err) {
            return { name: file.name, error: err instanceof WorkbookError ? err.message : 'could not be read' };
          }
        }),
      ]);
      const opened = read.filter((file): file is UploadedFile => 'sheets' in file);
      const failedFiles = read.filter((file) => 'error' in file).map((file) => `${file.name}: ${(file as { error: string }).error}`);
      const options = {
        today: today.date,
        period,
        withScope3,
        existing: [...scope1Entries, ...scope2Entries, ...scope3Entries],
      };
      let result = analyseUploads(opened, options);

      // Only what the rules could not read goes to the import assistant.
      let assist: Outcome['assist'];
      const request = helpRequestFor(opened, result, withScope3);
      if (request) {
        if (assistAvailable()) {
          setBusy('ai');
          const answer = await askImportAssist(request);
          if ('help' in answer) {
            result = analyseUploads(opened, { ...options, help: answer.help });
            // Remember the columns it found, so the same sheet next time needs no AI.
            result.sheets.forEach((sheet) => {
              if (sheet.aiLayout) rememberLayout(layoutSignature(sheet.aiLayout.headers), sheet.aiLayout.mapping);
            });
            assist = { lines: result.lines.filter((line) => line.ai && line.include && line.scope).length };
          } else {
            assist = { note: UNAVAILABLE_TEXT[answer.unavailable] };
          }
        } else {
          assist = { note: UNAVAILABLE_TEXT['no-account'] };
        }
      }
      const ready = result.lines.filter((line) => line.include && line.scope);
      const added = add(ready);
      setOutcome({ result, added, addedLines: ready, failedFiles, todayFromServer: today.fromServer, assist });
      addToast(added.length > 0 ? 'success' : 'warning',
        added.length > 0 ? `Added ${added.length} row${added.length === 1 ? '' : 's'} from your upload` : 'Nothing could be added from that upload');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const undo = () => {
    if (!outcome) return;
    removeEntries(outcome.added);
    addToast('warning', `Removed the ${outcome.added.length} rows from that upload`);
    setOutcome(undefined);
  };

  const editWaiting = (id: string, change: Partial<AutoLine>) => {
    setOutcome((current) => current && ({
      ...current,
      result: {
        ...current.result,
        lines: current.result.lines.map((line) => (line.id === id ? { ...reassess(line, change), picked: true } : line)),
      },
    }));
  };

  const addOne = (line: AutoLine) => {
    const ids = add([{ ...line, include: true }]);
    setOutcome((current) => current && ({
      ...current,
      added: [...current.added, ...ids],
      addedLines: [...current.addedLines, line],
      result: { ...current.result, lines: current.result.lines.filter((item) => item.id !== line.id) },
    }));
  };

  const addOutside = () => {
    if (!outcome) return;
    const outside = outcome.result.lines.filter((line) => line.status === 'outside-period' && !line.duplicate && line.scope);
    const ids = add(outside.map((line) => ({ ...line, include: true })));
    const gone = new Set(outside.map((line) => line.id));
    setOutcome({
      ...outcome,
      added: [...outcome.added, ...ids],
      addedLines: [...outcome.addedLines, ...outside],
      result: { ...outcome.result, lines: outcome.result.lines.filter((line) => !gone.has(line.id)) },
    });
  };

  const view = useMemo(() => {
    if (!outcome) return undefined;
    const { lines, sheets } = outcome.result;
    const added = outcome.addedLines;
    const byScope = new Map<Scope, Map<string, number>>();
    added.forEach((line) => {
      if (!line.scope) return;
      const names = byScope.get(line.scope) ?? new Map<string, number>();
      const name = nameOf(line.sourceKey);
      names.set(name, (names.get(name) ?? 0) + 1);
      byScope.set(line.scope, names);
    });
    const remaining = lines.filter((line) => !added.some((done) => done.id === line.id));
    return {
      byScope,
      guessed: added.filter((line) => line.status === 'check'),
      waiting: remaining.filter((line) => !line.duplicate && (line.picked || line.status === 'needs-source' || line.status === 'bad-unit'
        || ((line.status === 'ready' || line.status === 'check') && !line.scope))),
      outside: remaining.filter((line) => !line.duplicate && line.status === 'outside-period'),
      future: remaining.filter((line) => line.status === 'future'),
      invalid: remaining.filter((line) => line.status === 'invalid'),
      duplicates: remaining.filter((line) => line.duplicate),
      emptySheets: sheets.filter((sheet) => !sheet.read),
    };
  }, [outcome]);

  return (
    <Card
      className={`p-5 sm:p-6 border-2 ${dragging ? 'border-brand-primary bg-blue-50/60' : 'border-dashed border-border'} ${className}`}
      onDragOver={(event: React.DragEvent) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event: React.DragEvent) => { event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files); }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-11 h-11 rounded-full bg-blue-50 text-brand-primary flex items-center justify-center flex-shrink-0">
          <FileSpreadsheet size={22} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-brand-heading">Upload your data</h3>
          <p className="text-xs text-brand-muted mt-0.5">
            Drop your Excel or CSV files here — diesel logs, electricity bills, meter readings, gas, refrigerant
            {withScope3 ? ', travel, purchases' : ''}. Dates, quantities and units are found for you and each reading
            goes to the right scope. Files are read on this computer.
          </p>
          <p className="text-[11px] text-brand-muted mt-1 flex items-start gap-1">
            <Sparkles size={12} className="mt-px flex-shrink-0 text-blue-700" aria-hidden />
            <span>
              If part of a sheet is unclear, its first 25 rows and the names not recognised are sent through the
              IINVTY server to an AI service (Google Gemini or Anthropic Claude) to recognise the columns and fuels. The
              AI never calculates anything, and no key or setup is needed.
            </span>
          </p>
        </div>
        <label className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-primary text-white text-sm font-semibold rounded-md cursor-pointer hover:bg-blue-700 transition-colors flex-shrink-0 ${busy ? 'opacity-70 pointer-events-none' : ''}`}>
          <Upload size={16} />
          <span>{busy === 'ai' ? 'AI is reading…' : busy ? 'Reading…' : 'Upload files'}</span>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILES}
            className="sr-only"
            disabled={Boolean(busy)}
            onChange={(event) => { if (event.target.files) void upload(event.target.files); }}
          />
        </label>
      </div>

      {outcome && view && (
        <div className="mt-5 pt-5 border-t border-border space-y-4 text-xs" aria-live="polite">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-brand-heading">
                <CheckCircle2 size={16} className={outcome.added.length ? 'text-emerald-600' : 'text-brand-muted'} />
                {outcome.added.length
                  ? `Added ${outcome.added.length} row${outcome.added.length === 1 ? '' : 's'}. The engine is calculating them now.`
                  : 'Nothing was added yet.'}
              </p>
              <ul className="mt-2 space-y-1 text-brand-body">
                {[...view.byScope.entries()].map(([scope, names]) => (
                  <li key={scope}>
                    <strong>{SCOPE_NAME[scope]}:</strong>{' '}
                    {[...names.entries()].map(([name, count]) => `${name} (${count})`).join(', ')}
                  </li>
                ))}
              </ul>
              {outcome.assist && 'lines' in outcome.assist && outcome.assist.lines > 0 && (
                <p className="mt-2 flex items-center gap-1 text-blue-800">
                  <Sparkles size={12} aria-hidden />
                  AI read {outcome.assist.lines} line{outcome.assist.lines === 1 ? '' : 's'} the standard rules could not. They are marked AI below; check them.
                </p>
              )}
              {outcome.assist && 'note' in outcome.assist && (
                <p className="mt-2 text-brand-muted">{outcome.assist.note}</p>
              )}
              {!outcome.todayFromServer && (
                <p className="mt-2 text-amber-800">The server could not be reached, so this computer&rsquo;s date was used to refuse future-dated lines.</p>
              )}
            </div>
            <div className="flex gap-2 flex-shrink-0">
              {outcome.added.length > 0 && (
                <Button variant="secondary" size="sm" onClick={undo} leftIcon={<Undo2 size={14} />}>Undo this upload</Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setOutcome(undefined)} leftIcon={<X size={14} />}>Close</Button>
            </div>
          </div>

          {view.guessed.length > 0 && (
            <details className="rounded-md border border-amber-200 bg-amber-50 p-3">
              <summary className="cursor-pointer font-semibold text-amber-900 flex items-center gap-1">
                <ChevronDown size={14} /> {view.guessed.length} added on a best guess — worth a look
              </summary>
              <ul className="mt-2 space-y-1 text-amber-950">
                {view.guessed.slice(0, 50).map((line) => (
                  <li key={line.id}>
                    <AiBadge line={line} />
                    {when(line)} · {line.facility} · “{line.sourceText || line.ctx.sheetName || line.ctx.fileName}” →{' '}
                    <strong>{nameOf(line.sourceKey)}</strong>, {line.quantity.toLocaleString('en-IN')} {line.unit}. {line.message}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-amber-900">To change one, edit that row on its Scope page, or undo and upload again.</p>
            </details>
          )}

          {view.waiting.length > 0 && (
            <section className="rounded-md border border-border p-3">
              <h4 className="font-semibold text-brand-heading mb-2">
                {view.waiting.length} line{view.waiting.length === 1 ? '' : 's'} could not be placed — choose what each one is
              </h4>
              <div className="space-y-2">
                {view.waiting.slice(0, 30).map((line) => {
                  const units = line.sourceKey ? unitsFor(line.sourceKey) : [];
                  return (
                    <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4 text-brand-body">
                        <AiBadge line={line} />
                        {when(line)} · {line.facility} · “{line.sourceText || '—'}” · {line.quantity.toLocaleString('en-IN')} {line.unitText}
                        <span className="block text-brand-muted">{line.ctx.fileName}{line.ctx.sheetName ? ` › ${line.ctx.sheetName}` : ''}, row {line.rows[0]}</span>
                      </div>
                      <select
                        className={`${selectClass} sm:col-span-4`}
                        aria-label={`What row ${line.rows[0]} is`}
                        value={line.sourceKey ?? ''}
                        onChange={(event) => editWaiting(line.id, { sourceKey: event.target.value || undefined })}
                      >
                        <option value="">Choose…</option>
                        {groups.map(([group, sources]) => (
                          <optgroup key={group} label={group}>
                            {sources.map((source) => <option key={source.activity_key} value={source.activity_key}>{source.display_name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      <select
                        className={`${selectClass} sm:col-span-2`}
                        aria-label={`Unit for row ${line.rows[0]}`}
                        value={line.unit && units.includes(line.unit) ? line.unit : ''}
                        disabled={units.length === 0}
                        onChange={(event) => editWaiting(line.id, { unitText: event.target.value })}
                      >
                        <option value="">{line.unitText || 'Unit'}</option>
                        {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                      </select>
                      <Button
                        size="sm"
                        className="sm:col-span-2"
                        disabled={!(line.include && line.scope)}
                        onClick={() => addOne(line)}
                      >
                        Add
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {(view.outside.length + view.future.length + view.invalid.length + view.duplicates.length
            + view.emptySheets.length + outcome.failedFiles.length) > 0 && (
            <details className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-semibold text-brand-heading">Not added</summary>
              <ul className="mt-2 space-y-1.5 text-brand-body list-disc pl-4">
                {view.outside.length > 0 && (
                  <li>
                    {view.outside.length} line{view.outside.length === 1 ? ' is' : 's are'} outside the reporting period.{' '}
                    <button type="button" className="font-semibold text-brand-primary underline" onClick={addOutside}>Add them anyway</button>
                  </li>
                )}
                {view.future.length > 0 && (
                  <li>{view.future.length} dated after today ({view.future.slice(0, 3).map((line) => `row ${line.rows[0]}: ${when(line)}`).join('; ')}). Check the year in the file.</li>
                )}
                {view.duplicates.length > 0 && (
                  <li>{view.duplicates.length} already in your inventory, so not added twice.</li>
                )}
                {view.invalid.length > 0 && (
                  <li>
                    {view.invalid.length} row{view.invalid.length === 1 ? '' : 's'} could not be read:{' '}
                    {view.invalid.slice(0, 3).map((line) => `${line.ctx.sheetName || line.ctx.fileName} row ${line.rows[0]} — ${line.message}`).join('; ')}
                    {view.invalid.length > 3 ? '…' : ''}
                  </li>
                )}
                {view.emptySheets.length > 0 && (
                  <li>
                    No readings found on: {view.emptySheets.map((sheet) => sheet.sheet ? `${sheet.file} › ${sheet.sheet}` : sheet.file).join(', ')}.
                    {' '}If one of these does hold data, use &ldquo;Import Excel / CSV&rdquo; in that section to set the columns yourself.
                  </li>
                )}
                {outcome.failedFiles.map((message) => <li key={message}>{message}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
    </Card>
  );
};
