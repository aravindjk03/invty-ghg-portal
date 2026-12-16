import { Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { dbService, normalisePhone } from '../db/database';
import { env, isEmailVerificationEnabled, isPasswordResetEnabled } from '../config/env';
import { verifyMicrosoftIdToken } from '../services/microsoft.service';
import { passwordResetMessage, sendMail, signupCodeMessage } from '../services/mail.service';
import { bumpUsage, countAdmins as countActiveAdmins, recordEvent } from '../services/ops.service';

/**
 * A suspended account is refused at every way in, not only on the next
 * request. Returns true when the response has been sent.
 */
async function refuseSuspended(req: Request, res: Response, user: { id: string; status?: string }, via: string): Promise<boolean> {
  if (user.status !== 'suspended') return false;
  await recordEvent({ type: 'auth.suspended_login', userId: user.id, req, detail: { via } });
  res.status(403).json({
    success: false,
    error: { code: 'ACCOUNT_SUSPENDED', message: 'This account has been suspended. Contact your administrator.' },
  });
  return true;
}

/** A signed-in account: recorded once, the same way for every sign-in method. */
async function signedIn(req: Request, userId: string, via: string): Promise<void> {
  await recordEvent({ type: 'auth.login_ok', userId, req, detail: { via } });
  await bumpUsage(userId, 'sign_in');
}

const signupSchema = z.object({
  email: z.string().email('Valid business email address is required'),
  password: z.string().min(12, 'Password must be at least 12 characters')
    .max(200, 'Password must be at most 200 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  companyName: z.string().min(2, 'Company name is required'),
  // `role` is deliberately NOT accepted here. It used to be part of this
  // schema and was written straight through to the user record, so anyone
  // could POST {"role":"ADMIN"} to /auth/signup and mint an administrator.
  // Nothing checked roles at the time, which hid it; the moment a role check
  // exists it is privilege escalation by request body. A role is granted by
  // an administrator, never claimed by the person signing up.
});

/**
 * A profile picture is stored as a small inline image, not a link. A link
 * would let an account point its avatar at any address — a tracking pixel
 * loaded by everyone who sees the name, or a `javascript:` URL — so only an
 * image the browser has already decoded and re-encoded is accepted.
 */
const AVATAR = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120).optional(),
  companyName: z.string().trim().min(2, 'Organisation name is required').max(200).optional(),
  avatarUrl: z.union([
    z.string().max(120_000, 'That picture is too large.').regex(AVATAR, 'That is not a supported picture.'),
    z.null(),
  ]).optional(),
});

const changePasswordSchema = z.object({
  // Optional only for the case below: a one-time password being replaced
  // right after Google or Microsoft confirmed who this is.
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().min(12, 'Password must be at least 12 characters')
    .max(200, 'Password must be at most 200 characters'),
});

const signupVerifySchema = z.object({
  email: z.string().trim().email('Valid email is required').max(320),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the email.'),
});

const signupResendSchema = z.object({ email: z.string().trim().email().max(320) });

const deleteAccountSchema = z.object({ confirmEmail: z.string().min(3).max(320) });

const microsoftAuthSchema = z.object({
  idToken: z.string().min(20).max(20_000),
  companyName: z.string().trim().max(200).optional(),
});

const forgotPasswordSchema = z.object({ email: z.string().trim().email().max(320) });

const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(12, 'Password must be at least 12 characters')
    .max(200, 'Password must be at most 200 characters'),
});

/** The same reply whether or not the address has an account. */
const FORGOT_REPLY = 'If that address has an account, a reset link is on its way. Check your inbox and spam folder.';

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const sendOtpSchema = z.object({
  phone: z.string().min(8, 'Phone number must be at least 8 digits'),
});

const verifyOtpSchema = z.object({
  phone: z.string().min(8, 'Valid phone number is required'),
  code: z.string().length(6, 'OTP code must be exactly 6 digits'),
  name: z.string().optional(),
  companyName: z.string().optional(),
});

const googleAuthSchema = z.object({
  /** ID token from the Google Sign-In button / One Tap. */
  credential: z.string().optional(),
  /** OAuth access token from the Google account-chooser popup. */
  accessToken: z.string().optional(),
  email: z.string().email().optional(),
  name: z.string().optional(),
  picture: z.string().optional(),
  companyName: z.string().optional(),
});

interface VerifiedGoogleIdentity {
  email: string;
  name?: string;
  picture?: string;
}

/**
 * Asks Google whether a token is genuine, unexpired and was issued to this
 * app, and returns the verified identity. The browser's own claims about the
 * user (email, name) are never trusted: without this check anyone could POST
 * someone else's email address and be signed in as them.
 */
async function verifyGoogleToken(
  kind: 'id_token' | 'access_token',
  token: string
): Promise<VerifiedGoogleIdentity | null> {
  const info = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?${kind}=${encodeURIComponent(token)}`
  );
  if (!info.ok) return null;
  const claims = (await info.json()) as Record<string, string | boolean | undefined>;

  // A token minted for another site must not open an account here.
  //
  // This check used to be skipped whenever GOOGLE_CLIENT_ID was unset, and
  // production start-up does not require it — so one missing variable meant
  // a valid Google token issued to ANY app on the internet signed its owner
  // in here. With no client ID configured there is nothing to compare
  // against, so Google sign-in is refused outright. `azp` is no longer
  // accepted in place of `aud`: it names who asked for the token, not who it
  // is for.
  if (!env.GOOGLE_CLIENT_ID) return null;
  if (String(claims.aud ?? '') !== env.GOOGLE_CLIENT_ID) return null;

  if (kind === 'id_token') {
    const issuer = String(claims.iss ?? '');
    if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') return null;
  }

  const email = typeof claims.email === 'string' ? claims.email : '';
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  if (!email || !emailVerified) return null;

  if (kind === 'id_token') {
    return {
      email,
      name: typeof claims.name === 'string' ? claims.name : undefined,
      picture: typeof claims.picture === 'string' ? claims.picture : undefined,
    };
  }

  // tokeninfo for an access token carries no profile; read it with the token.
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const profile = profileRes.ok ? ((await profileRes.json()) as Record<string, string>) : {};
  return { email, name: profile.name, picture: profile.picture };
}

/**
 * Creates an email account and signs it in. Reached straight from /signup, or
 * from /signup/verify once the emailed code has been confirmed.
 */
async function finishEmailSignup(
  req: Request,
  res: Response,
  data: { email: string; password_hash: string; salt: string; name: string; company_name: string },
): Promise<void> {
  if (await dbService.findUserByEmail(data.email)) {
    res.status(409).json({
      success: false,
      error: { code: 'USER_EXISTS', message: 'An account with this email address already exists. Please log in.' },
    });
    return;
  }
  const now = new Date().toISOString();
  const user = await dbService.createUser({
    id: `usr-${crypto.randomBytes(8).toString('hex')}`,
    email: data.email,
    password_hash: data.password_hash,
    salt: data.salt,
    name: data.name,
    company_name: data.company_name,
    // Everyone who signs up themselves is an analyst. Elevation is an
    // administrator's act, not a field in the request.
    role: 'ESG_ANALYST',
    auth_provider: 'email',
    created_at: now,
    updated_at: now,
  });

  const token = await dbService.createSession(user.id);
  await recordEvent({ type: 'auth.signup', userId: user.id, req, detail: { via: 'email' } });
  await signedIn(req, user.id, 'signup');

  res.status(201).json({
    success: true,
    message: 'Account successfully registered and authenticated.',
    user,
    token,
  });
}

export const authController = {
  // 1. Email + Password Sign Up
  signup: async (req: Request, res: Response) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Invalid input data',
            details: parsed.error.format(),
          },
        });
        return;
      }

      const { email, password, name, companyName } = parsed.data;

      const existing = await dbService.findUserByEmail(email);
      if (existing) {
        res.status(409).json({
          success: false,
          error: {
            code: 'USER_EXISTS',
            message: 'An account with this email address already exists. Please log in.',
          },
        });
        return;
      }

      const { hash, salt } = dbService.hashPassword(password);

      if (isEmailVerificationEnabled) {
        // Prove the address belongs to the person first: the account is
        // created only when the code mailed to it comes back.
        const code = await dbService.createSignupCode(email, {
          email: email.trim(), password_hash: hash, salt, name, company_name: companyName,
        });
        if (code && !(await sendMail(signupCodeMessage(email.trim(), name, code, dbService.signupCodeMinutes)))) {
          res.status(503).json({
            success: false,
            error: { code: 'MAIL_FAILED', message: 'The verification email could not be sent. Please try again in a few minutes.' },
          });
          return;
        }
        await recordEvent({ type: 'auth.signup_code_sent', subject: email.toLowerCase().trim(), req, detail: { resent: false, throttled: !code } });
        res.status(202).json({
          success: true,
          verificationRequired: true,
          email: email.trim(),
          message: `We sent a 6-digit code to ${email.trim()}. Enter it to finish creating your account.`,
        });
        return;
      }

      await finishEmailSignup(req, res, { email, password_hash: hash, salt, name, company_name: companyName });
    } catch (error: any) {
      console.error('[AUTH SIGNUP ERROR]', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: 'An internal error occurred during registration.',
        },
      });
    }
  },

  // 1b. Confirm the code emailed at sign-up; creates the account.
  signupVerify: async (req: Request, res: Response) => {
    try {
      const parsed = signupVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid input data' },
        });
        return;
      }
      const result = await dbService.consumeSignupCode(parsed.data.email, parsed.data.code);
      if (result === 'wrong') {
        res.status(400).json({ success: false, error: { code: 'CODE_WRONG', message: 'That code is not right. Check the email and try again.' } });
        return;
      }
      if (result === 'expired') {
        res.status(410).json({
          success: false,
          error: { code: 'CODE_EXPIRED', message: 'This code has expired or was tried too many times. Send a new code, or start again.' },
        });
        return;
      }
      await finishEmailSignup(req, res, {
        email: String(result.email),
        password_hash: String(result.password_hash),
        salt: String(result.salt),
        name: String(result.name),
        company_name: String(result.company_name),
      });
    } catch (error: any) {
      console.error('[AUTH SIGNUP VERIFY ERROR]', error);
      res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'An internal error occurred during registration.' } });
    }
  },

  // 1c. Send the sign-up code again. Same reply whether or not a sign-up is waiting.
  signupResend: async (req: Request, res: Response) => {
    const reply = { success: true, message: 'If a sign-up is waiting for that address, a new code is on its way.' };
    try {
      const parsed = signupResendSchema.safeParse(req.body);
      if (!parsed.success || !isEmailVerificationEnabled) {
        res.status(200).json(reply);
        return;
      }
      const code = await dbService.createSignupCode(parsed.data.email);
      res.status(200).json(reply);
      if (code) {
        await sendMail(signupCodeMessage(parsed.data.email, '', code, dbService.signupCodeMinutes));
        await recordEvent({ type: 'auth.signup_code_sent', subject: parsed.data.email.toLowerCase(), req, detail: { resent: true } });
      }
    } catch (error: any) {
      console.error('[AUTH SIGNUP RESEND ERROR]', error);
      if (!res.headersSent) res.status(200).json(reply);
    }
  },

  // 2. Email + Password Login
  login: async (req: Request, res: Response) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Email and password required',
          },
        });
        return;
      }

      const { email, password } = parsed.data;

      // Too many wrong passwords for this account, from anywhere. The IP
      // limiter alone lets a spread-out guessing run through untouched.
      const lockedFor = await dbService.loginLockSeconds(email);
      if (lockedFor > 0) {
        await recordEvent({ type: 'auth.locked', subject: email, req, detail: { retryAfterSeconds: lockedFor } });
        res.setHeader('Retry-After', String(lockedFor));
        res.status(429).json({
          success: false,
          error: {
            code: 'ACCOUNT_LOCKED',
            message: `Too many failed sign-in attempts. Try again in ${Math.ceil(lockedFor / 60)} minute(s).`,
          },
        });
        return;
      }

      const user = await dbService.findUserByEmail(email);

      if (!user) {
        // Spend the same time hashing as a real attempt would. Returning at
        // once made "no such account" ten times faster than "wrong password",
        // which told anyone timing the endpoint which emails are customers.
        dbService.burnPasswordCheck(password);
        await dbService.recordLoginFailure(email);
        await recordEvent({ type: 'auth.login_failed', subject: email, req, detail: { reason: 'unknown_account' } });
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password. Please verify your credentials.',
          },
        });
        return;
      }

      const valid = dbService.verifyPassword(password, user.password_hash, user.salt);
      if (!valid) {
        await dbService.recordLoginFailure(email);
        await recordEvent({ type: 'auth.login_failed', userId: user.id, subject: email, req, detail: { reason: 'wrong_password' } });
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password. Please verify your credentials.',
          },
        });
        return;
      }

      if (await refuseSuspended(req, res, user, 'email')) return;
      await dbService.clearLoginFailures(email);
      const token = await dbService.createSession(user.id);
      const safeUser = dbService.toSafeUser(user);
      await signedIn(req, user.id, 'email');

      res.status(200).json({
        success: true,
        message: 'Authentication successful.',
        user: safeUser,
        token,
      });
    } catch (error: any) {
      console.error('[AUTH LOGIN ERROR]', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: 'An internal error occurred during authentication.',
        },
      });
    }
  },

  // 3. Mobile Phone - Send OTP
  sendMobileOtp: async (req: Request, res: Response) => {
    try {
      const parsed = sendOtpSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Valid mobile phone number required',
          },
        });
        return;
      }

      // Digits and an optional leading + only; anything else is not a phone
      // number and gets no "code sent" reply.
      const phone = normalisePhone(parsed.data.phone);
      if (!phone) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Please enter a valid mobile number, with country code.' },
        });
        return;
      }

      // No SMS provider is connected. In production that means a code can be
      // generated but never delivered, so saying "code sent" would be untrue
      // and the sign-in could not be completed anyway.
      if (env.NODE_ENV === 'production') {
        res.status(503).json({
          success: false,
          error: {
            code: 'SMS_NOT_AVAILABLE',
            message: 'Sign-in by mobile number is not available yet. Please use your email address.',
          },
        });
        return;
      }

      // Math.random() was used here. It is a non-cryptographic PRNG whose
      // internal state can be recovered from a handful of outputs, so
      // observing a few codes predicts the next one.
      const otpCode = crypto.randomInt(100000, 1000000).toString();

      // Save to SQLite otps table with 5 minutes validity
      await dbService.saveOtp(phone, otpCode, 300);

      // Development and test only — production returned above. The code is
      // handed back because there is no SMS provider to deliver it. It must
      // never be returned where real accounts live: doing so let anyone
      // request a code for any number, read it from the reply and sign in as
      // that person.
      console.log(`[SMS SERVICE] Dispatched 6-digit OTP for ${phone}: ${otpCode}`);

      res.status(200).json({
        success: true,
        message: `One-Time Password (OTP) dispatched to ${phone}`,
        phone,
        devOtp: otpCode,
        expiresInSeconds: 300,
      });
    } catch (error: any) {
      console.error('[AUTH SEND OTP ERROR]', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: 'Failed to dispatch OTP. Please check the phone number.',
        },
      });
    }
  },

  // 4. Mobile Phone - Verify OTP & Sign In
  verifyMobileOtp: async (req: Request, res: Response) => {
    try {
      const parsed = verifyOtpSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Phone and 6-digit OTP code required',
          },
        });
        return;
      }

      const { phone, code, name, companyName } = parsed.data;
      const isValid = await dbService.verifyOtp(phone, code);

      if (!isValid) {
        await recordEvent({ type: 'auth.otp_failed', subject: phone, req });
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_OTP',
            message: 'Invalid or expired OTP code. Please enter the correct code or request a new one.',
          },
        });
        return;
      }

      // Find existing user or auto-create enterprise mobile user in SQLite
      const safeUser = await dbService.findOrCreateMobileUser(phone, name, companyName);
      if (await refuseSuspended(req, res, safeUser, 'mobile')) return;
      const token = await dbService.createSession(safeUser.id);
      await signedIn(req, safeUser.id, 'mobile');

      res.status(200).json({
        success: true,
        message: 'Phone number verified successfully. Session activated.',
        user: safeUser,
        token,
      });
    } catch (error: any) {
      console.error('[AUTH VERIFY OTP ERROR]', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: 'Failed to verify OTP.',
        },
      });
    }
  },

  // 5. Official Google Sign-In & Verification
  googleAuth: async (req: Request, res: Response) => {
    try {
      const parsed = googleAuthSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid Google authentication parameters',
          },
        });
        return;
      }

      const { credential, accessToken } = parsed.data;
      if (!credential && !accessToken) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_GOOGLE_TOKEN',
            message: 'Google sign-in did not return a token. Please try again.',
          },
        });
        return;
      }

      let identity: VerifiedGoogleIdentity | null;
      try {
        identity = credential
          ? await verifyGoogleToken('id_token', credential)
          : await verifyGoogleToken('access_token', accessToken!);
      } catch (error) {
        console.error('[AUTH GOOGLE] Could not reach Google to verify the token:', error);
        res.status(502).json({
          success: false,
          error: {
            code: 'GOOGLE_UNREACHABLE',
            message: 'Could not reach Google to confirm the sign-in. Please try again.',
          },
        });
        return;
      }

      if (!identity) {
        await recordEvent({ type: 'auth.google_failed', req });
        res.status(401).json({
          success: false,
          error: {
            code: 'GOOGLE_TOKEN_INVALID',
            message: 'Google could not confirm this sign-in. Please try again.',
          },
        });
        return;
      }

      const email = identity.email;
      const name = identity.name || parsed.data.name;
      const picture = identity.picture || parsed.data.picture;

      const safeUser = await dbService.findOrCreateGoogleUser({
        email,
        name: name || email.split('@')[0],
        avatarUrl: picture,
        companyName: parsed.data.companyName,
      });

      if (await refuseSuspended(req, res, safeUser, 'google')) return;
      const token = await dbService.createSession(safeUser.id, 7, 'google');
      await signedIn(req, safeUser.id, 'google');

      res.status(200).json({
        success: true,
        message: `Signed in with Google as ${safeUser.email}.`,
        user: safeUser,
        token,
      });
    } catch (error: any) {
      console.error('[AUTH GOOGLE ERROR]', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: 'Google authentication processing failed.',
        },
      });
    }
  },

  // Sign in with Microsoft (Teams, Outlook, Microsoft 365, personal accounts)
  microsoftAuth: async (req: Request, res: Response) => {
    try {
      const parsed = microsoftAuthSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Microsoft sign-in did not return a token. Please try again.' } });
        return;
      }

      let result;
      try {
        result = await verifyMicrosoftIdToken(parsed.data.idToken);
      } catch (error) {
        console.error('[AUTH MICROSOFT] Could not reach Microsoft to verify the token:', (error as Error)?.message);
        res.status(502).json({ success: false, error: { code: 'MICROSOFT_UNREACHABLE', message: 'Could not reach Microsoft to confirm the sign-in. Please try again.' } });
        return;
      }

      if (!result.ok) {
        await recordEvent({ type: 'auth.microsoft_failed', req, detail: { reason: result.reason } });
        const messages: Record<typeof result.reason, [number, string, string]> = {
          not_configured: [404, 'MICROSOFT_DISABLED', 'Microsoft sign-in is not set up on this server.'],
          invalid: [401, 'MICROSOFT_TOKEN_INVALID', 'Microsoft could not confirm this sign-in. Please try again.'],
          tenant: [403, 'MICROSOFT_TENANT_NOT_ALLOWED', 'Accounts from your organisation cannot sign in here. Use your email address instead.'],
          no_email: [403, 'MICROSOFT_EMAIL_UNVERIFIED', 'Microsoft did not confirm an email address for this account. Use your email address instead, or ask your IT team.'],
        };
        const [status, code, message] = messages[result.reason];
        res.status(status).json({ success: false, error: { code, message } });
        return;
      }

      const { email, name } = result.identity;
      const safeUser = await dbService.findOrCreateMicrosoftUser({
        email,
        name: name || email.split('@')[0],
        companyName: parsed.data.companyName,
      });

      if (await refuseSuspended(req, res, safeUser, 'microsoft')) return;
      const token = await dbService.createSession(safeUser.id, 7, 'microsoft');
      await signedIn(req, safeUser.id, 'microsoft');

      res.status(200).json({ success: true, message: `Signed in with Microsoft as ${safeUser.email}.`, user: safeUser, token });
    } catch (error) {
      console.error('[AUTH MICROSOFT ERROR]', (error as Error)?.message);
      res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'Microsoft sign-in could not be completed.' } });
    }
  },

  // Forgot password: emails a single-use link. The reply never says whether
  // the address has an account, and is sent before the email goes out so its
  // timing does not tell either.
  forgotPassword: async (req: Request, res: Response) => {
    if (!isPasswordResetEnabled) {
      res.status(503).json({ success: false, error: { code: 'RESET_UNAVAILABLE', message: 'Password reset by email is not set up on this server. Ask your administrator to reset your password.' } });
      return;
    }
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Enter a valid email address.' } });
      return;
    }
    res.status(200).json({ success: true, message: FORGOT_REPLY });

    try {
      const user = await dbService.findUserByEmail(parsed.data.email.toLowerCase());
      if (!user || user.status === 'suspended') {
        await recordEvent({ type: 'auth.reset_requested', req, detail: { known: false } });
        return;
      }
      const token = await dbService.createPasswordReset(user.id);
      if (!token) return; // one was sent moments ago
      const base = (env.APP_PUBLIC_URL || 'http://localhost:5173').trim().replace(/\/+$/, '');
      // The token travels in the #fragment, which browsers never send to a
      // server, so it does not end up in access logs or Referer headers.
      const link = `${base}/?page=login#reset=${token}`;
      const sent = await sendMail(passwordResetMessage(user.email, user.name, link, dbService.resetMinutes));
      await recordEvent({ type: 'auth.reset_requested', userId: user.id, req, detail: { known: true, sent } });
    } catch (error) {
      console.error('[AUTH RESET] Could not send the reset email:', (error as Error)?.message);
    }
  },

  resetPassword: async (req: Request, res: Response) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid request.' } });
      return;
    }
    try {
      const userId = await dbService.consumePasswordReset(parsed.data.token, parsed.data.password);
      if (!userId) {
        await recordEvent({ type: 'auth.reset_failed', req });
        res.status(400).json({ success: false, error: { code: 'RESET_LINK_INVALID', message: 'This reset link has expired or was already used. Ask for a new one.' } });
        return;
      }
      const user = await dbService.findUserById(userId);
      if (user) await dbService.clearLoginFailures(user.email);
      await recordEvent({ type: 'auth.password_reset', userId, req });
      res.status(200).json({ success: true, message: 'Your password has been changed. Sign in with your new password.' });
    } catch (error) {
      console.error('[AUTH RESET ERROR]', (error as Error)?.message);
      res.status(500).json({ success: false, error: { code: 'SERVER_ERROR', message: 'The password could not be changed. Please try again.' } });
    }
  },

  // 6. Current User Session Check (Bearer Token)
  me: async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Missing or malformed Authorization header',
        },
      });
      return;
    }

    const token = authHeader.substring(7);
    const sessionData = await dbService.getSession(token);

    if (!sessionData) {
      res.status(401).json({
        success: false,
        error: {
          code: 'SESSION_EXPIRED',
          message: 'Session has expired or is invalid. Please log in again.',
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      user: sessionData.user,
    });
  },

  // 7. Logout
  logout: async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const session = await dbService.getSession(token);
      await dbService.deleteSession(token);
      if (session) await recordEvent({ type: 'auth.logout', userId: session.user.id, req });
    }

    res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  },

  // 8. Demo Accounts List for quick dev/testing
  // ── Account self-service (all behind requireAuth) ───────────────────────

  updateProfile: async (req: Request, res: Response) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid profile details.' },
      });
      return;
    }
    const user = await dbService.updateProfile(req.user!.id, parsed.data);
    await recordEvent({ type: 'account.profile_changed', userId: req.user!.id, req,
      detail: { fields: Object.keys(parsed.data) } });
    res.status(200).json({ success: true, user });
  },

  changePassword: async (req: Request, res: Response) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid password.' },
      });
      return;
    }
    const record = await dbService.findUserById(req.user!.id);
    const token = (req.headers.authorization || '').slice(7).trim();
    // The current password is asked for again: a borrowed, unlocked session
    // must not be enough to lock the owner out of their own account. One
    // exception: an account still on its one-time password, signed in through
    // Google or Microsoft in the last 15 minutes. The provider has just proved
    // the owner holds the account's email, which is stronger than the
    // one-time password (it was shown once, in the server log).
    const providerProved = !!record && Number(record.must_change_password ?? 0) === 1
      && await dbService.isFreshProviderSession(token, record.id);
    const current = parsed.data.currentPassword ?? '';
    if (!providerProved && !current) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Enter your current password.' },
      });
      return;
    }
    if (!record || (!providerProved && !dbService.verifyPassword(current, record.password_hash, record.salt))) {
      await recordEvent({ type: 'account.password_change_refused', severity: 'warning', userId: req.user!.id, req });
      res.status(403).json({
        success: false,
        error: { code: 'WRONG_PASSWORD', message: 'The current password is not correct.' },
      });
      return;
    }
    await dbService.changePassword(record.id, parsed.data.newPassword, token);
    await recordEvent({ type: 'account.password_changed', userId: record.id, req, detail: providerProved ? { via: 'provider' } : undefined });
    res.status(200).json({ success: true, message: 'Password changed. Other devices have been signed out.' });
  },

  logoutEverywhere: async (req: Request, res: Response) => {
    const token = (req.headers.authorization || '').slice(7).trim();
    const ended = await dbService.deleteOtherSessions(req.user!.id, token);
    await recordEvent({ type: 'account.signed_out_everywhere', userId: req.user!.id, req, detail: { sessionsEnded: ended } });
    res.status(200).json({ success: true, sessionsEnded: ended });
  },

  deleteAccount: async (req: Request, res: Response) => {
    const parsed = deleteAccountSchema.safeParse(req.body);
    const record = await dbService.findUserById(req.user!.id);
    if (!parsed.success || !record) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Type your email address to confirm.' },
      });
      return;
    }
    if (parsed.data.confirmEmail.trim().toLowerCase() !== record.email.toLowerCase()) {
      res.status(403).json({
        success: false,
        error: { code: 'CONFIRMATION_MISMATCH', message: 'That is not the email address on this account.' },
      });
      return;
    }
    if (record.role === 'ADMIN' && await countActiveAdmins(record.id) === 0) {
      res.status(409).json({
        success: false,
        error: { code: 'LAST_ADMIN', message: 'This is the only administrator. Make another account ADMIN first.' },
      });
      return;
    }
    await dbService.deleteUser(record.id);
    // The account is gone, so the event keeps only the email it had.
    await recordEvent({ type: 'account.deleted', subject: record.email, req, detail: { by: 'self' } });
    res.status(200).json({ success: true, message: 'Your account and everything stored with it have been deleted.' });
  },

};
