# Security and load test — 16 December 2026

These tests ran against the server built from this branch, in **production mode**
(`NODE_ENV=production`) on a test machine with a throwaway SQLite database.
They did **not** run against the live Render service: that address cannot be
reached from the test environment, and load-testing a free instance would only
measure its free CPU allowance. Treat the speed figures as the code's ceiling,
not what Render's free plan delivers.

## 1. Automated test suites

| Suite | Result |
|---|---|
| Backend (`npm test`), including 7 new tests for Microsoft sign-in and password reset | 45 / 45 pass |
| Frontend unit tests (`vitest`) | 140 / 140 pass |
| Frontend production build | passes |
| Browser check (Playwright, production build): Google and Microsoft buttons shown; forgot password → email link → new password → old password refused, new one works; Microsoft button opens login.microsoftonline.com; no horizontal scroll at 390 px; no page errors | passes |

## 2. Load test (autocannon, 50 connections, 15 s each)

| Scenario | Requests/s | Median ms | 99th pct ms | Errors |
|---|---|---|---|---|
| Health check | 5,662 | 7 | 19 | 0 |
| Sign-in options | 6,835 | 6 | 15 | 0 |
| Session check (signed in) | 3,536 | 13 | 23 | 0 |
| Company workspace (signed in) | 2,198 | 20 | 33 | 0 |
| Saved inventory (signed in) | 3,367 | 14 | 34 | 0 |
| 30 companies signed in at once | 2,793 | 15 | 39 | 0 |
| Spike: 200 connections, 10 s | 6,093 | 29 | 83 | 0 |

No request failed or timed out.

**Password guessing against one account** (20 connections, 10 s, about 53,000
attempts): 5 wrong passwords were checked, then every request was refused with
`429 Too many attempts`. The account also locks for 15 minutes after 5 wrong
passwords. Side effect: someone who knows an address can lock that account for
15 minutes. Most sign-in systems accept this trade-off.

## 3. Attack probes (43 checks, all pass)

| Area | What was tried | Result |
|---|---|---|
| Headers | HSTS, CSP, nosniff, clickjacking, hidden framework name | Pass |
| CORS | Another website calling the API | Refused; only the portal is allowed |
| Access control | 8 private routes without a token; a made-up token; an unsigned "admin" token | All refused (401) |
| Privilege | Sign-up with `role: ADMIN`; a normal user opening the admin console API; prototype pollution (`__proto__`) | Role stays analyst; console 403/404 |
| Company isolation | Company B reading or overwriting company A's saved inventory, including `orgId` in the URL, body and headers | B never sees A's data; A's data unchanged |
| Injection | SQL in sign-in and profile fields; script in a name; `javascript:` avatar | Stored as plain text or refused; tables intact |
| Robustness | Broken JSON; a 3 MB request; a 5,000-character password; `../../etc/passwd`; unknown routes | 400/413/404, no internals leaked |
| Sessions | Token after sign-out; delete account with the wrong email; change password without the current one | All refused |
| Reset / Microsoft | A guessed reset token; Microsoft sign-in while not configured | Refused |

The new tests also cover:
- a Microsoft token for another app, signed with the wrong key, expired, unsigned, or naming the wrong issuer;
- a work tenant claiming someone else's email address;
- a reset link used twice;
- old sessions surviving a reset;
- the reset email being used to flood an inbox.

## 4. Dependency audit (`npm audit`)

| Package | Before | After |
|---|---|---|
| Backend | 1 moderate (`semver`) | **0** |
| Frontend, all packages | 1 moderate, 2 high (`semver`, `ws`, `zod`) | 1 high (`zod` 3) |

The remaining `zod` 3 issue: validating a huge crafted input can exhaust memory.
In this app zod runs **only in the visitor's own browser**, so the worst case is
that one person's tab freezes on a malicious file they load themselves. The fix
is zod 4, which changes types in `frontend/src/types/inventory.ts` and
`methods.ts`, the saved-data and engine formats. That change needs the owner's
approval, so it was not made here.

## 5. Secret scan (gitleaks 8.24.2, full git history + current files)

- No real credential matched: no Google, Anthropic, AWS, Stripe or private keys,
  no database password, in the current files or the built website.
- The scanner's 1,400+ "generic key" hits are emission-factor catalogue IDs
  and code constants such as `activity_key="…"`.
- `docker-compose.yml` has a fallback local Postgres password for running on
  your own computer only; Render does not use it.
- Keys reported as exposed earlier (Gemini, Mistral, Anthropic, Neon) must
  still be **rotated**. A scan cannot tell whether a copy was taken before
  they were removed.

## 6. Not covered here

- Load against Postgres/Neon. The live server will use Neon once `DATABASE_URL` is set.
- A penetration test by an independent firm. Recommended before large customers.
