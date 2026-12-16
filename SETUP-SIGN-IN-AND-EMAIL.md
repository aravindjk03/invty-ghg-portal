# Sign-in with Google and Microsoft, and password-reset email

The portal shows each sign-in button only when the server has the matching
setting. The website reads the settings from the server
(`GET /api/v1/auth/status`), so adding one never needs a website rebuild:
change the server's environment and redeploy it.

| Feature | Server setting(s) on `iinvty-backend` | Where you get it |
|---|---|---|
| Sign in with Google | `GOOGLE_CLIENT_ID` | Google Cloud Console (see SETUP-GOOGLE.md) |
| Sign in with Microsoft (Teams, Outlook, Microsoft 365, personal) | `MICROSOFT_CLIENT_ID`, optional `MICROSOFT_TENANT_ID` | Microsoft Entra admin center |
| "Forgot password?" emails | `RESEND_API_KEY`, `MAIL_FROM`, `APP_PUBLIC_URL` | resend.com |

Your portal's address below is `https://iinvty-ghg-portal.onrender.com`.
If you move it (for example to `https://app.iinvty.com`), update every
address in this file at the provider too.

## Google

The server already checks that each Google token was issued to your client ID.
Google also only lets the sign-in window open from addresses you list:

1. Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Web client.
2. **Authorized JavaScript origins** → add `https://iinvty-ghg-portal.onrender.com`.
3. Save. It can take a few minutes to apply.

## Microsoft (Teams / Outlook / Microsoft 365)

1. https://entra.microsoft.com → Applications → App registrations → **New registration**.
   - Name: `IINVTY GHG Portal`.
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
     (or "this organizational directory only" to allow just your company).
   - Redirect URI: platform **Single-page application (SPA)**, address
     `https://iinvty-ghg-portal.onrender.com/auth-redirect.html`.
2. Copy the **Application (client) ID**. It is public, not a secret.
3. Recommended: Token configuration → Add optional claim → ID → `xms_edov`.
   Microsoft then marks addresses whose domain the user's organisation has
   proven it owns, and more work accounts can sign in.
4. Render → `iinvty-backend` → Environment → `MICROSOFT_CLIENT_ID` = that ID.
   Optional `MICROSOFT_TENANT_ID`: `common` (default), `organizations` (work and
   school only), `consumers` (personal only) or your tenant's ID (your company only).
5. Save and deploy.

**Why some work accounts are refused.** In a work tenant, the `email` field is
whatever that tenant's admin typed, so anyone could create a tenant claiming
your address. The server trusts a work account's email only when Microsoft
marks its domain as verified (`xms_edov`), or else uses the sign-in name, whose
domain the tenant must own. Guest accounts (`#EXT#`) are refused. Personal
Microsoft accounts' addresses are verified by Microsoft.

## Email: sign-up codes and password reset

Render's free plan blocks the usual mail ports, so email goes through an
HTTPS email service. Use **Brevo** (option A) or **Resend** (option B); set
only one key. If both are set, Brevo is used (or set `MAIL_PROVIDER`).

### Option A: Brevo (free, 300 emails a day, no DNS needed to start)

1. Create an account at https://www.brevo.com (free plan).
2. Senders, Domains & Dedicated IPs → Senders → Add a sender. Use an address
   you can open (for example info@iinvty.com or your Gmail) and click the link
   Brevo emails you.
3. SMTP & API → API Keys → Generate a new API key.
4. Render → `iinvty-backend` → Environment:
   - `BREVO_API_KEY` = the key (paste it only here, never in chat or Git).
   - `MAIL_FROM` = `IINVTY <the address you confirmed in step 2>`.
   - `APP_PUBLIC_URL` must be the portal's address (already set).
5. Optional, fewer emails in spam: Senders, Domains → Domains → add
   `iinvty.com`, add its DNS records in Cloudflare (DNS only), then use
   `IINVTY <no-reply@iinvty.com>` as `MAIL_FROM`. A Gmail sender works but is
   more likely to land in spam.

### Option B: Resend (free, 100 emails a day, needs your domain)

1. Create an account at https://resend.com.
2. Domains → Add `iinvty.com` and add the DNS records it shows in Cloudflare.
   Wait until it says Verified. Until then Resend only delivers to your own address.
3. API Keys → create a key with **Sending access** only.
4. Render → `iinvty-backend` → Environment:
   - `RESEND_API_KEY` = the key (paste it only here, never in chat or Git).
   - `MAIL_FROM` = `IINVTY <no-reply@iinvty.com>`.
   - `APP_PUBLIC_URL` must be the portal's address (already set).

### What switches on

Save and deploy. Two things switch on by themselves:
- **Create account** emails a 6-digit code to the address typed in. The
  account is created only when that code is entered, so nobody can register
  with an address they do not own.
- **Forgot password?** asks for an email address and sends a reset link.

Sign-up codes:
- expire in 15 minutes and work once; only a hash is stored;
- five wrong tries cancel the code (start again or "Send a new code");
- one new code per address per minute; "Send a new code" gives the same reply
  whether or not a sign-up is waiting;
- Google and Microsoft accounts need no code: those providers already confirm
  the address.
- To turn codes off while keeping reset emails, set `EMAIL_VERIFICATION=off`.

Password reset:
- the reply is the same whether or not the address has an account;
- the link works once and expires in 30 minutes;
- only a hash of the token is stored;
- the token travels after `#`, so it never reaches server logs;
- one email per address every two minutes, five requests per hour per connection;
- using the link signs the account out on every device.

Without a mail service the dialog tells people to ask their administrator,
who can set a one-time password in the admin console.
