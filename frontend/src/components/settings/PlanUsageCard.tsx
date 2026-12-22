/** Settings, Plan & usage: what the company has, for how long, and how to get more. */
import React from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '../ui/Button';
import { usePlan } from '../../context/PlanContext';
import { planLabel } from '../../services/planStore';
import { RedeemPage } from '../../pages/RedeemPage';
import { SectionHeader, SettingsPanel } from './SettingsKit';

const fmt = (iso: string | null) => (iso
  ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export const PlanSection: React.FC<{ headingId: string; onNavigate: (page: string) => void }> = ({ headingId, onNavigate }) => {
  const { plan, daysLeft, endsAt, ai, lastEnded, browserOnly, askUpgrade } = usePlan();
  const pct = ai ? Math.min(100, (ai.used / Math.max(1, ai.limit)) * 100) : 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        id={headingId}
        title="Plan & usage"
        description="What your company has, until when, and how much of it is used."
      />

      <SettingsPanel
        data-testid="plan-usage"
        id="plan"
        footer={(
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 border-t border-border bg-surface rounded-b-lg">
            <p className="text-[13px] text-brand-muted">Need more time, more estimates or Premium for your company?</p>
            <Button size="sm" leftIcon={<Sparkles size={14} />} onClick={() => askUpgrade()}>Request an upgrade</Button>
          </div>
        )}
      >
        {plan === 'unknown' ? (
          <p className="py-5 text-[14px] text-brand-muted">The plan could not be loaded. Check your connection and open this page again.</p>
        ) : (
          <div className="grid sm:grid-cols-2 -mx-5 sm:-mx-6 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <div className="px-5 sm:px-6 py-5">
              <p className="text-[13px] text-brand-muted">Current plan</p>
              <p className="mt-1 text-[22px] font-semibold text-brand-heading tracking-tight flex items-center gap-2">
                {planLabel(plan)}
                {plan !== 'free' && (
                  <span className="text-[12px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-1.5 py-0.5">Active</span>
                )}
              </p>
              <p className="mt-1.5 text-[13px] text-brand-body leading-relaxed">
                {plan === 'free'
                  ? lastEnded
                    ? `Your ${planLabel(lastEnded.plan).toLowerCase()} ended on ${fmt(lastEnded.endedAt)}. Your data is kept.`
                    : 'Scope 1 and 2, the engine, reports and backups. Scope 3 and Methods are read-only.'
                  : endsAt
                    ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left, until ${fmt(endsAt)}.`
                    : 'No end date.'}
              </p>
              {browserOnly && (
                <p className="mt-2 text-[12px] text-brand-muted">Browser trial: the 7 days are counted in this browser.</p>
              )}
            </div>
            <div className="px-5 sm:px-6 py-5">
              <p className="text-[13px] text-brand-muted">AI product estimates</p>
              {ai ? (
                <>
                  <p className="mt-1 text-[22px] font-semibold text-brand-heading tracking-tight tabular-nums">
                    {ai.used} <span className="text-[15px] font-normal text-brand-muted">of {ai.limit} used</span>
                  </p>
                  <div
                    className="mt-3 h-2 rounded-full bg-surface-sunken overflow-hidden"
                    role="progressbar"
                    aria-label="AI product estimates used"
                    aria-valuemin={0}
                    aria-valuemax={ai.limit}
                    aria-valuenow={ai.used}
                  >
                    <div className={`h-full rounded-full transition-[width] duration-500 ${pct >= 90 ? 'bg-amber-600' : 'bg-blue-600'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-2 text-[12px] text-brand-muted">
                    {plan === 'free' ? 'Free includes 1 estimate per company.' : 'Shared by everyone in your company, for this Premium period.'}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-[13px] text-brand-body">
                  {browserOnly ? 'AI estimates need a company account.' : 'Not available.'}
                </p>
              )}
            </div>
          </div>
        )}
      </SettingsPanel>

      {!browserOnly && (
        <SettingsPanel title="Redeem a pilot code">
          <div className="py-4 max-w-md">
            <RedeemPage onNavigate={onNavigate} embedded />
          </div>
        </SettingsPanel>
      )}
    </div>
  );
};
