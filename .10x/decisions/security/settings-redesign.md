# Security: settings-redesign

**Verdict:** Pass (evidence: `reviews/2026-12-22-settings-security-review.md`).

- No new endpoints, no new network calls, no change to auth or role checks; the server still enforces admin-only actions and the delete-account confirmation.
- Destructive actions now need an explicit in-app confirmation; three need a typed word. Nothing destructive runs on one click.
- Restore still goes through `restoreBackup` validation; a parse error changes nothing.
- No `dangerouslySetInnerHTML`, `eval` or `innerHTML` in the new code. Avatar handling unchanged (type and size checked, redrawn on canvas).
- Secret scan of the staged diff: clean.
