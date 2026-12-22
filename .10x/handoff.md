# Handoff — import-assistant (2026-12-22)

**From:** QA + Security, then DevOps + SRE. **To:** owner (merge decision), then a post-deploy check.

- What it does: when an upload has a sheet the rules cannot read, or names that match no source, one request goes to `POST /v1/import/assist` on the AI service with the signed-in session. The server's Gemini key is used; users never enter a key.
- After merge and deploy: upload a sheet with odd headings while signed in. Expect the "AI read N lines" line and AI badges; check the service logs for `import assist:`.
- Owner items: the privacy notice must mention sheet snippets going to Gemini; optional `IMPORT_ASSIST_PER_HOUR`.
- Runbook: decisions/sre/import-assistant.md. Rollback: revert the PR (uploads fall back to rules only).
