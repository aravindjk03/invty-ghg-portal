/**
 * Plan rules the browser needs without React: the browser-trial timer, links
 * that carry a pilot code or an invitation through sign-in, and the one check
 * export code calls before producing a Premium file.
 *
 * The server enforces plans for server accounts. In the browser trial this is
 * the only check, and it can be reset by clearing site data, which also
 * deletes the trial inventory.
 */
import type { Feature, SubPlan } from './orgService';

export const PLAN_KEY = 'INVTY_PLAN_V1';
export const PENDING_KEY = 'INVTY_PENDING_LINK_V1';
export const BROWSER_TRIAL_DAYS = 7;
const DAY = 86_400_000;

export const PREMIUM_FEATURES: Feature[] = ['scope3', 'methods', 'cbam', 'xlsx', 'audit', 'team', 'ai'];

export const FEATURE_LABELS: Record<Feature, string> = {
  scope3: 'Editing Scope 3',
  methods: 'Editing IPCC methods',
  cbam: 'The CBAM calculator',
  xlsx: 'The Excel audit workbook',
  audit: 'The audit trail',
  team: 'Inviting colleagues',
  ai: 'More AI estimates',
};

export interface BrowserPlan {
  plan: SubPlan;
  startsAt: string;
  endsAt: string;
  daysLeft: number | null;
  features: Feature[];
}

/**
 * The browser trial's plan: Premium for seven days from the first time this
 * browser started a trial, then Free. Starts the clock if it has not started.
 */
export function browserPlan(now = Date.now()): BrowserPlan {
  let startedAt: number | null = null;
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null');
    const parsed = raw && typeof raw.trialStartedAt === 'string' ? Date.parse(raw.trialStartedAt) : NaN;
    if (Number.isFinite(parsed) && parsed <= now) startedAt = parsed;
  } catch {
    // Unreadable: start again below.
  }
  if (startedAt === null) {
    startedAt = now;
    try { localStorage.setItem(PLAN_KEY, JSON.stringify({ trialStartedAt: new Date(now).toISOString() })); } catch { /* storage blocked */ }
  }
  const ends = startedAt + BROWSER_TRIAL_DAYS * DAY;
  const live = now < ends;
  return {
    plan: live ? 'trial' : 'free',
    startsAt: new Date(startedAt).toISOString(),
    endsAt: new Date(ends).toISOString(),
    daysLeft: live ? Math.ceil((ends - now) / DAY) : 0,
    features: live ? PREMIUM_FEATURES : [],
  };
}

// ── The current answer, for code outside React ─────────────────────────────

let current: (feature: Feature) => boolean = () => true;

/** Set by PlanProvider whenever the plan changes. */
export function setPlanCheck(check: (feature: Feature) => boolean): void {
  current = check;
}

/**
 * True when the feature may be used. Otherwise asks the page to explain the
 * Premium plan, and returns false so the caller stops.
 */
export function requirePremium(feature: Feature): boolean {
  if (current(feature)) return true;
  window.dispatchEvent(new CustomEvent('invty:premium-required', { detail: { feature } }));
  return false;
}

// ── Links that must survive sign-in ─────────────────────────────────────────

export interface PendingLink { kind: 'redeem' | 'invite'; value: string }

/** Reads ?page=redeem&code=… or ?page=join&invite=… and keeps it until used. */
export function captureLinkFromUrl(search = window.location.search): PendingLink | null {
  const params = new URLSearchParams(search);
  const page = params.get('page');
  let link: PendingLink | null = null;
  if (page === 'redeem' && params.get('code')) link = { kind: 'redeem', value: params.get('code')!.slice(0, 40) };
  if (page === 'join' && params.get('invite')) link = { kind: 'invite', value: params.get('invite')!.slice(0, 100) };
  if (link) {
    try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(link)); } catch { /* not kept */ }
  }
  return link;
}

export function pendingLink(): PendingLink | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    if (raw && (raw.kind === 'redeem' || raw.kind === 'invite') && typeof raw.value === 'string') return raw;
  } catch { /* none */ }
  return null;
}

export function clearPendingLink(): void {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* nothing to clear */ }
}

/** Formats what a person types into IINVTY-XXXX-XXXX-XXXX, or '' if it cannot be a code. */
export function normaliseCode(raw: string): string {
  const clean = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = clean.startsWith('IINVTY') ? clean.slice(6) : clean;
  if (body.length !== 12) return '';
  return `IINVTY-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export function planLabel(plan: SubPlan | 'unknown'): string {
  return { free: 'Free', trial: 'Premium trial', pilot: 'Pilot', premium: 'Premium', unknown: '' }[plan];
}
