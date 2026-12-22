/** Settings, Team: members, roles and invitation links (Premium; admins act). */
import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Trash2, Link2, Sparkles, LogOut } from 'lucide-react';
import { Button } from '../ui/Button';
import { usePlan } from '../../context/PlanContext';
import { useGHG } from '../../context/GHGContext';
import { appUrl, Invitation, Member, orgService, OrgRole } from '../../services/orgService';
import { ConfirmDialog, SectionHeader, SettingsPanel, SettingsRow, fieldClass } from './SettingsKit';

const ROLE_TEXT: Record<OrgRole, string> = {
  admin: 'Everything, including company details, team and pilot codes.',
  analyst: 'Enters and edits the inventory.',
  reviewer: 'Views the inventory; cannot change it.',
};

const ROLE_LABEL: Record<OrgRole, string> = { admin: 'Admin', analyst: 'Analyst', reviewer: 'Reviewer' };

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
}

export const TeamSection: React.FC<{ headingId: string }> = ({ headingId }) => {
  const { role, can, askUpgrade, browserOnly } = usePlan();
  const { currentUser, addToast } = useGHG();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [newRole, setNewRole] = useState<OrgRole>('analyst');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = role === 'admin';

  const load = useCallback(async () => {
    if (browserOnly) return;
    try {
      const res = await orgService.members();
      setMembers(res.members);
      setInvites(res.invitations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The team could not be loaded.');
    } finally {
      setLoaded(true);
    }
  }, [browserOnly]);

  useEffect(() => { void load(); }, [load]);

  const header = (
    <SectionHeader
      id={headingId}
      title="Team"
      description="Colleagues work on one shared inventory. Roles decide who can change what."
    />
  );

  if (browserOnly) {
    return (
      <div className="space-y-6">
        {header}
        <SettingsPanel data-testid="team-card">
          <div className="py-5 text-[14px] text-brand-body leading-relaxed">
            The browser trial is for one person. Colleagues work together with a company account on the IINVTY server.
          </div>
        </SettingsPanel>
      </div>
    );
  }

  const act = async (fn: () => Promise<unknown>, done: string): Promise<boolean> => {
    setError(null);
    try { await fn(); addToast('success', done); await load(); return true; } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.');
      return false;
    }
  };

  const invite = async () => {
    if (!can('team')) { askUpgrade('team'); return; }
    setError(null);
    setCreating(true);
    try {
      const res = await orgService.invite(newRole, email.trim() || undefined);
      setLink(`${appUrl()}/?page=join&invite=${encodeURIComponent(res.invitation.token)}`);
      setEmail('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invitation could not be created.');
    } finally {
      setCreating(false);
    }
  };

  const removingSelf = removing?.userId === currentUser?.id;
  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    const ok = await act(() => orgService.removeMember(removing.userId), removingSelf ? 'You left the company' : 'Member removed');
    setBusy(false);
    setRemoving(null);
    if (ok && removingSelf) window.location.reload();
  };

  return (
    <div className="space-y-6">
      {header}

      <SettingsPanel
        data-testid="team-card"
        title="Members"
        description={loaded ? `${members.length} ${members.length === 1 ? 'person' : 'people'} in your company.` : 'Loading…'}
        aside={!can('team') ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
            <Sparkles size={12} /> Premium
          </span>
        ) : undefined}
      >
        <ul className="-mx-5 sm:-mx-6 divide-y divide-border">
          {members.map((m) => {
            const self = m.userId === currentUser?.id;
            return (
              <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 sm:px-6 py-3 hover:bg-surface/60 transition-colors">
                <div className="w-9 h-9 rounded-full bg-surface-sunken text-brand-heading flex items-center justify-center text-[13px] font-semibold flex-shrink-0" aria-hidden>
                  {initials(m.name)}
                </div>
                <div className="flex-1 min-w-[160px]">
                  <p className="text-[14px] font-medium text-brand-heading">
                    {m.name}{self && <span className="ml-1.5 text-[12px] font-normal text-brand-muted">(you)</span>}
                  </p>
                  <p className="text-[13px] text-brand-muted truncate">{m.email ?? 'Phone sign-in'}</p>
                </div>
                {isAdmin && !self ? (
                  <select
                    aria-label={`Role for ${m.name}`}
                    value={m.role}
                    onChange={(e) => act(() => orgService.setRole(m.userId, e.target.value as OrgRole), 'Role changed')}
                    className={`${fieldClass} !w-auto !h-9 text-[13px]`}
                  >
                    <option value="admin">Admin</option>
                    <option value="analyst">Analyst</option>
                    <option value="reviewer">Reviewer</option>
                  </select>
                ) : (
                  <span className="text-[12px] font-medium text-brand-body bg-surface border border-border rounded-md px-2 py-1">{ROLE_LABEL[m.role]}</span>
                )}
                {(isAdmin || self) && members.length > 1 && (
                  <button
                    type="button"
                    className="w-9 h-9 rounded-md flex items-center justify-center text-brand-muted hover:text-red-700 hover:bg-red-50 transition-colors"
                    aria-label={self ? 'Leave the company' : `Remove ${m.name}`}
                    title={self ? 'Leave the company' : `Remove ${m.name}`}
                    onClick={() => setRemoving(m)}
                  >
                    {self ? <LogOut size={15} /> : <Trash2 size={15} />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {error && <p role="alert" className="py-3 text-[13px] text-status-danger">{error}</p>}
      </SettingsPanel>

      {isAdmin && (
        <SettingsPanel
          title="Invite a colleague"
          description="Create a link and send it yourself; IINVTY does not email it yet. A link works once and expires after 7 days."
        >
          <SettingsRow label="Email" htmlFor="invite-email" description="Optional. Limits the link to that address.">
            <input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className={fieldClass}
            />
          </SettingsRow>
          <SettingsRow label="Role" htmlFor="invite-role" description={ROLE_TEXT[newRole]}>
            <div className="flex flex-col sm:flex-row gap-2">
              <select id="invite-role" value={newRole} onChange={(e) => setNewRole(e.target.value as OrgRole)} className={fieldClass}>
                <option value="analyst">Analyst</option>
                <option value="reviewer">Reviewer</option>
                <option value="admin">Admin</option>
              </select>
              <Button onClick={invite} disabled={creating} leftIcon={<Link2 size={15} />} className="sm:flex-shrink-0">
                {creating ? 'Creating…' : 'Create link'}
              </Button>
            </div>
          </SettingsRow>
          {link && (
            <div className="py-4">
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-md border border-blue-200 bg-blue-50/60">
                <code className="flex-1 min-w-0 break-all text-[12.5px] text-brand-heading" data-testid="invite-link">{link}</code>
                <Button size="sm" variant="secondary" leftIcon={<Copy size={13} />}
                  onClick={() => { void navigator.clipboard?.writeText(link); addToast('success', 'Invitation link copied'); }}>
                  Copy
                </Button>
              </div>
            </div>
          )}
          {invites.length > 0 && (
            <SettingsRow label="Open invitations" stacked>
              <ul className="rounded-md border border-border divide-y divide-border">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[13px]">
                    <span className="text-brand-body">
                      <span className="font-medium text-brand-heading">{i.email ?? 'Anyone with the link'}</span>
                      <span className="text-brand-muted"> · {ROLE_LABEL[i.role]} · expires {new Date(i.expiresAt).toLocaleDateString()}</span>
                    </span>
                    <Button size="sm" variant="ghost" className="!text-red-700 hover:!bg-red-50"
                      onClick={() => act(() => orgService.revokeInvite(i.id), 'Invitation withdrawn')}>
                      Withdraw
                    </Button>
                  </li>
                ))}
              </ul>
            </SettingsRow>
          )}
        </SettingsPanel>
      )}

      <ConfirmDialog
        open={removing !== null}
        title={removingSelf ? 'Leave this company?' : `Remove ${removing?.name ?? ''}?`}
        body={removingSelf
          ? 'You will start again on your own, on the Free plan. The company inventory stays with the company.'
          : `${removing?.name ?? 'They'} will lose access to the company inventory. You can invite them again later.`}
        confirmLabel={removingSelf ? 'Leave company' : 'Remove member'}
        busy={busy}
        onConfirm={() => { void confirmRemove(); }}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
};
