# QA report: settings redesign (2026-12-22)

| Check | Result |
|---|---|
| `tsc --noEmit` (frontend) | Pass |
| Vitest | 182/182 pass |
| `vite build` | Pass |
| Layout audit, 5 sizes | 0 overflow / 0 off-screen / 0 clipped / 0 errors; 2 intended overlaps |
| Browser flow script | 24/24 pass |
| Screenshots reviewed | All 7 sections at 1440 and 390; dirty footer; confirm dialog at 1440 and 390 |
| Backend, Python engine | Not touched by this change (diff is frontend-only) |

Fixed during QA: focus after section switch; `?section=` precedence after reload; Modal dialog role; sticky dirty footer.
Not checked: the live Render site (onrender.com is blocked from this environment).
