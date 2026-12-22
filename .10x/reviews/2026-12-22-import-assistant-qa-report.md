# QA report — import assistant (2026-12-22)

- pytest `tests/test_import_assist.py`: 16 passed (validation, trimming, schema enum, key only in header, key never in errors, cache, fall-through, 401/429/503/422, mapping-only response). Full suite: 1,604 passed.
- Vitest `src/import/assist.test.ts`: request content and limits; unread sheet read with AI columns; AI-named source set to 'check'; unknown key ignored; rules-read columns never replaced; `numberWithUnit`. Full suite: 190/190.
- `tsc --noEmit` clean; production build clean.
- Browser (Playwright, AI reply simulated, real backend sign-in): 9/9 at 1440px, and again at 375px with no sideways overflow. Only the unreadable sheet was sent; the Bearer session was used, with no key; ≤25 rows; 3 rows added; AI count and badge shown; no page errors.
- Not tested: a real Gemini call (needs the live service; check after deploy).
