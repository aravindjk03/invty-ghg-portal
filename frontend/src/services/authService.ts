import { env } from '../config/env';

export interface User {
  id: string;
  email: string;
  phone?: string;
  name: string;
  companyName: string;
  role: string;
  avatarUrl?: string;
  authProvider?: string;
  createdAt: string;
  /** The server issued a one-time password that must be replaced before anything else. */
  mustChangePassword?: boolean;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  user: User;
  token: string;
}

/** Sign-up accepted; the account is created once the emailed code comes back. */
export interface SignupCodeSent {
  verificationRequired: true;
  email: string;
  message: string;
}

/** Sign-in methods the server says it really offers (GET /auth/status). */
export interface ServerStatus {
  reachable: boolean;
  methods: { email: boolean; google: boolean; mobile: boolean };
  /**
   * Sign-in settings the server publishes, so the website needs no rebuild
   * to show a button. Client ids are public by design. Absent from older servers.
   */
  providers?: {
    googleClientId: string | null;
    /** Set only when the server offers Microsoft sign-in. */
    microsoftClientId: string | null;
    microsoftTenant: string;
    /** The server can email password-reset links. */
    passwordReset: boolean;
    /** New email accounts confirm a 6-digit code sent to the address. */
    emailVerification?: boolean;
  };
}

const TOKEN_KEY = 'invty_auth_token';
const USER_KEY = 'invty_auth_user';
const OFFLINE_USERS_KEY = 'invty_offline_users';

/**
 * Whether this build may offer "Try in this browser". True for the static
 * build published without a server address (GitHub Pages trial), and for local
 * development without a server. A build pointed at a real server never falls
 * back to the browser: if the server cannot be reached it says so.
 */
export const BROWSER_TRIAL_ALLOWED =
  !import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_BROWSER_TRIAL === '1';

/** The server could not be reached. Nothing was signed in. */
export class ServerUnavailableError extends Error {
  constructor() {
    super('The server could not be reached, so you are not signed in. Check your connection and try again.');
  }
}

async function postJson(path: string, body: unknown): Promise<{ res: Response; data: any }> {
  let res: Response;
  try {
    res = await fetch(`${env.API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ServerUnavailableError();
  }
  let data: any;
  try {
    data = await res.json();
  } catch {
    // A static host's 404 page: there is no accounts server here.
    throw new ServerUnavailableError();
  }
  return { res, data };
}

// ── Browser trial (no account) ─────────────────────────────────────────────
// "Try in this browser" keeps a name and company for the report header, and
// nothing else: no password, no email. The inventory is stored separately
// (GHGContext) and stays in this browser.
//
// Earlier versions stored a password (plain, then hashed) for each browser
// account. Those are removed when this module loads; the names, companies and
// every inventory row are kept.

interface TrialProfile {
  user: User;
}

function loadTrialProfiles(): TrialProfile[] {
  try {
    const raw = localStorage.getItem(OFFLINE_USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((a) => a && a.user) : [];
  } catch {
    return [];
  }
}

function saveTrialProfiles(profiles: TrialProfile[]) {
  try {
    localStorage.setItem(OFFLINE_USERS_KEY, JSON.stringify(profiles.map((p) => ({ user: p.user }))));
  } catch {
    // Storage full or blocked: the session still works for this visit.
  }
}

/** Deletes any stored browser password or password hash; keeps everything else. */
export function removeStoredTrialPasswords(): void {
  try {
    const raw = localStorage.getItem(OFFLINE_USERS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    // Anything beside the profile itself (password, passwordHash, salt, secret,
    // or a field a later version adds) is dropped; the profile is kept.
    const clean = Array.isArray(parsed) && parsed.every(
      (a) => a && typeof a === 'object' && Object.keys(a).length === 1 && 'user' in a,
    );
    if (!clean) saveTrialProfiles(loadTrialProfiles());
  } catch {
    // Nothing readable to clean.
  }
}
removeStoredTrialPasswords();

function trialToken(user: User): string {
  return `offline.${user.id}.${Date.now()}`;
}

/** A signed-in call to the accounts API that reports failure in plain words. */
async function accountRequest(method: string, path: string, body: unknown, token: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${env.API_BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('The server could not be reached, so nothing was changed. Please try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error?.message || 'That change could not be saved.');
  }
  return data;
}

function failed(data: any, fallback: string): Error {
  return new Error(data?.error?.message || fallback);
}

/** What a trial visitor types to remove their browser profile. */
export const TRIAL_DELETE_WORD = 'DELETE';

export const authService = {
  /**
   * Whether an accounts server answers, and which sign-in methods it offers.
   * Phone sign-in is offered only when the server says an SMS service is
   * connected.
   */
  async getServerStatus(): Promise<ServerStatus> {
    const none: ServerStatus = { reachable: false, methods: { email: false, google: false, mobile: false } };
    try {
      const res = await fetch(`${env.API_BASE_URL}/auth/status`);
      if (!res.ok) return none;
      const data = await res.json();
      if (!data?.success || !data.methods) return none;
      const p = data.providers ?? {};
      const id = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
      return {
        reachable: true,
        methods: { email: !!data.methods.email, google: !!data.methods.google, mobile: !!data.methods.mobile },
        providers: {
          googleClientId: id(p.googleClientId),
          microsoftClientId: data.methods.microsoft ? id(p.microsoftClientId) : null,
          microsoftTenant: id(p.microsoftTenant) ?? 'common',
          passwordReset: !!data.methods.passwordReset,
          emailVerification: !!data.methods.emailVerification,
        },
      };
    } catch {
      return none;
    }
  },

  /** Kept for callers that only need yes or no. */
  async hasServer(): Promise<boolean> {
    return (await this.getServerStatus()).reachable;
  },

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },

  getStoredUser(): User | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  setSession(user: User, token: string) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },

  /**
   * "Try in this browser": no account, no password. Reuses the profile this
   * browser already has, so a returning visitor keeps their name and company.
   */
  startBrowserTrial(fields: { name: string; companyName: string }): AuthResponse {
    if (!BROWSER_TRIAL_ALLOWED) throw new Error('This site works with an account. Please sign in.');
    const name = fields.name.trim();
    const companyName = fields.companyName.trim();
    if (name.length < 2 || companyName.length < 2) throw new Error('Please enter your name and your organisation.');
    const profiles = loadTrialProfiles();
    const existing = profiles[profiles.length - 1];
    const user: User = existing
      ? { ...existing.user, name, companyName, authProvider: 'browser' }
      : {
        id: `usr_offline_${Math.random().toString(36).slice(2, 10)}`,
        email: '',
        name,
        companyName,
        role: 'ESG_ANALYST',
        authProvider: 'browser',
        createdAt: new Date().toISOString(),
      };
    saveTrialProfiles(existing ? [...profiles.slice(0, -1), { user }] : [...profiles, { user }]);
    const token = trialToken(user);
    this.setSession(user, token);
    return { success: true, user, token };
  },

  /** The profile a returning trial visitor last used, to pre-fill the form. */
  lastTrialProfile(): Pick<User, 'name' | 'companyName'> | null {
    const profiles = loadTrialProfiles();
    const last = profiles[profiles.length - 1];
    return last ? { name: last.user.name, companyName: last.user.companyName } : null;
  },

  // Every server sign-in below talks to the server only. If it cannot be
  // reached, it throws ServerUnavailableError: nothing falls back to an account
  // kept in the browser.

  async login(email: string, password: string): Promise<AuthResponse> {
    const { res, data } = await postJson('/auth/login', { email: email.trim(), password });
    if (!res.ok || !data.success) throw failed(data, 'Sign-in failed. Please check your email and password.');
    this.setSession(data.user, data.token);
    return data;
  },

  /**
   * Registers an account. Where the server checks email addresses, nothing is
   * signed in yet: the reply says a code was emailed, and verifySignupCode
   * finishes the job.
   */
  async signup(payload: { name: string; email: string; password: string; companyName: string }): Promise<AuthResponse | SignupCodeSent> {
    const { res, data } = await postJson('/auth/signup', payload);
    if (!res.ok || !data.success) throw failed(data, 'Registration failed. Please try again.');
    if (data.verificationRequired) {
      return { verificationRequired: true, email: String(data.email), message: String(data.message) };
    }
    this.setSession(data.user, data.token);
    return data;
  },

  /** The 6-digit code from the sign-up email. Creates the account and signs it in. */
  async verifySignupCode(email: string, code: string): Promise<AuthResponse> {
    const { res, data } = await postJson('/auth/signup/verify', { email: email.trim(), code: code.trim() });
    if (!res.ok || !data.success) throw failed(data, 'The code could not be checked. Please try again.');
    this.setSession(data.user, data.token);
    return data;
  },

  /** Sends the sign-up code again. The reply is the same whether or not a sign-up is waiting. */
  async resendSignupCode(email: string): Promise<string> {
    const { res, data } = await postJson('/auth/signup/resend', { email: email.trim() });
    if (!res.ok || !data.success) throw failed(data, 'A new code could not be requested. Please try again.');
    return data.message as string;
  },

  /** Google sign-in. The server verifies the token with Google; nothing is trusted in the browser. */
  async googleAuth(payload: {
    credential?: string;
    accessToken?: string;
    email?: string;
    name?: string;
    picture?: string;
    companyName?: string;
  }): Promise<AuthResponse> {
    const { res, data } = await postJson('/auth/google', payload);
    if (!res.ok || !data.success) throw failed(data, 'Google sign-in failed.');
    this.setSession(data.user, data.token);
    return data;
  },

  /** Microsoft sign-in. The server checks the ID token's signature with Microsoft's keys. */
  async microsoftAuth(payload: { idToken: string; companyName?: string }): Promise<AuthResponse> {
    const { res, data } = await postJson('/auth/microsoft', payload);
    if (!res.ok || !data.success) throw failed(data, 'Microsoft sign-in failed.');
    this.setSession(data.user, data.token);
    return data;
  },

  /** Asks for a reset link. The reply is the same whether or not the address has an account. */
  async requestPasswordReset(email: string): Promise<string> {
    const { res, data } = await postJson('/auth/forgot-password', { email: email.trim() });
    if (!res.ok || !data.success) throw failed(data, 'The reset link could not be requested. Please try again.');
    return data.message as string;
  },

  /** Sets a new password with the token from a reset email. Signs nobody in. */
  async resetPassword(token: string, password: string): Promise<string> {
    const { res, data } = await postJson('/auth/reset-password', { token, password });
    if (!res.ok || !data.success) throw failed(data, 'The password could not be changed.');
    return data.message as string;
  },

  /** Phone sign-in: server only, and only where the server reports an SMS service. */
  async sendMobileOtp(phone: string): Promise<{ success: boolean; message: string; phone: string }> {
    const { res, data } = await postJson('/auth/mobile/send-otp', { phone: phone.trim() });
    if (!res.ok || !data.success) throw failed(data, 'Could not send the verification code.');
    return { success: true, message: data.message, phone: data.phone };
  },

  async verifyMobileOtp(payload: { phone: string; code: string; name?: string; companyName?: string }): Promise<AuthResponse> {
    const { res, data } = await postJson('/auth/mobile/verify-otp', {
      phone: payload.phone.trim(),
      code: payload.code.trim(),
      name: payload.name?.trim(),
      companyName: payload.companyName?.trim(),
    });
    if (!res.ok || !data.success) throw failed(data, 'The code could not be verified.');
    this.setSession(data.user, data.token);
    return data;
  },

  // ── Your account ────────────────────────────────────────────────────────
  // There was no way to change a name, a picture or a password, and no way
  // to delete an account. A trial account (held in this browser) is edited
  // here; a hosted one is edited on the server, which is the only place it
  // exists.

  isTrialSession(): boolean {
    return (this.getToken() || '').startsWith('offline.');
  },

  async updateProfile(fields: { name?: string; companyName?: string; avatarUrl?: string | null }): Promise<User> {
    const current = this.getStoredUser();
    const token = this.getToken();
    if (!current || !token) throw new Error('Please sign in again.');

    if (this.isTrialSession()) {
      const accounts = loadTrialProfiles();
      const account = accounts.find((a) => a.user.id === current.id);
      const next: User = {
        ...current,
        ...(fields.name !== undefined ? { name: fields.name.trim() } : {}),
        ...(fields.companyName !== undefined ? { companyName: fields.companyName.trim() } : {}),
        ...(fields.avatarUrl !== undefined ? { avatarUrl: fields.avatarUrl ?? undefined } : {}),
      };
      if (account) {
        account.user = next;
        saveTrialProfiles(accounts);
      }
      this.setSession(next, token);
      return next;
    }

    const data = await accountRequest('PATCH', '/auth/me', fields, token);
    this.setSession(data.user, token);
    return data.user;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<string> {
    const current = this.getStoredUser();
    const token = this.getToken();
    if (!current || !token) throw new Error('Please sign in again.');
    if (newPassword.length < 12) throw new Error('Please choose a password of at least 12 characters.');

    if (this.isTrialSession()) {
      throw new Error('The browser trial has no password. Create an account on a server-backed site to use one.');
    }

    // Left out when empty: the server then accepts the change only right after
    // a Google or Microsoft sign-in replaces a one-time password.
    const data = await accountRequest('POST', '/auth/change-password',
      currentPassword ? { currentPassword, newPassword } : { newPassword }, token);
    return data.message || 'Password changed.';
  },

  /** Removes the account. For a trial account, optionally its inventory too. */
  async deleteAccount(confirmEmail: string): Promise<void> {
    const current = this.getStoredUser();
    const token = this.getToken();
    if (!current || !token) throw new Error('Please sign in again.');

    if (this.isTrialSession()) {
      if (confirmEmail.trim().toUpperCase() !== TRIAL_DELETE_WORD) {
        throw new Error(`Type ${TRIAL_DELETE_WORD} to confirm.`);
      }
      saveTrialProfiles(loadTrialProfiles().filter((a) => a.user.id !== current.id));
      this.clearSession();
      return;
    }

    await accountRequest('DELETE', '/auth/me', { confirmEmail }, token);
    this.clearSession();
  },

  async verifySession(): Promise<User | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const res = await fetch(`${env.API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        return data.user;
      }
      this.clearSession();
      return null;
    } catch {
      // Offline fallback: use cached user if available
      return this.getStoredUser();
    }
  },

  async logout(): Promise<void> {
    const token = this.getToken();
    if (token) {
      try {
        await fetch(`${env.API_BASE_URL}/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Continue clearing client storage
      }
    }
    this.clearSession();
  },
};
