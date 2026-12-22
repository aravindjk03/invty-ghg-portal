/**
 * Company details beyond the name: sector, location and the optional fields.
 * Server accounts save to the company (admins only); the browser trial keeps
 * them in this browser. None of it is part of the saved inventory format.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePlan } from '../../context/PlanContext';
import { useGHG } from '../../context/GHGContext';
import {
  COUNTRIES, EMPLOYEE_BANDS, INDIAN_STATES, localProfile, orgService, OrgProfile, saveLocalProfile, SECTORS,
} from '../../services/orgService';
import { PanelFooter, SettingsPanel, SettingsRow, fieldClass, isDirty } from './SettingsKit';

type Form = {
  sector: string; country: string; state: string; employeeBand: string;
  cin: string; listed: string; sites: string; baseYear: string;
};

function toForm(source: Partial<OrgProfile> | null | undefined): Form {
  const s = source ?? {};
  return {
    sector: s.sector ?? '', country: s.country ?? '', state: s.state ?? '',
    employeeBand: s.employeeBand ?? '', cin: s.cin ?? '',
    listed: s.listed === null || s.listed === undefined ? '' : s.listed ? 'yes' : 'no',
    sites: s.sites ? String(s.sites) : '', baseYear: s.baseYear ? String(s.baseYear) : '',
  };
}

export const OrgDetailsForm: React.FC = () => {
  const { org, role, browserOnly, refresh } = usePlan();
  const { companyName, addToast } = useGHG();
  const [saved, setSaved] = useState<Form>(() => toForm(browserOnly ? localProfile() : org));
  const [form, setForm] = useState<Form>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canEdit = browserOnly || role === 'admin';
  const thisYear = new Date().getFullYear();
  const dirty = useMemo(() => isDirty(form, saved), [form, saved]);
  const savedRef = useRef(saved);
  savedRef.current = saved;

  // The company arrives after the page opens. Take it, unless the user has
  // already started editing — a late load must not wipe what they typed.
  useEffect(() => {
    if (browserOnly || !org) return;
    const next = toForm(org);
    const before = savedRef.current;
    setSaved(next);
    setForm((current) => (isDirty(current, before) ? current : next));
  }, [org, browserOnly]);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setError(null);
  };

  const save = async () => {
    if (form.country === 'India' && !form.state) { setError('Choose the state.'); return; }
    if (form.cin && !/^[A-Za-z0-9]{21}$/.test(form.cin.trim())) { setError('A CIN has 21 letters and digits.'); return; }
    const profile: Partial<OrgProfile> = {
      name: companyName.trim() || undefined,
      ...(form.sector ? { sector: form.sector } : {}),
      ...(form.country ? { country: form.country } : {}),
      state: form.country === 'India' ? form.state || null : null,
      employeeBand: form.employeeBand || null,
      cin: form.cin.trim() ? form.cin.trim().toUpperCase() : null,
      listed: form.listed === '' ? null : form.listed === 'yes',
      sites: form.sites ? Math.max(1, Math.floor(Number(form.sites))) : null,
      baseYear: form.baseYear ? Number(form.baseYear) : null,
    };
    if (browserOnly) {
      saveLocalProfile({ ...localProfile(), ...profile });
      setSaved(form);
      addToast('success', 'Company details saved in this browser');
      return;
    }
    setSaving(true);
    try {
      await orgService.update(profile);
      setSaved(form);
      await refresh();
      addToast('success', 'Company details saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The details could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const disabled = !canEdit || saving;

  return (
    <SettingsPanel
      title="Company details"
      description="Used on the report cover and in the BRSR fields. All optional."
      footer={(
        <PanelFooter
          dirty={dirty}
          saving={saving}
          error={error}
          onSave={canEdit ? save : undefined}
          onDiscard={() => { setForm(saved); setError(null); }}
          note={canEdit
            ? (browserOnly ? 'Kept in this browser.' : 'Saved for everyone in your company.')
            : 'Only a company admin can change these.'}
        />
      )}
    >
      <SettingsRow label="Industry sector" htmlFor="org-sector">
        <select id="org-sector" className={fieldClass} value={form.sector} onChange={set('sector')} disabled={disabled}>
          <option value="">Not set</option>
          {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </SettingsRow>
      <SettingsRow label="Location" htmlFor="org-country" description="Country, and the state for an Indian company.">
        <div className="grid gap-2 sm:grid-cols-2">
          <select id="org-country" aria-label="Country" className={fieldClass} value={form.country} onChange={set('country')} disabled={disabled}>
            <option value="">Country not set</option>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {form.country === 'India' && (
            <select aria-label="State or union territory" className={fieldClass} value={form.state} onChange={set('state')} disabled={disabled}>
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
        </div>
      </SettingsRow>
      <SettingsRow label="Size" htmlFor="org-employees" description="Employees and the number of sites in the boundary.">
        <div className="grid gap-2 sm:grid-cols-2">
          <select id="org-employees" aria-label="Employees" className={fieldClass} value={form.employeeBand} onChange={set('employeeBand')} disabled={disabled}>
            <option value="">Employees not given</option>
            {EMPLOYEE_BANDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
          <input
            type="number" min={1} inputMode="numeric" aria-label="Number of sites" placeholder="Number of sites"
            className={fieldClass} value={form.sites} onChange={set('sites')} disabled={disabled}
          />
        </div>
      </SettingsRow>
      <SettingsRow label="Base year" htmlFor="org-base-year" description="The year later inventories are compared against.">
        <select id="org-base-year" className={fieldClass} value={form.baseYear} onChange={set('baseYear')} disabled={disabled}>
          <option value="">Not set</option>
          {Array.from({ length: 15 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}
        </select>
      </SettingsRow>
      <SettingsRow label="Listing and CIN" htmlFor="org-listed" description="Listed companies report BRSR Core. The CIN has 21 letters and digits.">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <select id="org-listed" aria-label="Listed on an Indian stock exchange" className={fieldClass} value={form.listed} onChange={set('listed')} disabled={disabled}>
            <option value="">Listing not given</option>
            <option value="yes">Listed in India</option>
            <option value="no">Not listed</option>
          </select>
          <input
            type="text" maxLength={21} spellCheck={false} aria-label="CIN" placeholder="CIN"
            className={`${fieldClass} font-mono uppercase`} value={form.cin} onChange={set('cin')} disabled={disabled}
          />
        </div>
      </SettingsRow>
    </SettingsPanel>
  );
};
