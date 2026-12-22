# SRE: settings-redesign

- No new runtime dependencies, endpoints or background work; the Settings page makes the same API calls as before.
- Watch after deploy: Render static-site deploy status; browser console errors on `?page=settings` (none locally at 5 sizes).
- Runbook: if Settings breaks after deploy, revert the merge commit (DevOps rollback). Users' data is unaffected because storage keys and backup format did not change.
