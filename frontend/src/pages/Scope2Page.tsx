import { QuickUpload } from '../components/import/QuickUpload';
import React, { useState } from 'react';
import { useGHG } from '../context/GHGContext';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { ScopeBadge } from '../components/ui/ScopeBadge';
import { Accordion } from '../components/ui/Accordion';
import { ActivityRow } from '../components/ui/ActivityRow';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { EmptyState } from '../components/ui/EmptyState';
import { SpreadsheetImport } from '../components/import/SpreadsheetImport';
import { formatIndianNumber } from '../engine/unitConverter';
import { 
  ArrowLeft, 
  ArrowRight, 
  Plus, 
  Info, 
  Zap, 
  Flame, 
  SunMedium, 
  CheckCircle,
  HelpCircle,
  AlertTriangle
} from 'lucide-react';
import { EngineStatusBar } from '../components/ui/EngineStatusBar';
import { useBottomBar } from '../components/layout/useBottomBar';

interface Scope2PageProps {
  onNavigate: (page: string) => void;
}

export const Scope2Page: React.FC<Scope2PageProps> = ({ onNavigate }) => {
  const bottomBarRef = useBottomBar<HTMLDivElement>();
  const {
    scope2Entries,
    summary,
    updateRow,
    addRow,
    deleteRow,
    duplicateRow,
    saveToStorage,
    period,
    plainLanguage,
  } = useGHG();

  const [entryMode, setEntryMode] = useState<'guided' | 'csv' | 'quick'>('guided');

  // Filter entries into Scope 2 categories
  const electricityEntries = scope2Entries.filter(
    (e) => e.category === 'purchased_electricity' || e.category === 'market_instruments'
  );
  const steamHeatEntries = scope2Entries.filter(
    (e) => e.category === 'purchased_steam_heat_cooling'
  );
  const memoEnergyEntries = scope2Entries.filter(
    (e) => e.category === 'memo_energy_balance'
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-28">
      <EngineStatusBar />
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={() => onNavigate('scope-hub')}
          className="inline-flex items-center gap-1.5 min-h-[36px] -ml-2 px-2 rounded-md text-[13px] font-medium text-brand-primary hover:text-brand-heading hover:bg-surface transition-colors"
        >
          <ArrowLeft size={14} />
          Back to Scope Hub
        </button>

        <div className="flex items-center gap-2">
          <ScopeBadge scope="scope-2" size="md" />
          <Badge variant="verified">Dual Reporting Ready</Badge>
        </div>
      </div>

      {/* Header Banner */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-brand-heading tracking-tight">
          {plainLanguage ? 'Electricity and energy you buy' : 'Scope 2 — energy you buy'}
        </h1>
        <p className="text-sm text-brand-muted mt-1 max-w-3xl">
          {plainLanguage
            ? 'Electricity, steam, heating and cooling bought from someone else. Each one is counted two ways — at your grid\u2019s average, and at what your contracts actually buy — and the two are reported side by side.'
            : 'Purchased electricity, steam, heating and cooling. Under the GHG Protocol Scope 2 Guidance both the location-based (grid average) and market-based (contractual instrument) figures are calculated, and reported side by side.'}
        </p>
      </div>

      <QuickUpload className="mb-6" />

      {/* Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 bg-surface-raised p-3 rounded-xl border border-border">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-brand-body">
            How would you like to enter it?
          </span>
          <SegmentedControl
            options={[
              { value: 'guided', label: 'Enter row by row' },
              { value: 'csv', label: 'Import Excel / CSV' },
              { value: 'quick', label: 'Estimate from a bill' },
            ]}
            value={entryMode}
            onChange={(val) => setEntryMode(val as any)}
            size="sm"
          />
        </div>

        <div className="text-xs text-brand-muted flex items-center gap-2 font-mono">
          <span>Location: <strong className="text-brand-heading">{formatIndianNumber(summary.scope2Location)} tCO₂e</strong></span>
          <span>·</span>
          <span>Market: <strong className="text-emerald-700">{formatIndianNumber(summary.scope2Market)} tCO₂e</strong></span>
        </div>
      </div>

      {/* DUAL REPORTING CALLOUT NOTICE */}
      <div className="mb-6 p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-start gap-3.5 shadow-nm-flat">
        <Info size={20} className="text-brand-primary flex-shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-blue-950">
          <strong className="font-semibold block mb-0.5 text-blue-900">
            Why electricity is counted twice
          </strong>
          <span>
            Location-based and Market-based totals reflect two distinct accounting views of the same purchased energy. <strong>They are never added together in the headline gross total.</strong> The location-based figure uses the CEA India grid factor, named on every row; the market-based figure uses the contractual rate where a row carries one, and says so where it does not.
          </span>
        </div>
      </div>

      {/* SPREADSHEET IMPORT VIEW */}
      {entryMode === 'csv' && (
        <SpreadsheetImport
          scope="scope-2"
          what="electricity bills, meter readings or steam invoices"
          className="mb-8"
        />
      )}

      {/* QUICK ESTIMATE VIEW */}
      {entryMode === 'quick' && (
        <Card className="p-6 mb-8 bg-surface-raised border border-border">
          <h3 className="text-sm font-bold text-brand-heading mb-3 flex items-center gap-2">
            <Zap size={16} className="text-amber-500" />
            Estimate from a bill
          </h3>
          <p className="text-xs text-brand-muted mb-4">
            If sub-metered invoices are pending, calculate an interim screening estimate using average industrial tariff rates:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg bg-surface border border-border">
              <span className="text-xs font-semibold text-brand-body block mb-1">State DISCOM Tariff</span>
              <span className="text-lg font-mono font-bold text-brand-heading">₹7.80 / kWh</span>
              <span className="text-[11px] text-brand-muted block mt-1">HT Industrial Tariff (JSERC)</span>
            </div>
            {/*
              No figure printed here. The grid factor is whatever the ingested
              CEA table holds for the year being reported, and a number typed
              into this tile would be a second answer that drifts away from the
              one every row is actually calculated with — which is exactly the
              fault this page spent so long fixing. Each row names its own.
            */}
            <div className="p-4 rounded-lg bg-surface border border-border">
              <span className="text-xs font-semibold text-brand-body block mb-1">Grid emission factor</span>
              <span className="text-sm font-semibold text-brand-heading">CEA CO₂ Baseline Database</span>
              <span className="text-[11px] text-brand-muted block mt-1">
                The value used is shown on each row, with its year.
              </span>
            </div>
            <div className="p-4 rounded-lg bg-surface border border-border flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-brand-body block mb-1">Estimate Action</span>
                <span className="text-xs text-brand-muted">Populate standard monthly bill to grid row</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  addRow('scope-2', 'purchased_electricity');
                  setEntryMode('guided');
                }}
              >
                Insert 100 MWh Row
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* GUIDED REGISTRY VIEW (MAIN ACCORDIONS) */}
      <div className="space-y-6">
        {/* Accordion 1: Purchased Electricity */}
        <Accordion
          title="Electricity you buy"
          subtitle="Grid power, open-access, solar PPAs, green tariffs, and on-site EV fleet charging"
          badge={<ScopeBadge scope="scope-2" size="sm" />}
          defaultOpen={true}
        >
          <div className="p-4 space-y-4">
            {/* Column Headers */}
            <div className="hidden lg:grid grid-cols-12 gap-3 px-4 py-2 text-[11px] font-bold text-brand-muted uppercase tracking-wider border-b border-border">
              <div className="col-span-3">Facility / Meter Point</div>
              <div className="col-span-3">Energy Source / Contract</div>
              <div className="col-span-2">Quantity</div>
              <div className="col-span-1">Unit</div>
              <div className="col-span-2 text-right">Calculated (tCO₂e)</div>
              <div className="col-span-1 text-center">Actions</div>
            </div>

            {electricityEntries.length === 0 ? (
              <EmptyState
                title="No electricity entries added yet"
                description="Add grid connection meters, open access solar contracts, or green tariffs."
                actionLabel="Add Electricity Meter"
                onAdd={() => addRow('scope-2', 'purchased_electricity')}
              />
            ) : (
              electricityEntries.map((row) => (
                <ActivityRow
                period={period}
                  onNavigate={onNavigate}
                  key={row.id}
                  entry={row}
                  onUpdate={(updates) => updateRow('scope-2', row.id, updates)}
                  onDelete={() => deleteRow('scope-2', row.id)}
                  onDuplicate={() => duplicateRow('scope-2', row.id)}
                />
              ))
            )}

            <div className="pt-2 flex justify-start">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => addRow('scope-2', 'purchased_electricity')}
                leftIcon={<Plus size={14} />}
              >
                Add Electricity Entry
              </Button>
            </div>
          </div>
        </Accordion>

        {/* Accordion 2: Purchased Steam, Heating & Cooling */}
        <Accordion
          title="Steam, heating and cooling you buy"
          subtitle="Direct imported steam from neighbouring industrial complexes, waste-heat boilers, or district cooling"
          badge={<Badge variant="primary">Thermal Energy</Badge>}
          defaultOpen={false}
        >
          <div className="p-4 space-y-4">
            {steamHeatEntries.length === 0 ? (
              <EmptyState
                title="No steam or chilled water entries"
                description="If your plant imports steam from an adjacent blast furnace or co-gen unit, add it here."
                actionLabel="Add Steam Entry"
                onAdd={() => addRow('scope-2', 'purchased_steam_heat_cooling')}
              />
            ) : (
              steamHeatEntries.map((row) => (
                <ActivityRow
                period={period}
                  onNavigate={onNavigate}
                  key={row.id}
                  entry={row}
                  onUpdate={(updates) => updateRow('scope-2', row.id, updates)}
                  onDelete={() => deleteRow('scope-2', row.id)}
                  onDuplicate={() => duplicateRow('scope-2', row.id)}
                />
              ))
            )}

            <div className="pt-2 flex justify-start">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => addRow('scope-2', 'purchased_steam_heat_cooling')}
                leftIcon={<Plus size={14} />}
              >
                Add Purchased Steam/Heat Entry
              </Button>
            </div>
          </div>
        </Accordion>

        {/* Accordion 3: Reported separatelys */}
        <Accordion
          title="Solar you generate, and power you export"
          subtitle="On-site rooftop solar and wheeling export. Recorded for complete facility energy balance; excluded from Scope 2 gross total."
          badge={<Badge variant="default">Reported separately</Badge>}
          defaultOpen={false}
        >
          <div className="p-4 space-y-4">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
              <SunMedium size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <strong>GHG Protocol Scope 2 Guidance Section 5.4:</strong> Energy produced and consumed on-site by the same reporting entity generates <em>zero</em> Scope 2 emissions. Power exported back to the grid must never be subtracted from gross emissions.
              </div>
            </div>

            {memoEnergyEntries.length === 0 ? (
              <EmptyState
                title="No solar or exported power recorded"
                description="If the site generates its own electricity or sells any back to the grid, record it here. It is reported separately and never added into your totals."
                actionLabel="Add on-site generation"
                onAdd={() => addRow('scope-2', 'memo_energy_balance')}
              />
            ) : (
              memoEnergyEntries.map((row) => (
                <ActivityRow
                period={period}
                  onNavigate={onNavigate}
                  key={row.id}
                  entry={row}
                  onUpdate={(updates) => updateRow('scope-2', row.id, updates)}
                  onDelete={() => deleteRow('scope-2', row.id)}
                  onDuplicate={() => duplicateRow('scope-2', row.id)}
                />
              ))
            )}
          </div>
        </Accordion>
      </div>

      {/* Sticky Bottom Bar */}
      <div ref={bottomBarRef} className="fixed bottom-0 left-0 right-0 z-bottombar bg-surface-raised border-t border-border">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-6 text-xs">
            <div>
              <span className="text-brand-muted block">Location-Based:</span>
              <span className="text-sm font-mono font-bold text-brand-heading">
                {formatIndianNumber(summary.scope2Location)} tCO₂e
              </span>
            </div>
            <div className="h-7 w-px bg-border hidden sm:block" />
            <div>
              <span className="text-brand-muted block">Market-Based:</span>
              <span className="text-sm font-mono font-bold text-emerald-700">
                {formatIndianNumber(summary.scope2Market)} tCO₂e
              </span>
            </div>
            <div className="h-7 w-px bg-border hidden sm:block" />
            <div>
              <span className="text-brand-muted block">Active Entries:</span>
              <span className="text-sm font-mono font-semibold text-brand-heading">
                {scope2Entries.length} items
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <Button
              variant="secondary"
              size="md"
              onClick={saveToStorage}
              className="flex-1 sm:flex-initial"
            >
              Save Draft
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => onNavigate('dashboard')}
              rightIcon={<ArrowRight size={16} />}
              className="flex-1 sm:flex-initial"
            >
              Save & View Dashboard
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
