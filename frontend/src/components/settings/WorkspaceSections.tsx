/**
 * Settings, Organisation and Reporting: the fields that describe the inventory.
 * These save as you type into the workspace (as they always have); each row
 * shows a brief "Saved" so that is visible.
 */
import React, { useState } from 'react';
import { useGHG } from '../../context/GHGContext';
import { ConsolidationBoundary, IntegratedSteelMethod } from '../../engine/scopeRouter';
import { PERIOD_LENGTHS } from '../ui/PeriodPicker';
import { periodLabel, periodSpan } from '../../report/reportingPeriod';
import { OrgDetailsForm } from './OrgDetailsForm';
import { SavedHint, SectionHeader, SettingsPanel, SettingsRow, fieldClass, useSavedFlash } from './SettingsKit';

export const OrganisationSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const { companyName, setCompanyName, annualTurnoverCr, setAnnualTurnoverCr } = useGHG();
  const [nameSaved, flashName] = useSavedFlash();
  const [turnoverSaved, flashTurnover] = useSavedFlash();
  // Typed text is kept as typed ("4", "48", "480."), and the workspace gets the
  // number once it is a valid one — as before, empty means "not set".
  const [turnover, setTurnover] = useState(annualTurnoverCr ? String(annualTurnoverCr) : '');

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Organisation"
        description="Who is reporting. The name appears on every report and export; the details below fill the report cover and BRSR fields."
      />

      <SettingsPanel title="Profile" description="Saved as you type.">
        <SettingsRow
          label="Organisation name"
          htmlFor="org-name"
          description="As it should read on the report cover."
          hint={<SavedHint shown={nameSaved} />}
        >
          <input
            id="org-name"
            className={fieldClass}
            value={companyName}
            onChange={(e) => { setCompanyName(e.target.value); flashName(); }}
            placeholder="e.g. Acme Steel Pvt Ltd"
            autoComplete="organization"
          />
        </SettingsRow>
        <SettingsRow
          label="Annual turnover"
          htmlFor="org-turnover"
          description="In ₹ crore. The denominator for the emissions-intensity ratio BRSR Core asks for. Leave it empty and no intensity is stated."
          hint={<SavedHint shown={turnoverSaved} />}
        >
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-brand-muted pointer-events-none">₹</span>
            <input
              id="org-turnover"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              className={`${fieldClass} pl-7 pr-16 tabular-nums`}
              value={turnover}
              onChange={(e) => {
                setTurnover(e.target.value);
                const next = Number(e.target.value);
                setAnnualTurnoverCr(e.target.value !== '' && Number.isFinite(next) && next > 0 ? next : undefined);
                flashTurnover();
              }}
              placeholder="e.g. 480"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-brand-muted pointer-events-none">crore</span>
          </div>
        </SettingsRow>
      </SettingsPanel>

      <OrgDetailsForm />
    </div>
  );
};

const BOUNDARIES: Array<{ value: ConsolidationBoundary; label: string; detail: string }> = [
  { value: 'Operational control', label: 'Operational control', detail: 'Recommended for industrial plants. Facilities you run count in full.' },
  { value: 'Financial control', label: 'Financial control', detail: 'Facilities whose financial and operating policies you direct count in full.' },
  { value: 'Equity share', label: 'Equity share', detail: 'Each facility counts in proportion to your share of it.' },
];

const STEEL: Array<{ value: IntegratedSteelMethod; label: string; detail: string }> = [
  { value: 'fuel_based', label: 'Each fuel separately', detail: 'DG sets, gas, furnaces: every fuel is its own row.' },
  { value: 'carbon_balance', label: 'Carbon balance', detail: 'Carbon in, minus carbon out. Recovered process gases are then not entered separately, so nothing is counted twice.' },
];

/** A set of cards for a small single choice; reads as a radio group. */
function ChoiceCards<T extends string>({ name, value, options, onChange }: {
  name: string; value: T; options: Array<{ value: T; label: string; detail: string }>; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-2">
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <label
            key={o.value}
            className={`flex items-start gap-3 rounded-md border px-3.5 py-3 cursor-pointer transition-colors ${
              checked ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600' : 'border-border hover:border-border-strong hover:bg-surface'}`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={checked}
              onChange={() => onChange(o.value)}
              className="mt-0.5 h-4 w-4 accent-blue-600"
            />
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-brand-heading">{o.label}</span>
              <span className="block text-[13px] text-brand-muted leading-relaxed mt-0.5">{o.detail}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

export const ReportingSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const { period, setPeriod, boundaryApproach, setBoundaryApproach, steelMethod, setSteelMethod, companyName } = useGHG();
  const [periodSaved, flashPeriod] = useSavedFlash();
  const [boundarySaved, flashBoundary] = useSavedFlash();
  const [steelSaved, flashSteel] = useSavedFlash();

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Reporting"
        description="The period and the rules every scope is calculated under. Changes apply at once and are saved as you go."
      />

      <SettingsPanel title="Reporting period">
        <SettingsRow
          label="Period"
          htmlFor="period-start"
          description="Applies to every scope and decides which year's published factors the engine uses. A row may carry its own month inside this period."
          hint={<SavedHint shown={periodSaved} />}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              id="period-start"
              type="month"
              aria-label="First month of the reporting period"
              className={fieldClass}
              value={period.start}
              onChange={(e) => { if (e.target.value) { setPeriod({ ...period, start: e.target.value }); flashPeriod(); } }}
            />
            <select
              aria-label="Length of the reporting period"
              className={fieldClass}
              value={period.months}
              onChange={(e) => { setPeriod({ ...period, months: Number(e.target.value) }); flashPeriod(); }}
            >
              {PERIOD_LENGTHS.map((o) => <option key={o.months} value={o.months}>{o.label}</option>)}
            </select>
          </div>
          <p className="mt-2 text-[13px] text-brand-body">
            <span className="font-medium text-brand-heading">{periodLabel(period)}</span>
            <span className="text-brand-muted"> · {periodSpan(period)}</span>
          </p>
        </SettingsRow>
      </SettingsPanel>

      <SettingsPanel title="Boundary and methods">
        <SettingsRow
          label="Organisational boundary"
          description={<>Which emissions count as {companyName ? <strong className="font-medium text-brand-body">{companyName}</strong> : 'yours'}&rsquo;s. Leased assets outside it go to Scope 3, Category 8.</>}
          hint={<SavedHint shown={boundarySaved} />}
        >
          <ChoiceCards
            name="Organisational boundary"
            value={boundaryApproach}
            options={BOUNDARIES}
            onChange={(v) => { setBoundaryApproach(v); flashBoundary(); }}
          />
        </SettingsRow>
        <SettingsRow
          label="Steelmaking emissions"
          description="How the plant's carbon is counted."
          hint={<SavedHint shown={steelSaved} />}
        >
          <ChoiceCards
            name="Steelmaking method"
            value={steelMethod}
            options={STEEL}
            onChange={(v) => { setSteelMethod(v); flashSteel(); }}
          />
        </SettingsRow>
      </SettingsPanel>
    </div>
  );
};
