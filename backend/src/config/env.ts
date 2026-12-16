import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

/*
 * Settings come from the host's environment first (Render, Docker, CI). For
 * local runs they are also read from files, earliest wins, never overriding a
 * variable that is already set:
 *   backend/.env            your own local settings
 *   <repo>/.env.local       written by `neon deploy` / `neon env pull`
 *                           (DATABASE_URL, DATABASE_URL_UNPOOLED, NEON_BRANCH…)
 *   <repo>/.env
 */
const backendDir = path.resolve(__dirname, '../..');
const repoDir = path.resolve(backendDir, '..');
// Tests never read the repo-level files: they hold the real Neon database, and
// a test run must not write to it. Tests pass DATABASE_URL explicitly when wanted.
// IINVTY_NO_ENV_FILES=1 reads no file at all: the test suite sets it when it
// starts a server in production mode, so that run cannot pick up the real database.
const envFiles = process.env.IINVTY_NO_ENV_FILES === '1'
  ? []
  : process.env.NODE_ENV === 'test'
  ? [path.join(backendDir, '.env')]
  : [path.join(backendDir, '.env'), path.join(repoDir, '.env.local'), path.join(repoDir, '.env')];
dotenv.config({ path: envFiles, quiet: true } as dotenv.DotenvConfigOptions);

/**
 * Development-only signing secret. Production refuses to start on this value,
 * because anyone reading the repository could otherwise mint valid tokens.
 */
const DEV_JWT_SECRET = 'invty-dev-only-jwt-secret-change-me-before-deploying';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform((val) => parseInt(val, 10)).prefault('5000'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  RATE_LIMIT_WINDOW_MS: z.string().transform((val) => parseInt(val, 10)).prefault('900000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().transform((val) => parseInt(val, 10)).prefault('200'),
  API_SECRET_KEY: z.string().min(16).default('invty_secure_dev_key_2026_ghg_protocol'),

  // Auth
  JWT_SECRET: z.string().min(32).default(DEV_JWT_SECRET),
  ACCESS_TOKEN_TTL: z.string().default('12h'),
  /** Google OAuth client id. Sign-in with Google is disabled when unset. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  /**
   * Microsoft (Entra ID) application (client) id, for "Sign in with Microsoft"
   * (Teams, Outlook, Microsoft 365 and personal Microsoft accounts). Disabled when unset.
   */
  MICROSOFT_CLIENT_ID: z.string().optional(),
  /**
   * Which Microsoft accounts may sign in: 'common' (any work/school or personal
   * account, the default), 'organizations', 'consumers', or one tenant's id.
   */
  MICROSOFT_TENANT_ID: z.string().optional(),
  /** Test-only override of Microsoft's signing-key address. Ignored in production. */
  MICROSOFT_JWKS_URL: z.string().optional(),
  /**
   * Email for password-reset links. RESEND_API_KEY sends through Resend's HTTPS
   * API (works on hosts that block mail ports, like Render's free plan).
   * MAIL_FROM is the sender, e.g. "IINVTY <no-reply@iinvty.com>".
   */
  RESEND_API_KEY: z.string().optional(),
  /** Brevo's HTTPS API key: the other way to send email (needs only a confirmed sender address). */
  BREVO_API_KEY: z.string().optional(),
  /** Test-only override of Brevo's send address. Ignored in production. */
  BREVO_API_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  /**
   * Which service sends email. Unset: Brevo when BREVO_API_KEY is set, else
   * Resend. 'console' prints emails to the log instead. Not allowed in production.
   */
  MAIL_PROVIDER: z.enum(['resend', 'brevo', 'console']).optional(),
  /** The public address of the customer portal; reset links point here. */
  APP_PUBLIC_URL: z.string().optional(),
  /**
   * 'required': a new email account is created only after the 6-digit code
   * mailed to it is entered. 'off': accounts are created at once. Unset: on in
   * production whenever email can be sent, off elsewhere.
   */
  EMAIL_VERIFICATION: z.enum(['required', 'off']).optional(),
  /** Minimum password length accepted at registration. */
  MIN_PASSWORD_LENGTH: z.string().transform((v) => parseInt(v, 10)).prefault('12'),
  DATA_DIR: z.string().optional(),
  /**
   * The admin site's address(es), comma-separated, e.g. https://ops-x7k2.example.com.
   * When set, the console API answers only browser requests from these origins
   * (any other origin gets a plain 404), and they are added to the CORS list.
   */
  ADMIN_ORIGIN: z.string().optional(),
  /**
   * Postgres connection string (e.g. a free Neon database). When set, accounts
   * and logs are kept there; when not, in a SQLite file under backend/data,
   * which hosts with an ephemeral disk wipe on every restart.
   */
  DATABASE_URL: z.string().optional(),
  /**
   * Direct (unpooled) connection string, used only to create the tables at
   * start-up, as Neon recommends for schema changes. Optional.
   */
  DATABASE_URL_UNPOOLED: z.string().optional(),
  /**
   * How to reach Postgres. 'pg' (default): node-postgres over TCP, for a
   * long-running server (Render, Docker, a VM). 'neon-http': Neon's serverless
   * driver over HTTPS, for serverless/edge hosts or networks that only allow HTTPS.
   */
  DATABASE_DRIVER: z.enum(['pg', 'neon-http']).optional(),
  /**
   * Optional network allowlist for the console API: comma-separated IPs or CIDR
   * ranges (office, VPN). Any other address gets a plain 404.
   */
  OPS_ALLOWED_IPS: z.string().optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('[CRITICAL CONFIG ERROR] Invalid environment variables configuration:', parsedEnv.error.format());
  process.exit(1);
}

export const env = parsedEnv.data;

// In production, accounts and inventories must survive a restart. A server that
// silently fell back to a SQLite file on a host whose disk is wiped (Render
// free) lost every company's data on its next restart, so it now refuses to
// start. A deliberate SQLite file on a persistent disk (IINVTY_DB_FILE, e.g. a
// Docker volume) is still accepted.
const ephemeralDb = env.NODE_ENV === 'production' && !env.DATABASE_URL && !process.env.IINVTY_DB_FILE;
if (ephemeralDb) {
  console.error('\n[CRITICAL CONFIG ERROR] Refusing to start in production without a permanent database.\n'
    + '  Set DATABASE_URL (and DATABASE_URL_UNPOOLED) to your Postgres/Neon connection strings (see DEPLOY.md),\n'
    + '  or IINVTY_DB_FILE to a SQLite file on a disk that survives restarts.\n');
  process.exit(1);
}

if (env.NODE_ENV === 'production') {
  const fatal: string[] = [];

  if (env.JWT_SECRET === DEV_JWT_SECRET) {
    fatal.push('JWT_SECRET is still the development default. Generate one with: openssl rand -base64 48');
  }
  if (env.API_SECRET_KEY === 'invty_secure_dev_key_2026_ghg_protocol') {
    fatal.push('API_SECRET_KEY is still the development default.');
  }
  if (env.MAIL_PROVIDER === 'console') {
    fatal.push('MAIL_PROVIDER=console would print password-reset links to the log. Use BREVO_API_KEY or RESEND_API_KEY instead.');
  }

  if (fatal.length > 0) {
    console.error('[CRITICAL CONFIG ERROR] Refusing to start in production:');
    for (const line of fatal) console.error(`  - ${line}`);
    process.exit(1);
  }
}

export const isGoogleSignInEnabled = Boolean(env.GOOGLE_CLIENT_ID);
export const isMicrosoftSignInEnabled = Boolean(env.MICROSOFT_CLIENT_ID);
/** The service that sends email, or null when none is set up. */
export function mailProvider(): 'resend' | 'brevo' | 'console' | null {
  if (env.MAIL_PROVIDER === 'console') return 'console';
  const choice = env.MAIL_PROVIDER ?? (env.BREVO_API_KEY ? 'brevo' : env.RESEND_API_KEY ? 'resend' : null);
  if (!choice || !env.MAIL_FROM) return null;
  if (choice === 'brevo') return env.BREVO_API_KEY ? 'brevo' : null;
  return env.RESEND_API_KEY ? 'resend' : null;
}
const mailConfigured = mailProvider() !== null;
/** Password-reset emails can actually be delivered. */
export const isPasswordResetEnabled = Boolean(env.APP_PUBLIC_URL || env.NODE_ENV !== 'production') && mailConfigured;
/** New email sign-ups must confirm a code sent to their address before the account exists. */
export const isEmailVerificationEnabled = mailConfigured && (
  env.EMAIL_VERIFICATION === 'required'
  || (env.EMAIL_VERIFICATION === undefined && env.NODE_ENV === 'production'));
