# UI hardening and refresh — design (proposed, awaiting approval)

**Date:** 2026-12-22 · **Feature:** `ui-hardening-and-refresh`
**Inputs:** `.10x/reviews/2026-12-22-ui-stress-security-audit.md`

## Goal
No overlapping, clipped or off-screen UI at 390–1920 px; one predictable layer order; a calmer,
hand-designed look that reads like an engineering tool, not a template. Zero change to calculations,
data formats, API contracts, routes or the logo.

## Part 1 — Fixes (all approaches)
1. **Top bar (U1).** Group the 11 nav items into 4 menus: *Inventory* (Hub, Scope 1, Scope 2, Scope 3, Methods),
   *Products* (Product carbon, CBAM), *Outputs* (Dashboard, Report, Record), *Factors*. Full labels from 1280 px,
   compact below, drawer under 1024 px. Right cluster never shrinks; header can never exceed the viewport.
2. **Layer scale (U3, U4).** One token set in Tailwind: base 0, raised 10, sticky 20, bottom-bar 30, header 40,
   dropdown 50, drawer 60, modal 70, toast 80, tooltip 90. Replace all 25 raw values. Save pill and sync alert
   move above the bottom bars instead of under them; pages get bottom padding equal to their bar.
3. **Empty chart (U2)** — find why "Biggest sources" draws nothing and fix the rendering (display only, no maths).
4. **Sticky summary column (U5)**, **month picker** as a 6×2 / 4×3 grid with 40 px targets (U6),
   **compact trial banner** on phones (one line + "Details") and trimmed Upload card (U7),
   **Sankey labels** show the distinguishing end of the name with a tooltip (U8), bar chart sized to content (U9),
   collapsed sections taken out of the tab order (U10).
5. **Security (no behaviour change):** upgrade papaparse to the fixed version; zod major upgrade only if
   tests stay green, otherwise logged as follow-up. Add security headers for the static portal in `render.yaml`
   only after checking what Render already serves.

## Part 2 — Visual direction (choose one)
**A. "Engineering ledger" (recommended).** Paper-white surfaces, ink text, one deep green accent for actions and
positive states, scope colours only where data is shown. Hairline rules and spacing instead of a box around everything;
sentence-case section labels instead of uppercase letter-spaced kickers; chip rows removed; numbers in tabular
IBM Plex figures, right-aligned; fewer shadows; consistent 8 px grid. Feels like a well-made audit tool.

**B. Fixes only.** Part 1 alone, current look kept. Lowest risk, but it will still look template-made.

**C. Dark "control room".** Dark chrome like the launch deck, light content area. Striking, but more work and
harder to keep print/report layouts and contrast right.

## Verification
Re-run the audit scripts at 4 sizes (0 off-screen, 0 overlaps outside intentional watermark, no target < 24 px on phones),
Vitest, tsc, build, pytest, backend tests, e2e upload flow, print preview of the report, old browser data loading.

## Out of scope
Calculation engine, factors, API, saved data, parked pages (BRSR, CEMS, Supplier Portal), logo.
