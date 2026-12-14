import React, { useState } from 'react';
import { useGHG, WorkRole } from '../context/GHGContext';
import { ConsolidationBoundary } from '../engine/scopeRouter';
import { ReportingPeriod, periodLabel } from '../report/reportingPeriod';
import { Building2, CalendarRange, Layers, ArrowRight, BookOpen, UserCog, Factory, MapPin, ChevronDown } from 'lucide-react';
import { authService } from '../services/authService';
import {
  COUNTRIES, EMPLOYEE_BANDS, INDIAN_STATES, LEGAL_LINKS, OrgApiError, orgService, OrgProfile, saveLocalProfile, SECTORS,
} from '../services/orgService';

/**
 * First run. Three questions, asked before any figure is entered, because all
 * three change what the figures mean: which organisation is reporting, over
 * which period, and on what consolidation basis. Guessing any of them and
 * letting a reporter discover the guess later is worse than asking.
 *
 * It also replaces what used to happen instead — a new visitor landing in a
 * pre-filled steel plant that was not theirs. The example is still here, but as
 * something they choose.
 */

const BOUNDARIES: Array<{ value: ConsolidationBoundary; label: string; note: string }> = [
  {
    value: 'Operational control',
    label: 'Operational control',
    note: 'All emissions from operations you have full authority to run. The most common choice, and what BRSR expects.',
  },
  {
    value: 'Financial control',
    label: 'Financial control',
    note: 'All emissions from operations whose financial and operating policies you direct.',
  },
  {
    value: 'Equity share',
    label: 'Equity share',
    note: 'Your share of each operation’s emissions, in proportion to the equity you hold in it.',
  },
];

const ROLES: Array<{ value: WorkRole; label: string; note: string }> = [
  {
    value: 'site',
    label: 'I run or work at the site',
    note: 'You know the fuel, the meters and the invoices. The app will keep the language plain and leave the standard\u2019s terms out of your way.',
  },
  {
    value: 'esg',
    label: 'I handle sustainability or ESG reporting',
    note: 'You know the GHG Protocol. You get the full technical wording, the methods and the calculation record.',
  },
  {
    value: 'auditor',
    label: 'I am reviewing or assuring this inventory',
    note: 'You get everything an ESG reporter sees, with the provenance of each figure to the front.',
  },
];

const MONTHS = [
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12',
];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const WorkspaceSetup: React.FC = () => {
  const { companyName, completeSetup } = useGHG();

  const thisYear = new Date().getFullYear();
  const [name, setName] = useState(companyName);
  const [startYear, setStartYear] = useState(String(thisYear - 1));
  const [startMonth, setStartMonth] = useState('04');
  const [months, setMonths] = useState(12);
  const [boundary, setBoundary] = useState<ConsolidationBoundary>('Operational control');
  const [withExample, setWithExample] = useState(false);
  const [role, setRole] = useState<WorkRole>('esg');
  const [error, setError] = useState<string | null>(null);
  const [sector, setSector] = useState('');
  const [country, setCountry] = useState('India');
  const [stateName, setStateName] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [employeeBand, setEmployeeBand] = useState('');
  const [cin, setCin] = useState('');
  const [listed, setListed] = useState<'' | 'yes' | 'no'>('');
  const [sites, setSites] = useState('');
  const [baseYear, setBaseYear] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const askConsent = Boolean(LEGAL_LINKS.terms && LEGAL_LINKS.privacy);

  const period: ReportingPeriod = { start: `${startYear}-${startMonth}`, months };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter the name of the organisation that is reporting.');
      return;
    }
    if (!sector) { setError('Please choose your industry sector.'); return; }
    if (!country) { setError('Please choose the country the organisation reports from.'); return; }
    if (country === 'India' && !stateName) { setError('Please choose the state.'); return; }
    if (cin.trim() && !/^[A-Za-z0-9]{21}$/.test(cin.trim())) {
      setError('A CIN has 21 letters and digits. Leave it empty if you do not have it to hand.');
      return;
    }
    if (askConsent && !agreed) { setError('Please agree to the terms and privacy notice to continue.'); return; }

    const profile: Partial<OrgProfile> = {
      name: name.trim(),
      sector,
      country,
      state: country === 'India' ? stateName : null,
      employeeBand: employeeBand || null,
      cin: cin.trim() ? cin.trim().toUpperCase() : null,
      listed: listed === '' ? null : listed === 'yes',
      sites: sites ? Math.max(1, Math.floor(Number(sites))) : null,
      baseYear: baseYear ? Number(baseYear) : null,
    };
    if (authService.isTrialSession()) {
      saveLocalProfile(profile);
    } else {
      setSaving(true);
      try {
        await orgService.setup(profile);
      } catch (err) {
        // A refusal is shown; an unreachable server is not a reason to keep
        // someone out of their inventory. The details can be finished in Settings.
        if (!(err instanceof OrgApiError) || err.status !== 0) {
          setSaving(false);
          setError(err instanceof Error ? err.message : 'The company details could not be saved.');
          return;
        }
      }
      setSaving(false);
    }
    completeSetup({
      companyName: name.trim(),
      period,
      boundaryApproach: boundary,
      withExample,
      workRole: role,
    });
  };

  return (
    <div className="min-h-screen w-full flex items-start justify-center p-4 sm:p-8 bg-[#EDF1F7]">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-xl border border-gray-200/80 p-6 sm:p-8">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
          Set up your inventory
        </h1>
        <p className="text-xs sm:text-sm text-gray-600 mt-1.5 leading-relaxed">
          A few answers before the first figure. Each one changes what the numbers
          mean, so a report cannot be issued without them — and you can change any
          of them later in Settings.
        </p>

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* 1. Organisation */}
          <div>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
              <Building2 size={14} className="text-blue-600" />
              Reporting organisation
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setError(null); }}
              placeholder="e.g. Hindalco Industries Limited"
              className="w-full h-11 px-4 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              autoFocus
            />
            <p className="text-[11px] text-gray-500 mt-1.5">
              The legal entity the inventory covers. It appears on every report and export.
            </p>
          </div>

          {/* Sector and location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="setup-sector" className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
                <Factory size={14} className="text-blue-600" />
                Industry sector
              </label>
              <select
                id="setup-sector"
                value={sector}
                onChange={(e) => { setSector(e.target.value); setError(null); }}
                className="w-full h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
              >
                <option value="">Choose a sector</option>
                {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="setup-country" className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
                <MapPin size={14} className="text-blue-600" />
                Country
              </label>
              <select
                id="setup-country"
                value={country}
                onChange={(e) => { setCountry(e.target.value); setError(null); }}
                className="w-full h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
              >
                {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {country === 'India' && (
              <div className="sm:col-span-2">
                <label htmlFor="setup-state" className="block text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">State or union territory</label>
                <select
                  id="setup-state"
                  value={stateName}
                  onChange={(e) => { setStateName(e.target.value); setError(null); }}
                  className="w-full h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
                >
                  <option value="">Choose a state</option>
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            )}
            <p className="sm:col-span-2 text-[11px] text-gray-500 -mt-1">
              Used to suggest the right factors and electricity grid. You can change these in Settings.
            </p>
          </div>

          {/* 2. Reporting period */}
          <div>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
              <CalendarRange size={14} className="text-blue-600" />
              Reporting period
            </label>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
                className="h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
              >
                {MONTHS.map((m, i) => (
                  <option key={m} value={m}>{MONTH_NAMES[i]}</option>
                ))}
              </select>
              <select
                value={startYear}
                onChange={(e) => setStartYear(e.target.value)}
                className="h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
              >
                {[thisYear - 3, thisYear - 2, thisYear - 1, thisYear].map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
              <select
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
                className="h-11 px-3 border border-gray-300 rounded-xl text-sm text-gray-800 outline-none focus:border-blue-600"
              >
                <option value={12}>for 12 months</option>
                <option value={6}>for 6 months</option>
                <option value={3}>for 3 months</option>
              </select>
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">
              {periodLabel(period)} — this decides which factor vintage applies and
              which months a row may be dated in.
            </p>
          </div>

          {/* Who is at the keyboard. Plant staff and ESG reviewers need very
              different amounts of the standard's vocabulary on screen. */}
          <div>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
              <UserCog size={14} className="text-blue-600" />
              Your role
            </label>
            <div className="space-y-2">
              {ROLES.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    role === option.value
                      ? 'border-blue-500 bg-blue-50/60'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    checked={role === option.value}
                    onChange={() => setRole(option.value)}
                    className="mt-0.5 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-gray-800">{option.label}</span>
                    <span className="block text-[11px] text-gray-500 leading-relaxed mt-0.5">{option.note}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* 3. Consolidation boundary */}
          <div>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider mb-2">
              <Layers size={14} className="text-blue-600" />
              Consolidation approach
            </label>
            <div className="space-y-2">
              {BOUNDARIES.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                    boundary === option.value
                      ? 'border-blue-500 bg-blue-50/60'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="boundary"
                    checked={boundary === option.value}
                    onChange={() => setBoundary(option.value)}
                    className="mt-0.5 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-gray-800">{option.label}</span>
                    <span className="block text-[11px] text-gray-500 leading-relaxed mt-0.5">{option.note}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Optional details */}
          <div className="rounded-xl border border-gray-200">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-semibold text-gray-800"
            >
              <span>More details <span className="font-normal text-gray-500">(optional)</span></span>
              <ChevronDown size={16} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
            </button>
            {moreOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3 pb-3">
                <label className="text-[12px] text-gray-700">Employees
                  <select value={employeeBand} onChange={(e) => setEmployeeBand(e.target.value)}
                    className="mt-1 w-full h-10 px-3 border border-gray-300 rounded-lg text-sm">
                    <option value="">Not given</option>
                    {EMPLOYEE_BANDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </select>
                </label>
                <label className="text-[12px] text-gray-700">Number of sites
                  <input type="number" min={1} value={sites} onChange={(e) => setSites(e.target.value)}
                    className="mt-1 w-full h-10 px-3 border border-gray-300 rounded-lg text-sm" />
                </label>
                <label className="text-[12px] text-gray-700">Base year
                  <select value={baseYear} onChange={(e) => setBaseYear(e.target.value)}
                    className="mt-1 w-full h-10 px-3 border border-gray-300 rounded-lg text-sm">
                    <option value="">Not set</option>
                    {Array.from({ length: 12 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}
                  </select>
                </label>
                <label className="text-[12px] text-gray-700">Listed on an Indian stock exchange
                  <select value={listed} onChange={(e) => setListed(e.target.value as '' | 'yes' | 'no')}
                    className="mt-1 w-full h-10 px-3 border border-gray-300 rounded-lg text-sm">
                    <option value="">Not given</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </label>
                <label className="text-[12px] text-gray-700 sm:col-span-2">CIN (Corporate Identity Number)
                  <input type="text" value={cin} maxLength={21} onChange={(e) => setCin(e.target.value)}
                    placeholder="21 letters and digits" spellCheck={false}
                    className="mt-1 w-full h-10 px-3 border border-gray-300 rounded-lg text-sm font-mono uppercase" />
                </label>
              </div>
            )}
          </div>

          {askConsent && (
            <label className="flex items-start gap-2.5 text-[12px] text-gray-700">
              <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setError(null); }}
                className="mt-0.5 rounded border-gray-300 text-blue-600" />
              <span>
                I agree to the <a href={LEGAL_LINKS.terms} target="_blank" rel="noreferrer" className="text-blue-700 underline">terms</a>{' '}
                and have read the <a href={LEGAL_LINKS.privacy} target="_blank" rel="noreferrer" className="text-blue-700 underline">privacy notice</a>.
              </span>
            </label>
          )}

          {/* Optional worked example */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-dashed border-gray-300 cursor-pointer hover:border-gray-400 transition-colors">
            <input
              type="checkbox"
              checked={withExample}
              onChange={(e) => setWithExample(e.target.checked)}
              className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
                <BookOpen size={13} className="text-gray-500" />
                Fill it with a worked example first
              </span>
              <span className="block text-[11px] text-gray-500 leading-relaxed mt-0.5">
                One integrated steel plant, with Scope 1, 2 and 3 rows already entered,
                to show how a finished inventory reads. Every row can be edited or
                deleted. Leave this unchecked to start from an empty inventory.
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 rounded-xl text-white bg-blue-600 hover:bg-blue-700 transition-colors font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20"
          >
            <span>{saving ? 'Saving…' : 'Open my inventory'}</span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
};

export default WorkspaceSetup;
