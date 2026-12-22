# Security — ui-hardening-and-refresh

- papaparse high advisory fixed (^5.7.2).
- zod advisory GHSA-mrhx-c7xc-m3w5 accepted for now: browser-only, so the worst case is the user's own tab; the fix is a major upgrade of the schemas that read saved data. Follow-up with a round-trip test.
- No new scripts, network calls, storage or CSP change. Secret scan clean.
- Open from the audit: static-site security headers on Render; the session token is in localStorage (recommendation stands).
