/**
 * Companies, plans, pilot codes, invitations and the shared inventory.
 *
 * The rules live in docs/product/plans-and-onboarding.md; this file follows it.
 * The plan belongs to the company. A person belongs to one company.
 */
import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { dbService, Entitlement, Reservation } from '../db/database';
import type { Db } from '../db/driver';

export type SubPlan = 'free' | 'trial' | 'pilot' | 'premium';
export type Feature = 'scope3' | 'methods' | 'cbam' | 'xlsx' | 'audit' | 'team' | 'ai';
export type OrgRole = 'admin' | 'analyst' | 'reviewer';

export const ORG_ROLES: OrgRole[] = ['admin', 'analyst', 'reviewer'];
export const PREMIUM_PLANS: SubPlan[] = ['trial', 'pilot', 'premium'];
const PREMIUM_FEATURES: Feature[] = ['scope3', 'methods', 'cbam', 'xlsx', 'audit', 'team', 'ai'];

/** What each plan unlocks. `ai` on Free means the small free allowance only. */
export const FEATURES: Record<SubPlan, Feature[]> = {
  free: [],
  trial: PREMIUM_FEATURES,
  pilot: PREMIUM_FEATURES,
  premium: PREMIUM_FEATURES,
};

export const SECTORS = [
  'Cement', 'Iron and steel', 'Aluminium', 'Chemicals', 'Fertilisers', 'Refining and petrochemicals',
  'Power generation', 'Textiles and apparel', 'Automotive and components', 'Pharmaceuticals',
  'Food and beverages', 'Paper and pulp', 'Glass and ceramics', 'Mining', 'Construction and real estate',
  'Logistics and transport', 'IT and services', 'Other manufacturing', 'Other',
] as const;
export const EMPLOYEE_BANDS = ['1-49', '50-249', '250-999', '1000-4999', '5000+'] as const;

const DAY = 86_400_000;
const db = (): Db => dbService.connection;
const nowIso = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
export const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 && String(process.env[name] ?? '').trim() !== '' ? Math.floor(n) : fallback;
}
export const trialDays = () => envInt('TRIAL_DAYS', 7);
export const premiumEstimatesPerPeriod = () => envInt('PREMIUM_ESTIMATES_PER_PERIOD', 15);
export const freeEstimateLimit = () => envInt('FREE_ESTIMATE_LIMIT', 1);

// ── Companies and membership ────────────────────────────────────────────────

export interface Membership { orgId: string; role: OrgRole }

export interface OrgRow {
  id: string; name: string; sector: string | null; country: string | null; state: string | null;
  employee_band: string | null; cin: string | null; listed: number | null; sites: number | null;
  base_year: number | null; setup_done: number; created_by: string | null; created_at: string; updated_at: string;
}

export async function membership(userId: string): Promise<Membership | null> {
  const row = await db().get<{ org_id: string; role: OrgRole }>('SELECT org_id, role FROM org_members WHERE user_id = ?', userId);
  return row ? { orgId: row.org_id, role: row.role } : null;
}

async function insertSubscription(conn: Db, orgId: string, plan: SubPlan, startsAt: string, endsAt: string | null,
  source: string, createdBy: string | null): Promise<string> {
  const subId = id('sub');
  await conn.run(`INSERT INTO subscriptions (id, org_id, plan, starts_at, ends_at, status, source, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`, subId, orgId, plan, startsAt, endsAt, source, createdBy, nowIso());
  return subId;
}

/**
 * Creates a company for an account that has none, with the account as admin.
 * New accounts (`trial: true`) start a Premium trial. Accounts from before
 * plans existed keep what they had: premium stays premium, everyone else is
 * Free, with no fresh trial.
 */
export async function ensureOrg(userId: string, opts: { trial?: boolean } = {}): Promise<Membership> {
  const existing = await membership(userId);
  if (existing) return existing;
  return dbService.serial(`org:${userId}`, async () => {
    const again = await membership(userId);
    if (again) return again;
    const user = await dbService.findUserById(userId);
    if (!user) throw new Error('No such account.');
    const orgId = id('org');
    const at = nowIso();
    await db().run(`INSERT INTO organizations (id, name, setup_done, created_by, created_at, updated_at)
      VALUES (?, ?, 0, ?, ?, ?)`, orgId, (user.company_name || 'My company').slice(0, 200), userId, at, at);
    await db().run('INSERT INTO org_members (user_id, org_id, role, joined_at) VALUES (?, ?, ?, ?)', userId, orgId, 'admin', at);
    if (opts.trial) {
      await insertSubscription(db(), orgId, 'trial', at, new Date(Date.now() + trialDays() * DAY).toISOString(), 'signup', userId);
    } else {
      const ent = await db().get<{ plan: string }>('SELECT plan FROM entitlements WHERE user_id = ?', userId);
      if (ent?.plan === 'premium') await insertSubscription(db(), orgId, 'premium', at, null, 'migration', null);
    }
    // Earlier estimates now count against the company.
    await db().run('UPDATE estimate_ledger SET org_id = ? WHERE user_id = ? AND org_id IS NULL', orgId, userId);
    return { orgId, role: 'admin' as OrgRole };
  });
}

export async function getOrg(orgId: string): Promise<OrgRow | null> {
  return (await db().get<OrgRow>('SELECT * FROM organizations WHERE id = ?', orgId)) ?? null;
}

export interface OrgProfileInput {
  name?: string; sector?: string; country?: string; state?: string | null; employeeBand?: string | null;
  cin?: string | null; listed?: boolean | null; sites?: number | null; baseYear?: number | null;
}

export async function updateOrgProfile(orgId: string, input: OrgProfileInput, markSetup = false): Promise<void> {
  const current = await getOrg(orgId);
  if (!current) throw new Error('No such company.');
  const pick = <T>(value: T | undefined, fallback: T) => (value === undefined ? fallback : value);
  await db().run(`UPDATE organizations SET name = ?, sector = ?, country = ?, state = ?, employee_band = ?, cin = ?,
      listed = ?, sites = ?, base_year = ?, setup_done = ?, updated_at = ? WHERE id = ?`,
    pick(input.name, current.name), pick(input.sector, current.sector), pick(input.country, current.country),
    pick(input.state, current.state), pick(input.employeeBand, current.employee_band), pick(input.cin, current.cin),
    input.listed === undefined ? current.listed : input.listed === null ? null : input.listed ? 1 : 0,
    pick(input.sites, current.sites), pick(input.baseYear, current.base_year),
    markSetup ? 1 : current.setup_done, nowIso(), orgId);
}

export function publicOrg(org: OrgRow) {
  return {
    id: org.id, name: org.name, sector: org.sector, country: org.country, state: org.state,
    employeeBand: org.employee_band, cin: org.cin, listed: org.listed === null ? null : Number(org.listed) === 1,
    sites: org.sites, baseYear: org.base_year, setupDone: Number(org.setup_done) === 1, createdAt: org.created_at,
  };
}

// ── Plans ───────────────────────────────────────────────────────────────────

export interface SubscriptionRow {
  id: string; org_id: string; plan: SubPlan; starts_at: string; ends_at: string | null;
  status: string; source: string; created_at: string;
}

/** The subscription in force now, or null for Free. Open-ended beats dated; later end beats earlier. */
export async function liveSubscription(orgId: string, at = nowIso()): Promise<SubscriptionRow | null> {
  const rows = await db().all<SubscriptionRow>(`SELECT * FROM subscriptions WHERE org_id = ? AND status = 'active'
    AND starts_at <= ? AND (ends_at IS NULL OR ends_at > ?)`, orgId, at, at);
  if (!rows.length) return null;
  rows.sort((a, b) => {
    if (!a.ends_at) return -1;
    if (!b.ends_at) return 1;
    return b.ends_at.localeCompare(a.ends_at);
  });
  return rows[0];
}

export interface PlanSummary {
  plan: SubPlan;
  premium: boolean;
  startsAt: string | null;
  endsAt: string | null;
  daysLeft: number | null;
  source: string | null;
  features: Feature[];
  ai: { used: number; limit: number; remaining: number };
  /** The most recent Premium plan that has ended, so the page can say what happened. */
  lastEnded: { plan: SubPlan; endedAt: string } | null;
}

export function daysLeft(endsAt: string | null): number | null {
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / DAY));
}

async function aiUsed(conn: Db, orgId: string, sub: SubscriptionRow | null): Promise<number> {
  const row = sub
    ? await conn.get<{ n: number }>(`SELECT COUNT(*) AS n FROM estimate_ledger WHERE org_id = ? AND refunded_at IS NULL
        AND created_at >= ? AND plan_at_time <> 'free'`, orgId, sub.starts_at)
    : await conn.get<{ n: number }>(`SELECT COUNT(*) AS n FROM estimate_ledger WHERE org_id = ? AND refunded_at IS NULL
        AND plan_at_time = 'free'`, orgId);
  return Number(row?.n ?? 0);
}

export async function planSummary(orgId: string): Promise<PlanSummary> {
  const sub = await liveSubscription(orgId);
  const plan: SubPlan = sub?.plan ?? 'free';
  const limit = sub ? premiumEstimatesPerPeriod() : freeEstimateLimit();
  const used = await aiUsed(db(), orgId, sub);
  let lastEnded: PlanSummary['lastEnded'] = null;
  if (!sub) {
    const ended = await db().get<{ plan: SubPlan; ends_at: string }>(`SELECT plan, ends_at FROM subscriptions
      WHERE org_id = ? AND ends_at IS NOT NULL AND ends_at <= ? ORDER BY ends_at DESC LIMIT 1`, orgId, nowIso());
    if (ended) lastEnded = { plan: ended.plan, endedAt: ended.ends_at };
  }
  return {
    plan,
    premium: plan !== 'free',
    startsAt: sub?.starts_at ?? null,
    endsAt: sub?.ends_at ?? null,
    daysLeft: daysLeft(sub?.ends_at ?? null),
    source: sub?.source ?? null,
    features: FEATURES[plan],
    ai: { used, limit, remaining: Math.max(0, limit - used) },
    lastEnded,
  };
}

export async function can(userId: string, feature: Feature): Promise<boolean> {
  const m = await ensureOrg(userId);
  const sub = await liveSubscription(m.orgId);
  return FEATURES[sub?.plan ?? 'free'].includes(feature);
}

/** Refuses with 403 PREMIUM_REQUIRED unless the caller's company has the feature. */
export function requireFeature(feature: Feature) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (await can(req.user!.id, feature)) return next();
    res.status(403).json({ success: false, error: { code: 'PREMIUM_REQUIRED', feature,
      message: 'This is a Premium feature. Redeem a pilot code or request an upgrade to use it.' } });
  };
}

/** Sets a company's plan from the admin console. Ends whatever was live. */
export async function setOrgPlan(orgId: string, plan: SubPlan, days: number | null, actorId: string): Promise<void> {
  await dbService.serial(`plan:${orgId}`, async () => {
    const at = nowIso();
    await db().run(`UPDATE subscriptions SET status = 'replaced' WHERE org_id = ? AND status = 'active'
      AND (ends_at IS NULL OR ends_at > ?)`, orgId, at);
    if (plan !== 'free') {
      await insertSubscription(db(), orgId, plan, at, days ? new Date(Date.now() + days * DAY).toISOString() : null, 'ops', actorId);
    }
  });
}

/** Adds days to the live plan, or, on Free, starts Premium for that many days. */
export async function extendOrgPlan(orgId: string, days: number, actorId: string): Promise<SubscriptionRow | null> {
  return dbService.serial(`plan:${orgId}`, async () => {
    const sub = await liveSubscription(orgId);
    if (sub && !sub.ends_at) return sub;
    if (sub) {
      const ends = new Date(new Date(sub.ends_at!).getTime() + days * DAY).toISOString();
      await db().run('UPDATE subscriptions SET ends_at = ? WHERE id = ?', ends, sub.id);
    } else {
      await insertSubscription(db(), orgId, 'premium', nowIso(), new Date(Date.now() + days * DAY).toISOString(), 'ops', actorId);
    }
    return liveSubscription(orgId);
  });
}

// ── AI estimates, counted per company ────────────────────────────────────────

/** The existing Entitlement shape, so the AI service needs no change. */
async function entitlementFor(userId: string, orgId: string): Promise<Entitlement> {
  const summary = await planSummary(orgId);
  const last = await db().get<{ first: string | null; last: string | null }>(
    'SELECT MIN(created_at) AS first, MAX(created_at) AS last FROM estimate_ledger WHERE org_id = ?', orgId);
  return {
    userId,
    plan: summary.premium ? 'premium' : 'free',
    estimatesUsed: summary.ai.used,
    estimatesLimit: summary.ai.limit,
    estimatesRemaining: summary.ai.remaining,
    firstUsedAt: last?.first ?? null,
    lastUsedAt: last?.last ?? null,
    upgradedAt: summary.premium ? summary.startsAt : null,
  };
}

export async function getEntitlement(userId: string): Promise<Entitlement> {
  const m = await ensureOrg(userId);
  return entitlementFor(userId, m.orgId);
}

/**
 * Spend one of the company's estimates, or refuse. Counted and written under
 * one lock per company, so two colleagues asking at once cannot both take the
 * last one.
 */
export async function reserveEstimate(userId: string, product: string): Promise<Reservation> {
  const m = await ensureOrg(userId);
  const ledgerId = await dbService.serial(`estimate:${m.orgId}`, async () => {
    const sub = await liveSubscription(m.orgId);
    const limit = sub ? premiumEstimatesPerPeriod() : freeEstimateLimit();
    if (await aiUsed(db(), m.orgId, sub) >= limit) return null;
    const ledger = crypto.randomUUID();
    await db().run(`INSERT INTO estimate_ledger (id, user_id, org_id, product, plan_at_time, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`, ledger, userId, m.orgId, product.slice(0, 300), sub?.plan ?? 'free', nowIso());
    return ledger;
  });
  const entitlement = await entitlementFor(userId, m.orgId);
  return ledgerId ? { allowed: true, entitlement, ledgerId } : { allowed: false, entitlement };
}

export async function refundEstimate(userId: string, ledgerId: string, reason: string): Promise<Entitlement> {
  const ledger = await db().get<{ user_id: string; refunded_at: string | null }>(
    'SELECT user_id, refunded_at FROM estimate_ledger WHERE id = ?', ledgerId);
  // Only an unrefunded reservation made by this account, so a replayed refund
  // cannot hand out free estimates.
  if (ledger && ledger.user_id === userId && !ledger.refunded_at) {
    await db().run('UPDATE estimate_ledger SET refunded_at = ?, refund_reason = ? WHERE id = ? AND refunded_at IS NULL',
      nowIso(), reason.slice(0, 200), ledgerId);
  }
  return getEntitlement(userId);
}

// ── Vouchers ────────────────────────────────────────────────────────────────

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export function normaliseCode(raw: string): string {
  const clean = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = clean.startsWith('IINVTY') ? clean.slice(6) : clean;
  if (body.length !== 12) return '';
  return `IINVTY-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

function newCode(): string {
  const bytes = crypto.randomBytes(12);
  let body = '';
  for (const b of bytes) body += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return normaliseCode(body);
}

export interface VoucherInput {
  count: number; label: string; durationDays: number; redeemBy: string | null; allowedDomain: string | null;
}

/** Creates codes. The plain codes are returned once and never stored. */
export async function createVouchers(input: VoucherInput, actorId: string): Promise<Array<{ id: string; code: string }>> {
  const out: Array<{ id: string; code: string }> = [];
  for (let i = 0; i < input.count; i++) {
    const code = newCode();
    const voucherId = id('vch');
    await db().run(`INSERT INTO vouchers (id, code_hash, code_hint, label, plan, duration_days, redeem_by, allowed_domain,
        status, created_by, created_at) VALUES (?, ?, ?, ?, 'pilot', ?, ?, ?, 'active', ?, ?)`,
      voucherId, sha256(code), code.slice(-4), input.label, input.durationDays, input.redeemBy,
      input.allowedDomain, actorId, nowIso());
    out.push({ id: voucherId, code });
  }
  return out;
}

export async function listVouchers() {
  const rows = await db().all<any>(`SELECT v.*, o.name AS org_name FROM vouchers v
    LEFT JOIN organizations o ON o.id = v.redeemed_org_id ORDER BY v.created_at DESC LIMIT 500`);
  return rows.map((v) => ({
    id: v.id, hint: v.code_hint, label: v.label, plan: v.plan, durationDays: Number(v.duration_days),
    redeemBy: v.redeem_by, allowedDomain: v.allowed_domain,
    status: v.status === 'active' && v.redeem_by && v.redeem_by < nowIso() ? 'expired' : v.status,
    redeemedOrg: v.org_name ?? null, redeemedAt: v.redeemed_at, createdAt: v.created_at, revokedAt: v.revoked_at,
  }));
}

export async function revokeVoucher(voucherId: string): Promise<'revoked' | 'not_found' | 'already_used'> {
  const row = await db().get<{ status: string }>('SELECT status FROM vouchers WHERE id = ?', voucherId);
  if (!row) return 'not_found';
  if (row.status === 'redeemed') return 'already_used';
  await db().run("UPDATE vouchers SET status = 'revoked', revoked_at = ? WHERE id = ?", nowIso(), voucherId);
  return 'revoked';
}

export type RedeemOutcome =
  | { ok: true; endsAt: string; label: string }
  | { ok: false; code: 'INVALID_CODE' | 'CODE_USED' | 'CODE_REVOKED' | 'CODE_EXPIRED' | 'WRONG_DOMAIN'; message: string };

const SAME_MESSAGE = 'That code is not valid. Check it and try again, or ask the person who sent it.';

/** Redeems a code for the caller's company. One use per code, decided under a lock. */
export async function redeemVoucher(userId: string, email: string, rawCode: string): Promise<RedeemOutcome> {
  const code = normaliseCode(rawCode);
  if (!code) return { ok: false, code: 'INVALID_CODE', message: SAME_MESSAGE };
  const hash = sha256(code);
  const m = await ensureOrg(userId);
  return dbService.serial(`voucher:${hash}`, async (): Promise<RedeemOutcome> => {
    const v = await db().get<any>('SELECT * FROM vouchers WHERE code_hash = ?', hash);
    if (!v) return { ok: false, code: 'INVALID_CODE', message: SAME_MESSAGE };
    if (v.status === 'redeemed') return { ok: false, code: 'CODE_USED', message: 'This code has already been used.' };
    if (v.status === 'revoked') return { ok: false, code: 'CODE_REVOKED', message: 'This code has been withdrawn. Ask the person who sent it for a new one.' };
    if (v.redeem_by && v.redeem_by < nowIso()) return { ok: false, code: 'CODE_EXPIRED', message: 'This code has expired. Ask the person who sent it for a new one.' };
    const domain = String(v.allowed_domain ?? '').trim().toLowerCase();
    if (domain && !email.toLowerCase().endsWith(`@${domain}`)) {
      return { ok: false, code: 'WRONG_DOMAIN', message: `This code is for accounts with an @${domain} email address.` };
    }
    const at = nowIso();
    const ends = new Date(Date.now() + Number(v.duration_days) * DAY).toISOString();
    const marked = await db().run(`UPDATE vouchers SET status = 'redeemed', redeemed_org_id = ?, redeemed_by = ?, redeemed_at = ?
      WHERE id = ? AND status = 'active'`, m.orgId, userId, at, v.id);
    if (!marked.changes) return { ok: false, code: 'CODE_USED', message: 'This code has already been used.' };
    // The pilot replaces a running trial rather than stacking on it.
    await db().run(`UPDATE subscriptions SET status = 'replaced' WHERE org_id = ? AND status = 'active' AND plan = 'trial'`, m.orgId);
    await insertSubscription(db(), m.orgId, v.plan as SubPlan, at, ends, `voucher:${v.id}`, userId);
    return { ok: true, endsAt: ends, label: v.label };
  });
}

// ── Team ────────────────────────────────────────────────────────────────────

export async function listMembers(orgId: string) {
  const rows = await db().all<any>(`SELECT m.user_id, m.role, m.joined_at, u.name, u.email, u.last_login_at
    FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.joined_at`, orgId);
  return rows.map((r) => ({ userId: r.user_id, role: r.role as OrgRole, joinedAt: r.joined_at, name: r.name,
    email: String(r.email).endsWith('@invty-auth.local') ? null : r.email, lastActiveAt: r.last_login_at }));
}

export async function countAdmins(orgId: string): Promise<number> {
  const row = await db().get<{ n: number }>("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND role = 'admin'", orgId);
  return Number(row?.n ?? 0);
}

export async function createInvitation(orgId: string, role: OrgRole, email: string | null, actorId: string, days = 7) {
  const token = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + days * DAY).toISOString();
  const invId = id('inv');
  await db().run(`INSERT INTO invitations (id, token_hash, org_id, role, email, created_by, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, invId, sha256(token), orgId, role, email, actorId, nowIso(), expiresAt);
  return { id: invId, token, expiresAt };
}

export async function listInvitations(orgId: string) {
  const rows = await db().all<any>(`SELECT id, role, email, created_at, expires_at FROM invitations
    WHERE org_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC`, orgId, nowIso());
  return rows.map((r) => ({ id: r.id, role: r.role, email: r.email, createdAt: r.created_at, expiresAt: r.expires_at }));
}

export async function revokeInvitation(orgId: string, invId: string): Promise<boolean> {
  const r = await db().run('UPDATE invitations SET revoked_at = ? WHERE id = ? AND org_id = ? AND accepted_at IS NULL', nowIso(), invId, orgId);
  return r.changes > 0;
}

export type AcceptOutcome = { ok: true; orgId: string; role: OrgRole } | { ok: false; code: string; message: string; status: number };

/**
 * Moves the caller into the inviting company. Refused when the caller is the
 * only admin of a company that has other members, or has inventory saved,
 * so nobody's data is orphaned by accident.
 */
export async function acceptInvitation(userId: string, email: string, token: string): Promise<AcceptOutcome> {
  const hash = sha256(String(token ?? ''));
  return dbService.serial(`invite:${hash}`, async (): Promise<AcceptOutcome> => {
    const inv = await db().get<any>('SELECT * FROM invitations WHERE token_hash = ?', hash);
    if (!inv || inv.revoked_at || inv.accepted_at || inv.expires_at < nowIso()) {
      return { ok: false, status: 404, code: 'INVITE_INVALID', message: 'This invitation link is not valid any more. Ask for a new one.' };
    }
    if (inv.email && inv.email.toLowerCase() !== email.toLowerCase()) {
      return { ok: false, status: 403, code: 'INVITE_OTHER_EMAIL', message: `This invitation is for ${inv.email}. Sign in with that address.` };
    }
    const current = await membership(userId);
    if (current && current.orgId === inv.org_id) return { ok: true, orgId: inv.org_id, role: current.role };
    if (current) {
      const others = await db().get<{ n: number }>('SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND user_id <> ?', current.orgId, userId);
      const saved = await db().get<{ n: number }>('SELECT COUNT(*) AS n FROM org_inventories WHERE org_id = ?', current.orgId);
      if (Number(others?.n ?? 0) > 0) {
        return { ok: false, status: 409, code: 'LEAVE_COMPANY_FIRST', message: 'You are a member of another company with colleagues. Leave it first.' };
      }
      if (Number(saved?.n ?? 0) > 0) {
        return { ok: false, status: 409, code: 'OWN_INVENTORY_SAVED', message: 'Your own company already has an inventory saved. Download a backup and delete it from Settings before joining another company.' };
      }
      await db().run('DELETE FROM org_members WHERE user_id = ?', userId);
      await db().run('DELETE FROM organizations WHERE id = ?', current.orgId);
    }
    const at = nowIso();
    await db().run('INSERT INTO org_members (user_id, org_id, role, joined_at) VALUES (?, ?, ?, ?)', userId, inv.org_id, inv.role, at);
    await db().run('UPDATE invitations SET accepted_at = ?, accepted_by = ? WHERE id = ?', at, userId, inv.id);
    return { ok: true, orgId: inv.org_id, role: inv.role };
  });
}

export async function setMemberRole(orgId: string, userId: string, role: OrgRole): Promise<void> {
  await db().run('UPDATE org_members SET role = ? WHERE user_id = ? AND org_id = ?', role, userId, orgId);
}

/** Removes a member, who gets a new empty company of their own on Free. */
export async function removeMember(orgId: string, userId: string): Promise<void> {
  await db().run('DELETE FROM org_members WHERE user_id = ? AND org_id = ?', userId, orgId);
}

// ── Inventory ───────────────────────────────────────────────────────────────

export const INVENTORY_MAX_BYTES = 2 * 1024 * 1024;
const P = 'INVTY_GHG_INVENTORY_DATA_V2';
/** The website's BACKED_UP map (frontend/src/services/backupService.ts). Keep the two in step. */
const BACKED_UP: Record<string, 'array' | 'object' | 'string' | 'number'> = {
  [`${P}_S1`]: 'array', [`${P}_S2`]: 'array', [`${P}_S3`]: 'array', [`${P}_METHODS`]: 'array',
  [`${P}_PERIOD`]: 'object', [`${P}_TD_LOSS`]: 'object', [`${P}_FX`]: 'object', [`${P}_ELEC_WTT`]: 'object',
  [`${P}_TURNOVER`]: 'number', [`${P}_BOUNDARY`]: 'string', [`${P}_STEEL_METHOD`]: 'string',
  [`${P}_COMPANY`]: 'string', [`${P}_GWP_SET`]: 'string', [`${P}_SETUP`]: 'string',
  INVTY_GHG_REPORT_META_V1: 'object',
};
/** Entries only Premium may change. Free keeps them, read-only. */
export const PREMIUM_ENTRIES: Array<{ key: string; feature: Feature }> = [
  { key: `${P}_S3`, feature: 'scope3' },
  { key: `${P}_METHODS`, feature: 'methods' },
];

function shapeOk(raw: string, expected: 'array' | 'object' | 'string' | 'number'): boolean {
  if (expected === 'string') return raw.length > 0;
  if (expected === 'number') return Number.isFinite(Number(raw));
  try {
    const parsed = JSON.parse(raw);
    if (expected === 'array') return Array.isArray(parsed);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * The same shape rules as the website's backupService: version 3 and an
 * `entries` object of known keys, each a stored string of the right shape.
 * Returns an error message, or null when the payload is acceptable.
 */
export function checkBackupShape(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return 'The inventory must be a backup object.';
  const p = payload as Record<string, unknown>;
  if (p.version !== 3) return 'Unsupported backup version.';
  if (!p.entries || typeof p.entries !== 'object' || Array.isArray(p.entries)) return 'The backup has no entries.';
  for (const [key, value] of Object.entries(p.entries as Record<string, unknown>)) {
    if (!(key in BACKED_UP)) return `Unknown entry ${key.slice(0, 80)}.`;
    if (typeof value !== 'string' || !shapeOk(value, BACKED_UP[key])) return `Entry ${key} is not readable.`;
  }
  return null;
}

/** Same rows, whatever the spacing: compares parsed values. */
function sameEntry(a: string | undefined, b: string | undefined): boolean {
  const norm = (v: string | undefined) => {
    if (v === undefined) return '[]';
    try { return JSON.stringify(JSON.parse(v)); } catch { return v; }
  };
  return norm(a) === norm(b);
}

/**
 * Which Premium-only entries a save would change, for a company without
 * Premium. Rows already there are kept and still count; they just cannot be
 * edited on Free.
 */
export async function lockedChanges(orgId: string, next: { entries: Record<string, string> }): Promise<Feature[]> {
  const sub = await liveSubscription(orgId);
  const features = FEATURES[sub?.plan ?? 'free'];
  const stored = await db().get<{ payload: string }>('SELECT payload FROM org_inventories WHERE org_id = ?', orgId);
  let before: Record<string, string> = {};
  try { before = stored ? (JSON.parse(stored.payload).entries ?? {}) : {}; } catch { before = {}; }
  return PREMIUM_ENTRIES
    .filter(({ key, feature }) => !features.includes(feature) && !sameEntry(before[key], next.entries[key]))
    .map(({ feature }) => feature);
}

export async function loadInventory(orgId: string) {
  const row = await db().get<{ payload: string; version: number; updated_by: string | null; updated_at: string }>(
    'SELECT payload, version, updated_by, updated_at FROM org_inventories WHERE org_id = ?', orgId);
  if (!row) return null;
  const by = row.updated_by ? await dbService.findUserById(row.updated_by) : null;
  return { payload: row.payload, version: Number(row.version), updatedAt: row.updated_at, updatedBy: by?.name ?? null };
}

export type SaveOutcome = { ok: true; version: number; updatedAt: string } | { ok: false; status: number; code: string; message: string; version?: number };

/** Saves when `baseVersion` matches what is stored (0 for the first save). */
export async function saveInventory(orgId: string, userId: string, text: string, baseVersion: number): Promise<SaveOutcome> {
  return dbService.serial(`inventory:${orgId}`, async (): Promise<SaveOutcome> => {
    const row = await db().get<{ version: number }>('SELECT version FROM org_inventories WHERE org_id = ?', orgId);
    const current = Number(row?.version ?? 0);
    if (current !== baseVersion) {
      return { ok: false, status: 409, code: 'STALE_VERSION', version: current,
        message: 'A colleague saved a newer version. Reload to see it before saving again.' };
    }
    const at = nowIso();
    if (row) {
      await db().run('UPDATE org_inventories SET payload = ?, version = ?, updated_by = ?, updated_at = ? WHERE org_id = ? AND version = ?',
        text, current + 1, userId, at, orgId, current);
    } else {
      await db().run('INSERT INTO org_inventories (org_id, payload, version, updated_by, updated_at) VALUES (?, ?, 1, ?, ?)', orgId, text, userId, at);
    }
    return { ok: true, version: current + 1, updatedAt: at };
  });
}

export async function deleteInventory(orgId: string): Promise<void> {
  await db().run('DELETE FROM org_inventories WHERE org_id = ?', orgId);
}

// ── Admin console ───────────────────────────────────────────────────────────

export async function listOrgs(search = '') {
  const like = dbService.connection.like;
  const q = `%${search.trim().slice(0, 100)}%`;
  const rows = await db().all<any>(`SELECT o.id, o.name, o.sector, o.country, o.created_at,
      (SELECT COUNT(*) FROM org_members m WHERE m.org_id = o.id) AS members,
      (SELECT MAX(u.last_login_at) FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = o.id) AS last_active,
      (SELECT MIN(u.email) FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = o.id AND m.role = 'admin') AS admin_email
    FROM organizations o WHERE o.name ${like} ?
      -- Customers only: a staff account's own workspace is not a client company.
      AND EXISTS (SELECT 1 FROM org_members m JOIN users u ON u.id = m.user_id
        WHERE m.org_id = o.id AND u.role NOT IN ('ADMIN', 'SECURITY', 'OPERATOR'))
    ORDER BY o.created_at DESC LIMIT 200`, q);
  const out = [];
  for (const r of rows) {
    const s = await planSummary(r.id);
    out.push({ id: r.id, name: r.name, sector: r.sector, country: r.country, createdAt: r.created_at,
      members: Number(r.members), lastActiveAt: r.last_active, adminEmail: r.admin_email,
      plan: s.plan, endsAt: s.endsAt, daysLeft: s.daysLeft, source: s.source, aiUsed: s.ai.used, aiLimit: s.ai.limit });
  }
  return out;
}
