# DevOps — import-assistant (2026-12-22)

- Ships with the normal Render auto-deploys: the AI service (`srv-db2adpbbc2fs73fstf7g`) and the static site. No new secret: it uses the existing `GEMINI_API_KEY` and `PCF_AI_PROVIDER`.
- Optional env on the AI service: `IMPORT_ASSIST_PER_HOUR` (default 30).
- The static site already has `VITE_PCF_API_BASE_URL`. The service CORS already allows POST with Authorization.
- Rollback: revert the PR. The browser treats a missing endpoint (404) as "AI unavailable" and uploads still work with the rules.
- CI: GitHub Actions is blocked by the billing lock; checks were run locally.
