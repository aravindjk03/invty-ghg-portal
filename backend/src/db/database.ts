import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

import type { Db } from './driver';

export interface UserRecord {
  id: string;
  email: string;
  phone?: string | null;
  password_hash: string;
  salt: string;
  name: string;
  company_name: string;
  role: 'ADMIN' | 'ESG_MANAGER' | 'ESG_ANALYST' | 'AUDITOR' | 'OPERATOR' | 'SECURITY';
  status?: 'active' | 'suspended';
  last_login_at?: string | null;
  suspended_reason?: string | null;
  /** 1 when the account holds a one-time password that must be replaced before anything else. */
  must_change_password?: number | boolean | null;
  avatar_url?: string | null;
  auth_provider?: string;
  created_at: string;
  updated_at: string;
}

export interface SessionRecord {
  token: string;
  user_id: string;
  created_at: string;
  expires_at: string;
}

/** What an account may do. `free` gets a fixed number of AI estimates. */
export type Plan = 'free' | 'premium';

export interface Entitlement {
  userId: string;
  plan: Plan;
  estimatesUsed: number;
  estimatesLimit: number | null;   // null = no limit (premium)
  estimatesRemaining: number | null;
  firstUsedAt?: string | null;
  lastUsedAt?: string | null;
  upgradedAt?: string | null;
}

/** The outcome of trying to spend one estimate. */
export interface Reservation {
  allowed: boolean;
  entitlement: Entitlement;
  ledgerId?: string;
}

export interface LeadRow {
  id: string;
  name: string;
  workEmail: string;
  companyName: string;
  sector: string;
  phone?: string;
  primaryNeed: string;
  /** What they were trying to do when asked. 'premium' is an upgrade request. */
  requestedAction?: string;
  referralSource: string;
  annualTurnoverOrProduction?: string;
  inventoryStats?: Record<string, unknown>;
  capturedAt: string;
  ipAddress?: string;
}

export interface SafeUser {
  id: string;
  email: string;
  phone?: string;
  name: string;
  companyName: string;
  role: string;
  avatarUrl?: string;
  authProvider?: string;
  createdAt: string;
  /** 'suspended' accounts are refused at sign-in and on every request. */
  status?: 'active' | 'suspended';
  /** The account signed in with a one-time password and must set its own before doing anything else. */
  mustChangePassword?: boolean;
}

export interface AuditBlockRow {
  owner_id: string;
  block_index: number;
  timestamp: string;
  action: string;
  entity_id: string;
  actor: string;
  payload_summary: string;
  previous_block_hash: string;
  block_hash: string;
}

/**
 * One spelling for a phone number, so the same handset is the same account
 * however it was typed, and so nothing but digits and a leading + ever
 * reaches a query.
 */
export function normalisePhone(phone: string): string {
  const trimmed = String(phone ?? '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  return hasPlus ? `+${digits}` : digits;
}

/** Sample accounts for development and tests. Neutral names, labelled as samples. */
const SAMPLE_ACCOUNTS: Array<Pick<UserRecord, 'id' | 'email' | 'name' | 'company_name' | 'role'>> = [
  { id: 'usr-sample-admin', email: 'admin@example.com', name: 'Sample Administrator', company_name: 'Sample Company (demo data)', role: 'ADMIN' },
  { id: 'usr-sample-analyst', email: 'analyst@example.com', name: 'Sample Analyst', company_name: 'Sample Company (demo data)', role: 'ESG_ANALYST' },
];

/** Ids and emails of accounts seeded by earlier versions with published passwords. */
const RETIRED_SEED_IDS = ['usr-admin-invty-001', 'usr-demo-lead-002'];
const RETIRED_SEED_EMAILS = ['admin@invty.com', 'demo@company.com'];

class DatabaseService {
  private _db: Db | null = null;
  private ready: Promise<void> | null = null;

  private get db(): Db {
    if (!this._db) throw new Error('Database not initialised: await dbService.init() before serving requests.');
    return this._db;
  }

  /** Which database is in use, for /api/health and the logs. */
  public get kind(): Db['kind'] | null {
    return this._db?.kind ?? null;
  }

  /** How it is reached: sqlite, pg (TCP) or neon-http (HTTPS). */
  public get driver(): 'sqlite' | 'pg' | 'neon-http' | null {
    if (!this._db) return null;
    if (this._db.kind === 'sqlite') return 'sqlite';
    return (process.env.DATABASE_DRIVER || '').trim() === 'neon-http' ? 'neon-http' : 'pg';
  }

  /**
   * Opens the database (Postgres when DATABASE_URL is set, else the SQLite file),
   * creates the tables and seeds what an empty database needs. Safe to call
   * more than once.
   */
  public init(): Promise<void> {
    if (!this.ready) this.ready = this.open();
    return this.ready;
  }

  private async open(): Promise<void> {
    const url = (process.env.DATABASE_URL || '').trim();
    if (url) {
      // Loaded only when used, so a Postgres host never touches node:sqlite and vice versa.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const schema = process.env.IINVTY_DB_SCHEMA?.trim() || undefined;
      // Tables are created over the direct connection when Neon gives one.
      const direct = (process.env.DATABASE_URL_UNPOOLED || '').trim() || undefined;
      if ((process.env.DATABASE_DRIVER || '').trim() === 'neon-http') {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { PostgresHttpDb } = require('./postgres-http') as typeof import('./postgres-http');
        const http = new PostgresHttpDb(url, schema);
        await http.init(direct);
        this._db = http;
      } else {
        const { PostgresDb } = require('./postgres') as typeof import('./postgres');
        const pg = new PostgresDb(url, schema);
        await pg.init(direct);
        this._db = pg;
      }
    } else {
      const dataDir = path.resolve(__dirname, '../../data');
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      // IINVTY_DB_FILE lets the test suite use a throwaway database.
      const file = process.env.IINVTY_DB_FILE || path.join(dataDir, 'invty_portal.db');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { SqliteDb } = require('./sqlite') as typeof import('./sqlite');
      const lite = new SqliteDb(file);
      await lite.init();
      this._db = lite;
    }
    await this.seedDefaultUsers();
    await this.retireExposedSeedAccounts();
  }

  /** Runs fn under a lock named key, in one transaction (see Db.serial). */
  public serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    return this.db.serial(key, () => fn());
  }

  public async ping(): Promise<boolean> {
    return this._db ? this._db.ping() : false;
  }

  public async close(): Promise<void> {
    await this._db?.close();
    this._db = null;
    this.ready = null;
  }

  // Hash password with secure scrypt algorithm + random salt
  public hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
    const salt = existingSalt || crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash, salt };
  }

  /** Does the work of a password check and throws the answer away. */
  public burnPasswordCheck(password: string): void {
    crypto.scryptSync(password, 'no-such-account-fixed-salt', 64);
  }

  // Account lockout. Five wrong passwords lock the account for fifteen
  // minutes, whatever addresses they came from.
  private static readonly MAX_FAILURES = 5;
  private static readonly LOCK_MINUTES = 15;

  public async loginLockSeconds(email: string): Promise<number> {
    const row = await this.db.get('SELECT locked_until FROM login_failures WHERE email = ?', email.trim().toLowerCase()) as { locked_until: string | null } | undefined;
    if (!row?.locked_until) return 0;
    const remaining = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 1000);
    if (remaining <= 0) {
      await this.clearLoginFailures(email);
      return 0;
    }
    return remaining;
  }

  public async recordLoginFailure(email: string): Promise<void> {
    const key = email.trim().toLowerCase();
    await this.db.run('INSERT INTO login_failures (email, failures) VALUES (?, 1) '
      + 'ON CONFLICT(email) DO UPDATE SET failures = login_failures.failures + 1', key);
    const row = await this.db.get('SELECT failures FROM login_failures WHERE email = ?', key) as { failures: number };
    if (row.failures >= DatabaseService.MAX_FAILURES) {
      const until = new Date(Date.now() + DatabaseService.LOCK_MINUTES * 60_000).toISOString();
      await this.db.run('UPDATE login_failures SET locked_until = ?, failures = 0 WHERE email = ?', until, key);
    }
  }

  public async clearLoginFailures(email: string): Promise<void> {
    await this.db.run('DELETE FROM login_failures WHERE email = ?', email.trim().toLowerCase());
  }

  public verifyPassword(password: string, hash: string, salt: string): boolean {
    const computed = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(computed, 'hex'));
  }

  /**
   * Accounts an empty database starts with.
   *
   * Production: nothing, unless ADMIN_EMAIL is set; then one administrator with
   * a random one-time password printed once to the server log, which must be
   * changed at first sign-in (see seedProductionAdmin).
   *
   * Elsewhere: two sample accounts, and only when IINVTY_SEED_DEMO_PASSWORD is
   * set. There is no password in this file: whoever runs the server chooses
   * it (the test suite generates a random one per run). Seeded accounts used
   * to carry fixed passwords published in this repository; those passwords
   * are in Git history and must be treated as known to anyone
   * (see retireExposedSeedAccounts).
   */
  private async seedDefaultUsers(): Promise<void> {
    const result = await this.db.get('SELECT COUNT(*) as count FROM users') as { count: number };
    if (!result || Number(result.count) !== 0) return;

    if (process.env.NODE_ENV === 'production') {
      await this.seedProductionAdmin();
      return;
    }

    const password = (process.env.IINVTY_SEED_DEMO_PASSWORD || '').trim();
    if (!password) return;
    if (password.length < 12) {
      console.warn('[IINVTY DB] IINVTY_SEED_DEMO_PASSWORD is shorter than 12 characters; no sample accounts were created.');
      return;
    }
    const now = new Date().toISOString();
    for (const sample of SAMPLE_ACCOUNTS) {
      const creds = this.hashPassword(password);
      await this.createUser({
        ...sample, password_hash: creds.hash, salt: creds.salt, auth_provider: 'email', created_at: now, updated_at: now,
      });
    }
    console.log(`[IINVTY DB] Sample accounts created (${SAMPLE_ACCOUNTS.map((a) => a.email).join(', ')}) with the password from IINVTY_SEED_DEMO_PASSWORD.`);
  }

  /**
   * Accounts an earlier version seeded with fixed passwords that are public in
   * this repository's history. On a production database they are suspended,
   * given a random password and signed out everywhere, once, and the event
   * is logged. Matched by the fixed ids and emails those versions used, so no
   * password needs to appear in the code to find them.
   */
  private async retireExposedSeedAccounts(): Promise<void> {
    if (process.env.NODE_ENV !== 'production') return;
    const rows = await this.db.all<{ id: string; email: string; status: string | null }>(
      `SELECT id, email, status FROM users WHERE id IN (${RETIRED_SEED_IDS.map(() => '?').join(',')})
         OR lower(email) IN (${RETIRED_SEED_EMAILS.map(() => '?').join(',')})`,
      ...RETIRED_SEED_IDS, ...RETIRED_SEED_EMAILS,
    );
    for (const row of rows) {
      const { hash, salt } = this.hashPassword(crypto.randomBytes(32).toString('hex'));
      const now = new Date().toISOString();
      await this.db.run(
        "UPDATE users SET password_hash = ?, salt = ?, status = 'suspended', suspended_reason = ?, updated_at = ? WHERE id = ?",
        hash, salt, 'Seeded with a password published in the source code; retired automatically.', now, row.id,
      );
      const ended = await this.db.run('DELETE FROM sessions WHERE user_id = ?', row.id);
      const wasActive = row.status !== 'suspended';
      if (wasActive || ended.changes > 0) {
        console.warn(`[IINVTY DB] Retired the seeded account ${row.email}: suspended, password replaced, ${ended.changes} session(s) ended.`);
        await this.db.run(
          `INSERT INTO security_events (at, type, severity, user_id, subject, detail) VALUES (?, 'account.seed_retired', 'high', ?, ?, ?)`,
          now, row.id, row.email.toLowerCase(), JSON.stringify({ sessionsEnded: ended.changes }),
        );
      }
    }
  }

  /**
   * The one account a fresh production database gets, if the operator asked
   * for one. The password is never in the source: it is generated here and
   * written to the log once, where only someone who can already read the
   * server's output will see it.
   */
  private async seedProductionAdmin(): Promise<void> {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    if (!email) {
      console.log(
        '[IINVTY DB] Empty database and no ADMIN_EMAIL set, so no account was created. '
        + 'Set ADMIN_EMAIL and restart to get one.'
      );
      return;
    }

    // 32 hex characters from the system CSPRNG: not guessable, and not in git.
    const password = crypto.randomBytes(16).toString('hex');
    const creds = this.hashPassword(password);
    const now = new Date().toISOString();

    await this.createUser({
      id: `usr-admin-${crypto.randomBytes(6).toString('hex')}`,
      email,
      password_hash: creds.hash,
      salt: creds.salt,
      name: 'Administrator',
      company_name: process.env.ADMIN_COMPANY?.trim() || 'IINVTY',
      role: 'ADMIN',
      auth_provider: 'email',
      created_at: now,
      updated_at: now,
    });
    await this.db.run('UPDATE users SET must_change_password = 1 WHERE lower(email) = ?', email);

    console.log(
      `\n[IINVTY DB] Created the administrator account ${email}.`
      + `\n[IINVTY DB] One-time password: ${password}`
      + '\n[IINVTY DB] Sign in and change it. This is printed once and is not stored anywhere else.\n'
    );
  }

  public async createUser(user: UserRecord): Promise<SafeUser> {
    
    await this.db.run(`
      INSERT INTO users (id, email, phone, password_hash, salt, name, company_name, role, avatar_url, auth_provider, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, user.id,
      user.email.toLowerCase().trim(),
      user.phone || null,
      user.password_hash,
      user.salt,
      user.name.trim(),
      user.company_name.trim(),
      user.role,
      user.avatar_url || null,
      user.auth_provider || 'email',
      user.created_at,
      user.updated_at);

    // Every new account gets its own company and a Premium trial. Loaded here,
    // not at the top, because the plan service itself uses this module.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ensureOrg } = require('../services/plan.service') as typeof import('../services/plan.service');
    await ensureOrg(user.id, { trial: true });

    return this.toSafeUser(user);
  }

  public async findUserByEmail(email: string): Promise<UserRecord | null> {
        const row = await this.db.get('SELECT * FROM users WHERE lower(email) = ?', email.toLowerCase().trim()) as UserRecord | undefined;
    return row || null;
  }

  public async findUserByPhone(phone: string): Promise<UserRecord | null> {
    // This used to strip only whitespace and hyphens and interpolate what was
    // left into a LIKE pattern, so `%` and `_` survived as wildcards: a
    // "phone number" of %%%%%%%% produced phone LIKE '%%%%%%%%%', matched
    // every account and returned the first row — the seeded administrator.
    // With the OTP handed back in the response, that was an unauthenticated
    // takeover in two requests. The suffix match was its own bug besides: two
    // customers in different countries sharing their last ten digits resolved
    // to one account.
    const normalised = normalisePhone(phone);
    if (!normalised) return null;
        const row = await this.db.get('SELECT * FROM users WHERE phone = ?', normalised) as UserRecord | undefined;
    return row || null;
  }

  public async findUserById(id: string): Promise<UserRecord | null> {
        const row = await this.db.get('SELECT * FROM users WHERE id = ?', id) as UserRecord | undefined;
    return row || null;
  }

  // OTP management for mobile sign-in
  public async saveOtp(phone: string, code: string, ttlSeconds = 300): Promise<void> {
    const cleanPhone = normalisePhone(phone);
    if (!cleanPhone) return;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    
    await this.db.run(`
      INSERT INTO otps (phone, code, created_at, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(phone) DO UPDATE SET
        code = excluded.code,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at
    `, cleanPhone, code, now.toISOString(), expiresAt.toISOString());
  }

  public async verifyOtp(phone: string, code: string): Promise<boolean> {
    const cleanPhone = normalisePhone(phone);
    if (!cleanPhone) return false;
        const row = await this.db.get('SELECT * FROM otps WHERE phone = ?', cleanPhone) as { phone: string; code: string; expires_at: string } | undefined;

    if (!row) return false;
    if (new Date(row.expires_at) < new Date()) {
      await this.deleteOtp(cleanPhone);
      return false;
    }

    if (row.code.trim() === code.trim()) {
      await this.deleteOtp(cleanPhone);
      return true;
    }

    return false;
  }

  public async deleteOtp(phone: string): Promise<void> {
    const cleanPhone = normalisePhone(phone);
        await this.db.run('DELETE FROM otps WHERE phone = ?', cleanPhone);
  }

  // Find or create user from Mobile Phone OTP
  public async findOrCreateMobileUser(phone: string, name?: string, companyName?: string): Promise<SafeUser> {
    const cleanPhone = normalisePhone(phone);
    if (!cleanPhone) throw new Error('A valid phone number is required.');
    let user = await this.findUserByPhone(cleanPhone);

    if (!user) {
      const { hash, salt } = this.hashPassword(crypto.randomBytes(16).toString('hex'));
      const userId = `usr-m-${crypto.randomBytes(6).toString('hex')}`;
      const placeholderEmail = `mobile_${cleanPhone.slice(-10)}@invty-auth.local`;

      user = {
        id: userId,
        email: placeholderEmail,
        phone: cleanPhone,
        password_hash: hash,
        salt,
        name: name?.trim() || `Enterprise Member (${cleanPhone.slice(-4)})`,
        company_name: companyName?.trim() || 'IINVTY Industrial Enterprise',
        role: 'ESG_ANALYST',
        avatar_url: null,
        auth_provider: 'mobile_otp',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await this.createUser(user);
    }

    return this.toSafeUser(user);
  }

  // Find or create user from verified Google OAuth
  public async findOrCreateGoogleUser(data: {
    email: string;
    name: string;
    avatarUrl?: string;
    companyName?: string;
  }): Promise<SafeUser> {
    return this.findOrCreateProviderUser('google', 'usr-g-', data);
  }

  /** Find or create a user from a verified Microsoft (Entra ID) sign-in. */
  public async findOrCreateMicrosoftUser(data: { email: string; name: string; companyName?: string }): Promise<SafeUser> {
    return this.findOrCreateProviderUser('microsoft', 'usr-m-', data);
  }

  private async findOrCreateProviderUser(provider: 'google' | 'microsoft', idPrefix: string, data: {
    email: string;
    name: string;
    avatarUrl?: string;
    companyName?: string;
  }): Promise<SafeUser> {
    const cleanEmail = data.email.toLowerCase().trim();
    let user = await this.findUserByEmail(cleanEmail);

    if (!user) {
      const { hash, salt } = this.hashPassword(crypto.randomBytes(16).toString('hex'));
      const userId = `${idPrefix}${crypto.randomBytes(6).toString('hex')}`;

      user = {
        id: userId,
        email: cleanEmail,
        phone: null,
        password_hash: hash,
        salt,
        name: data.name?.trim() || cleanEmail.split('@')[0],
        company_name: data.companyName?.trim() || `${cleanEmail.split('@')[1]?.split('.')[0]?.toUpperCase() || 'IINVTY'} Enterprise`,
        role: 'ESG_ANALYST',
        avatar_url: data.avatarUrl || null,
        auth_provider: provider,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await this.createUser(user);
    } else if (data.avatarUrl && (!user.avatar_url || user.avatar_url !== data.avatarUrl)) {
      try {
                await this.db.run('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?', data.avatarUrl, new Date().toISOString(), user.id);
        user.avatar_url = data.avatarUrl;
      } catch (e) {
        // Ignore non-fatal update error
      }
    }

    return this.toSafeUser(user);
  }

  /**
   * `via` records how the session was opened ('google', 'microsoft'); it is
   * read only to decide whether a provider has just proved who this is.
   */
  public async createSession(userId: string, expiresInDays = 7, via?: 'google' | 'microsoft'): Promise<string> {
    await this.db.run('UPDATE users SET last_login_at = ? WHERE id = ?', new Date().toISOString(), userId);
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000);

    
    await this.db.run(`
      INSERT INTO sessions (token, user_id, created_at, expires_at, via)
      VALUES (?, ?, ?, ?, ?)
    `, token, userId, now.toISOString(), expiresAt.toISOString(), via ?? null);
    return token;
  }

  /**
   * True when this session was opened through Google or Microsoft in the last
   * `minutes` minutes: the provider has just confirmed the account's email.
   */
  public async isFreshProviderSession(token: string, userId: string, minutes = 15): Promise<boolean> {
    const row = await this.db.get<{ via: string | null; created_at: string }>(
      'SELECT via, created_at FROM sessions WHERE token = ? AND user_id = ?', token, userId);
    if (!row || (row.via !== 'google' && row.via !== 'microsoft')) return false;
    return Date.now() - new Date(row.created_at).getTime() < minutes * 60_000;
  }

  // ── Entitlements ──────────────────────────────────────────────────────────
  // AI estimate allowances are counted per company now: see
  // services/plan.service.ts (reserveEstimate, refundEstimate, getEntitlement).

  // ── Leads ─────────────────────────────────────────────────────────────────

  // Audit chain storage. One chain per owning account, so one customer's
  // history is never readable from another's session.
  public async auditBlocks(ownerId: string): Promise<AuditBlockRow[]> {
    return await this.db.all('SELECT * FROM audit_blocks WHERE owner_id = ? ORDER BY block_index ASC', ownerId) as unknown as AuditBlockRow[];
  }

  public async appendAuditBlock(row: AuditBlockRow): Promise<void> {
    await this.db.run('INSERT INTO audit_blocks (owner_id, block_index, timestamp, action, entity_id, '
               + 'actor, payload_summary, previous_block_hash, block_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', row.owner_id, row.block_index, row.timestamp, row.action, row.entity_id,
           row.actor, row.payload_summary, row.previous_block_hash, row.block_hash);
  }

  public async insertLead(lead: LeadRow): Promise<LeadRow> {
    await this.db.run('INSERT INTO leads (id, name, work_email, company_name, sector, phone, '
               + 'primary_need, requested_action, referral_source, annual_scale, '
               + 'inventory_stats, captured_at, ip_address) '
               + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', lead.id, lead.name, lead.workEmail, lead.companyName, lead.sector ?? null,
           lead.phone ?? null, lead.primaryNeed ?? null, lead.requestedAction ?? null,
           lead.referralSource ?? null, lead.annualTurnoverOrProduction ?? null,
           lead.inventoryStats ? JSON.stringify(lead.inventoryStats) : null,
           lead.capturedAt, lead.ipAddress ?? null);
    return lead;
  }

  public async allLeads(): Promise<LeadRow[]> {
    const rows = await this.db.all('SELECT * FROM leads ORDER BY captured_at DESC') as any[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      workEmail: row.work_email,
      companyName: row.company_name,
      sector: row.sector,
      phone: row.phone ?? undefined,
      primaryNeed: row.primary_need,
      requestedAction: row.requested_action ?? undefined,
      referralSource: row.referral_source,
      annualTurnoverOrProduction: row.annual_scale ?? undefined,
      inventoryStats: row.inventory_stats ? JSON.parse(row.inventory_stats) : undefined,
      capturedAt: row.captured_at,
      ipAddress: row.ip_address ?? undefined,
    }));
  }

  public async recentEstimates(userId: string, limit = 20): Promise<Array<{ id: string; product: string;
    createdAt: string; refundedAt: string | null }>> {
    const rows = await this.db.all<any>('SELECT id, product, created_at, refunded_at FROM estimate_ledger '
               + 'WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', userId, Math.min(Math.max(limit, 1), 100));
    return rows.map((row) => ({
      id: row.id,
      product: row.product,
      createdAt: row.created_at,
      refundedAt: row.refunded_at,
    }));
  }

  public async getSession(token: string): Promise<{ session: SessionRecord; user: SafeUser } | null> {
    
    const row = await this.db.get(`
      SELECT s.token, s.user_id, s.created_at as session_created_at, s.expires_at,
             u.id, u.email, u.phone, u.name, u.company_name, u.role, u.avatar_url, u.auth_provider, u.created_at,
             u.status, u.must_change_password
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ?
    `, token) as any;
    if (!row) return null;

    // Check expiry
    if (new Date(row.expires_at) < new Date()) {
      await this.deleteSession(token);
      return null;
    }

    return {
      session: {
        token: row.token,
        user_id: row.user_id,
        created_at: row.session_created_at,
        expires_at: row.expires_at,
      },
      user: {
        id: row.id,
        email: row.email,
        phone: row.phone,
        name: row.name,
        companyName: row.company_name,
        role: row.role,
        avatarUrl: row.avatar_url,
        authProvider: row.auth_provider,
        createdAt: row.created_at,
        status: row.status === 'suspended' ? 'suspended' : 'active',
        mustChangePassword: Number(row.must_change_password ?? 0) === 1,
      },
    };
  }

  /** The shared database handle, for the operations console store. */
  public get connection(): Db {
    return this.db;
  }

  // ── Account self-service ────────────────────────────────────────────────
  // None of this existed. An account could not change its own name, picture
  // or password, and could not be deleted — which meant a leaked password had
  // no remedy inside the product, and no erasure request could be honoured.

  public async updateProfile(
    userId: string,
    fields: { name?: string; companyName?: string; avatarUrl?: string | null },
  ): Promise<SafeUser | null> {
    const user = await this.findUserById(userId);
    if (!user) return null;
    const next = {
      name: fields.name ?? user.name,
      company: fields.companyName ?? user.company_name,
      avatar: fields.avatarUrl === undefined ? (user.avatar_url ?? null) : fields.avatarUrl,
    };
    await this.db.run('UPDATE users SET name = ?, company_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?', next.name.trim(), next.company.trim(), next.avatar, new Date().toISOString(), userId);
    return this.toSafeUser((await this.findUserById(userId))!);
  }

  /** Sets a new password and signs every other device out. */
  public async changePassword(userId: string, newPassword: string, keepToken: string): Promise<void> {
    const { hash, salt } = this.hashPassword(newPassword);
    await this.db.run('UPDATE users SET password_hash = ?, salt = ?, must_change_password = 0, updated_at = ? WHERE id = ?', hash, salt, new Date().toISOString(), userId);
    // A password is usually changed because the old one may be known. Any
    // session opened with it must not outlive it.
    await this.db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, keepToken);
  }

  // ── Password reset by email ─────────────────────────────────────────────
  private static readonly RESET_MINUTES = 30;

  public get resetMinutes(): number {
    return DatabaseService.RESET_MINUTES;
  }

  /**
   * A new single-use reset token for this account. Any earlier unused link
   * stops working. Returns null when one was issued under two minutes ago, so
   * the form cannot be used to flood someone's inbox.
   */
  public async createPasswordReset(userId: string): Promise<string | null> {
    const recent = await this.db.get<{ created_at: string }>(
      'SELECT created_at FROM password_resets WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', userId);
    if (recent && Date.now() - new Date(recent.created_at).getTime() < 2 * 60_000) return null;
    await this.db.run('DELETE FROM password_resets WHERE user_id = ?', userId);
    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    const expires = new Date(now.getTime() + DatabaseService.RESET_MINUTES * 60_000);
    await this.db.run('INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      DatabaseService.hashToken(token), userId, now.toISOString(), expires.toISOString());
    return token;
  }

  /**
   * Uses a reset token: sets the new password, marks the token used, and
   * signs the account out everywhere. Returns the user id, or null when the
   * token is unknown, used or expired.
   */
  public async consumePasswordReset(token: string, newPassword: string): Promise<string | null> {
    const tokenHash = DatabaseService.hashToken(token);
    const row = await this.db.get<{ user_id: string; expires_at: string; used_at: string | null }>(
      'SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?', tokenHash);
    if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return null;
    // Claim the token first, so two simultaneous requests cannot both use it.
    const claimed = await this.db.run('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL',
      new Date().toISOString(), tokenHash);
    if (Number(claimed.changes ?? 0) !== 1) return null;
    const { hash, salt } = this.hashPassword(newPassword);
    await this.db.run('UPDATE users SET password_hash = ?, salt = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      hash, salt, new Date().toISOString(), row.user_id);
    await this.db.run('DELETE FROM sessions WHERE user_id = ?', row.user_id);
    await this.db.run('DELETE FROM password_resets WHERE user_id = ?', row.user_id);
    return row.user_id;
  }

  // ── Email verification at sign-up ───────────────────────────────────────
  // Nothing is written to `users` until the code is confirmed, so an address
  // that was never verified never holds an account.
  private static readonly SIGNUP_CODE_MINUTES = 15;
  private static readonly SIGNUP_CODE_ATTEMPTS = 5;

  public get signupCodeMinutes(): number {
    return DatabaseService.SIGNUP_CODE_MINUTES;
  }

  private static signupCodeHash(email: string, code: string): string {
    return crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
  }

  /**
   * Stores a pending sign-up and returns a fresh 6-digit code. `payload` is
   * kept as given (the password is already hashed). Returns null when a code
   * was sent to this address under a minute ago.
   */
  public async createSignupCode(email: string, payload?: Record<string, unknown>): Promise<string | null> {
    const key = email.toLowerCase().trim();
    const existing = await this.db.get<{ created_at: string; payload: string }>(
      'SELECT created_at, payload FROM signup_verifications WHERE email = ?', key);
    if (existing && Date.now() - new Date(existing.created_at).getTime() < 60_000) return null;
    const data = payload ? JSON.stringify(payload) : existing?.payload;
    if (!data) return null;
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const now = new Date();
    const expires = new Date(now.getTime() + DatabaseService.SIGNUP_CODE_MINUTES * 60_000);
    await this.db.run('DELETE FROM signup_verifications WHERE email = ?', key);
    await this.db.run(
      'INSERT INTO signup_verifications (email, code_hash, payload, created_at, expires_at, attempts) VALUES (?, ?, ?, ?, ?, 0)',
      key, DatabaseService.signupCodeHash(key, code), data, now.toISOString(), expires.toISOString());
    return code;
  }

  /**
   * Checks a sign-up code. Returns the stored payload once (the pending row is
   * removed), 'wrong' for a wrong code, or 'expired' when there is nothing to
   * confirm: unknown, expired, or too many wrong tries.
   */
  public async consumeSignupCode(email: string, code: string): Promise<Record<string, unknown> | 'wrong' | 'expired'> {
    const key = email.toLowerCase().trim();
    const row = await this.db.get<{ code_hash: string; payload: string; expires_at: string; attempts: number }>(
      'SELECT code_hash, payload, expires_at, attempts FROM signup_verifications WHERE email = ?', key);
    if (!row) return 'expired';
    if (new Date(row.expires_at).getTime() < Date.now()
      || Number(row.attempts) >= DatabaseService.SIGNUP_CODE_ATTEMPTS) {
      await this.db.run('DELETE FROM signup_verifications WHERE email = ?', key);
      return 'expired';
    }
    const expected = Buffer.from(row.code_hash, 'hex');
    const given = Buffer.from(DatabaseService.signupCodeHash(key, code.trim()), 'hex');
    if (!crypto.timingSafeEqual(expected, given)) {
      await this.db.run('UPDATE signup_verifications SET attempts = attempts + 1 WHERE email = ?', key);
      return Number(row.attempts) + 1 >= DatabaseService.SIGNUP_CODE_ATTEMPTS ? 'expired' : 'wrong';
    }
    // Claim it, so two simultaneous requests cannot both create the account.
    const claimed = await this.db.run('DELETE FROM signup_verifications WHERE email = ? AND code_hash = ?', key, row.code_hash);
    if (Number(claimed.changes ?? 0) !== 1) return 'expired';
    return JSON.parse(row.payload) as Record<string, unknown>;
  }

  private static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  public async deleteOtherSessions(userId: string, keepToken: string): Promise<number> {
    const result = await this.db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, keepToken);
    return Number(result.changes ?? 0);
  }

  /** Erases the account. Sessions, entitlements, ledger and audit rows cascade. */
  public async deleteUser(userId: string): Promise<void> {
    const member = await this.db.get<{ org_id: string }>('SELECT org_id FROM org_members WHERE user_id = ?', userId);
    await this.db.run('DELETE FROM users WHERE id = ?', userId);
    // A company with nobody left in it goes too, with its saved inventory.
    if (member) {
      const left = await this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM org_members WHERE org_id = ?', member.org_id);
      if (Number(left?.n ?? 0) === 0) await this.db.run('DELETE FROM organizations WHERE id = ?', member.org_id);
    }
  }

  public async deleteSession(token: string): Promise<void> {
        await this.db.run('DELETE FROM sessions WHERE token = ?', token);
  }

  public toSafeUser(user: UserRecord): SafeUser {
    return {
      id: user.id,
      email: user.email,
      phone: user.phone || undefined,
      name: user.name,
      companyName: user.company_name,
      role: user.role,
      avatarUrl: user.avatar_url || undefined,
      authProvider: user.auth_provider || 'email',
      createdAt: user.created_at,
      status: user.status === 'suspended' ? 'suspended' : 'active',
      mustChangePassword: Number(user.must_change_password ?? 0) === 1,
    };
  }
}

export const dbService = new DatabaseService();
