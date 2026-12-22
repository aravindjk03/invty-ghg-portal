/**
 * Saves a server account's inventory to its company, and loads the company's
 * copy when it is newer. Not used in the browser trial. See services/inventorySync.ts.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CloudOff, CloudUpload, Check, AlertTriangle } from 'lucide-react';
import { Button } from './ui/Button';
import { OrgApiError, orgService } from '../services/orgService';
import {
  backupPayload, entriesOf, localEntries, localIsEmpty, readMeta, replaceInventory, writeMeta,
} from '../services/inventorySync';
import { usePlan } from '../context/PlanContext';

type Status = 'idle' | 'loading' | 'saving' | 'saved' | 'offline' | 'conflict' | 'locked' | 'read-only';

const TICK_MS = 2000;

export const InventorySync: React.FC<{ userId: string; orgId: string; role: string }> = ({ userId, orgId, role }) => {
  const [status, setStatus] = useState<Status>('loading');
  const [conflictBy, setConflictBy] = useState<string | null>(null);
  const ready = useRef(false);
  const lastSeen = useRef<string | null>(null);
  const blocked = useRef<string | null>(null);
  const busy = useRef(false);
  const { askUpgrade } = usePlan();

  const applyServer = useCallback((payload: string, version: number) => {
    replaceInventory(payload);
    writeMeta({ userId, orgId, version, lastEntries: entriesOf(payload) });
    window.location.reload();
  }, [userId, orgId]);

  /** First load: decide whose copy wins. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { inventory } = await orgService.loadInventory();
        if (cancelled) return;
        const meta = readMeta();
        const mine = meta && meta.userId === userId && meta.orgId === orgId ? meta : null;
        // Same person, different company: they have just joined one. What is in
        // this browser belonged to their old company, which had no saved copy
        // (joining is refused otherwise), so open the new company's inventory.
        // replaceInventory keeps the earlier copy for download in Settings.
        const switchedCompany = !!meta && meta.userId === userId && meta.orgId !== orgId;
        const local = localEntries();
        if (!inventory) {
          writeMeta({ userId, orgId, version: 0, lastEntries: localIsEmpty() ? local : '' });
        } else if (entriesOf(inventory.payload) === local) {
          writeMeta({ userId, orgId, version: inventory.version, lastEntries: local });
        } else if (localIsEmpty() || switchedCompany || (mine && mine.lastEntries === local)) {
          // Nothing here that the server lacks: take the company's copy.
          applyServer(inventory.payload, inventory.version);
          return;
        } else if (mine && mine.version === inventory.version) {
          // Only this browser has changed since the last save: carry on saving.
        } else {
          setConflictBy(inventory.updatedBy);
          setStatus('conflict');
          ready.current = true;
          return;
        }
        ready.current = true;
        setStatus('idle');
      } catch (err) {
        if (cancelled) return;
        ready.current = true;
        setStatus(err instanceof OrgApiError && err.status === 0 ? 'offline' : 'idle');
      }
    })();
    return () => { cancelled = true; };
  }, [userId, orgId, applyServer]);

  /** Autosave: when the inventory has been still for one tick and differs from the last save. */
  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (!ready.current || busy.current) return;
      if (status === 'conflict' || status === 'read-only') return;
      const now = localEntries();
      const settled = now === lastSeen.current;
      lastSeen.current = now;
      const meta = readMeta();
      if (!settled || !meta || meta.userId !== userId || meta.orgId !== orgId) return;
      if (now === meta.lastEntries || now === blocked.current) return;
      if (role === 'reviewer') { setStatus('read-only'); return; }
      busy.current = true;
      setStatus('saving');
      try {
        const saved = await orgService.saveInventory(backupPayload(), meta.version);
        writeMeta({ ...meta, version: saved.version, lastEntries: now });
        blocked.current = null;
        setStatus('saved');
      } catch (err) {
        if (err instanceof OrgApiError && err.code === 'STALE_VERSION') {
          const latest = await orgService.loadInventory().catch(() => null);
          setConflictBy(latest?.inventory?.updatedBy ?? null);
          setStatus('conflict');
        } else if (err instanceof OrgApiError && err.code === 'PREMIUM_REQUIRED') {
          blocked.current = now;
          setStatus('locked');
          askUpgrade((err.detail.feature as any) ?? 'scope3');
        } else if (err instanceof OrgApiError && err.code === 'READ_ONLY_ROLE') {
          setStatus('read-only');
        } else {
          setStatus('offline');
        }
      } finally {
        busy.current = false;
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [status, userId, orgId, role, askUpgrade]);

  const reload = async () => {
    const latest = await orgService.loadInventory().catch(() => null);
    if (latest?.inventory) applyServer(latest.inventory.payload, latest.inventory.version);
  };

  const keepMine = async () => {
    const latest = await orgService.loadInventory().catch(() => null);
    const meta = readMeta();
    if (!meta) return;
    writeMeta({ ...meta, version: latest?.inventory?.version ?? 0, lastEntries: '' });
    setStatus('idle');
  };

  if (status === 'conflict') {
    return (
      <div role="alert" className="print:hidden fixed bottom-[calc(var(--bottombar-h,0px)+16px)] left-4 right-4 sm:right-auto sm:max-w-md z-toast rounded-lg border border-amber-200 bg-amber-50 shadow-nm-raised-lg p-4">
        <div className="flex gap-2 items-start">
          <AlertTriangle size={18} className="text-amber-800 shrink-0 mt-0.5" />
          <div className="text-[13px] text-brand-body">
            <strong>A newer version was saved{conflictBy ? ` by ${conflictBy}` : ' by a colleague'}.</strong>{' '}
            Your changes in this browser have not been saved to the company yet.
            Loading the saved version keeps a copy of yours, which you can download from Settings, Your data.
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3 justify-end">
          <Button size="sm" variant="ghost" onClick={keepMine}>Keep mine and overwrite</Button>
          <Button size="sm" onClick={reload}>Load the saved version</Button>
        </div>
      </div>
    );
  }

  const chip: Partial<Record<Status, { icon: React.ReactNode; text: string }>> = {
    saving: { icon: <CloudUpload size={13} />, text: 'Saving to your company…' },
    saved: { icon: <Check size={13} />, text: 'Saved to your company' },
    offline: { icon: <CloudOff size={13} />, text: 'Not saved to the server yet. Kept in this browser; will retry.' },
    locked: { icon: <AlertTriangle size={13} />, text: 'Not saved: Scope 3 and Methods are read-only on Free. Undo that change to keep saving.' },
    'read-only': { icon: <AlertTriangle size={13} />, text: 'Reviewer: your changes are not saved to the company.' },
  };
  const shown = chip[status];
  if (!shown) return null;
  return (
    <div aria-live="polite" data-testid="sync-status"
      className="print:hidden fixed bottom-[calc(var(--bottombar-h,0px)+12px)] left-3 z-toast flex items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 py-1 text-[12px] text-brand-muted shadow-nm-raised-lg max-w-[calc(100vw-24px)]">
      {shown.icon}<span>{shown.text}</span>
    </div>
  );
};
