# UI, stress and security audit — 2026-12-22

Scope: the web portal (React/Vite frontend, Express backend) on `main` at 736b694, run locally.
Method: Playwright at 1440×900, 1024×768, 768×1024 and 390×844 on the login page and 12 signed-in
pages; overlap, overflow, clipping and touch-size checks in the DOM; fixed/sticky layer checks;
full-page screenshots; autocannon load tests; npm audit; secret scan; header checks.

## UI findings (ranked)

| # | Severity | Where | What | Evidence |
|---|---|---|---|---|
| U1 | High | Top bar, every signed-in page, 1024–1630 px wide | 11 nav items + plan pill + actions do not fit. The right cluster is pushed off-screen: avatar, Sign out, Save, Settings and Help are cut off and the whole page scrolls sideways (190 px at 1440, 38 px at 1024). | `offRight` on all pages; header row 1630 px wide at 1440 |
| U2 | High | Dashboard › "Biggest sources" | The chart area renders empty: only "TOTAL 114 t" is drawn, no ring or bars. | dashboard-1440 screenshot |
| U3 | Medium | All z-index layers | No layer scale: header z-40, tooltip z-40, drawer backdrop z-40, sync pill z-40, modal z-50, drawer z-50, toasts z-50, sync alert z-50, bottom action bars z-30. Equal values decide by DOM order, so menus, toasts and tooltips can land behind or on top of each other unpredictably. | `grep z-` (25 uses, 6 values) |
| U4 | Medium | Scope 1/2/3, Dashboard bottom bars | Fixed bottom action bars sit over page content and over the bottom-left "saved" pill and the sync alert (same corner). | stack check, vp screenshots |
| U5 | Medium | Scope pages ≥1024 | Right column (summary cards) is not sticky, so below the first screen the right ~35 % of the page is empty. | vp-scope-1-1440 |
| U6 | Medium | Scope hub, 390 px | Month picker squeezes 12 buttons into 9–18 px wide targets. | `tiny` check |
| U7 | Medium | 390 px | Trial banner takes ~130 px of the first screen; Upload card has ~120 px of dead space. | scope-hub-390 |
| U8 | Low | Dashboard Sankey | Activity labels truncate to identical strings ("Grid electricity — l…" ×3). | dashboard-1440 |
| U9 | Low | Dashboard "Emissions by scope" | One bar with ~100 px of empty space under it. | dashboard-1440 |
| U10 | Low | CBAM, Scope 3 | Collapsed sections keep their inputs in the tab order (focusable while invisible). | overlap check on collapsed panels |
| U11 | Design | Whole app | Reads as template/AI-made: uppercase letter-spaced kickers on every card, chip rows under every card, one blue for everything, identical card treatment, emoji-like icons in nav, 11 equal-weight nav tabs. | screenshots |

No console errors or page errors on any page at any size. No layout overflow at 768 and 390.
Report page watermark overlap is intentional (pointer-events-none logo) — not a defect.

## Code checks
- Frontend: `tsc` clean; Vitest 21 files / 176 tests pass. No lint script exists.
- Backend: `tsc` clean; `node --test` 47/50 in the full run. The 3 failures are `security.test.mjs`
  start-up timeouts (`fetch failed`) under parallel load; the same file passes 5/5 on its own. Timing flake in the harness, not a product bug.
- Python engine: pytest 1,567 passed, 1 skipped.

## Stress test (local, single process, dev mode)
| Endpoint | Load | Result |
|---|---|---|
| GET /api/health | 100 connections, 15 s | 45 k requests, ~3,000 req/s, p99 70 ms, 0 errors |
| GET /api/v1/auth/me (signed in) | 50 connections, 15 s | 28 k requests, ~1,900 req/s, p99 39 ms, 0 errors |
| POST /auth/login wrong password | 20 connections, 10 s | all refused; afterwards the login limiter returns 429 (brute force blocked even with the global limit raised) |
Memory ~200 MB RSS under load (tsx dev runtime).

## Security
- Backend headers: CSP, HSTS (preload), X-Frame-Options DENY, nosniff, Referrer-Policy no-referrer. Good.
- CORS: foreign origin gets no Access-Control-Allow-Origin. Good.
- Refresh/session tokens rotate (reused stale session in a second browser context was signed out). Good.
- Secret scan of tracked files: only placeholders and key-format regexes. No secrets.
- npm audit (production deps): frontend 2 high — `papaparse` (quadratic CSV parsing DoS; fix available) and `zod` (memory exhaustion on oversized collections; fix is a major upgrade). Backend 0.
- Session token is kept in localStorage (`invty_auth_token`): readable by any injected script. CSP limits this, but `script-src 'unsafe-inline'` weakens it. Recommendation, not changed here.
- Static portal site: security headers are not defined in `render.yaml` (site was created outside the blueprint). To verify on Render.
- Standing reminder: rotate Gemini, Mistral, Anthropic and Neon keys; change admin@iinvty.com password.
