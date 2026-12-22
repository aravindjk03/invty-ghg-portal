# ADR-001: Restyle through design tokens, and one layer (z-index) scale

**Status:** Accepted · **Date:** 2026-12-22 · **Feature:** ui-hardening-and-refresh · **Author:** 10x-Team (Architect + Staff Engineer)

## Context
The owner chose the "Engineering ledger" look. The UI uses CSS variables (`--blue-*`, `--surface*`, `--text-*`,
`--nm-*`) mapped into Tailwind, so most components already draw colour and elevation from tokens. Layering uses six
raw z-index values in 25 places, with ties between header, tooltip, drawer, modal and toasts.

## Decision
1. Restyle at the token layer first (index.css): ink text, paper surfaces, hairline borders, flatter elevation, and
   the action accent (`--blue-*` tokens) moved to a deep ledger green. Scope colours stay (data meaning), Scope 2 keeps blue.
   Component edits only where tokens cannot reach (uppercase kickers, chip rows, hard-coded hex).
2. A named z-index scale in `tailwind.config.js` (`z-raised` … `z-tooltip`) and every raw value replaced by a name.
3. Desktop navigation becomes four grouped menus; the header row can never be wider than the viewport.

## Alternatives Considered
| Alternative | Pros | Cons | Why not |
|---|---|---|---|
| Rename `blue-*` to `accent-*` across ~200 class uses | Honest names | Large noisy diff, merge risk, no visual gain | Token value change gives the same result; rename can follow |
| New component library (shadcn etc.) | Fresh primitives | Weeks of work, risk to forms, print and tests | Out of proportion |
| Keep raw z-index, fix the visible clashes only | Small diff | Clashes return with the next component | Root cause stays |

## Consequences
Positive: one place to tune the look; predictable stacking; small reviewable diff.
Negative: `blue-*` class names now mean "accent"; documented in index.css.
Risks: contrast of the new accent on light tints — checked against WCAG AA (≥4.5:1 for text).

## Dependencies
No change to ghg_core, API, saved data, routes or the logo. Print styles keep working (tokens only affect screen colours).
