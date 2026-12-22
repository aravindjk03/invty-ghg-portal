# QA: settings-redesign

**Verdict:** Pass (evidence: `reviews/2026-12-22-settings-qa-report.md`).

- Unit: Vitest 182/182 (176 before + 6 new in `sections.test.ts`); `tsc --noEmit` clean; `vite build` clean.
- Layout audit, settings × 5 sizes (1920, 1440, 1024, 768, 390): 0 page overflow, 0 off-screen, 0 clipped, 0 console errors. Overlaps flagged were two intended ones (the "crore" adornment inside the turnover field, which has 64px right padding; the existing trial banner's inline text).
- Browser flow (24/24 pass): deep link `?section=team`; `invty:navigate {section:'plan'}`; focus to heading after a switch; hash mirrors section; aria-current; ArrowDown; boundary autosave writes storage and shows "Saved"; dirty footer + Discard; Danger confirm gated by the typed word (case-insensitive) and closed by Escape with rows untouched; backup download (12 keys); restore dialog names the file, Cancel changes nothing, confirm restores and reloads to `#data` with 7→7 rows; hash cleared on leaving; no native confirm/prompt; no page errors.
- Bugs found and fixed during QA: focus landed on the outgoing heading (fixed with SectionTransition `onEnter`); `?section=` beat the hash after a reload (now dropped once used); Modal lacked `role="dialog"` (added); dirty footer below the fold on a long panel (now sticky while dirty).
