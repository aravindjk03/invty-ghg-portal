import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

/**
 * "Sign in with Microsoft": work and school accounts (Teams, Outlook,
 * Microsoft 365) and personal Microsoft accounts.
 *
 * The browser gets an ID token from Microsoft and sends it here. The token is
 * trusted only after its signature is checked against Microsoft's published
 * keys, it was issued for this app (aud), by Microsoft for the tenant it names
 * (iss/tid), and has not expired. Nothing the browser says about the user is
 * believed on its own.
 */

/** The tenant that holds personal Microsoft accounts (outlook.com, hotmail.com). */
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUER = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]{36})\/v2\.0$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface VerifiedMicrosoftIdentity {
  email: string;
  name?: string;
  tenantId: string;
}

let keyCache: { keys: Map<string, crypto.KeyObject>; fetchedAt: number } | null = null;
let lastForcedRefresh = 0;

function jwksUrl(): string {
  // The override exists so tests can sign their own tokens; a production
  // server always asks Microsoft.
  if (env.NODE_ENV !== 'production' && env.MICROSOFT_JWKS_URL) return env.MICROSOFT_JWKS_URL;
  return 'https://login.microsoftonline.com/common/discovery/v2.0/keys';
}

async function loadKeys(): Promise<Map<string, crypto.KeyObject>> {
  const res = await fetch(jwksUrl(), { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Microsoft signing keys unavailable (HTTP ${res.status})`);
  const body = (await res.json()) as { keys?: Array<Record<string, unknown>> };
  const keys = new Map<string, crypto.KeyObject>();
  for (const jwk of body.keys ?? []) {
    if (jwk.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
    try {
      keys.set(jwk.kid, crypto.createPublicKey({ key: jwk as crypto.JsonWebKey, format: 'jwk' }));
    } catch { /* skip a key Node cannot read */ }
  }
  keyCache = { keys, fetchedAt: Date.now() };
  return keys;
}

async function keyFor(kid: string): Promise<crypto.KeyObject | undefined> {
  const fresh = keyCache && Date.now() - keyCache.fetchedAt < 60 * 60_000;
  let keys = fresh ? keyCache!.keys : await loadKeys();
  if (!keys.has(kid) && Date.now() - lastForcedRefresh > 60_000) {
    // Microsoft rotates keys; look again, but not on every forged token.
    lastForcedRefresh = Date.now();
    keys = await loadKeys();
  }
  return keys.get(kid);
}

function tenantAllowed(tid: string): boolean {
  const setting = (env.MICROSOFT_TENANT_ID || 'common').trim().toLowerCase();
  if (setting === 'common') return true;
  if (setting === 'organizations') return tid !== CONSUMER_TENANT;
  if (setting === 'consumers') return tid === CONSUMER_TENANT;
  return GUID.test(setting) && tid === setting;
}

/**
 * The email address Microsoft vouches for, or null.
 *
 * In a work or school tenant the `email` claim is whatever that tenant's admin
 * typed, so on its own it proves nothing: anyone can make a tenant and give a
 * user someone else's address. It is used only when Microsoft marks the
 * domain as verified (`xms_edov`, an optional claim). Otherwise the sign-in
 * name is used, whose domain the tenant must own; guest names (#EXT#) are not.
 * Personal accounts' addresses are verified by Microsoft.
 */
function verifiedEmail(claims: Record<string, unknown>, tid: string): string | null {
  const email = typeof claims.email === 'string' ? claims.email.trim() : '';
  const edov = claims.xms_edov === true || claims.xms_edov === 'true' || claims.xms_edov === 1 || claims.xms_edov === '1';
  if (email && EMAIL.test(email) && (tid === CONSUMER_TENANT || edov)) return email.toLowerCase();
  if (tid === CONSUMER_TENANT) return null;
  const upn = typeof claims.preferred_username === 'string' ? claims.preferred_username.trim() : '';
  if (upn && EMAIL.test(upn) && !/#ext#/i.test(upn)) return upn.toLowerCase();
  return null;
}

export type MicrosoftResult =
  | { ok: true; identity: VerifiedMicrosoftIdentity }
  | { ok: false; reason: 'not_configured' | 'invalid' | 'tenant' | 'no_email' };

export async function verifyMicrosoftIdToken(idToken: string): Promise<MicrosoftResult> {
  const clientId = env.MICROSOFT_CLIENT_ID;
  if (!clientId) return { ok: false, reason: 'not_configured' };

  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded || typeof decoded.payload === 'string') return { ok: false, reason: 'invalid' };
  if (decoded.header.alg !== 'RS256' || !decoded.header.kid) return { ok: false, reason: 'invalid' };

  const key = await keyFor(decoded.header.kid); // throws if Microsoft is unreachable
  if (!key) return { ok: false, reason: 'invalid' };

  let claims: Record<string, unknown>;
  try {
    claims = jwt.verify(idToken, key, { algorithms: ['RS256'], audience: clientId, clockTolerance: 60 }) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  const tid = String(claims.tid ?? '').toLowerCase();
  const issuer = ISSUER.exec(String(claims.iss ?? ''));
  if (!issuer || issuer[1].toLowerCase() !== tid || !GUID.test(tid)) return { ok: false, reason: 'invalid' };
  if (!tenantAllowed(tid)) return { ok: false, reason: 'tenant' };

  const email = verifiedEmail(claims, tid);
  if (!email) return { ok: false, reason: 'no_email' };

  return {
    ok: true,
    identity: { email, name: typeof claims.name === 'string' ? claims.name : undefined, tenantId: tid },
  };
}
