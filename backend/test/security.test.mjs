/**
 * Phase 1 security: no seeded account with a known password can sign in to a
 * production server; the first administrator must replace its one-time
 * password; sample accounts and the demo-accounts list never exist in
 * production; phone sign-in is not offered without an SMS service.
 *
 * Every server here runs on a throwaway SQLite file and reads no settings file
 * (IINVTY_NO_ENV_FILES=1), so nothing touches a real database.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dirs = [];
let PORT = 6500 + Math.floor(Math.random() * 300);

function newDbFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'iinvty-sec-'));
  dirs.push(dir);
  return path.join(dir, 'sec.db');
}

const secret = () => randomBytes(32).toString('base64url');

/** Starts the server; resolves with { base, stop, output() }. */
async function startServer(env) {
  const port = PORT++;
  let out = '';
  const child = spawn(process.execPath, ['dist/index.js'], {
    env: {
      PATH: process.env.PATH, IINVTY_NO_ENV_FILES: '1', PORT: String(port),
      RATE_LIMIT_MAX_REQUESTS: '100000', CORS_ORIGIN: 'http://localhost:5173', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${port}/api`;
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* starting */ }
    if (child.exitCode !== null) throw new Error(`server exited: ${out}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    base,
    output: () => out,
    stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }),
  };
}

const production = (dbFile, extra = {}) => ({
  NODE_ENV: 'production', IINVTY_DB_FILE: dbFile, JWT_SECRET: secret(), API_SECRET_KEY: secret(), ...extra,
});

async function call(base, method, url, { token, body } = {}) {
  const res = await fetch(`${base}/v1${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

test('an account seeded by an earlier version is retired on a production start', async () => {
  const dbFile = newDbFile();
  // Create the schema with a development start (no accounts seeded).
  const dev = await startServer({ NODE_ENV: 'development', IINVTY_DB_FILE: dbFile });
  await dev.stop();

  // Put back what an old version left: the seeded admin, with a password an
  // attacker knows, and a live session.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(dbFile);
  const known = 'a-password-anyone-could-read';
  const salt = randomBytes(16).toString('hex');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO users (id, email, password_hash, salt, name, company_name, role, created_at, updated_at)
    VALUES ('usr-admin-invty-001', 'admin@invty.com', ?, ?, 'Old admin', 'Old company', 'ADMIN', ?, ?)`)
    .run(scryptSync(known, salt, 64).toString('hex'), salt, now, now);
  const oldToken = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(oldToken, 'usr-admin-invty-001', now, new Date(Date.now() + 86_400_000).toISOString());
  db.close();

  const prod = await startServer(production(dbFile));
  try {
    const login = await call(prod.base, 'POST', '/auth/login', { body: { email: 'admin@invty.com', password: known } });
    assert.notEqual(login.status, 200, 'the known password must not sign in');
    assert.equal((await call(prod.base, 'GET', '/auth/me', { token: oldToken })).status, 401, 'the old session must be gone');
  } finally {
    await prod.stop();
  }
  const check = new DatabaseSync(dbFile);
  const row = check.prepare("SELECT status FROM users WHERE id = 'usr-admin-invty-001'").get();
  const event = check.prepare("SELECT COUNT(*) AS n FROM security_events WHERE type = 'account.seed_retired'").get();
  check.close();
  assert.equal(row.status, 'suspended');
  assert.equal(Number(event.n), 1);
});

test('production seeds no sample accounts and has no demo-accounts list', async () => {
  const prod = await startServer(production(newDbFile(), { IINVTY_SEED_DEMO_PASSWORD: secret() }));
  try {
    const login = await call(prod.base, 'POST', '/auth/login', { body: { email: 'admin@example.com', password: 'anything-at-all-here' } });
    assert.equal(login.status, 401);
    assert.equal((await call(prod.base, 'GET', '/auth/demo-accounts')).status, 404);
    const status = await call(prod.base, 'GET', '/auth/status');
    assert.equal(status.body.methods.mobile, false, 'no SMS service, so no phone sign-in');
    assert.equal((await call(prod.base, 'POST', '/auth/mobile/send-otp', { body: { phone: '+919000000001' } })).status, 503);
  } finally {
    await prod.stop();
  }
});

test('the first administrator must replace the one-time password before anything else', async () => {
  const prod = await startServer(production(newDbFile(), { ADMIN_EMAIL: 'owner@example.com' }));
  try {
    const match = prod.output().match(/One-time password: (\S+)/);
    assert.ok(match, 'the one-time password is printed once in the log');
    const login = await call(prod.base, 'POST', '/auth/login', { body: { email: 'owner@example.com', password: match[1] } });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.mustChangePassword, true);
    const token = login.body.token;

    const blocked = await call(prod.base, 'GET', '/ops/whoami', { token });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

    const changed = await call(prod.base, 'POST', '/auth/change-password', {
      token, body: { currentPassword: match[1], newPassword: 'a new long password for the owner' },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal((await call(prod.base, 'GET', '/ops/whoami', { token })).status, 200);
    const again = await call(prod.base, 'POST', '/auth/login', { body: { email: 'owner@example.com', password: 'a new long password for the owner' } });
    assert.equal(again.body.user.mustChangePassword, false);
  } finally {
    await prod.stop();
  }
});

test('development seeds sample accounts only when a password is supplied', async () => {
  const none = await startServer({ NODE_ENV: 'development', IINVTY_DB_FILE: newDbFile() });
  try {
    assert.equal((await call(none.base, 'POST', '/auth/login', { body: { email: 'admin@example.com', password: 'anything-at-all-here' } })).status, 401);
  } finally {
    await none.stop();
  }
  const pw = secret();
  const seeded = await startServer({ NODE_ENV: 'development', IINVTY_DB_FILE: newDbFile(), IINVTY_SEED_DEMO_PASSWORD: pw });
  try {
    const login = await call(seeded.base, 'POST', '/auth/login', { body: { email: 'admin@example.com', password: pw } });
    assert.equal(login.status, 200);
    assert.match(login.body.user.companyName, /demo data/);
  } finally {
    await seeded.stop();
  }
});

test('production refuses to start without a permanent database (no silent data loss)', async () => {
  const { DATABASE_URL, DATABASE_URL_UNPOOLED, ...rest } = production(newDbFile());
  delete rest.IINVTY_DB_FILE;
  await assert.rejects(startServer(rest), /permanent database/);
});
