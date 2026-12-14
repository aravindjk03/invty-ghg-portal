# Plans, company setup and pilot vouchers

This is the single source for how IINVTY's plans work. Code that enforces a
plan (`backend/src/services/plan.service.ts`, `frontend/src/context/PlanContext.tsx`)
follows this page. Change this page first.

## The rule

Never charge for accuracy or for a customer's own data. Charge for depth,
teamwork and compliance outputs.

## Plans

| Plan | How you get it | Length | Features |
|---|---|---|---|
| **Trial** | Every new account, at sign-up | 7 days (`TRIAL_DAYS`) | Premium |
| **Pilot** | Redeeming a voucher (gift-card) code | 60 days from redemption (set per code) | Premium |
| **Premium** | Set by the IINVTY team after a paid agreement | Open-ended, or until a set date | Premium |
| **Free** | Anyone whose trial, pilot or premium has ended; existing accounts from before plans existed | No end | Free |

The plan belongs to the **company**, not the person. Everyone in a company has
the same plan.

When Premium ends the company drops to Free. **Nothing is deleted.** Rows
already entered on Premium pages still count in totals, reports and exports,
and can still be viewed.

The browser trial (no server account) gets Premium for 7 days from the first
time the trial is started in that browser, then Free. It is stored in the
browser (`INVTY_PLAN_V1`); clearing site data also clears the inventory. The
server is where plans are enforced.

## Free vs Premium

| Feature | Key | Free | Premium |
|---|---|---|---|
| Scope 1 and 2 entry, calculation engine, factor sources, calculation record | — | ✓ | ✓ |
| Hub, dashboard, Factor Library | — | ✓ | ✓ |
| PDF inventory report, print | — | ✓ | ✓ |
| Backup and restore (JSON), CSV import | — | ✓ | ✓ |
| Inventory saved on the server (server accounts) | — | ✓ | ✓ |
| Scope 3 (15 categories) | `scope3` | view and export existing rows | ✓ edit |
| Methods (IPCC process methods) | `methods` | view existing rows | ✓ edit |
| CBAM calculator and its reports | `cbam` | — | ✓ |
| Excel audit workbook | `xlsx` | — | ✓ |
| Audit trail page | `audit` | — | ✓ |
| Team members and roles | `team` | 1 user | ✓ invite colleagues |
| Product Carbon AI estimates | `ai` | 1 in total (`FREE_ESTIMATE_LIMIT`) | 15 per company per Premium period (`PREMIUM_ESTIMATES_PER_PERIOD`) |

"Premium period" means from the start of the company's current trial, pilot
or premium subscription. A new pilot after a trial starts a new count.

## Company setup: what we collect

| Field | At setup | Why |
|---|---|---|
| Legal company name | **Required** | Report cover, exports |
| Industry sector (fixed list) | **Required** | Factor suggestions; pilot analytics |
| Country, and state if India | **Required** | Grid factor region; data location |
| Reporting period | **Required** | Factor vintage, dates |
| Consolidation approach | **Required** | GHG Protocol boundary |
| Your role | **Required** | Wording level in the app |
| Agree to terms and privacy notice | **Required only when** `VITE_TERMS_URL` and `VITE_PRIVACY_URL` are set | Legal |
| Employee count band | Optional | Intensity; segmentation |
| Annual turnover | Optional (already in the app) | Revenue intensity |
| CIN (Indian corporate identity number) | Optional | BRSR cover |
| Listed on an Indian stock exchange | Optional | Whether BRSR applies |
| Number of sites | Optional | Multi-site later; segmentation |
| Base year | Optional | Comparisons over time |
| GWP set (AR5/AR6) | Optional, defaults to today's value | Already in the app |

The new fields live on the company record on the server. They are **not** part
of the saved inventory format. In the browser trial they are kept in a separate
key, `INVTY_GHG_ORG_PROFILE_V1`.

Sectors: Cement; Iron and steel; Aluminium; Chemicals; Fertilisers; Refining
and petrochemicals; Power generation; Textiles and apparel; Automotive and
components; Pharmaceuticals; Food and beverages; Paper and pulp; Glass and
ceramics; Mining; Construction and real estate; Logistics and transport; IT
and services; Other manufacturing; Other.

Employee bands: 1–49; 50–249; 250–999; 1,000–4,999; 5,000+.

## Settings

1. **Organisation** — the fields above, editable (company admin).
2. **Reporting** — period, boundary, GWP set, base year.
3. **Team** (Premium) — members, roles (admin, analyst, reviewer), invite by
   link, remove.
4. **Plan & usage** — plan, days left, AI estimates used, redeem a voucher
   code, "Request an upgrade" (no prices shown).
5. **Your data** — backup, restore.
6. **Account** — profile, password, delete account.

### Roles

| Role | Can |
|---|---|
| admin | everything, including company details, team and redeeming codes |
| analyst | edit the inventory |
| reviewer | view the inventory; cannot save it |

## Vouchers (pilot codes)

- Created in the admin console (Pilots tab), 1–50 at a time. Each code is shown
  **once**; only its SHA-256 hash and last four characters are stored.
- Format: `IINVTY-XXXX-XXXX-XXXX` (no 0/O/1/I, to avoid misreading).
- Each code has a label, a length in days (default 60), a redeem-by date and,
  optionally, an allowed email domain.
- A code works once. Redeeming needs a signed-in company admin, is limited to
  5 tries per user per hour, and is logged.
- Redeem link: `<APP_PUBLIC_URL>/?page=redeem&code=<code>`. Signed out, the
  code is kept through sign-in, then redeemed.
- Reminders before a pilot ends are in-app banners at 7, 3 and 1 days left.
  Email reminders need an email provider (not set up yet).

## Inventory on the server

Server accounts save the company inventory on the server as exactly the backup
JSON (`createBackup()`, version 3). Loading goes through `restoreBackup()`, so
the same checks apply. Saves carry a version number; a save based on an old
version is refused (409) rather than overwriting a colleague's work. Limit 2 MB.
