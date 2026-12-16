/**
 * Password reset by email and "Sign in with Microsoft".
 *
 * Every server here runs on a throwaway SQLite file and reads no settings
 * file. Microsoft tokens are signed with a key made in this test and served
 * from a local key address, so nothing reaches Microsoft or a mail service.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const dirs = [];
let PORT = 7100 + Math.floor(Math.random() * 300);

function newDbFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'iinvty-auth-'));
  dirs.push(dir);
  return path.join(dir, 'auth.db');
}

async function startServer(env) {
  const port = PORT++;
  let out = '';
  const child = spawn(process.execPath, ['dist/index.js'], {
    env: {
      PATH: process.env.PATH, IINVTY_NO_ENV_FILES: '1', PORT: String(port), NODE_ENV: 'development',
      IINVTY_DB_FILE: newDbFile(), RATE_LIMIT_MAX_REQUESTS: '100000', CORS_ORIGIN: 'http://localhost:5173', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const base = `http://127.0.0.1:${port}/api`;
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${base}/health`)).ok) break; } catch { /* starting */ }
    if (child.exitCode !== null) throw new Error(`server exited: ${out}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    base,
    output: () => out,
    exited,
    stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }),
  };
}

async function call(base, method, url, { token, body } = {}) {
  const res = await fetch(`${base}/v1${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const until = async (fn, ms = 5000) => {
  for (let t = 0; t < ms; t += 50) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); }
  return null;
};

after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

// ── Password reset ─────────────────────────────────────────────────────────

test('forgot password emails a single-use link that sets a new password and signs out everywhere', async () => {
  const srv = await startServer({ MAIL_PROVIDER: 'console', APP_PUBLIC_URL: 'https://portal.example.com' });
  try {
    const status = await call(srv.base, 'GET', '/auth/status');
    assert.equal(status.body.methods.passwordReset, true);

    const email = 'reset.me@example.com';
    const signup = await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password: 'original-password-1', name: 'Reset Me', companyName: 'Reset Co' },
    });
    assert.equal(signup.status, 201, JSON.stringify(signup.body));
    const oldSession = signup.body.token;

    const unknown = await call(srv.base, 'POST', '/auth/forgot-password', { body: { email: 'nobody@example.com' } });
    const known = await call(srv.base, 'POST', '/auth/forgot-password', { body: { email } });
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.equal(unknown.body.message, known.body.message, 'the reply must not reveal whether an account exists');

    const link = await until(() => srv.output().match(/https:\/\/portal\.example\.com\/\?page=login#reset=([A-Za-z0-9_-]+)/));
    assert.ok(link, `no reset link was sent:\n${srv.output()}`);
    assert.ok(!srv.output().includes('to=nobody@example.com'), 'an unknown address must not get an email');
    const token = link[1];

    const weak = await call(srv.base, 'POST', '/auth/reset-password', { body: { token, password: 'short' } });
    assert.equal(weak.status, 400);

    const ok = await call(srv.base, 'POST', '/auth/reset-password', { body: { token, password: 'brand-new-password-2' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));

    const again = await call(srv.base, 'POST', '/auth/reset-password', { body: { token, password: 'another-password-3' } });
    assert.equal(again.status, 400, 'a reset link must work only once');

    assert.equal((await call(srv.base, 'GET', '/auth/me', { token: oldSession })).status, 401, 'old sessions must end');
    assert.equal((await call(srv.base, 'POST', '/auth/login', { body: { email, password: 'original-password-1' } })).status, 401);
    assert.equal((await call(srv.base, 'POST', '/auth/login', { body: { email, password: 'brand-new-password-2' } })).status, 200);

    const forged = await call(srv.base, 'POST', '/auth/reset-password', {
      body: { token: randomBytes(32).toString('base64url'), password: 'attacker-password-9' },
    });
    assert.equal(forged.status, 400, 'a made-up token must be refused');
  } finally { await srv.stop(); }
});

test('reset requests are limited per address and per connection', async () => {
  const srv = await startServer({ MAIL_PROVIDER: 'console' });
  try {
    const email = 'flood@example.com';
    await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password: 'original-password-1', name: 'Flood', companyName: 'Flood Co' },
    });
    for (let i = 0; i < 5; i++) {
      assert.equal((await call(srv.base, 'POST', '/auth/forgot-password', { body: { email } })).status, 200);
    }
    await new Promise((r) => setTimeout(r, 500));
    const sent = (srv.output().match(/to=flood@example\.com/g) || []).length;
    assert.equal(sent, 1, 'only one email per address every two minutes');
    assert.equal((await call(srv.base, 'POST', '/auth/forgot-password', { body: { email } })).status, 429);
  } finally { await srv.stop(); }
});

test('without a mail service, forgot password says so instead of pretending', async () => {
  const srv = await startServer({});
  try {
    const status = await call(srv.base, 'GET', '/auth/status');
    assert.equal(status.body.methods.passwordReset, false);
    const res = await call(srv.base, 'POST', '/auth/forgot-password', { body: { email: 'a@example.com' } });
    assert.equal(res.status, 503);
  } finally { await srv.stop(); }
});

test('production refuses to print reset links to the log', async () => {
  const srv = spawn(process.execPath, ['dist/index.js'], {
    env: {
      PATH: process.env.PATH, IINVTY_NO_ENV_FILES: '1', PORT: String(PORT++), NODE_ENV: 'production',
      IINVTY_DB_FILE: newDbFile(), JWT_SECRET: randomBytes(32).toString('base64url'),
      API_SECRET_KEY: randomBytes(32).toString('base64url'), MAIL_PROVIDER: 'console',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((resolve) => {
    const t = setTimeout(() => { srv.kill('SIGTERM'); resolve('still running'); }, 15000);
    srv.once('exit', (c) => { clearTimeout(t); resolve(c); });
  });
  assert.equal(code, 1, out);
  assert.match(out, /MAIL_PROVIDER=console/);
});

// ── Sign in with Microsoft ─────────────────────────────────────────────────

const CLIENT_ID = '11111111-2222-3333-4444-555555555555';
const CONSUMER = '9188040d-6c67-4c5b-b112-36a304b66dad';
const WORK = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const KID = 'test-key-1';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });

const jwksServer = createServer((_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KID, use: 'sig', alg: 'RS256' }] }));
});
await new Promise((r) => jwksServer.listen(0, '127.0.0.1', r));
after(() => jwksServer.close());
const JWKS_URL = `http://127.0.0.1:${jwksServer.address().port}/keys`;

function msToken(claims = {}, { key = privateKey, kid = KID } = {}) {
  const tid = claims.tid ?? CONSUMER;
  return jwt.sign({
    aud: CLIENT_ID, iss: `https://login.microsoftonline.com/${tid}/v2.0`, tid,
    name: 'Test Person', email: 'person@outlook.com', ...claims,
  }, key, { algorithm: 'RS256', keyid: kid, expiresIn: '10m' });
}

test('Microsoft sign-in accepts only genuine tokens issued for this app', async () => {
  const srv = await startServer({ MICROSOFT_CLIENT_ID: CLIENT_ID, MICROSOFT_JWKS_URL: JWKS_URL });
  try {
    const status = await call(srv.base, 'GET', '/auth/status');
    assert.equal(status.body.methods.microsoft, true);
    assert.equal(status.body.providers.microsoftClientId, CLIENT_ID);

    const ok = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken() } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.user.email, 'person@outlook.com');
    assert.equal(ok.body.user.authProvider, 'microsoft');
    assert.equal((await call(srv.base, 'GET', '/auth/me', { token: ok.body.token })).status, 200);

    const wrongApp = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken({ aud: 'someone-elses-app' }) } });
    assert.equal(wrongApp.status, 401, 'a token for another app must be refused');

    const forged = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken({}, { key: other.privateKey }) } });
    assert.equal(forged.status, 401, 'a token not signed by Microsoft must be refused');

    const unknownKey = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken({}, { kid: 'nope' }) } });
    assert.equal(unknownKey.status, 401);

    const wrongIssuer = await call(srv.base, 'POST', '/auth/microsoft', {
      body: { idToken: msToken({ iss: `https://login.microsoftonline.com/${WORK}/v2.0` }) },
    });
    assert.equal(wrongIssuer.status, 401, 'the issuer must match the tenant');

    const expired = jwt.sign({ aud: CLIENT_ID, iss: `https://login.microsoftonline.com/${CONSUMER}/v2.0`, tid: CONSUMER,
      email: 'person@outlook.com', exp: Math.floor(Date.now() / 1000) - 3600 }, privateKey, { algorithm: 'RS256', keyid: KID });
    assert.equal((await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: expired } })).status, 401);

    const none = await call(srv.base, 'POST', '/auth/microsoft', {
      body: { idToken: jwt.sign({ aud: CLIENT_ID, tid: CONSUMER, email: 'x@outlook.com' }, '', { algorithm: 'none' }) },
    });
    assert.ok(none.status === 401 || none.status === 400, 'an unsigned token must be refused');
  } finally { await srv.stop(); }
});

test('a work tenant cannot claim an email address it does not own', async () => {
  const srv = await startServer({ MICROSOFT_CLIENT_ID: CLIENT_ID, MICROSOFT_JWKS_URL: JWKS_URL });
  try {
    // A victim with a password account.
    await call(srv.base, 'POST', '/auth/signup', {
      body: { email: 'ceo@victim.com', password: 'victim-password-1', name: 'Victim', companyName: 'Victim Co' },
    });
    // An attacker's own tenant sets the user's email to the victim's address.
    const takeover = await call(srv.base, 'POST', '/auth/microsoft', {
      body: { idToken: msToken({ tid: WORK, email: 'ceo@victim.com', preferred_username: 'mallory#EXT#@evil.onmicrosoft.com' }) },
    });
    assert.equal(takeover.status, 403, JSON.stringify(takeover.body));

    // With Microsoft's verified-domain flag the address is trusted.
    const verified = await call(srv.base, 'POST', '/auth/microsoft', {
      body: { idToken: msToken({ tid: WORK, email: 'analyst@contoso.com', xms_edov: true }) },
    });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.user.email, 'analyst@contoso.com');

    // Otherwise the tenant's own sign-in name is used.
    const upn = await call(srv.base, 'POST', '/auth/microsoft', {
      body: { idToken: msToken({ tid: WORK, email: undefined, preferred_username: 'Lead@Contoso.com' }) },
    });
    assert.equal(upn.status, 200, JSON.stringify(upn.body));
    assert.equal(upn.body.user.email, 'lead@contoso.com');
  } finally { await srv.stop(); }
});

test('Microsoft sign-in can be limited to work accounts, and is off without a client id', async () => {
  const work = await startServer({ MICROSOFT_CLIENT_ID: CLIENT_ID, MICROSOFT_JWKS_URL: JWKS_URL, MICROSOFT_TENANT_ID: 'organizations' });
  try {
    const personal = await call(work.base, 'POST', '/auth/microsoft', { body: { idToken: msToken() } });
    assert.equal(personal.status, 403);
  } finally { await work.stop(); }

  const off = await startServer({});
  try {
    assert.equal((await call(off.base, 'GET', '/auth/status')).body.methods.microsoft, false);
    assert.equal((await call(off.base, 'POST', '/auth/microsoft', { body: { idToken: msToken() } })).status, 404);
  } finally { await off.stop(); }
});

// ── Email verification at sign-up ──────────────────────────────────────────

test('sign-up emails a 6-digit code and creates the account only when the code comes back', async () => {
  const srv = await startServer({ MAIL_PROVIDER: 'console', EMAIL_VERIFICATION: 'required' });
  try {
    assert.equal((await call(srv.base, 'GET', '/auth/status')).body.methods.emailVerification, true);

    const email = 'new.person@example.com';
    const password = 'verified-password-1';
    const start = await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password, name: 'New Person', companyName: 'New Co' },
    });
    assert.equal(start.status, 202, JSON.stringify(start.body));
    assert.equal(start.body.verificationRequired, true);
    assert.equal(start.body.token, undefined, 'no session before the address is proven');

    // Not an account yet: signing in fails.
    assert.equal((await call(srv.base, 'POST', '/auth/login', { body: { email, password } })).status, 401);

    const mail = await until(() => srv.output().match(/to=new\.person@example\.com[\s\S]*?\n\s+(\d{6})\n/));
    assert.ok(mail, `no code was sent:\n${srv.output()}`);
    const code = mail[1];
    const wrongCode = code === '000000' ? '111111' : '000000';

    const wrong = await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code: wrongCode } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, 'CODE_WRONG');

    const ok = await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.ok(ok.body.token);
    assert.equal(ok.body.user.email, email);
    assert.equal(ok.body.user.role, 'ESG_ANALYST');

    const reuse = await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code } });
    assert.equal(reuse.status, 410, 'a code works once');

    assert.equal((await call(srv.base, 'POST', '/auth/login', { body: { email, password } })).status, 200);
    const dup = await call(srv.base, 'POST', '/auth/signup', { body: { email, password, name: 'Again', companyName: 'Again Co' } });
    assert.equal(dup.status, 409);
  } finally { await srv.stop(); }
});

test('sign-up codes stop working after five wrong tries, and resend is limited', async () => {
  const srv = await startServer({ MAIL_PROVIDER: 'console', EMAIL_VERIFICATION: 'required' });
  try {
    const email = 'guess.me@example.com';
    const start = await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password: 'guessing-password-1', name: 'Guess Me', companyName: 'Guess Co' },
    });
    assert.equal(start.status, 202);
    const mail = await until(() => srv.output().match(/to=guess\.me@example\.com[\s\S]*?\n\s+(\d{6})\n/));
    const code = mail[1];
    const wrongCode = code === '000000' ? '111111' : '000000';
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code: wrongCode } })).status);
    assert.deepEqual(codes, [400, 400, 400, 400, 410]);
    const late = await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code } });
    assert.equal(late.status, 410, 'the right code is refused after too many wrong ones');

    // Resend right away is accepted but sends nothing new (one code a minute).
    const before = (srv.output().match(/to=guess\.me@example\.com/g) || []).length;
    const resend = await call(srv.base, 'POST', '/auth/signup/resend', { body: { email } });
    assert.equal(resend.status, 200);
    const unknown = await call(srv.base, 'POST', '/auth/signup/resend', { body: { email: 'nobody@example.com' } });
    assert.equal(unknown.body.message, resend.body.message, 'the reply must not reveal pending sign-ups');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((srv.output().match(/to=guess\.me@example\.com/g) || []).length, before);
    assert.ok(!srv.output().includes('to=nobody@example.com'));
  } finally { await srv.stop(); }
});

test('without email verification, sign-up still signs in at once', async () => {
  const srv = await startServer({ MAIL_PROVIDER: 'console', EMAIL_VERIFICATION: 'off' });
  try {
    assert.equal((await call(srv.base, 'GET', '/auth/status')).body.methods.emailVerification, false);
    const res = await call(srv.base, 'POST', '/auth/signup', {
      body: { email: 'instant@example.com', password: 'instant-password-1', name: 'Instant', companyName: 'Instant Co' },
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.token);
  } finally { await srv.stop(); }
});

test('email can go through Brevo: the sign-up code arrives in a Brevo API request', async () => {
  const received = [];
  const fake = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      received.push({ path: req.url, key: req.headers['api-key'], body: JSON.parse(body) });
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end('{"messageId":"<test@brevo>"}');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const srv = await startServer({
    BREVO_API_KEY: 'test-brevo-key', BREVO_API_URL: `http://127.0.0.1:${fake.address().port}/v3/smtp/email`,
    MAIL_FROM: 'IINVTY <sender@example.com>', EMAIL_VERIFICATION: 'required',
  });
  try {
    const status = await call(srv.base, 'GET', '/auth/status');
    assert.equal(status.body.methods.emailVerification, true);
    assert.equal(status.body.methods.passwordReset, true);

    const email = 'brevo.user@example.com';
    const start = await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password: 'brevo-password-12', name: 'Brevo User', companyName: 'Brevo Co' },
    });
    assert.equal(start.status, 202, JSON.stringify(start.body));
    assert.equal(received.length, 1);
    const sent = received[0];
    assert.equal(sent.path, '/v3/smtp/email');
    assert.equal(sent.key, 'test-brevo-key');
    assert.deepEqual(sent.body.sender, { name: 'IINVTY', email: 'sender@example.com' });
    assert.deepEqual(sent.body.to, [{ email }]);
    const code = sent.body.textContent.match(/\n\s+(\d{6})\n/)[1];
    assert.match(sent.body.htmlContent, new RegExp(code));

    const ok = await call(srv.base, 'POST', '/auth/signup/verify', { body: { email, code } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  } finally {
    await srv.stop();
    await new Promise((r) => fake.close(r));
  }
});

// ── One-time password replaced after a provider sign-in ────────────────────

test('after Microsoft sign-in, an account on a one-time password sets a new one without typing it', async () => {
  const dbFile = newDbFile();
  const srv = await startServer({ IINVTY_DB_FILE: dbFile, MICROSOFT_CLIENT_ID: CLIENT_ID, MICROSOFT_JWKS_URL: JWKS_URL });
  try {
    const email = 'person@outlook.com';
    const signup = await call(srv.base, 'POST', '/auth/signup', {
      body: { email, password: 'the-one-time-password', name: 'Owner', companyName: 'Owner Co' },
    });
    assert.equal(signup.status, 201);
    // The state an operator's forced reset (or the first administrator) leaves behind.
    const { DatabaseSync } = await import('node:sqlite');
    const raw = new DatabaseSync(dbFile);
    raw.prepare('UPDATE users SET must_change_password = 1 WHERE lower(email) = ?').run(email);
    raw.close();

    // An email/password session still needs the current password.
    const byPassword = await call(srv.base, 'POST', '/auth/login', { body: { email, password: 'the-one-time-password' } });
    assert.equal(byPassword.body.user.mustChangePassword, true);
    const refused = await call(srv.base, 'POST', '/auth/change-password', {
      token: byPassword.body.token, body: { newPassword: 'attempted-new-password-1' },
    });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error.message, 'Enter your current password.');

    // A fresh Microsoft session has proved the email: no one-time password needed.
    const ms = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken({ email }) } });
    assert.equal(ms.status, 200, JSON.stringify(ms.body));
    assert.equal(ms.body.user.mustChangePassword, true);
    const changed = await call(srv.base, 'POST', '/auth/change-password', {
      token: ms.body.token, body: { newPassword: 'owner-chosen-password-2' },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));

    assert.equal((await call(srv.base, 'POST', '/auth/login', { body: { email, password: 'the-one-time-password' } })).status, 401,
      'the one-time password stops working');
    const after = await call(srv.base, 'POST', '/auth/login', { body: { email, password: 'owner-chosen-password-2' } });
    assert.equal(after.status, 200);
    assert.equal(after.body.user.mustChangePassword, false);

    // Once the password is the owner's own, a provider session no longer skips the check.
    const ms2 = await call(srv.base, 'POST', '/auth/microsoft', { body: { idToken: msToken({ email }) } });
    const noSkip = await call(srv.base, 'POST', '/auth/change-password', {
      token: ms2.body.token, body: { newPassword: 'hijack-attempt-password-3' },
    });
    assert.equal(noSkip.status, 400);
  } finally { await srv.stop(); }
});
