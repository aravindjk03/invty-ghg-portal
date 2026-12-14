/**
 * The signed-in person's company: profile, plan, pilot codes, team and the
 * shared inventory. Mounted at /api/v1/org behind requireAuth.
 * Rules: docs/product/plans-and-onboarding.md.
 */
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { redeemRateLimiter } from '../middleware/rateLimiter';
import { recordEvent } from '../services/ops.service';
import {
  acceptInvitation, checkBackupShape, countAdmins, createInvitation, deleteInventory, EMPLOYEE_BANDS, ensureOrg,
  getOrg, INVENTORY_MAX_BYTES, listInvitations, listMembers, loadInventory, Membership, ORG_ROLES, OrgRole,
  planSummary, publicOrg, redeemVoucher, removeMember, revokeInvitation, saveInventory, SECTORS, updateOrgProfile,
  liveSubscription, FEATURES, setMemberRole, lockedChanges,
} from '../services/plan.service';

const router = Router();

const fail = (res: Response, status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  res.status(status).json({ success: false, error: { code, message, ...extra } });

const me = (req: Request) => ensureOrg(req.user!.id);

async function adminOnly(req: Request, res: Response): Promise<Membership | null> {
  const m = await me(req);
  if (m.role !== 'admin') {
    fail(res, 403, 'ORG_ADMIN_ONLY', 'Only a company admin can do this.');
    return null;
  }
  return m;
}

async function hasFeature(orgId: string, feature: 'team'): Promise<boolean> {
  const sub = await liveSubscription(orgId);
  return FEATURES[sub?.plan ?? 'free'].includes(feature);
}

const year = z.number().int().min(1990).max(2100);
const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter the company name.').max(200).optional(),
  sector: z.enum(SECTORS).optional(),
  country: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().max(80).nullable().optional(),
  employeeBand: z.enum(EMPLOYEE_BANDS).nullable().optional(),
  cin: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{21}$/, 'A CIN has 21 letters and digits.').nullable().optional()
    .or(z.literal('').transform(() => null)),
  listed: z.boolean().nullable().optional(),
  sites: z.number().int().min(1).max(100000).nullable().optional(),
  baseYear: year.nullable().optional(),
}).strict();

const setupSchema = profileSchema.extend({
  name: z.string().trim().min(2, 'Enter the company name.').max(200),
  sector: z.enum(SECTORS, { message: 'Choose your sector.' }),
  country: z.string().trim().min(2, 'Choose your country.').max(80),
}).superRefine((value, ctx) => {
  if (value.country === 'India' && !value.state) {
    ctx.addIssue({ code: 'custom', path: ['state'], message: 'Choose your state.' });
  }
});

/** Company, plan, AI usage and my role. */
router.get('/', async (req, res) => {
  const m = await me(req);
  const org = await getOrg(m.orgId);
  res.json({ success: true, org: org ? publicOrg(org) : null, role: m.role, plan: await planSummary(m.orgId) });
});

/** First-time setup: the required fields. Any member may finish it once; after that it is admin only. */
router.post('/setup', async (req, res) => {
  const m = await me(req);
  const org = await getOrg(m.orgId);
  if (org && Number(org.setup_done) === 1 && m.role !== 'admin') return fail(res, 403, 'ORG_ADMIN_ONLY', 'Only a company admin can change company details.');
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
  await updateOrgProfile(m.orgId, parsed.data, true);
  const updated = await getOrg(m.orgId);
  return res.json({ success: true, org: publicOrg(updated!) });
});

router.patch('/', async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
  if (parsed.data.country === 'India' && parsed.data.state === null) return fail(res, 400, 'VALIDATION_ERROR', 'Choose your state.');
  await updateOrgProfile(m.orgId, parsed.data);
  return res.json({ success: true, org: publicOrg((await getOrg(m.orgId))!) });
});

/** Redeem a pilot code for my company. */
router.post('/redeem', redeemRateLimiter, async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  const outcome = await redeemVoucher(req.user!.id, req.user!.email, String(req.body?.code ?? ''));
  if (!outcome.ok) {
    await recordEvent({ type: 'plan.voucher_refused', userId: req.user!.id, req, detail: { reason: outcome.code } });
    return fail(res, outcome.code === 'INVALID_CODE' ? 404 : 409, outcome.code, outcome.message);
  }
  await recordEvent({ type: 'plan.voucher_redeemed', userId: req.user!.id, req, detail: { orgId: m.orgId, endsAt: outcome.endsAt } });
  return res.json({ success: true, endsAt: outcome.endsAt, plan: await planSummary(m.orgId) });
});

// ── Inventory ───────────────────────────────────────────────────────────────

router.get('/inventory', async (req, res) => {
  const m = await me(req);
  const saved = await loadInventory(m.orgId);
  res.json({ success: true, inventory: saved });
});

/**
 * Body: { payload: <backup JSON text>, baseVersion: <number, 0 for the first save> }.
 * Kept as text so what is loaded is byte-for-byte what was saved.
 */
router.put('/inventory', async (req, res) => {
  const m = await me(req);
  if (m.role === 'reviewer') return fail(res, 403, 'READ_ONLY_ROLE', 'Reviewers can view the inventory but not change it.');
  const text = req.body?.payload;
  const baseVersion = Number(req.body?.baseVersion);
  if (typeof text !== 'string' || !Number.isInteger(baseVersion) || baseVersion < 0) {
    return fail(res, 400, 'BAD_REQUEST', 'payload (text) and baseVersion (number) are required.');
  }
  if (Buffer.byteLength(text, 'utf8') > INVENTORY_MAX_BYTES) {
    return fail(res, 413, 'INVENTORY_TOO_LARGE', 'The inventory is larger than 2 MB. Contact us to raise the limit.');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return fail(res, 400, 'BAD_BACKUP', 'The inventory is not valid JSON.'); }
  const problem = checkBackupShape(parsed);
  if (problem) return fail(res, 400, 'BAD_BACKUP', problem);
  const locked = await lockedChanges(m.orgId, parsed as { entries: Record<string, string> });
  if (locked.length) {
    return fail(res, 403, 'PREMIUM_REQUIRED', 'Scope 3 and Methods rows can be viewed but not changed on the Free plan. '
      + 'Redeem a pilot code or request an upgrade to edit them.', { feature: locked[0], features: locked });
  }
  const outcome = await saveInventory(m.orgId, req.user!.id, text, baseVersion);
  if (!outcome.ok) return fail(res, outcome.status, outcome.code, outcome.message, { version: outcome.version });
  return res.json({ success: true, version: outcome.version, updatedAt: outcome.updatedAt });
});

router.delete('/inventory', async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  if (String(req.body?.confirm ?? '') !== 'DELETE') return fail(res, 400, 'CONFIRM_REQUIRED', 'Type DELETE to confirm.');
  await deleteInventory(m.orgId);
  return res.json({ success: true });
});

// ── Team ────────────────────────────────────────────────────────────────────

router.get('/members', async (req, res) => {
  const m = await me(req);
  res.json({ success: true, members: await listMembers(m.orgId),
    invitations: m.role === 'admin' ? await listInvitations(m.orgId) : [] });
});

const roleSchema = z.enum(ORG_ROLES as [OrgRole, ...OrgRole[]]);

router.post('/invitations', async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  if (!(await hasFeature(m.orgId, 'team'))) {
    return fail(res, 403, 'PREMIUM_REQUIRED', 'Inviting colleagues is a Premium feature.', { feature: 'team' });
  }
  const parsed = z.object({ role: roleSchema, email: z.string().trim().email().max(200).optional().or(z.literal('')) })
    .safeParse(req.body ?? {});
  if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Check the form.');
  const invite = await createInvitation(m.orgId, parsed.data.role, parsed.data.email || null, req.user!.id);
  return res.status(201).json({ success: true, invitation: invite });
});

router.delete('/invitations/:id', async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  if (!(await revokeInvitation(m.orgId, String(req.params.id)))) return fail(res, 404, 'NOT_FOUND', 'No such invitation.');
  return res.json({ success: true });
});

router.post('/invitations/accept', async (req, res) => {
  const outcome = await acceptInvitation(req.user!.id, req.user!.email, String(req.body?.token ?? ''));
  if (!outcome.ok) return fail(res, outcome.status, outcome.code, outcome.message);
  await recordEvent({ type: 'org.member_joined', userId: req.user!.id, req, detail: { orgId: outcome.orgId, role: outcome.role } });
  return res.json({ success: true, role: outcome.role });
});

router.patch('/members/:userId', async (req, res) => {
  const m = await adminOnly(req, res);
  if (!m) return undefined;
  const parsed = z.object({ role: roleSchema }).safeParse(req.body ?? {});
  if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', 'Choose admin, analyst or reviewer.');
  const target = (await listMembers(m.orgId)).find((x) => x.userId === req.params.userId);
  if (!target) return fail(res, 404, 'NOT_FOUND', 'No such member in your company.');
  if (target.role === 'admin' && parsed.data.role !== 'admin' && await countAdmins(m.orgId) <= 1) {
    return fail(res, 409, 'LAST_ADMIN', 'A company needs at least one admin.');
  }
  await setMemberRole(m.orgId, target.userId, parsed.data.role);
  return res.json({ success: true });
});

router.delete('/members/:userId', async (req, res) => {
  const m = await me(req);
  const self = req.params.userId === req.user!.id;
  if (!self && m.role !== 'admin') return fail(res, 403, 'ORG_ADMIN_ONLY', 'Only a company admin can do this.');
  const target = (await listMembers(m.orgId)).find((x) => x.userId === req.params.userId);
  if (!target) return fail(res, 404, 'NOT_FOUND', 'No such member in your company.');
  if (target.role === 'admin' && await countAdmins(m.orgId) <= 1) {
    return fail(res, 409, 'LAST_ADMIN', 'A company needs at least one admin. Make someone else admin first.');
  }
  await removeMember(m.orgId, target.userId);
  await recordEvent({ type: 'org.member_removed', userId: target.userId, actorId: req.user!.id, req, detail: { orgId: m.orgId } });
  return res.json({ success: true });
});

export default router;
