import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  browserPlan, BROWSER_TRIAL_DAYS, captureLinkFromUrl, clearPendingLink, normaliseCode, pendingLink, PLAN_KEY,
  requirePremium, setPlanCheck,
} from './planStore';
import { pillText, reminderDue } from '../components/PlanStatus';

const DAY = 86_400_000;

function stubStorage(name: 'localStorage' | 'sessionStorage') {
  const store = new Map<string, string>();
  vi.stubGlobal(name, {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  return store;
}

describe('browser trial plan', () => {
  let local: Map<string, string>;
  beforeEach(() => { local = stubStorage('localStorage'); });

  it('starts a 7-day Premium trial the first time and keeps the start date', () => {
    const t0 = Date.parse('2026-12-01T10:00:00Z');
    const first = browserPlan(t0);
    expect(first.plan).toBe('trial');
    expect(first.daysLeft).toBe(BROWSER_TRIAL_DAYS);
    expect(first.features).toContain('scope3');
    expect(JSON.parse(local.get(PLAN_KEY)!).trialStartedAt).toBe('2026-12-01T10:00:00.000Z');

    const later = browserPlan(t0 + 6.5 * DAY);
    expect(later.plan).toBe('trial');
    expect(later.daysLeft).toBe(1);
    expect(later.startsAt).toBe(first.startsAt);
  });

  it('is Free once the 7 days are over, with nothing unlocked', () => {
    const t0 = Date.parse('2026-12-01T10:00:00Z');
    browserPlan(t0);
    const after = browserPlan(t0 + 7 * DAY + 1);
    expect(after.plan).toBe('free');
    expect(after.features).toEqual([]);
    expect(after.daysLeft).toBe(0);
  });

  it('does not accept a start date in the future or an unreadable one', () => {
    const now = Date.parse('2026-12-10T00:00:00Z');
    local.set(PLAN_KEY, JSON.stringify({ trialStartedAt: '2030-01-01T00:00:00Z' }));
    expect(browserPlan(now).startsAt).toBe(new Date(now).toISOString());
    local.set(PLAN_KEY, '{not json');
    expect(browserPlan(now).plan).toBe('trial');
  });
});

describe('codes and links', () => {
  beforeEach(() => { stubStorage('sessionStorage'); });

  it('normalises however a code is typed', () => {
    expect(normaliseCode('iinvty abcd efgh jkmn')).toBe('IINVTY-ABCD-EFGH-JKMN');
    expect(normaliseCode('ABCDEFGHJKMN')).toBe('IINVTY-ABCD-EFGH-JKMN');
    expect(normaliseCode('IINVTY-ABCD-EFGH')).toBe('');
    expect(normaliseCode('')).toBe('');
  });

  it('keeps a redeem or invite link through sign-in, and nothing else', () => {
    expect(captureLinkFromUrl('?page=redeem&code=IINVTY-ABCD-EFGH-JKMN')).toEqual({ kind: 'redeem', value: 'IINVTY-ABCD-EFGH-JKMN' });
    expect(pendingLink()).toEqual({ kind: 'redeem', value: 'IINVTY-ABCD-EFGH-JKMN' });
    clearPendingLink();
    expect(pendingLink()).toBeNull();
    expect(captureLinkFromUrl('?page=join&invite=tok_123')).toEqual({ kind: 'invite', value: 'tok_123' });
    clearPendingLink();
    expect(captureLinkFromUrl('?page=scope-1')).toBeNull();
    expect(captureLinkFromUrl('?page=redeem')).toBeNull();
    expect(pendingLink()).toBeNull();
  });
});

describe('requirePremium', () => {
  it('allows what the plan includes and otherwise asks the page to explain Premium', () => {
    const events: string[] = [];
    vi.stubGlobal('window', { dispatchEvent: (e: CustomEvent) => { events.push(e.detail.feature); return true; } });
    vi.stubGlobal('CustomEvent', class { type: string; detail: any; constructor(t: string, i: any) { this.type = t; this.detail = i.detail; } });
    setPlanCheck((f) => f !== 'xlsx');
    expect(requirePremium('scope3')).toBe(true);
    expect(requirePremium('xlsx')).toBe(false);
    expect(events).toEqual(['xlsx']);
    setPlanCheck(() => true);
  });
});

describe('plan pill and reminders', () => {
  it('says the plan and days left', () => {
    expect(pillText('trial', 5)).toBe('Premium trial · 5 days left');
    expect(pillText('pilot', 41)).toBe('Pilot · 41 days left');
    expect(pillText('pilot', 1)).toBe('Pilot · 1 day left');
    expect(pillText('premium', null)).toBe('Premium');
    expect(pillText('free', null)).toBe('Free');
    expect(pillText('unknown', null)).toBe('');
  });

  it('reminds at 7, 3 and 1 days left', () => {
    expect(reminderDue(30)).toBeNull();
    expect(reminderDue(8)).toBeNull();
    expect(reminderDue(7)).toBe(7);
    expect(reminderDue(4)).toBe(7);
    expect(reminderDue(3)).toBe(3);
    expect(reminderDue(2)).toBe(3);
    expect(reminderDue(1)).toBe(1);
    expect(reminderDue(0)).toBeNull();
    expect(reminderDue(null)).toBeNull();
  });
});
