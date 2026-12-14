/**
 * Wraps a Premium page. With the feature, the page as it is. Without it:
 *
 *   mode "read-only"  the page, with every control disabled, under a lock
 *                     card. Rows already entered stay visible and keep
 *                     counting in totals, reports and exports.
 *   mode "locked"     only the lock card.
 */
import React from 'react';
import { Lock } from 'lucide-react';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { usePlan } from '../context/PlanContext';
import type { Feature } from '../services/orgService';
import { FEATURE_LABELS } from '../services/planStore';

export const PremiumGate: React.FC<{ feature: Feature; mode: 'read-only' | 'locked'; children: React.ReactNode }> = ({
  feature, mode, children,
}) => {
  const { can, askUpgrade, lastEnded } = usePlan();
  if (can(feature)) return <>{children}</>;

  const ended = lastEnded ? ` Your ${lastEnded.plan === 'trial' ? 'Premium trial' : lastEnded.plan === 'pilot' ? 'pilot' : 'Premium plan'} has ended.` : '';
  const card = (
    <Card className="p-5 border-[#F0D9A0] bg-[#FFFDF7]" data-testid="premium-lock">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-[#FFF3D6] text-[#8A5A00] flex items-center justify-center shrink-0">
          <Lock size={17} />
        </div>
        <div className="flex-1 min-w-[220px]">
          <h2 className="text-[15px] font-bold text-brand-heading">Premium feature: {FEATURE_LABELS[feature].toLowerCase()}</h2>
          <p className="text-[13px] text-brand-body mt-1 leading-relaxed">
            {mode === 'read-only'
              ? `You can see the rows already entered here, and they still count in your totals, reports and exports. Editing needs Premium.${ended}`
              : `This needs Premium.${ended}`}
            {' '}Start your pilot with a voucher code, or request an upgrade.
          </p>
        </div>
        <Button size="sm" onClick={() => askUpgrade(feature)}>See Premium</Button>
      </div>
    </Card>
  );

  if (mode === 'locked') {
    return <div className="max-w-[960px] mx-auto w-full px-4 sm:px-6 py-10">{card}</div>;
  }
  return (
    <div>
      <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 pt-6">{card}</div>
      {/* A disabled fieldset turns off every input and button inside it at once. */}
      <fieldset disabled aria-label="Read only on the Free plan" className="min-w-0 border-0 p-0 m-0 opacity-90">
        {children}
      </fieldset>
    </div>
  );
};
