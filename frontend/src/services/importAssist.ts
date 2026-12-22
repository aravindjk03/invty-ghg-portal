/**
 * The import assistant, as seen from the page.
 *
 * Calls the IINVTY AI service with the signed-in session. The service holds the
 * provider key; the person uploading never supplies, sees or needs one, and
 * there is no "enter a key" fallback. Any failure (no server, not signed in,
 * busy, not set up) returns `unavailable`, and the upload keeps the reading the
 * standard rules made.
 */
import { env } from '../config/env';
import type { HelpRequest, SheetHelp, UploadHelp } from '../import/autoImport';
import { FIELDS, type ColumnMapping, type Field } from '../import/detect';
import { authService } from './authService';

const TIMEOUT_MS = 30000;

export type AssistOutcome =
  | { help: UploadHelp }
  | { unavailable: 'no-account' | 'no-server' | 'busy' | 'failed' };

interface SheetOut {
  id: string;
  header_row: number | null;
  columns: Partial<Record<string, number>>;
  labels: Record<string, string>;
}

/** Can this person get AI help at all? A browser trial has no server account. */
export function assistAvailable(): boolean {
  const token = authService.getToken();
  return Boolean(env.PCF_API_BASE_URL) && Boolean(token) && !authService.isTrialSession();
}

/** Keeps only fields this import knows and column numbers that are whole and not negative. */
function toHelp(sheet: SheetOut): SheetHelp {
  const columns: ColumnMapping = {};
  FIELDS.forEach((field: Field) => {
    const col = sheet.columns?.[field];
    if (typeof col === 'number' && Number.isInteger(col) && col >= 0) columns[field] = col;
  });
  const labels: Record<string, string> = {};
  Object.entries(sheet.labels ?? {}).forEach(([label, key]) => {
    if (typeof label === 'string' && typeof key === 'string') labels[label] = key;
  });
  const headerRow = typeof sheet.header_row === 'number' && sheet.header_row >= 0 ? sheet.header_row : undefined;
  return { headerRow, columns, labels };
}

export async function askImportAssist(request: HelpRequest): Promise<AssistOutcome> {
  if (!env.PCF_API_BASE_URL) return { unavailable: 'no-server' };
  const token = authService.getToken();
  if (!token || authService.isTrialSession()) return { unavailable: 'no-account' };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${env.PCF_API_BASE_URL.replace(/\/$/, '')}/v1/import/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (response.status === 401) return { unavailable: 'no-account' };
    if (response.status === 429) return { unavailable: 'busy' };
    if (!response.ok) return { unavailable: 'failed' };
    const data = (await response.json()) as { sheets?: SheetOut[] };
    const help: UploadHelp = new Map();
    const asked = new Set(request.sheets.map((sheet) => sheet.id));
    (data.sheets ?? []).forEach((sheet) => {
      if (sheet && asked.has(sheet.id)) help.set(sheet.id, toHelp(sheet));
    });
    return { help };
  } catch {
    return { unavailable: 'failed' };
  } finally {
    window.clearTimeout(timer);
  }
}

export const UNAVAILABLE_TEXT: Record<'no-account' | 'no-server' | 'busy' | 'failed', string> = {
  'no-account': 'AI help needs a company account; this upload was read with the standard rules.',
  'no-server': 'AI help is not available on this site; this upload was read with the standard rules.',
  busy: 'AI help has been used a lot this hour; this upload was read with the standard rules.',
  failed: 'AI help could not be reached; this upload was read with the standard rules.',
};
