# Verification — ui-hardening-and-refresh (QA, Security, DevOps/SRE)

Run on 2026-12-22 against the built site (`vite build` + `vite preview`), the
local backend (SQLite) and the test account, using headless Chromium.

## Code checks

| Check | Result |
|---|---|
| Front-end `tsc --noEmit` | Pass |
| Vitest | 21 files, 176 tests pass (same count as before; none changed) |
| `vite build` | Pass |
| Back-end `tsc --noEmit` | Pass (back end not changed) |
| pytest (`ghg_core`) | 1,567 passed, 1 skipped |
| Diff scan | Only class names, layout, labels and chart drawing changed; no calculation, storage key or API change |

## Layout audit (12 pages × 5 sizes = 60 runs + login)

Sizes: 1920×1080, 1440×900, 1024×768, 768×1024, 390×844.

| Measure | Before (736b694) | After |
|---|---|---|
| Horizontal page overflow | header 190 px over at 1440, 38 px at 1024, on every signed-in page | 0 on all 65 runs |
| Elements off screen | right-hand actions on all signed-in pages | 0 |
| Console errors | 0 | 0 |
| Phone targets under 24 px | month buttons 9–18 px wide, dismiss 22 px, others | Fixed. What remains is native range sliders (16 px tall, full width), report-builder checkboxes (13 px inside 24 px+ labels) and inline text links in the login form |

The overlap flags that remain were each checked and are not visible overlaps:
- The trial-banner headline and its continuation text are two inline spans on one line of text.
- On full-page captures, rail content sits under the fixed bottom bar; in the window, the rail ends above the bar.
- In the report builder, rows inside the 420 px scrolling parts list are clipped by that list.

## Stacking (layers)

- The bottom bar's height is published and the page is padded by it:
  - Scope 1: 64 px at 1440, 61 px at 390.
  - Scope 2 and 3: 73 px at 1440, 125 px at 390.
  - Dashboard: 65 px.
- The sync pill, the conflict alert and toasts are placed at `calc(var(--bottombar-h) + 12/16px)`. This was checked in the built CSS.
- The header is layer 40 and the menus are 50, the drawer 60, modals 70, toasts 80 and tooltips 90, so a menu opens over the trial banner and over page cards. This was checked by screenshot.
- Collapsed sections: 250 Tab presses each on CBAM and Scope 3 never landed inside a closed section.

## Flows

- Upload: on the Hub, the file was read. Six rows were recognised as already in the inventory and not added twice. One unknown gas was held back for the user to choose. No page errors.
- Report print: the app header, banner, sync pill, bottom bars and toasts are all hidden in print. The PDF has 45 pages, the same as the build before this change, and page 2 is pixel-identical.
- Existing browser data: no storage key or format changed. The test account's stored inventory (113.9 t) loads and shows on the Hub and Dashboard.

## Security

- papaparse advisory: fixed (^5.7.2).
- zod advisory (GHSA-mrhx-c7xc-m3w5, memory use on oversized constrained collections): open. It only affects the browser, so the worst case is the user's own tab. The upgrade is a major version touching the schemas that read saved data, so it stays a follow-up rather than this change.
- No new network calls, scripts, inline handlers or storage. The CSP is unchanged.
- Secret scan before commit: placeholders only.

## DevOps / SRE

- Build output only; no infrastructure, render.yaml or environment change. Rollback is a redeploy of the previous commit on the static site.
- Still open from the audit: confirm the static site sends the same security headers as the API (they are not set in render.yaml).

## Follow-ups (not in this change)

1. zod 4 upgrade with a saved-data round-trip test.
2. Report sheet 1 spills its signature row onto a near-empty sheet 2 in Chromium's A4 PDF. This predates this change (identical output on the previous build).
3. Static-site security headers on Render.
4. The Product carbon and CBAM pages still use some hard-coded slate colours; a later pass can move them to tokens.
