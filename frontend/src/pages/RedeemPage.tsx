/**
 * Redeem a pilot code (?page=redeem&code=…) or join a company (?page=join&invite=…).
 * Signed out, App keeps the link (planStore.captureLinkFromUrl) through sign-in
 * and comes back here.
 */
import React, { useState } from 'react';
import { Gift, Users, CheckCircle2 } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { usePlan } from '../context/PlanContext';
import { OrgApiError, orgService } from '../services/orgService';
import { clearPendingLink, normaliseCode, pendingLink } from '../services/planStore';
import { authService } from '../services/authService';
import { writeMeta } from '../services/inventorySync';

function clearQuery() {
  try { window.history.replaceState(null, '', window.location.pathname); } catch { /* ignore */ }
}

export const RedeemPage: React.FC<{ onNavigate: (page: string) => void; initialCode?: string; embedded?: boolean }> = ({
  onNavigate, initialCode, embedded,
}) => {
  const pending = pendingLink();
  const [code, setCode] = useState(initialCode ?? (pending?.kind === 'redeem' ? pending.value : ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ endsAt: string } | null>(null);
  const { refresh, role } = usePlan();
  const browserOnly = authService.isTrialSession();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const formatted = normaliseCode(code);
    if (!formatted) { setError('A code looks like IINVTY-XXXX-XXXX-XXXX.'); return; }
    setBusy(true);
    try {
      const res = await orgService.redeem(formatted);
      clearPendingLink();
      clearQuery();
      setDone({ endsAt: res.endsAt });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code could not be redeemed.');
    } finally {
      setBusy(false);
    }
  };

  const body = done ? (
    <div className="flex gap-3 items-start" data-testid="redeem-done">
      <CheckCircle2 size={22} className="text-status-success shrink-0" />
      <div>
        <h2 className="text-[16px] font-bold text-brand-heading">Your pilot has started</h2>
        <p className="text-[13px] text-brand-body mt-1">
          Your company has Premium until {new Date(done.endsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.
          Everyone in your company gets it.
        </p>
        {!embedded && <Button className="mt-4" onClick={() => onNavigate('scope-hub')}>Open my inventory</Button>}
      </div>
    </div>
  ) : browserOnly ? (
    <p className="text-[13px] text-brand-body">
      Pilot codes are redeemed with a company account on the IINVTY server, not in the browser trial.
      Sign up with your work email, then open the link again.
    </p>
  ) : role !== 'admin' ? (
    <p className="text-[13px] text-brand-body">Only a company admin can redeem a code. Ask your admin to redeem it in Settings, Plan &amp; usage.</p>
  ) : (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="text-[12.5px] font-semibold text-brand-heading" htmlFor="voucher-code">Pilot code</label>
      <input
        id="voucher-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="IINVTY-XXXX-XXXX-XXXX"
        autoComplete="off"
        spellCheck={false}
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[14px] tracking-wider uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {error && <p role="alert" className="text-[12.5px] text-status-danger">{error}</p>}
      <div><Button type="submit" disabled={busy}>{busy ? 'Redeeming…' : 'Redeem code'}</Button></div>
      <p className="text-[11.5px] text-brand-muted">A code works once and gives your whole company Premium for the length shown on your card.</p>
    </form>
  );

  if (embedded) return body;
  return (
    <div className="max-w-[640px] mx-auto w-full px-4 sm:px-6 py-10">
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Gift size={18} className="text-brand-primary" />
          <h1 className="text-[18px] font-bold text-brand-heading">Redeem a pilot code</h1>
        </div>
        {body}
      </Card>
    </div>
  );
};

export const JoinPage: React.FC<{ onNavigate: (page: string) => void }> = ({ onNavigate }) => {
  const pending = pendingLink();
  const token = pending?.kind === 'invite' ? pending.value : '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const browserOnly = authService.isTrialSession();

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await orgService.acceptInvite(token);
      clearPendingLink();
      // Mark this browser's inventory as the old company's, so the new
      // company's copy opens instead of a conflict (see InventorySync).
      const me = authService.getStoredUser();
      if (me) writeMeta({ userId: me.id, orgId: 'previous-company', version: 0, lastEntries: '' });
      // A new company means a new inventory: start the app again so it loads.
      window.location.replace(window.location.pathname);
    } catch (err) {
      setError(err instanceof OrgApiError || err instanceof Error ? err.message : 'The invitation could not be accepted.');
      setBusy(false);
    }
  };

  return (
    <div className="max-w-[640px] mx-auto w-full px-4 sm:px-6 py-10">
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <Users size={18} className="text-brand-primary" />
          <h1 className="text-[18px] font-bold text-brand-heading">Join your company on IINVTY</h1>
        </div>
        {browserOnly ? (
          <p className="text-[13px] text-brand-body">Invitations need a company account on the IINVTY server. Sign up, then open the link again.</p>
        ) : !token ? (
          <p className="text-[13px] text-brand-body">This link has no invitation in it. Ask your admin for a new link.</p>
        ) : (
          <>
            <p className="text-[13px] text-brand-body">
              You have been invited to work on your company&apos;s inventory. Accepting moves you into that company;
              you will see its inventory instead of your own.
            </p>
            {error && <p role="alert" className="text-[12.5px] text-status-danger mt-3">{error}</p>}
            <div className="flex gap-2 mt-4">
              <Button onClick={accept} disabled={busy}>{busy ? 'Joining…' : 'Accept invitation'}</Button>
              <Button variant="ghost" onClick={() => { clearPendingLink(); clearQuery(); onNavigate('scope-hub'); }}>Not now</Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};
