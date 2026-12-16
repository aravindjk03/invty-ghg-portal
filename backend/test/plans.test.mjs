/**
 * Plans, pilot codes, company inventory and team (docs/product/plans-and-onboarding.md).
 *
 * Runs on a throwaway SQLite file, or on Postgres in its own schema when
 * DATABASE_URL is set. Time is moved by editing subscription dates directly.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const SAMPLE_PASSWORD = randomBytes(18).toString('base64url');
const SERVICE_SECRET = randomBytes(24).toString('base64url');
const PORT = 7100 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const dir = mkdtempSync(path.join(tmpdir(), 'iinvty-plans-'));
const DB_FILE = path.join(dir, 'plans.db');
const SCHEMA = `t_plans_${process.pid}_${Date.now()}`;
const PG = Boolean((process.env.DATABASE_URL || '').trim());
let server;
let pgClient;
let ipCounter = 10;

/** Direct SQL against the server's database, with `?` placeholders. */
async function sql(text, ...args) {
  if (PG) {
    if (!pgClient) {
      const { Client } = require('pg');
      pgClient = new Client({ connectionString: (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL).trim() });
      await pgClient.connect();
      await pgClient.query(`SET search_path TO ${SCHEMA}`);
    }
    let n = 0;
    return (await pgClient.query(text.replace(/\?/g, () => `$${++n}`), args)).rows;
  }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA foreign_keys = ON;');
  try {
    const stmt = db.prepare(text);
    return /^\s*select/i.test(text) ? stmt.all(...args) : (stmt.run(...args), []);
  } finally { db.close(); }
}

async function call(method, url, { token, body, ip } = {}) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'X-Forwarded-For': ip ?? `198.51.100.${(ipCounter++ % 200) + 10}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

async function signup(email) {
  const res = await call('POST', '/auth/signup', {
    body: { email, password: 'correct horse battery staple', name: 'Test Person', companyName: 'Test Co' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: res.body.token, id: res.body.user.id, email };
}

async function adminToken() {
  const res = await call('POST', '/auth/login', { body: { email: 'admin@example.com', password: SAMPLE_PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.token;
}

const reserve = (userId) => fetch(`${BASE}/entitlements/reserve`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-service-secret': SERVICE_SECRET },
  body: JSON.stringify({ userId, product: 'test product' }),
}).then(async (r) => ({ status: r.status, body: await r.json() }));

async function orgOf(token) {
  const res = await call('GET', '/org', { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

/** Ends whatever plan the company has, as if its end date had passed. */
async function expire(orgId) {
  const past = new Date(Date.now() - 60_000).toISOString();
  await sql("UPDATE subscriptions SET ends_at = ? WHERE org_id = ? AND status = 'active'", past, orgId);
}

const backup = (entries) => JSON.stringify({ version: 3, exportedAt: new Date().toISOString(), entries });
const S1 = 'INVTY_GHG_INVENTORY_DATA_V2_S1';
const S3 = 'INVTY_GHG_INVENTORY_DATA_V2_S3';

before(async () => {
  server = spawn(process.execPath, ['dist/index.js'], {
    env: {
      ...process.env, NODE_ENV: 'test', PORT: String(PORT),
      IINVTY_NO_ENV_FILES: '1',
      IINVTY_DB_FILE: DB_FILE,
      IINVTY_DB_SCHEMA: SCHEMA,
      RATE_LIMIT_MAX_REQUESTS: '100000',
      IINVTY_SEED_DEMO_PASSWORD: SAMPLE_PASSWORD,
      ESTIMATE_SERVICE_SECRET: SERVICE_SECRET,
      TRIAL_DAYS: '7', PREMIUM_ESTIMATES_PER_PERIOD: '15', FREE_ESTIMATE_LIMIT: '1',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

after(async () => {
  server?.kill();
  await pgClient?.end();
  rmSync(dir, { recursive: true, force: true });
});

test('a new account gets its own company on a 7-day Premium trial', async () => {
  const u = await signup('trial@example.com');
  const { org, role, plan } = await orgOf(u.token);
  assert.equal(role, 'admin');
  assert.equal(org.setupDone, false);
  assert.equal(plan.plan, 'trial');
  assert.equal(plan.daysLeft, 7);
  assert.ok(plan.features.includes('scope3') && plan.features.includes('cbam') && plan.features.includes('xlsx'));
  assert.deepEqual(plan.ai, { used: 0, limit: 15, remaining: 15 });
});

test('company setup requires sector, country and, for India, the state', async () => {
  const u = await signup('setup@example.com');
  let res = await call('POST', '/org/setup', { token: u.token, body: { name: 'Acme Cement Ltd', country: 'India', state: 'Gujarat' } });
  assert.equal(res.status, 400);
  res = await call('POST', '/org/setup', { token: u.token, body: { name: 'Acme Cement Ltd', sector: 'Cement', country: 'India' } });
  assert.equal(res.status, 400);
  assert.match(res.body.error.message, /state/i);
  res = await call('POST', '/org/setup', { token: u.token, body: { name: 'Acme Cement Ltd', sector: 'Cement', country: 'India',
    state: 'Gujarat', employeeBand: '250-999', listed: true, sites: 3, baseYear: 2023, cin: 'L26942GJ1999PLC035623' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { org } = await orgOf(u.token);
  assert.equal(org.setupDone, true);
  assert.equal(org.sector, 'Cement');
  assert.equal(org.state, 'Gujarat');
  assert.equal(org.listed, true);
  assert.equal(org.baseYear, 2023);
  res = await call('PATCH', '/org', { token: u.token, body: { sector: 'Not a sector' } });
  assert.equal(res.status, 400);
});

test('when the trial ends the company is Free, keeps its data, and cannot change Scope 3', async () => {
  const u = await signup('expiry@example.com');
  const { org } = await orgOf(u.token);
  const first = backup({ [S1]: '[{"id":"a","q":1}]', [S3]: '[{"id":"s3","q":2}]' });
  let res = await call('PUT', '/org/inventory', { token: u.token, body: { payload: first, baseVersion: 0 } });
  assert.equal(res.status, 200, JSON.stringify(res.body));

  await expire(org.id);
  const after = await orgOf(u.token);
  assert.equal(after.plan.plan, 'free');
  assert.deepEqual(after.plan.features, []);
  assert.equal(after.plan.lastEnded.plan, 'trial');

  // Still readable, byte for byte.
  res = await call('GET', '/org/inventory', { token: u.token });
  assert.equal(res.body.inventory.payload, first);

  // Scope 1 can change while Scope 3 rows are carried unchanged...
  res = await call('PUT', '/org/inventory', { token: u.token,
    body: { payload: backup({ [S1]: '[{"id":"a","q":5}]', [S3]: '[{"id":"s3","q":2}]' }), baseVersion: 1 } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  // ...but changing Scope 3 is refused.
  res = await call('PUT', '/org/inventory', { token: u.token,
    body: { payload: backup({ [S1]: '[{"id":"a","q":5}]', [S3]: '[{"id":"s3","q":9}]' }), baseVersion: 2 } });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'PREMIUM_REQUIRED');
  assert.equal(res.body.error.feature, 'scope3');

  // Team invites are Premium.
  res = await call('POST', '/org/invitations', { token: u.token, body: { role: 'analyst' } });
  assert.equal(res.status, 403);
});

test('AI estimates: 15 per company on Premium, shared by colleagues; 1 on Free', async () => {
  const admin = await signup('ai-admin@example.com');
  const colleague = await signup('ai-colleague@example.com');
  const inv = await call('POST', '/org/invitations', { token: admin.token, body: { role: 'analyst' } });
  assert.equal(inv.status, 201, JSON.stringify(inv.body));
  const acc = await call('POST', '/org/invitations/accept', { token: colleague.token, body: { token: inv.body.invitation.token } });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));

  for (let i = 0; i < 15; i++) {
    const r = await reserve(i % 2 ? colleague.id : admin.id);
    assert.equal(r.status, 200, `estimate ${i + 1}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.entitlement.plan, 'premium');
  }
  const over = await reserve(colleague.id);
  assert.equal(over.status, 402);
  assert.equal(over.body.entitlement.estimatesUsed, 15);

  // A refund gives one back.
  const used = await sql('SELECT id, user_id FROM estimate_ledger WHERE user_id = ? AND refunded_at IS NULL LIMIT 1', admin.id);
  const refund = await fetch(`${BASE}/entitlements/refund`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-service-secret': SERVICE_SECRET },
    body: JSON.stringify({ userId: admin.id, ledgerId: used[0].id, reason: 'test' }) }).then((r) => r.json());
  assert.equal(refund.entitlement.estimatesRemaining, 1);

  const { org } = await orgOf(admin.token);
  await expire(org.id);
  let r = await reserve(admin.id);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.entitlement.plan, 'free');
  r = await reserve(colleague.id);
  assert.equal(r.status, 402);
  assert.equal(r.body.entitlement.estimatesLimit, 1);
});

test('pilot codes: shown once, stored as a hash, redeemed once, with domain, expiry and revoke checks', async () => {
  const staff = await adminToken();
  const created = await call('POST', '/ops/vouchers', { token: staff,
    body: { count: 4, label: 'Pilot batch A', durationDays: 60, redeemBy: '2099-12-31' } });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const [a, b, c, d] = created.body.codes;
  assert.match(a.code, /^IINVTY-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const domainLocked = await call('POST', '/ops/vouchers', { token: staff,
    body: { count: 1, label: 'Pilot Acme', durationDays: 60, allowedDomain: 'acme-steel.example' } });
  const e = domainLocked.body.codes[0];

  // Only hashes are stored.
  const stored = await sql('SELECT * FROM vouchers');
  const dump = JSON.stringify(stored);
  for (const v of [a, b, c, d, e]) assert.ok(!dump.includes(v.code), 'a plain code was stored');
  const listed = await call('GET', '/ops/vouchers', { token: staff });
  assert.ok(!JSON.stringify(listed.body).includes(a.code));
  assert.equal(listed.body.vouchers.find((v) => v.id === a.id).hint, a.code.slice(-4));

  const first = await signup('pilot@example.com');
  const res = await call('POST', '/org/redeem', { token: first.token, body: { code: a.code.toLowerCase().replace(/-/g, ' ') } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.plan.plan, 'pilot');
  assert.equal(res.body.plan.daysLeft, 60);
  assert.deepEqual(res.body.plan.ai, { used: 0, limit: 15, remaining: 15 });

  const second = await signup('pilot2@example.com');
  let r = await call('POST', '/org/redeem', { token: second.token, body: { code: a.code } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'CODE_USED');

  r = await call('POST', '/org/redeem', { token: second.token, body: { code: e.code } });
  assert.equal(r.body.error.code, 'WRONG_DOMAIN');

  assert.equal((await call('POST', `/ops/vouchers/${b.id}/revoke`, { token: staff })).status, 200);
  r = await call('POST', '/org/redeem', { token: second.token, body: { code: b.code } });
  assert.equal(r.body.error.code, 'CODE_REVOKED');

  await sql('UPDATE vouchers SET redeem_by = ? WHERE id = ?', new Date(Date.now() - 1000).toISOString(), c.id);
  r = await call('POST', '/org/redeem', { token: second.token, body: { code: c.code } });
  assert.equal(r.body.error.code, 'CODE_EXPIRED');

  // Five tries an hour per account; the sixth is refused even with a good code.
  r = await call('POST', '/org/redeem', { token: second.token, body: { code: 'IINVTY-AAAA-AAAA-AAAA' } });
  assert.equal(r.status, 404);
  r = await call('POST', '/org/redeem', { token: second.token, body: { code: d.code } });
  assert.equal(r.status, 429);

  // Redeeming and revoking are logged.
  const events = await sql("SELECT type FROM security_events WHERE type LIKE 'plan.%'");
  assert.ok(events.some((x) => x.type === 'plan.voucher_redeemed'));
  assert.ok(events.some((x) => x.type === 'plan.voucher_refused'));
  const actions = await call('GET', '/ops/admin-actions', { token: staff });
  const names = JSON.stringify(actions.body);
  assert.ok(names.includes('vouchers_created') && names.includes('voucher_revoked'));
});

test('a pilot lasts its 60 days; on day 61 the company is Free and keeps its inventory', async () => {
  const staff = await adminToken();
  const { body } = await call('POST', '/ops/vouchers', { token: staff, body: { count: 1, label: 'Pilot day 61', durationDays: 60 } });
  const u = await signup('day61@example.com');
  assert.equal((await call('POST', '/org/redeem', { token: u.token, body: { code: body.codes[0].code } })).status, 200);
  const payload = backup({ [S1]: '[{"id":"x"}]' });
  assert.equal((await call('PUT', '/org/inventory', { token: u.token, body: { payload, baseVersion: 0 } })).status, 200);
  const { org, plan } = await orgOf(u.token);
  assert.equal(plan.plan, 'pilot');
  const ends = new Date(plan.endsAt).getTime();
  const starts = new Date(plan.startsAt).getTime();
  assert.equal(Math.round((ends - starts) / 86_400_000), 60);
  // Day 61: the end date is now in the past.
  await sql("UPDATE subscriptions SET starts_at = ?, ends_at = ? WHERE org_id = ? AND plan = 'pilot'",
    new Date(Date.now() - 61 * 86_400_000).toISOString(), new Date(Date.now() - 86_400_000).toISOString(), org.id);
  const later = await orgOf(u.token);
  assert.equal(later.plan.plan, 'free');
  assert.equal(later.plan.lastEnded.plan, 'pilot');
  assert.equal((await call('GET', '/org/inventory', { token: u.token })).body.inventory.payload, payload);
});

test('inventory: round trip, stale saves refused, shape checked, size capped', async () => {
  const u = await signup('inventory@example.com');
  assert.equal((await call('GET', '/org/inventory', { token: u.token })).body.inventory, null);
  const payload = backup({
    [S1]: '[{"id":"r1","fuel":"Diesel","quantity":120.5}]',
    INVTY_GHG_INVENTORY_DATA_V2_BOUNDARY: 'Operational control',
    INVTY_GHG_INVENTORY_DATA_V2_TURNOVER: '42.5',
    INVTY_GHG_REPORT_META_V1: '{"preparedBy":"Unicode ✓ ünïcödé"}',
  });
  let res = await call('PUT', '/org/inventory', { token: u.token, body: { payload, baseVersion: 0 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.version, 1);
  res = await call('GET', '/org/inventory', { token: u.token });
  assert.equal(res.body.inventory.payload, payload);
  assert.equal(res.body.inventory.version, 1);

  res = await call('PUT', '/org/inventory', { token: u.token, body: { payload, baseVersion: 0 } });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'STALE_VERSION');
  assert.equal(res.body.error.version, 1);

  res = await call('PUT', '/org/inventory', { token: u.token, body: { payload: backup({ EVIL: '1' }), baseVersion: 1 } });
  assert.equal(res.status, 400);
  res = await call('PUT', '/org/inventory', { token: u.token, body: { payload: backup({ [S1]: '{"not":"an array"}' }), baseVersion: 1 } });
  assert.equal(res.status, 400);
  res = await call('PUT', '/org/inventory', { token: u.token, body: { payload: JSON.stringify({ version: 2, entries: {} }), baseVersion: 1 } });
  assert.equal(res.status, 400);

  const big = backup({ [S1]: JSON.stringify([{ note: 'x'.repeat(2 * 1024 * 1024) }]) });
  res = await call('PUT', '/org/inventory', { token: u.token, body: { payload: big, baseVersion: 1 } });
  assert.equal(res.status, 413);
});

test('team: invite, roles, reviewers read only, and no company sees another company', async () => {
  const admin = await signup('team-admin@example.com');
  const reviewer = await signup('team-reviewer@example.com');
  const outsider = await signup('outsider@example.com');
  const payload = backup({ [S1]: '[{"id":"team"}]' });
  await call('PUT', '/org/inventory', { token: admin.token, body: { payload, baseVersion: 0 } });

  // An invitation for a named address only works for that address.
  const named = await call('POST', '/org/invitations', { token: admin.token, body: { role: 'reviewer', email: 'team-reviewer@example.com' } });
  let r = await call('POST', '/org/invitations/accept', { token: outsider.token, body: { token: named.body.invitation.token } });
  assert.equal(r.status, 403);
  r = await call('POST', '/org/invitations/accept', { token: reviewer.token, body: { token: named.body.invitation.token } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Used once.
  r = await call('POST', '/org/invitations/accept', { token: outsider.token, body: { token: named.body.invitation.token } });
  assert.equal(r.status, 404);

  const seen = await call('GET', '/org/inventory', { token: reviewer.token });
  assert.equal(seen.body.inventory.payload, payload);
  r = await call('PUT', '/org/inventory', { token: reviewer.token, body: { payload, baseVersion: 1 } });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'READ_ONLY_ROLE');
  r = await call('PATCH', '/org', { token: reviewer.token, body: { name: 'Hijacked' } });
  assert.equal(r.status, 403);
  r = await call('POST', '/org/redeem', { token: reviewer.token, body: { code: 'IINVTY-AAAA-AAAA-AAAA' } });
  assert.equal(r.status, 403);

  // The outsider's company is their own.
  assert.equal((await call('GET', '/org/inventory', { token: outsider.token })).body.inventory, null);
  const members = await call('GET', '/org/members', { token: outsider.token });
  assert.equal(members.body.members.length, 1);
  const ourMembers = await call('GET', '/org/members', { token: admin.token });
  assert.equal(ourMembers.body.members.length, 2);
  // Another company's member is simply not found.
  r = await call('DELETE', `/org/members/${admin.id}`, { token: outsider.token });
  assert.equal(r.status, 404);

  // The last admin cannot leave or be demoted.
  r = await call('DELETE', `/org/members/${admin.id}`, { token: admin.token });
  assert.equal(r.status, 409);
  r = await call('PATCH', `/org/members/${admin.id}`, { token: admin.token, body: { role: 'analyst' } });
  assert.equal(r.status, 409);

  // Removed members start again on their own, on Free.
  r = await call('DELETE', `/org/members/${reviewer.id}`, { token: admin.token });
  assert.equal(r.status, 200);
  const alone = await orgOf(reviewer.token);
  assert.equal(alone.plan.plan, 'free');
  assert.equal((await call('GET', '/org/inventory', { token: reviewer.token })).body.inventory, null);
});

test('admin console: companies listed, extend and change plan logged; staff only', async () => {
  const staff = await adminToken();
  const u = await signup('ops-org@example.com');
  const { org } = await orgOf(u.token);
  assert.equal((await call('GET', '/ops/orgs', { token: u.token })).status, 403);
  assert.equal((await call('POST', '/ops/vouchers', { token: u.token, body: { count: 1, label: 'x' } })).status, 403);

  const list = await call('GET', '/ops/orgs', { token: staff });
  const row = list.body.orgs.find((o) => o.id === org.id);
  assert.equal(row.plan, 'trial');
  assert.equal(row.adminEmail, 'ops-org@example.com');
  // Staff accounts' own workspaces are not client companies.
  const me = await call('GET', '/org', { token: staff });
  assert.ok(!list.body.orgs.some((o) => o.id === me.body.org.id), 'staff workspace listed as a company');

  let r = await call('POST', `/ops/orgs/${org.id}/extend`, { token: staff, body: { days: 10 } });
  assert.equal(r.status, 200);
  assert.equal((await orgOf(u.token)).plan.daysLeft, 17);
  r = await call('POST', `/ops/orgs/${org.id}/plan`, { token: staff, body: { plan: 'premium', days: null } });
  assert.equal(r.status, 200);
  const now = await orgOf(u.token);
  assert.equal(now.plan.plan, 'premium');
  assert.equal(now.plan.endsAt, null);
  r = await call('POST', `/ops/orgs/${org.id}/plan`, { token: staff, body: { plan: 'free' } });
  assert.equal((await orgOf(u.token)).plan.plan, 'free');

  const log = JSON.stringify((await call('GET', '/ops/admin-actions', { token: staff })).body);
  assert.ok(log.includes('org_plan_extended') && log.includes('org_plan_set'));
});

test('accounts from before plans: premium stays premium, others are Free with no fresh trial', async () => {
  const paid = await signup('legacy-paid@example.com');
  const plain = await signup('legacy-free@example.com');
  for (const u of [paid, plain]) {
    const [{ org_id: orgId }] = await sql('SELECT org_id FROM org_members WHERE user_id = ?', u.id);
    await sql('DELETE FROM organizations WHERE id = ?', orgId);
  }
  await sql("INSERT INTO entitlements (user_id, plan, estimates_used) VALUES (?, 'premium', 3)", paid.id);
  const p = await orgOf(paid.token);
  assert.equal(p.plan.plan, 'premium');
  assert.equal(p.plan.endsAt, null);
  assert.equal(p.role, 'admin');
  const f = await orgOf(plain.token);
  assert.equal(f.plan.plan, 'free');
});
