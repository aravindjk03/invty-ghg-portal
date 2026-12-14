/**
 * The one explanation of Premium, shown whenever something locked is tried.
 * No prices: upgrades go through a conversation (the existing lead form).
 */
import React, { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { LeadGateModal } from './ui/LeadGateModal';
import { authService } from '../services/authService';

export const PREMIUM_POINTS = [
  'Scope 3: all 15 categories, editable',
  'IPCC process methods, editable',
  'CBAM calculator and its reports',
  'Excel audit workbook',
  'Audit trail',
  'Invite colleagues, with admin, analyst and reviewer roles',
  '15 AI product estimates per company in each Premium period',
];

export const UpgradeDialog: React.FC<{ isOpen: boolean; featureLabel: string | null; onClose: () => void }> = ({
  isOpen, featureLabel, onClose,
}) => {
  const [leadOpen, setLeadOpen] = useState(false);
  const browserOnly = authService.isTrialSession();

  const goRedeem = () => {
    onClose();
    try { window.location.hash = 'plan'; } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('invty:navigate', { detail: { page: 'settings', section: 'plan' } }));
  };

  return (
    <>
      <Modal
        isOpen={isOpen && !leadOpen}
        onClose={onClose}
        title={featureLabel ? `${featureLabel} is a Premium feature` : 'Premium'}
        description="Your data stays yours on every plan. Rows you already entered keep counting in totals, reports and exports."
        footer={(
          <div className="flex flex-wrap gap-2 justify-end">
            <Button variant="ghost" onClick={onClose}>Not now</Button>
            {!browserOnly && <Button variant="secondary" onClick={goRedeem}>I have a pilot code</Button>}
            <Button leftIcon={<Sparkles size={14} />} onClick={() => setLeadOpen(true)}>Request an upgrade</Button>
          </div>
        )}
      >
        <ul className="flex flex-col gap-2">
          {PREMIUM_POINTS.map((point) => (
            <li key={point} className="flex gap-2 items-start">
              <Check size={15} className="text-status-success shrink-0 mt-0.5" />
              <span className="text-[13px] text-brand-body">{point}</span>
            </li>
          ))}
        </ul>
        {browserOnly && (
          <p className="text-[12px] text-brand-muted mt-4">
            Pilot codes are redeemed with a company account on the IINVTY server, not in this browser trial.
          </p>
        )}
      </Modal>
      <LeadGateModal
        isOpen={leadOpen}
        onClose={() => { setLeadOpen(false); onClose(); }}
        onSuccess={() => { setLeadOpen(false); onClose(); }}
        actionType="premium"
        title="Request an upgrade"
        description="Tell us who you are and we will get back to you about Premium for your company."
      />
    </>
  );
};
