# SRE — import-assistant (2026-12-22)

- Health: `/health` now reports `import_assist_ready` (true when a provider key is present).
- Failure mode: provider down, slow (25s timeout) or limited, so the browser falls back to rules only with one quiet line. No error page, and no data loss.
- Watch: service logs `import assist:` lines (sheet/label counts, provider, token usage) and 503 `assist_unavailable` counts. Gemini 400/403 means the key is wrong or revoked: rotate it in Render.
- Cost: one call per unclear upload at most, cached by content; ~25 rows of input and ≤4,000 output tokens.
