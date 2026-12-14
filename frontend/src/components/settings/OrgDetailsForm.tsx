/**
 * Company details beyond the name: sector, location and the optional fields.
 * Server accounts save to the company (admins only); the browser trial keeps
 * them in this browser. None of it is part of the saved inventory format.
 */
import React, { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { usePlan } from '../../context/PlanContext';
import { useGHG } from '../../context/GHGContext';
import {
  COUNTRIES, EMPLOYEE_BANDS, INDIAN_STATES, localProfile, orgService, OrgProfile, saveLocalProfile, SECTORS,
} from '../../services/orgService';

const field = 'mt-1 w-full h-10 px-3 rounded-lg border border-border bg-surface text-sm text-brand-body disabled:opacity-60';

export const OrgDetailsForm: React.FC = () => {
  const { org, role, browserOnly, refresh } = usePlan();
  const { companyName, addToast } = useGHG();
  const source: Partial<OrgProfile> = (browserOnly ? localProfile() : org) ?? {};
  const [form, setForm] = useState({
    sector: source.sector ?? '', country: source.country ?? '', state: source.state ?? '',
    employeeBand: source.employeeBand ?? '', cin: source.cin ?? '',
    listed: source.listed === null || source.listed === undefined ? '' : source.listed ? 'yes' : 'no',
    sites: source.sites ? String(source.sites) : '', baseYear: source.baseYear ? String(source.baseYear) : '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canEdit = browserOnly || role === 'admin';
  const thisYear = new Date().getFullYear();

  // The company arrives after the page opens.
  useEffect(() => {
    if (browserOnly || !org) return;
    setForm({
      sector: org.sector ?? '', country: org.country ?? '', state: org.state ?? '', employeeBand: org.employeeBand ?? '',
      cin: org.cin ?? '', listed: org.listed === null ? '' : org.listed ? 'yes' : 'no',
      sites: org.sites ? String(org.sites) : '', baseYear: org.baseYear ? String(org.baseYear) : '',
    });
  }, [org, browserOnly]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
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
      addToast('success', 'Company details saved in this browser');
      return;
    }
    setSaving(true);
    try {
      await orgService.update(profile);
      await refresh();
      addToast('success', 'Company details saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The details could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-5 pt-4 border-t border-border">
      <h3 className="text-xs font-bold text-brand-heading mb-2">Company details</h3>
      {!canEdit && <p className="text-[11px] text-brand-muted mb-2">Only a company admin can change these.</p>}
      <fieldset disabled={!canEdit || saving} className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-0 p-0 m-0 min-w-0">
        <label className="text-xs font-semibold text-brand-body">Industry sector
          <select className={field} value={form.sector} onChange={set('sector')}>
            <option value="">Not set</option>
            {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-brand-body">Country
          <select className={field} value={form.country} onChange={set('country')}>
            <option value="">Not set</option>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {form.country === 'India' && (
          <label className="text-xs font-semibold text-brand-body">State or union territory
            <select className={field} value={form.state} onChange={set('state')}>
              <option value="">Choose a state</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs font-semibold text-brand-body">Employees
          <select className={field} value={form.employeeBand} onChange={set('employeeBand')}>
            <option value="">Not given</option>
            {EMPLOYEE_BANDS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-brand-body">Number of sites
          <input type="number" min={1} className={field} value={form.sites} onChange={set('sites')} />
        </label>
        <label className="text-xs font-semibold text-brand-body">Base year
          <select className={field} value={form.baseYear} onChange={set('baseYear')}>
            <option value="">Not set</option>
            {Array.from({ length: 15 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-brand-body">Listed on an Indian stock exchange
          <select className={field} value={form.listed} onChange={set('listed')}>
            <option value="">Not given</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-brand-body">CIN
          <input type="text" maxLength={21} spellCheck={false} className={`${field} font-mono uppercase`} value={form.cin} onChange={set('cin')} />
        </label>
      </fieldset>
      {error && <p role="alert" className="text-[12px] text-status-danger mt-2">{error}</p>}
      {canEdit && (
        <div className="mt-3">
          <Button size="sm" variant="secondary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save company details'}</Button>
        </div>
      )}
    </div>
  );
};
