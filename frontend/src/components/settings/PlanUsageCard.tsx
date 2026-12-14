/** Settings, Plan & usage: what the company has, for how long, and how to get more. */
import React from 'react';
import { Gauge, Sparkles } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { usePlan } from '../../context/PlanContext';
import { planLabel } from '../../services/planStore';
import { RedeemPage } from '../../pages/RedeemPage';

const fmt = (iso: string | null) => (iso
  ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export const PlanUsageCard: React.FC<{ onNavigate: (page: string) => void }> = ({ onNavigate }) => {
  const { plan, daysLeft, endsAt, ai, lastEnded, browserOnly, askUpgrade } = usePlan();

  return (
    <Card id="plan" className="p-6 bg-surface-raised border border-border shadow-nm-raised" data-testid="plan-usage">
      <div className="flex items-center gap-2 mb-4">
        <Gauge size={18} className="text-brand-primary" />
        <h2 className="text-base font-bold text-brand-heading">Plan &amp; usage</h2>
      </div>

      {plan === 'unknown' ? (
        <p className="text-[13px] text-brand-muted">The plan could not be loaded. Check your connection and open this page again.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-surface border border-border">
            <p className="text-[11px] uppercase tracking-wider text-brand-muted font-semibold">Current plan</p>
            <p className="text-lg font-bold text-brand-heading mt-1 flex items-center gap-1.5">
              {plan !== 'free' && <Sparkles size={16} className="text-brand-primary" />}
              {planLabel(plan)}
            </p>
            <p className="text-[12px] text-brand-body mt-1">
              {plan === 'free'
                ? lastEnded
                  ? `Your ${planLabel(lastEnded.plan).toLowerCase()} ended on ${fmt(lastEnded.endedAt)}. Your data is kept.`
                  : 'Scope 1 and 2, the engine, reports and backups. Scope 3 and Methods are read-only.'
                : endsAt
                  ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left, until ${fmt(endsAt)}.`
                  : 'No end date.'}
            </p>
            {browserOnly && (
              <p className="text-[11px] text-brand-muted mt-2">Browser trial: the 7 days are counted in this browser.</p>
            )}
          </div>

          <div className="p-4 rounded-xl bg-surface border border-border">
            <p className="text-[11px] uppercase tracking-wider text-brand-muted font-semibold">AI product estimates</p>
            {ai ? (
              <>
                <p className="text-lg font-bold text-brand-heading mt-1">{ai.used} of {ai.limit} used</p>
                <div className="h-1.5 rounded-full bg-surface-sunken mt-2 overflow-hidden" aria-hidden>
                  <div className="h-full bg-blue-600" style={{ width: `${Math.min(100, (ai.used / Math.max(1, ai.limit)) * 100)}%` }} />
                </div>
                <p className="text-[11px] text-brand-muted mt-2">
                  {plan === 'free' ? 'Free includes 1 estimate per company.' : 'Shared by everyone in your company, for this Premium period.'}
                </p>
              </>
            ) : (
              <p className="text-[12px] text-brand-body mt-1">
                {browserOnly ? 'AI estimates need a company account.' : '—'}
              </p>
            )}
          </div>
        </div>
      )}

      {!browserOnly && (
        <div className="mt-5 pt-4 border-t border-border">
          <h3 className="text-xs font-bold text-brand-heading mb-2">Redeem a pilot code</h3>
          <RedeemPage onNavigate={onNavigate} embedded />
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-brand-muted">Need more time, more estimates or Premium for your company?</p>
        <Button size="sm" leftIcon={<Sparkles size={14} />} onClick={() => askUpgrade()}>Request an upgrade</Button>
      </div>
    </Card>
  );
};
