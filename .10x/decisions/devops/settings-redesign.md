# DevOps: settings-redesign

- Ships as a frontend-only change on the Render static site `srv-dchaekc0916s73ag1dn0` (auto-deploy from `main` after merge). No env vars, no backend deploy.
- CI: GitHub Actions jobs do not start while the account billing lock is on; local gates (tsc, Vitest, build, audit, flow) stand in.
- Rollback: revert the merge commit on `main`; the static site redeploys the previous build. No data migration to undo.
