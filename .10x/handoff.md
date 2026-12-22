# Handoff

From: QA/Security (verified) → To: Owner (review PR #33; merge only on explicit OK).

Done: T1–T11. Evidence: `reviews/2026-12-22-ui-refresh-verification.md`. Follow-ups listed there (zod 4, report sheet-2 spill, static-site headers, slate colours on Product carbon/CBAM).

Read first: `.10x/reviews/2026-12-22-ui-stress-security-audit.md` (findings U1–U11, stress, security).
Proposed direction: `.10x/specs/2026-12-22-ui-hardening-and-refresh-design.md`.

Owner rules that bind this work: no changes to `ghg_core`, formulas, factors, units, GWP sets,
rounding, API contracts or saved data formats; no emission maths in the browser; keep sign-in,
`?page=` links, autosave, backup/restore, exports, print layout, AR5/AR6, calculation record and
offline engine working; old browser data must still load; logo unchanged; tests not weakened;
BRSR, CEMS and Supplier Portal stay parked; merge only on the owner's explicit OK.
