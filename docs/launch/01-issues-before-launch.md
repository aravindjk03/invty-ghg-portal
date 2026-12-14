# Issues to fix before launch

Ordered by what would hurt most on launch day. "Effort" is my estimate of focused
working time, not calendar time.

## P0 — do not launch without these

### 1. Seeded accounts with published passwords — DONE (Phase 1, 2026-12)
Earlier versions seeded an administrator and a demo account with fixed
passwords written in this repository. Those passwords remain in Git history and
must be treated as known.

**Done:** no fixed password anywhere in the code or documents; the demo-accounts
endpoint is removed; sample accounts exist only outside production and only
with a password the operator supplies (`IINVTY_SEED_DEMO_PASSWORD`); a
production start suspends the old seeded accounts, replaces their passwords and
ends their sessions (`account.seed_retired` in the security log); the first
administrator's one-time password must be replaced at first sign-in.
`backend/test/security.test.mjs` checks each of these.

### 2. Known-vulnerable packages — MOSTLY DONE (Phase 1, 2026-12)
**Done:**
- Backend: `npm audit` reports **0 vulnerabilities**. Express, body-parser, qs,
  proxy-addr and morgan were updated. zod went to 4.6.7, and the validation code
  now reads `error.issues`.
- Website: `xlsx` now comes from SheetJS's official build (0.20.3, from
  cdn.sheetjs.com, pinned by integrity hash in the lockfile).
- Website: `jspdf` is 2.5.2 → 4.2.1, `vite` 6.4.3 → 6.4.6, and `vitest`
  2.1.9 → 4.1.12 (build and test tools only, never shipped to visitors).

**Remaining, needs your decision:** the website's `zod` is still 3.25.76. The
advisory is high: memory exhaustion when validating a very large collection. In
the website, zod validates saved inventories and server replies, so the effect
is one visitor's own tab. Moving to zod 4 changes how defaults and transforms
parse saved data, and saved data formats are on the protected list, so it was
not changed without approval. **Effort: half a day with saved-data round-trip
tests.**

### 3. No backups
The user database is a SQLite file on the server's disk. On Render's free tier
that disk is wiped on every deploy. There is no backup and no restore procedure.

**Fix:** move to managed Postgres with automatic backups, or keep SQLite on a
persistent disk with a nightly encrypted copy to object storage. Then actually
restore one, before launch. **Effort: half a day, including the restore test.**

### 4. No privacy notice or terms
The app collects work e-mail, company name and sector (the lead-capture modal
writes `INVTY_LEAD_PROFILE`), and sends product descriptions to an AI provider
outside India. Under India's DPDP Act 2023 you need a clear notice of what you
collect, why, and how someone withdraws consent. You also need to disclose that
text typed into Product Carbon is sent to a third-party AI provider.

Company setup now also collects sector, country and state, and optionally
employee band, CIN, listing status, number of sites and base year; server
accounts store the company inventory on the server. The notice must cover these.
Company setup asks people to agree to the terms and notice as soon as
`VITE_TERMS_URL` and `VITE_PRIVACY_URL` are set.

**Fix:** a privacy notice, terms of use, a cookie/storage note, and one line on
the Product Carbon page. Have a lawyer read them. **Effort: 2 hours of drafting,
plus review time.**

### 5. Secrets hygiene
The Gemini, Mistral and Anthropic keys were pasted into a chat and must be
treated as exposed. None are in Git (verified before every commit), but they
have to be replaced before the tool is public.

**Fix:** generate new keys, put them only in the host's environment settings, and
delete the old ones at the provider. **Effort: 30 minutes.**

## P1 — strongly recommended before launch

### 6. Zero verified emission factors
`/health` reports `verified_factors: 0`. Every number on the Product Carbon page
comes from the AI. The page says so honestly, but the product is much weaker
than it needs to be, and 190 catalogue rows are still marked `TO_INGEST`.

**Fix:** ingest the 30–50 factors that cover most searches: Indian grid
electricity (CEA), cement, steel, aluminium, common plastics, diesel and freight
(IPCC and national inventories), plus a handful of published EPDs. Each needs
value, unit, year, region, source and licence. **Effort: 2–3 days**, mostly
reading and data entry — the code path already exists and upgrades cached
estimates automatically.

### 7. No evaluation set
Nothing detects a quality drop when a provider or model changes. Estimates vary
between runs and no one would notice a regression.

**Fix:** 30–50 products with an expected range from a public source, run as a
script that reports how many land inside their range. **Effort: 1 day.**

### 8. Rate limiting behind a proxy
The Python service now trusts forwarded headers (set in `render.yaml`), but the
Express backend does not set `trust proxy`, so its rate limiter may see every
request as coming from one address.

**Fix:** enable `trust proxy` for the backend and confirm the limits apply per
visitor. **Effort: 1 hour.**

### 9. Cost and abuse ceiling for the AI
The free Gemini quota is per day and shared by all visitors; a single enthusiastic
user (or a bot) can exhaust it, and if a paid key is added they can spend real
money.

**Fix:** a daily spend and call ceiling in the service, a CAPTCHA or e-mail
verification before the first estimate, and an alert when the ceiling is hit.
**Effort: half a day.**

### 10. The website has two calculation engines — DONE
`frontend/src/engine/` duplicated logic that `ghg_core` owns. Resolved: the
browser calculates nothing. `calculator.ts` is down to `calculateIntensity` and
`calculateDataQualityGrade`, and every emission figure comes from `ghg_core`
through the service.

## Done since this list was written

- **Plans, company setup and pilot codes (2026-12).** Free and Premium,
  a 7-day Premium trial for every new account, pilot codes for 60 days,
  company records with sector and location, teams with roles, the company
  inventory saved on the server, and a Pilots tab in the admin console.
  See docs/product/plans-and-onboarding.md and docs/launch/pilot-playbook.md.
  Still needed from you: an email provider (until then reminders are in-app
  banners and invitations are links you send yourself).

- **The IPCC methods.** Nine sources that cannot be a factor per unit — managed
  soils, lime and urea, enteric fermentation, manure, wastewater, solid waste,
  and the Volume 3 mineral, chemical and metal processes — are calculated by
  `ghg_core.methods` and reachable from the Methods page. For a cement works or
  a steel mill those are the larger half of the inventory.
- **The catalogue/engine join.** 106 of 266 catalogue sources now resolve to a
  published factor automatically. Before this every row read "no published
  factor chosen" and the whole inventory came to 0.00.
- **The IPCC energy defaults.** The fuels DESNZ does not publish — anthracite,
  lignite, bagasse, rice husk, blast furnace gas, waste as fuel — per tonne,
  with biomass CO2 kept out of Scope 1 as the GHG Protocol requires.
- **A month field on every activity row.** The engine and the report already
  handled periods; there had been nowhere to enter one.

## P2 — after launch

- Monitoring and error alerts (uptime check, error reporting).
- Accessibility pass: keyboard navigation and contrast.
- Mobile layout review of the Product Carbon results.
- A staging environment, so changes are not tested in production.
- ~~Chemical safety data on the Product Carbon page~~ — DONE, 2026-09-27.
  `GET /v1/chemical-safety` reads PubChem; the panel sits under the estimate.
  One thing still to check: PubChem's edge refuses Python's HTTP client from
  the development machine (503, while curl gets 200 from the same address), so
  a successful live lookup has not been seen. Thirty seconds of checking once
  it is on Render will settle it.
- Merge the long-running feature branch into `main` and keep branches short.
