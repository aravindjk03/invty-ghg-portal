/** Settings, Team: members, roles and invitation links (Premium; admins act). */
import React, { useCallback, useEffect, useState } from 'react';
import { Users, Copy, Trash2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { usePlan } from '../../context/PlanContext';
import { useGHG } from '../../context/GHGContext';
import { appUrl, Invitation, Member, orgService, OrgRole } from '../../services/orgService';

const ROLE_TEXT: Record<OrgRole, string> = {
  admin: 'Admin: everything, including company details, team and pilot codes',
  analyst: 'Analyst: enters and edits the inventory',
  reviewer: 'Reviewer: views the inventory, cannot change it',
};

export const TeamCard: React.FC = () => {
  const { role, can, askUpgrade, browserOnly } = usePlan();
  const { currentUser, addToast } = useGHG();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [newRole, setNewRole] = useState<OrgRole>('analyst');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = role === 'admin';

  const load = useCallback(async () => {
    if (browserOnly) return;
    try {
      const res = await orgService.members();
      setMembers(res.members);
      setInvites(res.invitations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The team could not be loaded.');
    }
  }, [browserOnly]);

  useEffect(() => { void load(); }, [load]);

  if (browserOnly) {
    return (
      <Card className="p-6 bg-surface-raised border border-border shadow-nm-raised">
        <div className="flex items-center gap-2 mb-2"><Users size={18} className="text-brand-primary" /><h2 className="text-base font-bold text-brand-heading">Team</h2></div>
        <p className="text-[13px] text-brand-body">Colleagues work on one shared inventory with a company account on the IINVTY server. The browser trial is for one person.</p>
      </Card>
    );
  }

  const invite = async () => {
    if (!can('team')) { askUpgrade('team'); return; }
    setError(null);
    try {
      const res = await orgService.invite(newRole, email.trim() || undefined);
      setLink(`${appUrl()}/?page=join&invite=${encodeURIComponent(res.invitation.token)}`);
      setEmail('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invitation could not be created.');
    }
  };

  const act = async (fn: () => Promise<unknown>, done: string): Promise<boolean> => {
    setError(null);
    try { await fn(); addToast('success', done); await load(); return true; } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.');
      return false;
    }
  };

  return (
    <Card className="p-6 bg-surface-raised border border-border shadow-nm-raised" data-testid="team-card">
      <div className="flex items-center gap-2 mb-4">
        <Users size={18} className="text-brand-primary" />
        <h2 className="text-base font-bold text-brand-heading">Team</h2>
        {!can('team') && <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#8A5A00] bg-[#FFF3D6] px-2 py-0.5 rounded-full">Premium</span>}
      </div>

      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
            <div className="flex-1 min-w-[180px]">
              <p className="text-[13px] font-semibold text-brand-heading">{m.name}{m.userId === currentUser?.id ? ' (you)' : ''}</p>
              <p className="text-[11px] text-brand-muted">{m.email ?? 'Phone sign-in'}</p>
            </div>
            {isAdmin && m.userId !== currentUser?.id ? (
              <select
                aria-label={`Role for ${m.name}`}
                value={m.role}
                onChange={(e) => act(() => orgService.setRole(m.userId, e.target.value as OrgRole), 'Role changed')}
                className="h-8 px-2 rounded-lg border border-border bg-surface text-[12px]"
              >
                <option value="admin">Admin</option>
                <option value="analyst">Analyst</option>
                <option value="reviewer">Reviewer</option>
              </select>
            ) : (
              <span className="text-[11.5px] font-semibold text-brand-body capitalize">{m.role}</span>
            )}
            {(isAdmin || m.userId === currentUser?.id) && members.length > 1 && (
              <button
                type="button"
                className="p-1.5 text-brand-muted hover:text-red-600"
                aria-label={m.userId === currentUser?.id ? 'Leave the company' : `Remove ${m.name}`}
                onClick={() => {
                  const self = m.userId === currentUser?.id;
                  if (!window.confirm(self ? 'Leave this company? You will start again on your own, on the Free plan.' : `Remove ${m.name} from the company?`)) return;
                  void act(() => orgService.removeMember(m.userId), self ? 'You left the company' : 'Member removed')
                    .then((ok) => { if (ok && self) window.location.reload(); });
                }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>

      {isAdmin && (
        <div className="mt-4">
          <h3 className="text-xs font-bold text-brand-heading mb-2">Invite a colleague</h3>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
            <input
              type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="Their work email (optional: limits the link to that address)"
              className="h-10 px-3 rounded-lg border border-border bg-surface text-sm"
            />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as OrgRole)} className="h-10 px-2 rounded-lg border border-border bg-surface text-sm" aria-label="Role">
              <option value="analyst">Analyst</option>
              <option value="reviewer">Reviewer</option>
              <option value="admin">Admin</option>
            </select>
            <Button size="sm" onClick={invite}>Create invitation link</Button>
          </div>
          <p className="text-[11px] text-brand-muted mt-1.5">{ROLE_TEXT[newRole]}. Links work once and expire after 7 days. Send it yourself: IINVTY does not email it yet.</p>
          {link && (
            <div className="mt-3 flex flex-wrap items-center gap-2 p-3 rounded-lg border border-blue-200 bg-blue-50/60">
              <code className="flex-1 min-w-0 break-all text-[11.5px]" data-testid="invite-link">{link}</code>
              <Button size="sm" variant="secondary" leftIcon={<Copy size={13} />}
                onClick={() => { void navigator.clipboard?.writeText(link); addToast('success', 'Invitation link copied'); }}>
                Copy
              </Button>
            </div>
          )}
          {invites.length > 0 && (
            <ul className="mt-3 text-[12px] text-brand-body">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 py-1">
                  <span>{i.email ?? 'Anyone with the link'} · {i.role} · expires {new Date(i.expiresAt).toLocaleDateString()}</span>
                  <button type="button" className="text-red-600 text-[11.5px] hover:underline" onClick={() => act(() => orgService.revokeInvite(i.id), 'Invitation withdrawn')}>Withdraw</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-[12px] text-status-danger mt-3">{error}</p>}
    </Card>
  );
};
