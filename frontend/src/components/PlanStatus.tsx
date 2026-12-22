/**
 * The plan, said plainly: a pill in the top bar, and a banner when Premium
 * is about to end (7, 3 and 1 days before) or has just ended.
 */
import React, { useState } from 'react';
import { Sparkles, Clock, X } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import { planLabel } from '../services/planStore';

export function pillText(plan: string, daysLeft: number | null): string {
  if (plan === 'unknown') return '';
  const label = planLabel(plan as any);
  if (plan === 'free' || daysLeft === null) return label;
  return `${label} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
}

export const PlanPill: React.FC<{ onNavigate: (page: string) => void }> = ({ onNavigate }) => {
  const { plan, daysLeft } = usePlan();
  const text = pillText(plan, daysLeft);
  if (!text) return null;
  const premium = plan !== 'free';
  // Small phones: hidden (the banner and Settings show the plan); larger
  // phones: just the days left (or "Free"), so the top bar still fits.
  const short = premium && daysLeft !== null ? `${daysLeft}d` : text.split(' ')[0];
  return (
    <button
      type="button"
      onClick={() => onNavigate('settings')}
      data-testid="plan-pill"
      aria-label={`${text}. Plan and usage`}
      title="Plan and usage"
      className={`hidden min-[420px]:flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full mr-1.5 flex-shrink-0 whitespace-nowrap border ${
        premium ? 'text-blue-900 bg-blue-50 border-blue-200' : 'text-slate-700 bg-slate-50 border-slate-200'}`}
    >
      {premium && <Sparkles size={11} />}
      <span className="hidden sm:inline">{text}</span>
      <span className="sm:hidden">{short}</span>
    </button>
  );
};

/** Which reminder, if any, is due: at 7, 3 and 1 days left. */
export function reminderDue(daysLeft: number | null): 7 | 3 | 1 | null {
  if (daysLeft === null || daysLeft <= 0) return null;
  if (daysLeft <= 1) return 1;
  if (daysLeft <= 3) return 3;
  if (daysLeft <= 7) return 7;
  return null;
}

const DISMISS_KEY = 'INVTY_PLAN_BANNER_DISMISSED_V1';

export const PlanBanner: React.FC = () => {
  const { plan, daysLeft, endsAt, lastEnded, askUpgrade } = usePlan();
  const due = plan === 'trial' || plan === 'pilot' || plan === 'premium' ? reminderDue(daysLeft) : null;
  const endedKey = lastEnded ? `ended:${lastEnded.endedAt}` : null;
  const key = due ? `${endsAt}:${due}` : plan === 'free' ? endedKey : null;
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try { return localStorage.getItem(DISMISS_KEY); } catch { return null; }
  });
  if (!key || dismissed === key) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, key); } catch { /* not kept */ }
    setDismissed(key);
  };
  const name = (p: string) => (p === 'trial' ? 'Premium trial' : p === 'pilot' ? 'pilot' : 'Premium plan');
  // Short headline for phones; the full terms follow on wider screens.
  const headline = due
    ? `Your ${name(plan)} ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`
    : `Your ${name(lastEnded!.plan)} has ended and you are on the Free plan.`;
  const detail = due
    ? 'After that you keep all your data on the Free plan; Scope 3 and Methods become read-only and CBAM, the Excel workbook and the audit trail need Premium.'
    : 'All your data is kept and still counts in your totals and reports.';

  return (
    <div role="status" data-testid="plan-banner" className="print:hidden border-b border-amber-200 bg-amber-50">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-1.5 flex items-center gap-3 text-[13px] text-brand-body">
        <Clock size={14} className="text-amber-800 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="font-medium text-brand-heading">{headline}</span>
          <span className="hidden md:inline"> {detail}</span>
        </span>
        <button type="button" className="shrink-0 h-8 px-2 rounded-md font-semibold text-blue-700 hover:bg-blue-50 whitespace-nowrap" onClick={() => askUpgrade()}>
          Keep Premium
        </button>
        <button type="button" aria-label="Dismiss" className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-brand-muted hover:text-brand-heading hover:bg-amber-100" onClick={dismiss}>
          <X size={15} />
        </button>
      </div>
    </div>
  );
};
