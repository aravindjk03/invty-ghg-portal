import { env, mailProvider } from '../config/env';

/**
 * Outgoing email: password-reset links and sign-up verification codes.
 *
 * Brevo or Resend is reached over HTTPS rather than SMTP because Render's
 * free plan (and many other hosts) block outgoing mail ports. 'console' prints the
 * message to the log for local development and tests; production refuses to
 * start with it (config/env.ts).
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendMail(message: MailMessage): Promise<boolean> {
  const provider = mailProvider();
  if (provider === 'console') {
    console.log(`[MAIL] to=${message.to} subject=${JSON.stringify(message.subject)}\n${message.text}`);
    return true;
  }
  if (provider === 'brevo') return sendWithBrevo(message);
  if (provider !== 'resend' || !env.RESEND_API_KEY || !env.MAIL_FROM) return false;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // The provider's reply can echo the address; log only the status.
    console.error(`[MAIL] The mail service refused the message (HTTP ${res.status}).`);
    return false;
  }
  return true;
}

/** "IINVTY <no-reply@iinvty.com>" → { name: 'IINVTY', email: 'no-reply@iinvty.com' }. */
function parseSender(from: string): { name?: string; email: string } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return m[1] ? { name: m[1], email: m[2].trim() } : { email: m[2].trim() };
  return { email: from.trim() };
}

async function sendWithBrevo(message: MailMessage): Promise<boolean> {
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  const url = env.NODE_ENV !== 'production' && env.BREVO_API_URL
    ? env.BREVO_API_URL
    : 'https://api.brevo.com/v3/smtp/email';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: parseSender(env.MAIL_FROM),
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // The provider's reply can echo the address; log only the status.
    console.error(`[MAIL] The mail service refused the message (HTTP ${res.status}).`);
    return false;
  }
  return true;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!
));

export function passwordResetMessage(to: string, name: string, link: string, minutes: number): MailMessage {
  const greeting = name ? `Hello ${name},` : 'Hello,';
  const text = `${greeting}\n\n`
    + 'Someone asked to reset the password for your IINVTY GHG Portal account.\n'
    + `Open this link to choose a new password. It works once and expires in ${minutes} minutes:\n\n`
    + `${link}\n\n`
    + 'If you did not ask for this, ignore this email: your password stays the same.\n';
  const html = `<p>${escapeHtml(greeting)}</p>`
    + '<p>Someone asked to reset the password for your IINVTY GHG Portal account.</p>'
    + `<p><a href="${escapeHtml(link)}">Choose a new password</a></p>`
    + `<p>This link works once and expires in ${minutes} minutes.</p>`
    + '<p>If you did not ask for this, ignore this email: your password stays the same.</p>';
  return { to, subject: 'Reset your IINVTY GHG Portal password', text, html };
}

export function signupCodeMessage(to: string, name: string, code: string, minutes: number): MailMessage {
  const greeting = name ? `Hello ${name},` : 'Hello,';
  const text = `${greeting}\n\n`
    + 'Your code to finish creating your IINVTY GHG Portal account is:\n\n'
    + `    ${code}\n\n`
    + `Enter it on the sign-up page. It expires in ${minutes} minutes.\n\n`
    + 'If you did not try to create an account, ignore this email: no account is made without the code.\n';
  const html = `<p>${escapeHtml(greeting)}</p>`
    + '<p>Your code to finish creating your IINVTY GHG Portal account is:</p>'
    + `<p style="font-size:28px;font-weight:700;letter-spacing:6px;font-family:monospace">${escapeHtml(code)}</p>`
    + `<p>Enter it on the sign-up page. It expires in ${minutes} minutes.</p>`
    + '<p>If you did not try to create an account, ignore this email: no account is made without the code.</p>';
  return { to, subject: `${code} is your IINVTY GHG Portal code`, text, html };
}
