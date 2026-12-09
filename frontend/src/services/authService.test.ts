import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Sign-in rules for the public site.
 *
 * - No account or password ships in the bundle.
 * - The browser trial is not an account: it stores a name and an organisation,
 *   never a password or a secret.
 * - When a server sign-in cannot reach the server it fails plainly; it never
 *   falls back to an account kept in the browser.
 * - No verification code is ever handed to the page.
 */

const OFFLINE_USERS_KEY = 'invty_offline_users';
const INVENTORY_KEY = 'INVTY_GHG_INVENTORY_DATA_V2_TEST';

let store: Map<string, string>;

function installBrowserStubs(seed: Record<string, string> = {}) {
  store = new Map(Object.entries(seed));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  });
  // No API anywhere: every request fails, as on static hosting.
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
}

async function load(seed: Record<string, string> = {}) {
  installBrowserStubs(seed);
  vi.resetModules();
  return import('./authService');
}

let mod: Awaited<ReturnType<typeof load>>;

beforeEach(async () => {
  mod = await load();
});

describe('server sign-in with no server', () => {
  it('reports the server as unreachable, offering no method', async () => {
    const status = await mod.authService.getServerStatus();
    expect(status.reachable).toBe(false);
    expect(status.methods).toEqual({ email: false, google: false, mobile: false });
  });

  it('login fails with ServerUnavailableError and signs nobody in', async () => {
    await expect(mod.authService.login('anyone@example.com', 'any password here')).rejects.toBeInstanceOf(
      mod.ServerUnavailableError,
    );
    expect(mod.authService.getToken()).toBeNull();
  });

  it('signup fails with ServerUnavailableError and stores no account', async () => {
    await expect(
      mod.authService.signup({ name: 'Asha Rao', email: 'asha@example.com', password: 'a long passphrase', companyName: 'Rao Metals' }),
    ).rejects.toBeInstanceOf(mod.ServerUnavailableError);
    expect(mod.authService.getToken()).toBeNull();
    expect(store.get(OFFLINE_USERS_KEY) ?? '').not.toContain('asha@example.com');
  });

  it('Google sign-in does not fall back to the browser', async () => {
    await expect(
      mod.authService.googleAuth({ accessToken: 'x', email: 'g@example.com', name: 'G' }),
    ).rejects.toBeInstanceOf(mod.ServerUnavailableError);
    expect(mod.authService.getToken()).toBeNull();
  });

  it('phone sign-in never returns a code to the page', async () => {
    await expect(mod.authService.sendMobileOtp('+919876543210')).rejects.toBeInstanceOf(mod.ServerUnavailableError);
  });

  it('phone sign-in response has no code field when the server answers', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(
      JSON.stringify({ success: true, message: 'Code sent', phone: '+919876543210', code: '123456' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))));
    const res = await mod.authService.sendMobileOtp('+919876543210');
    expect(Object.keys(res).sort()).toEqual(['message', 'phone', 'success']);
  });
});

describe('browser trial', () => {
  it('starts with a name and organisation and stores no password or secret', () => {
    const { user, token } = mod.authService.startBrowserTrial({ name: 'Asha Rao', companyName: 'Rao Metals' });
    expect(user.authProvider).toBe('browser');
    expect(token.startsWith('offline.')).toBe(true);
    expect(mod.authService.isTrialSession()).toBe(true);
    const everything = Array.from(store.values()).join('\n').toLowerCase();
    expect(everything).not.toMatch(/password|secret|passwordhash|salt/);
  });

  it('a returning visitor keeps the same profile id', () => {
    const first = mod.authService.startBrowserTrial({ name: 'Asha Rao', companyName: 'Rao Metals' }).user;
    mod.authService.clearSession();
    expect(mod.authService.lastTrialProfile()).toEqual({ name: 'Asha Rao', companyName: 'Rao Metals' });
    const again = mod.authService.startBrowserTrial({ name: 'Asha R.', companyName: 'Rao Metals Ltd' }).user;
    expect(again.id).toBe(first.id);
    expect(again.companyName).toBe('Rao Metals Ltd');
  });

  it('needs a name and organisation', () => {
    expect(() => mod.authService.startBrowserTrial({ name: '', companyName: '' })).toThrow();
  });

  it('has no password to change', async () => {
    mod.authService.startBrowserTrial({ name: 'Asha Rao', companyName: 'Rao Metals' });
    await expect(mod.authService.changePassword('anything-long-enough', 'something-else-long')).rejects.toThrow(/no password/);
  });

  it('is deleted only after typing the confirm word', async () => {
    mod.authService.startBrowserTrial({ name: 'Asha Rao', companyName: 'Rao Metals' });
    await expect(mod.authService.deleteAccount('asha')).rejects.toThrow();
    await mod.authService.deleteAccount(mod.TRIAL_DELETE_WORD);
    expect(mod.authService.getToken()).toBeNull();
    expect(mod.authService.lastTrialProfile()).toBeNull();
  });
});

describe('old trial accounts in this browser', () => {
  it('drops a stored hash and salt even with no "password" key', async () => {
    mod = await load({
      [OFFLINE_USERS_KEY]: JSON.stringify([{ user: { id: 'usr_offline_h1', name: 'H', companyName: 'H Co' }, passwordHash: 'deadbeef', salt: 'abcd' }]),
    });
    const raw = store.get(OFFLINE_USERS_KEY)!;
    expect(raw).not.toMatch(/passwordHash|salt|deadbeef/);
    expect(JSON.parse(raw)[0].user.id).toBe('usr_offline_h1');
  });

  const oldProfile = {
    user: { id: 'usr_offline_old1', email: 'old@example.com', name: 'Old User', companyName: 'Old Co', role: 'ESG_ANALYST', createdAt: '2026-01-01T00:00:00.000Z' },
    passwordHash: 'abc123',
    salt: 'zzz',
    password: 'plain',
    secret: 'shh',
  };

  it('keeps the profile and the inventory, and drops every password and secret on load', async () => {
    mod = await load({
      [OFFLINE_USERS_KEY]: JSON.stringify([oldProfile]),
      [INVENTORY_KEY]: JSON.stringify({ rows: [1, 2, 3] }),
    });
    const kept = JSON.parse(store.get(OFFLINE_USERS_KEY)!);
    expect(kept).toHaveLength(1);
    expect(kept[0].user.id).toBe('usr_offline_old1');
    expect(kept[0].user.name).toBe('Old User');
    expect(JSON.stringify(kept)).not.toMatch(/passwordHash|salt|password|secret/);
    expect(store.get(INVENTORY_KEY)).toBe(JSON.stringify({ rows: [1, 2, 3] }));
    expect(mod.authService.lastTrialProfile()).toEqual({ name: 'Old User', companyName: 'Old Co' });
  });
});
