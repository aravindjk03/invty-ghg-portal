/**
 * Says where the figures on this page came from.
 *
 * The portal shows engine figures or none at all. When the engine cannot be
 * reached, or a row has no published factor, the page says so rather than
 * falling back to a second calculation that would disagree with the report.
 */
import React, { useEffect, useState } from 'react';
import { EngineStage, engineStage, onEngineStage } from '../../engine/engineFetch';
import { AlertTriangle, CheckCircle2, Loader2, Plug } from 'lucide-react';
import { useGHG } from '../../context/GHGContext';
import { PeriodPicker } from './PeriodPicker';

const STAGE_TEXT: Partial<Record<EngineStage, string>> = {
  downloading: 'Downloading the engine (kept on this device after the first visit)…',
  starting_python: 'Starting the engine…',
  loading_factors: 'Loading the published factor tables…',
};

function useEngineStage(): EngineStage {
  const [current, setCurrent] = useState<EngineStage>(engineStage());
  useEffect(() => onEngineStage(setCurrent), []);
  return current;
}

export const EngineStatusBar: React.FC = () => {
  const { engineStatus, gwpSet, setGwpSet, period, setPeriod } = useGHG();
  const stage = useEngineStage();
  const { state, message, runId, engineVersion, unmappedCount, excludedCount } = engineStatus;

  const tone = {
    calculated: 'border-border bg-surface-raised text-brand-body',
    starting: 'border-border bg-surface-raised text-brand-muted',
    calculating: 'border-border bg-surface-raised text-brand-muted',
    unavailable: 'border-[#F3C4C0] bg-[#FDECEA] text-[#B42318]',
    nothing_mapped: 'border-[#F0D9A0] bg-[#FFF8E6] text-[#8A5A00]',
  }[state];

  const icon = {
    calculated: <CheckCircle2 size={14} className="text-status-success" />,
    starting: <Loader2 size={14} className="animate-spin" />,
    calculating: <Loader2 size={14} className="animate-spin" />,
    unavailable: <AlertTriangle size={14} />,
    nothing_mapped: <AlertTriangle size={14} />,
  }[state];

  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-2.5 mb-5 text-xs ${tone}`}>
      <span className="flex items-center gap-2 font-semibold">
        {icon}
        {state === 'calculated' && `Calculated by the IINVTY engine v${engineVersion}`}
        {state === 'starting' && 'Starting the calculation engine…'}
        {state === 'calculating' && 'Calculating…'}
        {state === 'unavailable' && 'The calculation engine is not reachable'}
        {state === 'nothing_mapped' && 'Nothing calculated yet'}
      </span>

      {(state === 'starting' || (state === 'calculating' && STAGE_TEXT[stage])) && (
        <span className="text-[11.5px]">
          {STAGE_TEXT[stage] ?? 'It runs here in your browser. Your figures appear as soon as it is ready.'}
        </span>
      )}

      {message && <span className="text-[11.5px]">{message}</span>}

      {state === 'calculated' && (
        <span className="text-[11px] text-brand-muted">
          Calculation ref <span className="font-mono">{runId?.slice(0, 10)}</span>
        </span>
      )}

      {unmappedCount > 0 && (
        <span className="text-[11.5px]">
          {unmappedCount} row{unmappedCount === 1 ? '' : 's'} without a published factor —
          excluded from every total.
        </span>
      )}
      {excludedCount > 0 && (
        <span className="text-[11.5px]">
          {excludedCount} row{excludedCount === 1 ? '' : 's'} could not be calculated.
        </span>
      )}

      {/* One period for the whole inventory, on every page that records one. */}
      <span className="ml-auto">
        <PeriodPicker period={period} onChange={setPeriod} />
      </span>

      <span className="flex items-center gap-1.5">
        <Plug size={12} className="text-brand-muted" />
        <span className="text-brand-muted">GWP basis</span>
        {(['AR5', 'AR6'] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setGwpSet(option)}
            className={`rounded-md h-8 min-w-[40px] px-2.5 text-[12px] font-semibold border ${
              gwpSet === option
                ? 'border-brand-link bg-brand-link/10 text-brand-link'
                : 'border-border bg-surface text-brand-muted'
            }`}
          >
            {option}
          </button>
        ))}
      </span>
    </div>
  );
};
