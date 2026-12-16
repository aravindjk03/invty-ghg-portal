import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { authRateLimiter, resetRequestLimiter } from '../middleware/rateLimiter';
import { requireAuth } from '../middleware/requireAuth';
import { env, isEmailVerificationEnabled, isMicrosoftSignInEnabled, isPasswordResetEnabled } from '../config/env';

const router = Router();

// POST /api/v1/auth/signup - Register new account in SQLite database
router.post('/signup', authRateLimiter, authController.signup);
// The code emailed at sign-up: confirm it, or ask for another.
router.post('/signup/verify', authRateLimiter, authController.signupVerify);
router.post('/signup/resend', resetRequestLimiter, authController.signupResend);

// POST /api/v1/auth/login - Authenticate with email & password against SQLite database
router.post('/login', authRateLimiter, authController.login);

// POST /api/v1/auth/google - Official Google Sign-In & Verification
router.post('/google', authRateLimiter, authController.googleAuth);

// POST /api/v1/auth/microsoft - Microsoft (Teams / Microsoft 365 / personal) sign-in
router.post('/microsoft', authRateLimiter, authController.microsoftAuth);

// Password reset by email
router.post('/forgot-password', resetRequestLimiter, authController.forgotPassword);
router.post('/reset-password', authRateLimiter, authController.resetPassword);

// POST /api/v1/auth/mobile/send-otp - Dispatch 6-digit numeric OTP
router.post('/mobile/send-otp', authRateLimiter, authController.sendMobileOtp);

// POST /api/v1/auth/mobile/verify-otp - Verify 6-digit OTP & sign in
router.post('/mobile/verify-otp', authRateLimiter, authController.verifyMobileOtp);

// GET /api/v1/auth/me - Validate current session token
// GET /api/v1/auth/status - which sign-in methods this server really offers.
// The website shows only these. Phone sign-in is off until an SMS provider is
// connected: without one a code cannot be delivered, so it would verify nothing.
router.get('/status', (_req, res) => {
  res.json({
    success: true,
    methods: {
      email: true,
      google: Boolean(env.GOOGLE_CLIENT_ID),
      microsoft: isMicrosoftSignInEnabled,
      passwordReset: isPasswordResetEnabled,
      emailVerification: isEmailVerificationEnabled,
      mobile: false,
    },
    // Client ids are public by design (they appear in every sign-in page);
    // sending them here means the website needs no rebuild to show the buttons.
    providers: {
      googleClientId: env.GOOGLE_CLIENT_ID || null,
      microsoftClientId: env.MICROSOFT_CLIENT_ID || null,
      microsoftTenant: (env.MICROSOFT_TENANT_ID || 'common').trim(),
    },
  });
});

router.get('/me', authController.me);

// POST /api/v1/auth/logout - Invalidate session
router.post('/logout', authController.logout);

// Account self-service. Each one acts only on the signed-in account.
router.patch('/me', requireAuth, authController.updateProfile);
router.post('/change-password', requireAuth, authRateLimiter, authController.changePassword);
router.post('/logout-everywhere', requireAuth, authController.logoutEverywhere);
router.delete('/me', requireAuth, authRateLimiter, authController.deleteAccount);


export default router;
