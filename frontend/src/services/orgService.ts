/**
 * The company API (/api/v1/org) for server accounts. The browser trial has no
 * server, so none of this is called for it: see planStore for the trial plan.
 */
import { env } from '../config/env';

export type SubPlan = 'free' | 'trial' | 'pilot' | 'premium';
export type Feature = 'scope3' | 'methods' | 'cbam' | 'xlsx' | 'audit' | 'team' | 'ai';
export type OrgRole = 'admin' | 'analyst' | 'reviewer';

export interface PlanSummary {
  plan: SubPlan;
  premium: boolean;
  startsAt: string | null;
  endsAt: string | null;
  daysLeft: number | null;
  source: string | null;
  features: Feature[];
  ai: { used: number; limit: number; remaining: number };
  lastEnded: { plan: SubPlan; endedAt: string } | null;
}

export interface OrgProfile {
  id?: string;
  name: string;
  sector: string | null;
  country: string | null;
  state: string | null;
  employeeBand: string | null;
  cin: string | null;
  listed: boolean | null;
  sites: number | null;
  baseYear: number | null;
  setupDone?: boolean;
}

export interface Member {
  userId: string; role: OrgRole; joinedAt: string; name: string; email: string | null; lastActiveAt: string | null;
}
export interface Invitation { id: string; role: OrgRole; email: string | null; createdAt: string; expiresAt: string }

/** An API refusal, with the server's code so callers can react to it. */
export class OrgApiError extends Error {
  constructor(message: string, public code: string, public status: number, public detail: Record<string, unknown> = {}) {
    super(message);
    this.name = 'OrgApiError';
  }
}

function token(): string | null {
  try { return localStorage.getItem('invty_auth_token'); } catch { return null; }
}

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${env.API_BASE_URL}/org${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new OrgApiError('The server could not be reached. Check your connection and try again.', 'UNREACHABLE', 0);
  }
  if (res.status === 401) window.dispatchEvent(new CustomEvent('invty:session-expired'));
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    const err = data?.error ?? {};
    throw new OrgApiError(err.message || `The request failed (HTTP ${res.status}).`, err.code || 'FAILED', res.status, err);
  }
  return data as T;
}

export const SECTORS = [
  'Cement', 'Iron and steel', 'Aluminium', 'Chemicals', 'Fertilisers', 'Refining and petrochemicals',
  'Power generation', 'Textiles and apparel', 'Automotive and components', 'Pharmaceuticals',
  'Food and beverages', 'Paper and pulp', 'Glass and ceramics', 'Mining', 'Construction and real estate',
  'Logistics and transport', 'IT and services', 'Other manufacturing', 'Other',
] as const;

export const EMPLOYEE_BANDS: Array<{ value: string; label: string }> = [
  { value: '1-49', label: '1–49' },
  { value: '50-249', label: '50–249' },
  { value: '250-999', label: '250–999' },
  { value: '1000-4999', label: '1,000–4,999' },
  { value: '5000+', label: '5,000 or more' },
];

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim',
  'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export const COUNTRIES = [
  'India', 'Bangladesh', 'Indonesia', 'Malaysia', 'Nepal', 'Singapore', 'Sri Lanka', 'Thailand', 'Vietnam',
  'United Arab Emirates', 'Saudi Arabia', 'United Kingdom', 'Germany', 'France', 'Netherlands', 'Italy', 'Spain',
  'United States', 'Canada', 'Australia', 'Japan', 'South Korea', 'China', 'South Africa', 'Other',
];

export const orgService = {
  get: () => call<{ org: OrgProfile | null; role: OrgRole; plan: PlanSummary }>('GET', ''),
  setup: (profile: Partial<OrgProfile>) => call<{ org: OrgProfile }>('POST', '/setup', profile),
  update: (profile: Partial<OrgProfile>) => call<{ org: OrgProfile }>('PATCH', '', profile),
  redeem: (code: string) => call<{ endsAt: string; plan: PlanSummary }>('POST', '/redeem', { code }),
  members: () => call<{ members: Member[]; invitations: Invitation[] }>('GET', '/members'),
  invite: (role: OrgRole, email?: string) =>
    call<{ invitation: { id: string; token: string; expiresAt: string } }>('POST', '/invitations', { role, email: email || '' }),
  revokeInvite: (id: string) => call('DELETE', `/invitations/${encodeURIComponent(id)}`),
  acceptInvite: (inviteToken: string) => call<{ role: OrgRole }>('POST', '/invitations/accept', { token: inviteToken }),
  setRole: (userId: string, role: OrgRole) => call('PATCH', `/members/${encodeURIComponent(userId)}`, { role }),
  removeMember: (userId: string) => call('DELETE', `/members/${encodeURIComponent(userId)}`),
  loadInventory: () => call<{ inventory: { payload: string; version: number; updatedAt: string; updatedBy: string | null } | null }>('GET', '/inventory'),
  saveInventory: (payload: string, baseVersion: number) =>
    call<{ version: number; updatedAt: string }>('PUT', '/inventory', { payload, baseVersion }),
  deleteInventory: () => call('DELETE', '/inventory', { confirm: 'DELETE' }),
};

/** The public address links are built on (redeem and invite links). */
export function appUrl(): string {
  const configured = (import.meta.env.VITE_APP_PUBLIC_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/+$/, '');
}

// ── The browser trial keeps its company profile in this browser ─────────────

export const LOCAL_PROFILE_KEY = 'INVTY_GHG_ORG_PROFILE_V1';

export function localProfile(): Partial<OrgProfile> | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_PROFILE_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

export function saveLocalProfile(profile: Partial<OrgProfile>): void {
  try { localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile)); } catch { /* storage blocked */ }
}

/** Terms and privacy links, when the operator has set them. Consent is asked only then. */
export const LEGAL_LINKS = {
  terms: (import.meta.env.VITE_TERMS_URL || '').trim(),
  privacy: (import.meta.env.VITE_PRIVACY_URL || '').trim(),
};
