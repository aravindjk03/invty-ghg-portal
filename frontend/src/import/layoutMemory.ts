/**
 * Remembers how a spreadsheet layout was mapped, so the next file with the same
 * column headers is read the same way without asking again.
 *
 * Kept in this browser only. It holds column positions, never the file's data.
 */
import type { ColumnMapping } from './detect';

const KEY = 'iinvty_import_layouts_v1';
const LIMIT = 50;

type Store = Record<string, { mapping: ColumnMapping; savedAt: string }>;

function read(): Store {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recallLayout(signature: string): ColumnMapping | undefined {
  if (!signature) return undefined;
  return read()[signature]?.mapping;
}

export function rememberLayout(signature: string, mapping: ColumnMapping): void {
  if (!signature) return;
  try {
    const store = read();
    store[signature] = { mapping, savedAt: new Date().toISOString() };
    const keys = Object.keys(store).sort((a, b) => store[a].savedAt.localeCompare(store[b].savedAt));
    keys.slice(0, Math.max(0, keys.length - LIMIT)).forEach((key) => delete store[key]);
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // storage unavailable: the import still works, it just asks again next time
  }
}
