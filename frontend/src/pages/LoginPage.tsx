import React, { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { authService, User, ServerStatus, BROWSER_TRIAL_ALLOWED } from '../services/authService';
import { useGHG } from '../context/GHGContext';
import { env } from '../config/env';
import {
  Loader2,
  AlertCircle,
  User as UserIcon,
  Building2,
  Eye,
  EyeOff,
  Mail,
  Smartphone,
  ArrowRight,
  RefreshCw,
  Edit2,
  ShieldCheck,
  KeyRound
} from 'lucide-react';

export interface LoginPageProps {
  onNavigate: (page: string) => void;
}

type AuthMethod = 'email' | 'mobile';

/**
 * Google sign-in appears only where the site owner has configured it, by
 * setting VITE_GOOGLE_CLIENT_ID at build time (see SETUP-GOOGLE.md). A visitor
 * is never asked for an OAuth client ID: that is the operator's setting, not
 * theirs, and a button that cannot work is worse than no button.
 */
const BUILD_GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_ID;

/** A reset link carries its token in the #fragment: #reset=<token>. */
function readResetToken(): string | null {
  const match = /(?:^#|&)reset=([A-Za-z0-9_-]{20,200})/.exec(window.location.hash);
  return match ? match[1] : null;
}

export default function LoginPage({ onNavigate }: LoginPageProps) {
  const { setCurrentUser, setCompanyName, addToast } = useGHG();

  // Primary mode tabs
  const [authMethod, setAuthMethod] = useState<AuthMethod>('email');
  
  // Email Form State
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Mobile OTP State
  const [countryCode, setCountryCode] = useState('+91');
  const [mobileNumber, setMobileNumber] = useState('');
  const [mobileStep, setMobileStep] = useState<'phone' | 'otp'>('phone');
  const [otpCode, setOtpCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [mobileName, setMobileName] = useState('');
  const [mobileCompany, setMobileCompany] = useState('');

  const [googleLoading, setGoogleLoading] = useState(false);

  // null until the probe answers, so no claim is made either way in between.
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const mode: 'checking' | 'server' | 'trial' | 'unavailable' =
    status === null ? 'checking'
      : status.reachable ? 'server'
        : BROWSER_TRIAL_ALLOWED ? 'trial' : 'unavailable';
  const mobileOffered = mode === 'server' && !!status?.methods.mobile;
  // The server publishes its Google client id, so the button appears without
  // rebuilding the website; a build-time id still works for older servers.
  const GOOGLE_CLIENT_ID = status?.providers?.googleClientId || BUILD_GOOGLE_CLIENT_ID;
  const googleOffered = mode === 'server' && !!status?.methods.google && !!GOOGLE_CLIENT_ID;
  const microsoftClientId = mode === 'server' ? status?.providers?.microsoftClientId ?? null : null;
  const resetByEmail = mode === 'server' && !!status?.providers?.passwordReset;
  const [microsoftLoading, setMicrosoftLoading] = useState(false);

  // Browser trial: a name and an organisation, nothing else.
  const lastTrial = authService.lastTrialProfile();
  const [trialName, setTrialName] = useState(lastTrial?.name ?? '');
  const [trialCompany, setTrialCompany] = useState(lastTrial?.companyName ?? '');

  // An account that must set a new password before going any further (the
  // first administrator, or after an operator forced a reset).
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordAgain, setNewPasswordAgain] = useState('');
  // The one-time password, asked for when the account arrived through Google
  // or Microsoft and so typed no password on this page.
  const [oneTimePassword, setOneTimePassword] = useState('');
  // Google or Microsoft has just confirmed this account's email, so the
  // server lets it replace a one-time password without typing it.
  const [providerVerified, setProviderVerified] = useState(false);
  const needsOneTime = !!pendingUser && !password && !providerVerified;

  // Sign-up waiting for the 6-digit code emailed to this address.
  const [signupCodeFor, setSignupCodeFor] = useState<string | null>(null);
  const [signupCode, setSignupCode] = useState('');
  const [signupCodeNote, setSignupCodeNote] = useState<string | null>(null);

  // Shared UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot password panel
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  // Arriving from a reset email
  const [resetToken, setResetToken] = useState<string | null>(readResetToken);
  useEffect(() => {
    // Out of the address bar and history, so the link is not shared or reused by accident.
    if (readResetToken()) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordAgain, setResetPasswordAgain] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const openForgot = () => {
    setForgotEmail(email);
    setForgotSent(null);
    setForgotError(null);
    setForgotOpen(true);
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    setForgotError(null);
    try {
      setForgotSent(await authService.requestPasswordReset(forgotEmail));
    } catch (err: any) {
      setForgotError(err?.message || 'The reset link could not be requested.');
    } finally {
      setForgotBusy(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetPassword.length < 12) { setResetError('Use at least 12 characters.'); return; }
    if (resetPassword !== resetPasswordAgain) { setResetError('The two passwords do not match.'); return; }
    setResetBusy(true);
    setResetError(null);
    try {
      const message = await authService.resetPassword(resetToken!, resetPassword);
      setResetToken(null);
      setResetPassword('');
      setResetPasswordAgain('');
      setAuthMethod('email');
      setEmailMode('signin');
      setPassword('');
      addToast('success', message);
    } catch (err: any) {
      setResetError(err?.message || 'The password could not be changed.');
    } finally {
      setResetBusy(false);
    }
  };

  // Pre-fill remembered email
  useEffect(() => {
    const savedEmail = localStorage.getItem('invty_remembered_email');
    if (savedEmail) {
      setEmail(savedEmail);
    }
  }, []);

  // Establish which way this deployment runs before telling the visitor where
  // their inventory is going to be kept.
  const probe = () => {
    setStatus(null);
    setError(null);
    return authService.getServerStatus().then(setStatus);
  };
  useEffect(() => {
    let cancelled = false;
    authService.getServerStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Countdown timer for OTP resend
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleAuthSuccess = (user: User, msg: string) => {
    if (user.mustChangePassword) {
      // Stay on this page until a new password is set: the server refuses
      // everything else for this account until then.
      setPendingUser(user);
      return;
    }
    if (rememberMe && user.email && !user.email.includes('@invty-auth.local')) {
      localStorage.setItem('invty_remembered_email', user.email);
    }

    setCurrentUser(user);
    if (user.companyName) {
      setCompanyName(user.companyName);
    }
    addToast('success', `${msg} Welcome, ${user.name}!`);
    // Land where the visitor was going (a ?page= link, such as the staff
    // console), not always on the hub. Unknown pages resolve to the hub, and
    // a page the account may not see is refused where it renders.
    onNavigate(new URLSearchParams(window.location.search).get('page') || 'scope-hub');
  };

  // ─────────────────────────────────────────────────────────────
  // 1. Email Sign In & Sign Up Handler
  // ─────────────────────────────────────────────────────────────
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setProviderVerified(false);

    if (emailMode === 'signin') {
      if (!email.trim() || !email.includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      if (!password) {
        setError('Please enter your password.');
        return;
      }
    } else {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!company.trim()) {
        setError('Please enter the name of your company or organisation.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      // Must match the server's rule, or a signup the user was allowed to
      // submit comes back rejected.
      if (!password || password.length < 12) {
        setError('Please choose a password of at least 12 characters. A short phrase you will remember is stronger than a short word.');
        return;
      }
    }

    setLoading(true);
    try {
      if (emailMode === 'signin') {
        const res = await authService.login(email.trim(), password);
        handleAuthSuccess(res.user, 'Signed in successfully.');
      } else {
        const res = await authService.signup({
          name: name.trim(),
          email: email.trim(),
          password,
          companyName: company.trim(),
        });
        if ('verificationRequired' in res) {
          setSignupCodeFor(res.email);
          setSignupCode('');
          setSignupCodeNote(res.message);
        } else {
          handleAuthSuccess(res.user, 'Your workspace is ready.');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(signupCode.trim())) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setLoading(true);
    try {
      const res = await authService.verifySignupCode(signupCodeFor!, signupCode);
      setSignupCodeFor(null);
      handleAuthSuccess(res.user, 'Your email is confirmed and your workspace is ready.');
    } catch (err: any) {
      setError(err.message || 'The code could not be checked.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendSignupCode = async () => {
    setError(null);
    setLoading(true);
    try {
      setSignupCodeNote(await authService.resendSignupCode(signupCodeFor!));
    } catch (err: any) {
      setError(err.message || 'A new code could not be requested.');
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 2. Mobile Phone - Send OTP
  // ─────────────────────────────────────────────────────────────
  const handleSendMobileOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const cleanNum = mobileNumber.replace(/\D/g, '');
    if (cleanNum.length < 8 || cleanNum.length > 15) {
      setError('Please enter a valid mobile number.');
      return;
    }

    const fullPhone = `${countryCode}${cleanNum}`;
    setLoading(true);

    try {
      const res = await authService.sendMobileOtp(fullPhone);
      setMobileStep('otp');
      setOtpCode('');
      setCountdown(30);
      addToast('info', res.message || `Verification code sent to ${fullPhone}`);
    } catch (err: any) {
      setError(err.message || 'Could not send the verification code.');
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // 3. Mobile Phone - Verify OTP
  // ─────────────────────────────────────────────────────────────
  const handleVerifyMobileOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otpCode.trim().length !== 6) {
      setError('Please enter all 6 digits of the code.');
      return;
    }

    const cleanNum = mobileNumber.replace(/\D/g, '');
    const fullPhone = `${countryCode}${cleanNum}`;
    setLoading(true);

    try {
      const res = await authService.verifyMobileOtp({
        phone: fullPhone,
        code: otpCode.trim(),
        name: mobileName.trim() || undefined,
        companyName: mobileCompany.trim() || undefined,
      });
      handleAuthSuccess(res.user, 'Mobile verified successfully.');
    } catch (err: any) {
      setError(err.message || 'That code is wrong or has expired.');
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Browser trial: no account, no password
  // ─────────────────────────────────────────────────────────────
  const handleStartTrial = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = authService.startBrowserTrial({ name: trialName, companyName: trialCompany });
      handleAuthSuccess(res.user, 'Your browser trial is ready.');
    } catch (err: any) {
      setError(err.message || 'The trial could not start.');
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Required password change after sign-in
  // ─────────────────────────────────────────────────────────────
  const handleSetNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 12) {
      setError('Please choose a password of at least 12 characters.');
      return;
    }
    if (newPassword !== newPasswordAgain) {
      setError('The two passwords do not match.');
      return;
    }
    const current = password || oneTimePassword;
    if (!current && !providerVerified) {
      setError('Enter the one-time password you were given.');
      return;
    }
    if (current && newPassword === current) {
      setError('Please choose a password different from the one you were given.');
      return;
    }
    setLoading(true);
    try {
      await authService.changePassword(current, newPassword);
      // This session stays signed in; reload the account so the flag clears.
      const fresh = (await authService.verifySession()) ?? pendingUser!;
      const user = { ...fresh, mustChangePassword: false };
      authService.setSession(user, authService.getToken() ?? '');
      setPendingUser(null);
      setPassword('');
      setOneTimePassword('');
      setNewPassword('');
      setNewPasswordAgain('');
      handleAuthSuccess(user, 'Your new password is set.');
    } catch (err: any) {
      if (providerVerified && !current && err.message === 'Enter your current password.') {
        // The Google or Microsoft sign-in is over 15 minutes old.
        setProviderVerified(false);
        setError('That sign-in has expired for this step. Sign in with Google or Microsoft again, or enter the one-time password.');
        return;
      }
      setError(err.message || 'The password could not be changed.');
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // Sign in with Microsoft (Teams, Outlook, Microsoft 365, personal accounts).
  // Microsoft's library is loaded only when the button is pressed.
  const handleMicrosoftSignIn = async () => {
    if (!microsoftClientId) return;
    setError(null);
    setPassword(''); // nothing typed on the email form is this account's password
    setProviderVerified(true);
    setMicrosoftLoading(true);
    try {
      const { PublicClientApplication, BrowserAuthError } = await import('@azure/msal-browser');
      const tenant = status?.providers?.microsoftTenant || 'common';
      const app = new PublicClientApplication({
        auth: {
          clientId: microsoftClientId,
          authority: `https://login.microsoftonline.com/${encodeURIComponent(tenant)}`,
          redirectUri: `${window.location.origin}${import.meta.env.BASE_URL}auth-redirect.html`,
        },
        cache: { cacheLocation: 'sessionStorage' },
      });
      await app.initialize();
      let idToken = '';
      try {
        const result = await app.loginPopup({ scopes: ['openid', 'profile', 'email'], prompt: 'select_account' });
        idToken = result.idToken;
      } catch (err: any) {
        const code = err instanceof BrowserAuthError ? err.errorCode : String(err?.errorCode || '');
        if (code === 'user_cancelled') throw new Error('Microsoft sign-in was closed before it finished.');
        if (code === 'popup_window_error' || code === 'empty_window_error') {
          throw new Error('Your browser blocked the Microsoft window. Allow pop-ups for this site and try again.');
        }
        throw new Error('Microsoft sign-in did not complete. Try again, or use your email address.');
      }
      const authRes = await authService.microsoftAuth({ idToken, companyName: company.trim() || undefined });
      handleAuthSuccess(authRes.user, `Signed in with Microsoft as ${authRes.user.email}`);
    } catch (err: any) {
      setError(err?.message || 'Could not complete Microsoft sign-in.');
    } finally {
      setMicrosoftLoading(false);
    }
  };

  // 4. REAL Official Google OAuth 2.0 Flow
  // ─────────────────────────────────────────────────────────────
  const handleLaunchRealGoogleAuth = async () => {
    setError(null);
    const clientId = GOOGLE_CLIENT_ID;

    // The button is not rendered without a client ID, so this is a guard only.
    if (!clientId) {
      setError('Google sign-in is not set up on this site. Please use your email address.');
      return;
    }

    setGoogleLoading(true);
    setPassword(''); // nothing typed on the email form is this account's password
    setProviderVerified(true);

    try {
      // Use Google Identity Services OAuth 2.0 Token Client (Official Google SDK)
      if ((window as any).google?.accounts?.oauth2) {
        const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email openid',
          prompt: 'select_account',
          // The popup was closed, blocked, or never opened. Without this the
          // button just spun forever.
          error_callback: (err: { type?: string }) => {
            setGoogleLoading(false);
            setError(
              err?.type === 'popup_closed'
                ? 'Google sign-in was closed before it finished.'
                : err?.type === 'popup_failed_to_open'
                  ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
                  : 'Google sign-in did not complete. Try again, or use your email address.',
            );
          },
          callback: async (tokenResponse: any) => {
            if (tokenResponse.error) {
              setGoogleLoading(false);
              setError(tokenResponse.error_description || tokenResponse.error || 'Google sign-in was cancelled.');
              return;
            }

            try {
              // Real Google profile fetch from Google's official userinfo API
              const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
              });
              const profile = await profileRes.json();

              if (!profile.email) {
                throw new Error('Google did not return an email address for this account.');
              }

              const authRes = await authService.googleAuth({
                accessToken: tokenResponse.access_token,
                email: profile.email,
                name: profile.name || profile.given_name || profile.email.split('@')[0],
                picture: profile.picture,
              });

              handleAuthSuccess(authRes.user, `Signed in with Google as ${profile.email}`);
            } catch (err: any) {
              setError(err?.message || 'Could not complete Google sign-in.');
            } finally {
              setGoogleLoading(false);
            }
          },
        });

        // Request access token with Google's authentic account selection popup
        tokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      }

      // The Google script did not load (offline, or blocked by an ad or privacy blocker).
      throw new Error('Google sign-in could not load. Check your internet connection, allow accounts.google.com in any ad or privacy blocker, then reload the page.');
    } catch (err: any) {
      setError(err.message || 'Failed to initialize Google Sign-In.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] w-full flex items-center justify-center p-4 sm:p-6 bg-[#EDF1F7]">
      <div className="flex flex-col md:flex-row max-w-5xl w-full bg-white rounded-3xl shadow-2xl border border-gray-200/80 overflow-hidden min-h-[670px]">
        
        {/* ── What this is ───────────────────────────────────────────
            Drawn here rather than loaded from someone else's image host, and
            shown on a phone too: it used to be hidden below 768px, which left
            a mobile visitor facing a sign-in form with no word about what
            they were signing in to. */}
        <div className="w-full md:w-1/2 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}invty-logo.png`}
              alt=""
              className="w-10 h-10 object-contain drop-shadow-md brightness-110"
            />
            <div className="flex flex-col">
              <span className="font-brand font-bold text-white tracking-wider text-base">IINVTY</span>
              <span className="text-[11px] text-slate-300 font-medium">Carbon accounting</span>
            </div>
          </div>

          <div className="text-white">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug">
              Work out your company&apos;s carbon footprint, and show how you got there.
            </h1>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-200 hidden sm:block">
              {[
                'Enter your fuel, electricity and purchases — the tool does the arithmetic.',
                'Every figure names the published factor that produced it.',
                'Download a report built to the GHG Protocol and BRSR Core.',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <ShieldCheck size={16} className="text-blue-300 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* ── Right Side Form ───────────────────────────────────────── */}
        <div className="w-full md:w-1/2 flex flex-col justify-center p-6 sm:p-10">
          <div className="w-full max-w-sm mx-auto flex flex-col items-center">
            
            {pendingUser && (
              <form onSubmit={handleSetNewPassword} className="w-full space-y-3.5">
                <h2 className="text-xl sm:text-2xl text-gray-900 font-bold tracking-tight text-center">Set a new password</h2>
                <p className="text-xs sm:text-sm text-gray-500 text-center">
                  {needsOneTime
                    ? 'This account still has the one-time password it was given. Enter it, then choose your own.'
                    : providerVerified && !password
                      ? 'Your Google or Microsoft account has confirmed it is you. Choose your own password to replace the one-time password.'
                      : 'The password you signed in with was given to you once. Choose your own before you continue.'}
                </p>
            {error && (
              <div role="alert" className="w-full mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5 text-xs text-red-700 font-medium">
                <AlertCircle size={15} className="flex-shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}
                {needsOneTime && (
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <KeyRound size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="One-time password"
                    aria-label="One-time password"
                    value={oneTimePassword}
                    onChange={(e) => setOneTimePassword(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                  />
                </div>
                )}
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <KeyRound size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="New password (at least 12 characters)"
                    aria-label="New password (at least 12 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                  />
                </div>
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <KeyRound size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder="New password again"
                    aria-label="New password again"
                    value={newPasswordAgain}
                    onChange={(e) => setNewPasswordAgain(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className={cn(
                    'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.99] mt-2',
                    loading && 'opacity-70 cursor-not-allowed'
                  )}
                >
                  {loading ? (<><Loader2 size={16} className="animate-spin" /><span>Saving…</span></>) : 'Save and continue'}
                </button>
              </form>
            )}

            {!pendingUser && mode === 'checking' && (
              <div className="w-full flex flex-col items-center gap-3 py-10 text-sm text-gray-500" role="status">
                <Loader2 size={20} className="animate-spin text-blue-600" />
                <span>Checking the sign-in service…</span>
              </div>
            )}

            {!pendingUser && mode === 'unavailable' && (
              <div className="w-full text-center py-6" role="alert">
                <AlertCircle size={28} className="mx-auto text-amber-500" />
                <h2 className="text-xl font-bold text-gray-900 mt-3">The sign-in service is not answering</h2>
                <p className="text-sm text-gray-600 mt-2 leading-relaxed">
                  You are not signed in, and nothing has been saved. The server may be waking up; this can take up to a minute.
                </p>
                <button
                  type="button"
                  onClick={() => { probe(); }}
                  className="mt-5 inline-flex items-center gap-2 h-11 px-6 rounded-full text-white bg-blue-600 hover:bg-blue-700 font-semibold text-sm"
                >
                  <RefreshCw size={15} /> Try again
                </button>
              </div>
            )}

            {!pendingUser && mode === 'trial' && (
              <form onSubmit={handleStartTrial} className="w-full space-y-3.5">
                <h2 className="text-xl sm:text-2xl text-gray-900 font-bold tracking-tight text-center">Try in this browser</h2>
                <p className="text-xs sm:text-sm text-gray-500 text-center">No account and no password. Your name and organisation appear on your report.</p>
            {error && (
              <div role="alert" className="w-full mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5 text-xs text-red-700 font-medium">
                <AlertCircle size={15} className="flex-shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <UserIcon size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder="Your full name"
                    aria-label="Your full name"
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                  />
                </div>
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <Building2 size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="text"
                    autoComplete="organization"
                    placeholder="Company or organisation"
                    aria-label="Company or organisation"
                    value={trialCompany}
                    onChange={(e) => setTrialCompany(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className={cn(
                    'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.99] mt-2',
                    loading && 'opacity-70 cursor-not-allowed'
                  )}
                >
                  {loading ? (<><Loader2 size={16} className="animate-spin" /><span>Starting…</span></>) : 'Start the trial'}
                </button>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900 leading-relaxed">
                  <strong>Stored in this browser only.</strong>{' '}
                  This is not an account. Nothing is sent to a server, nobody else can see it, and clearing this
                  browser&apos;s site data deletes it. Export your report and a backup before you finish.
                </div>
              </form>
            )}

            {!pendingUser && mode === 'server' && (<>
            {/* Sign in or create an account: two equal choices. "Register"
                used to be a 12px link under the form. */}
            <div className="grid grid-cols-2 gap-1 w-full bg-slate-100 p-1 rounded-xl border border-slate-200">
              {([['signin', 'Sign in'], ['signup', 'Create account']] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => { setEmailMode(mode); setAuthMethod('email'); setError(null); setSignupCodeFor(null); }}
                  className={cn(
                    'py-2 rounded-lg text-sm font-semibold transition-all',
                    emailMode === mode && authMethod === 'email'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-gray-500 hover:text-gray-800'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <h2 className="text-xl sm:text-2xl text-gray-900 font-bold tracking-tight text-center mt-5">
              {authMethod === 'mobile'
                ? 'Sign in with your mobile'
                : emailMode === 'signin' ? 'Sign in to your account' : 'Create your account'}
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-1 text-center">
              {authMethod === 'mobile'
                ? 'We will give you a 6-digit code to confirm the number.'
                : emailMode === 'signin'
                  ? 'Use the email address and password you registered with.'
                  : 'It takes a minute. You can start entering data straight away.'}
            </p>

            {/* ── Auth Method Tabs: only when the server has an SMS service ── */}
            {mobileOffered && (
            <div className="grid grid-cols-2 gap-1 w-full bg-slate-100 p-1 rounded-full mt-5 border border-slate-200">
              <button
                type="button"
                onClick={() => { setAuthMethod('email'); setError(null); }}
                className={cn(
                  'flex items-center justify-center gap-2 py-2 rounded-full text-xs font-semibold transition-all',
                  authMethod === 'email'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-gray-500 hover:text-gray-800'
                )}
              >
                <Mail size={14} />
                <span>Email</span>
              </button>

              <button
                type="button"
                onClick={() => { setAuthMethod('mobile'); setError(null); }}
                className={cn(
                  'flex items-center justify-center gap-2 py-2 rounded-full text-xs font-semibold transition-all',
                  authMethod === 'mobile'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-gray-500 hover:text-gray-800'
                )}
              >
                <Smartphone size={14} />
                <span>Mobile number</span>
              </button>
            </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="w-full mt-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2.5 text-xs text-red-700 font-medium">
                <AlertCircle size={15} className="flex-shrink-0 text-red-500" />
                <span>{error}</span>
              </div>
            )}

            {/* ── Sign-up: confirm the code emailed to the address ── */}
            {authMethod === 'email' && signupCodeFor && (
              <form onSubmit={handleSignupCode} className="w-full mt-5 space-y-3.5">
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800">
                  {signupCodeNote || `We sent a 6-digit code to ${signupCodeFor}.`}
                  {' '}Check your spam folder if it has not arrived within a minute.
                </div>
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <Mail size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6-digit code"
                    aria-label="6-digit code from the email"
                    value={signupCode}
                    onChange={(e) => setSignupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-sm tracking-[0.3em] w-full"
                    required
                    disabled={loading}
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className={cn(
                    'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20',
                    loading && 'opacity-70 cursor-not-allowed'
                  )}
                >
                  {loading ? <><Loader2 size={16} className="animate-spin" /><span>Checking…</span></> : 'Confirm and create account'}
                </button>
                <div className="flex items-center justify-between text-xs">
                  <button type="button" onClick={handleResendSignupCode} disabled={loading} className="text-blue-600 hover:underline font-medium">
                    Send a new code
                  </button>
                  <button type="button" onClick={() => { setSignupCodeFor(null); setError(null); }} disabled={loading} className="text-gray-500 hover:underline">
                    Change details
                  </button>
                </div>
              </form>
            )}

            {/* ── METHOD 1: EMAIL & PASSWORD ──────────────────────── */}
            {authMethod === 'email' && !signupCodeFor && (
              <form onSubmit={handleEmailSubmit} className="w-full mt-5 space-y-3.5">
                {/* Signup Extra Fields */}
                {emailMode === 'signup' && (
                  <>
                    <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                      <UserIcon size={15} className="text-gray-400 flex-shrink-0" />
                      <input
                        type="text"
                        placeholder="Your full name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                        required
                        disabled={loading}
                      />
                    </div>

                    <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                      <Building2 size={15} className="text-gray-400 flex-shrink-0" />
                      <input
                        type="text"
                        placeholder="Company or organisation"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                        required
                        disabled={loading}
                      />
                    </div>
                  </>
                )}

                {/* Email input */}
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <Mail size={15} className="text-gray-400 flex-shrink-0" />
                  <input
                    type="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                    autoComplete="email"
                  />
                </div>

                {/* Password input */}
                <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full px-4 gap-2.5">
                  <span className="text-gray-400 text-sm font-mono flex-shrink-0">🔒</span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={emailMode === 'signin' ? 'Password' : 'Create a password (at least 12 characters)'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full"
                    required
                    disabled={loading}
                    autoComplete={emailMode === 'signin' ? 'current-password' : 'new-password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    className="p-1 text-gray-400 hover:text-gray-600 focus:outline-none"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {/* Remember Me & Forgot Password */}
                {emailMode === 'signin' && (
                  <div className="flex items-center justify-between text-xs text-gray-500 pt-0.5">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={openForgot}
                      className="text-blue-600 hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={loading}
                  className={cn(
                    'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.99] mt-2',
                    loading && 'opacity-70 cursor-not-allowed'
                  )}
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>{emailMode === 'signin' ? 'Signing in…' : 'Creating your account…'}</span>
                    </>
                  ) : emailMode === 'signin' ? (
                    'Sign in'
                  ) : (
                    'Create account'
                  )}
                </button>

              </form>
            )}

            {/* ── METHOD 2: MOBILE OTP ───────────────────────────── */}
            {authMethod === 'mobile' && mobileOffered && (
              <div className="w-full mt-5">
                {mobileStep === 'phone' ? (
                  <form onSubmit={handleSendMobileOtp} className="space-y-3.5">
                    <p className="text-xs text-gray-500">
                      Enter your mobile number with its country code.
                    </p>

                    <div className="flex items-center w-full border border-gray-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all h-11 rounded-full overflow-hidden px-3 gap-2">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="bg-transparent text-xs font-semibold text-gray-700 outline-none pr-1 border-r border-gray-200"
                        disabled={loading}
                      >
                        <option value="+91">🇮🇳 +91</option>
                        <option value="+1">🇺🇸 +1</option>
                        <option value="+44">🇬🇧 +44</option>
                        <option value="+971">🇦🇪 +971</option>
                        <option value="+65">🇸🇬 +65</option>
                        <option value="+49">🇩🇪 +49</option>
                      </select>

                      <input
                        type="tel"
                        placeholder="98765 43210"
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        className="bg-transparent text-gray-800 placeholder-gray-400 outline-none text-xs sm:text-sm w-full font-mono"
                        required
                        autoFocus
                        disabled={loading}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className={cn(
                        'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.99]',
                        loading && 'opacity-70 cursor-not-allowed'
                      )}
                    >
                      {loading ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Sending the code…</span>
                        </>
                      ) : (
                        <>
                          <span>Send me a code</span>
                          <ArrowRight size={15} />
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyMobileOtp} className="space-y-3.5">
                    <div className="flex items-center justify-between text-xs text-gray-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <span>Code sent to <strong>{countryCode} {mobileNumber}</strong></span>
                      <button
                        type="button"
                        onClick={() => setMobileStep('phone')}
                        className="text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                      >
                        <Edit2 size={12} />
                        <span>Edit</span>
                      </button>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-gray-700 block mb-1">
                        Enter the 6-digit code
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="• • • • • •"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        className="w-full h-12 text-center font-mono text-lg tracking-[0.5em] border border-gray-300 rounded-2xl outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all font-bold"
                        autoFocus
                        required
                        disabled={loading}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>Didn't receive the code?</span>
                      {countdown > 0 ? (
                        <span className="font-mono text-gray-400">Resend in {countdown}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendMobileOtp()}
                          className="text-blue-600 hover:underline font-semibold flex items-center gap-1"
                        >
                          <RefreshCw size={12} />
                          <span>Send it again</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading || otpCode.length !== 6}
                      className={cn(
                        'w-full h-11 rounded-full text-white bg-blue-600 hover:bg-blue-700 transition-all font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.99]',
                        (loading || otpCode.length !== 6) && 'opacity-70 cursor-not-allowed'
                      )}
                    >
                      {loading ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Checking the code…</span>
                        </>
                      ) : (
                        'Confirm and sign in'
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* ── GOOGLE SIGN-IN ─────────────────────────────────────
                One button, and only where the operator has configured a client
                ID. Google's own SDK can render a second button of its own, so
                this page never asks it to. */}
            {(googleOffered || microsoftClientId) && (
            <div className="w-full my-4 space-y-2.5">
              <div className="flex items-center gap-3 w-full my-3">
                <div className="w-full h-px bg-gray-200"></div>
                <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold whitespace-nowrap">
                  or continue with
                </span>
                <div className="w-full h-px bg-gray-200"></div>
              </div>

              {googleOffered && (
              <button
                type="button"
                onClick={() => handleLaunchRealGoogleAuth()}
                disabled={loading || googleLoading}
                className="w-full h-11 rounded-full border border-gray-300 hover:bg-slate-50 transition-all flex items-center justify-center gap-3 text-xs sm:text-sm font-semibold text-gray-700 shadow-sm group"
              >
                {googleLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-blue-600" />
                    <span>Connecting to Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Sign in with Google</span>
                  </>
                )}
              </button>
              )}

              {microsoftClientId && (
              <button
                type="button"
                onClick={handleMicrosoftSignIn}
                disabled={loading || microsoftLoading}
                className="w-full h-11 rounded-full border border-gray-300 hover:bg-slate-50 transition-all flex items-center justify-center gap-3 text-xs sm:text-sm font-semibold text-gray-700 shadow-sm"
              >
                {microsoftLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-blue-600" />
                    <span>Connecting to Microsoft...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 23 23" aria-hidden="true">
                      <path fill="#f25022" d="M1 1h10v10H1z" />
                      <path fill="#7fba00" d="M12 1h10v10H12z" />
                      <path fill="#00a4ef" d="M1 12h10v10H1z" />
                      <path fill="#ffb900" d="M12 12h10v10H12z" />
                    </svg>
                    <span>Sign in with Microsoft (Teams / Outlook)</span>
                  </>
                )}
              </button>
              )}
            </div>
            )}

            </>)}

          </div>
        </div>
      </div>

      {/* ── FORGOT PASSWORD ────────────────────────────────────────
          Where the server can send email, a single-use link is emailed.
          Where it cannot, this says so and offers the one route that works,
          rather than claiming a message is on its way. */}
      {forgotOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6 max-w-sm w-full" role="dialog" aria-modal="true" aria-labelledby="forgot-title">
            <h3 id="forgot-title" className="text-base font-bold text-gray-900 mb-1">Reset your password</h3>
            {resetByEmail ? (
              forgotSent ? (
                <p className="text-xs text-gray-600 leading-relaxed mb-4">{forgotSent}</p>
              ) : (
                <form onSubmit={submitForgot} className="space-y-3 mb-1">
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Enter the email address you sign in with. We&apos;ll send a link to choose a new password.
                  </p>
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {forgotError && <p className="text-xs text-red-600">{forgotError}</p>}
                  <button
                    type="submit"
                    disabled={forgotBusy}
                    className="w-full h-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {forgotBusy ? <Loader2 size={16} className="animate-spin" /> : null}
                    Send reset link
                  </button>
                </form>
              )
            ) : (
              <>
                <p className="text-xs text-gray-600 leading-relaxed mb-3">
                  Password reset by email is not set up on this site yet, so no reset link can reach you.
                </p>
                <p className="text-xs text-gray-600 leading-relaxed mb-4">
                  Ask your administrator to reset it. They can set a one-time password
                  that you change the first time you sign in.
                </p>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="px-4 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-full"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CHOOSE A NEW PASSWORD (from a reset email) ─────────── */}
      {resetToken && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={submitReset} className="bg-white rounded-2xl shadow-xl border border-gray-200 p-6 max-w-sm w-full space-y-3" role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <h3 id="reset-title" className="text-base font-bold text-gray-900">Choose a new password</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              At least 12 characters. Every device signed in to your account will be signed out.
            </p>
            <input
              type="password"
              required
              autoFocus
              autoComplete="new-password"
              minLength={12}
              maxLength={200}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="New password"
              className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              maxLength={200}
              value={resetPasswordAgain}
              onChange={(e) => setResetPasswordAgain(e.target.value)}
              placeholder="New password again"
              className="w-full h-10 px-3 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {resetError && <p className="text-xs text-red-600">{resetError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetToken(null)}
                className="px-4 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-full"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-full flex items-center gap-2 disabled:opacity-60"
              >
                {resetBusy ? <Loader2 size={14} className="animate-spin" /> : null}
                Save new password
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}

export { LoginPage };
