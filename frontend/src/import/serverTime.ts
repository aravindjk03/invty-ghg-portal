/**
 * Today's date for the import, taken from the server's clock rather than this
 * computer's, so a wrongly set PC clock cannot let a future-dated line through.
 * Falls back to this computer's date, and says so, when the server cannot be reached.
 */
import { env } from '../config/env';
import type { LogDate } from './dates';

export interface Today {
  date: LogDate;
  fromServer: boolean;
}

const asLogDate = (when: Date): LogDate => ({
  year: when.getFullYear(), month: when.getMonth() + 1, day: when.getDate(),
});

/** The API's /health address: the API base with its /v1 removed. */
export const healthUrl = (base: string = env.API_BASE_URL): string =>
  `${base.replace(/\/+$/, '').replace(/\/v1$/, '')}/health`;

export async function fetchToday(fetcher: typeof fetch = fetch): Promise<Today> {
  try {
    const response = await fetcher(healthUrl(), { signal: AbortSignal.timeout(8000) });
    const body = await response.json().catch(() => null);
    const stamp = body?.timestamp ?? response.headers.get('date');
    const when = stamp ? new Date(stamp) : undefined;
    if (when && !Number.isNaN(when.getTime())) return { date: asLogDate(when), fromServer: true };
  } catch {
    // unreachable: fall through to this computer's clock
  }
  return { date: asLogDate(new Date()), fromServer: false };
}
