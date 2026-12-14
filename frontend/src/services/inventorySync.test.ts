import { describe, it, expect, beforeEach, vi } from 'vitest';
import { entriesOf, localEntries, localIsEmpty, PRE_SYNC_BACKUP_KEY, replaceInventory } from './inventorySync';

const P = 'INVTY_GHG_INVENTORY_DATA_V2';
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
});

const saved = (entries: Record<string, string>) => JSON.stringify({ version: 3, exportedAt: '2026-12-01T00:00:00Z', entries });

describe('company inventory sync', () => {
  it('an empty browser is empty; one with rows or a finished setup is not', () => {
    expect(localIsEmpty()).toBe(true);
    store.set(`${P}_S1`, '[]');
    expect(localIsEmpty()).toBe(true);
    store.set(`${P}_S1`, '[{"id":"a"}]');
    expect(localIsEmpty()).toBe(false);
    store.clear();
    store.set(`${P}_SETUP`, 'done');
    expect(localIsEmpty()).toBe(false);
  });

  it('loads the company copy exactly, removes keys it does not have, and keeps the earlier copy', () => {
    store.set(`${P}_S1`, '[{"id":"mine"}]');
    store.set(`${P}_S3`, '[{"id":"old-s3"}]');
    const payload = saved({ [`${P}_S1`]: '[{"id":"company"}]', [`${P}_BOUNDARY`]: 'Equity share' });
    replaceInventory(payload);
    expect(store.get(`${P}_S1`)).toBe('[{"id":"company"}]');
    expect(store.get(`${P}_BOUNDARY`)).toBe('Equity share');
    expect(store.has(`${P}_S3`)).toBe(false);
    expect(localEntries()).toBe(entriesOf(payload));
    const kept = JSON.parse(store.get(PRE_SYNC_BACKUP_KEY)!);
    expect(kept.entries[`${P}_S3`]).toBe('[{"id":"old-s3"}]');
  });

  it('changes nothing when the saved copy is not readable', () => {
    store.set(`${P}_S1`, '[{"id":"mine"}]');
    expect(() => replaceInventory(saved({ [`${P}_S1`]: '{"not":"an array"}' }))).toThrow();
    expect(store.get(`${P}_S1`)).toBe('[{"id":"mine"}]');
    expect(() => replaceInventory('not json')).toThrow();
    expect(store.get(`${P}_S1`)).toBe('[{"id":"mine"}]');
  });
});
