# Security — index

[DISCOVERED] Backend uses helmet-style headers (CSP, HSTS, XFO DENY), strict CORS, global and login-specific rate limits,
rotating sessions. Token stored in localStorage. Secrets only in git-ignored .env and Render env.
Open items: papaparse and zod advisories (frontend); static-site headers unverified; key rotation pending (owner).
Active features: `ui-hardening-and-refresh`.

- `settings-redesign` (2026-12-22): see settings-redesign.md
- `import-assistant` (2026-12-22): see import-assistant.md
