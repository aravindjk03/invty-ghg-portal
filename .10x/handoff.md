# Handoff

**From:** QA + Security (pass) → **To:** Owner (merge decision), then DevOps

- What changed: Settings is now a left-menu page with 7 sections (Organisation, Reporting, Team, Plan & usage, Data & backup, Account, Danger zone). Frontend only; see decisions/sde/settings-redesign.md.
- Evidence: reviews/2026-12-22-settings-qa-report.md, reviews/2026-12-22-settings-security-review.md.
- After merge: confirm the Render static-site deploy is live; open `?page=settings#plan` once.
- Owner rules still apply: no engine/formula/factor/API changes without approval; merge only on explicit OK; reset `main-nc1t21` after merge.
