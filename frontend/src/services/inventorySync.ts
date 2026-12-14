/**
 * Keeps a server account's inventory in step with its company's copy on the
 * server. The browser stays the working copy (the app reads and writes
 * localStorage exactly as before); what is sent and received is exactly the
 * backup file (createBackup / restoreBackup), so the saved format does not change.
 */
import { BACKED_UP_KEYS, createBackup, restoreBackup } from './backupService';

export const SYNC_KEY = 'INVTY_SYNC_V1';
export const PRE_SYNC_BACKUP_KEY = 'INVTY_PRE_SYNC_BACKUP_V1';

export interface SyncMeta {
  userId: string;
  orgId: string;
  /** Server version this browser last loaded or saved. */
  version: number;
  /** The entries as last loaded or saved, to tell whether anything changed since. */
  lastEntries: string;
}

export function readMeta(): SyncMeta | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
    if (raw && typeof raw.userId === 'string' && typeof raw.orgId === 'string' && Number.isInteger(raw.version)
      && typeof raw.lastEntries === 'string') return raw;
  } catch { /* none */ }
  return null;
}

export function writeMeta(meta: SyncMeta): void {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(meta)); } catch { /* storage blocked */ }
}

/** The inventory entries as one comparable string. */
export function localEntries(): string {
  const entries = createBackup().entries;
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(entries).sort()) sorted[key] = entries[key];
  return JSON.stringify(sorted);
}

export function entriesOf(payload: string): string {
  try {
    const entries = JSON.parse(payload).entries ?? {};
    const sorted: Record<string, string> = {};
    for (const key of Object.keys(entries).sort()) sorted[key] = entries[key];
    return JSON.stringify(sorted);
  } catch {
    return '';
  }
}

/** True when this browser holds no inventory worth keeping. */
export function localIsEmpty(): boolean {
  try {
    const rows = ['_S1', '_S2', '_S3', '_METHODS'].some((suffix) => {
      const raw = localStorage.getItem(`INVTY_GHG_INVENTORY_DATA_V2${suffix}`);
      if (!raw) return false;
      try { const parsed = JSON.parse(raw); return Array.isArray(parsed) && parsed.length > 0; } catch { return true; }
    });
    return !rows && localStorage.getItem('INVTY_GHG_INVENTORY_DATA_V2_SETUP') !== 'done';
  } catch {
    return true;
  }
}

/**
 * Replaces this browser's inventory with a saved one. Keys absent from the
 * saved copy are removed, so nothing from another inventory is left behind.
 * What was here before is kept as a backup the user can download from Settings.
 * Throws (and changes nothing) when the saved copy is not a valid backup.
 */
export function replaceInventory(payload: string): void {
  const parsed = JSON.parse(payload);
  if (!localIsEmpty() && entriesOf(payload) !== localEntries()) {
    try { localStorage.setItem(PRE_SYNC_BACKUP_KEY, JSON.stringify(createBackup())); } catch { /* too big to keep */ }
  }
  const before: Record<string, string | null> = {};
  for (const key of BACKED_UP_KEYS) {
    try { before[key] = localStorage.getItem(key); } catch { before[key] = null; }
  }
  const keep = new Set(Object.keys(parsed.entries ?? {}));
  try {
    for (const key of BACKED_UP_KEYS) if (!keep.has(key)) localStorage.removeItem(key);
    restoreBackup(parsed);
  } catch (err) {
    // Put back exactly what was there.
    for (const key of BACKED_UP_KEYS) {
      try {
        if (before[key] === null) localStorage.removeItem(key); else localStorage.setItem(key, before[key]!);
      } catch { /* best effort */ }
    }
    throw err;
  }
}

export function backupPayload(): string {
  return JSON.stringify(createBackup());
}
