# SDE — ui-hardening-and-refresh (Phase 4)

Implements T1–T10 of the EM plan under ADR-001. Front end only: no change to
`ghg_core`, formulas, factors, units, GWP sets, rounding, API contracts or
saved data formats, and no calculation added to the browser.

| Task | What was done | Where |
|---|---|---|
| T1 tokens | Ledger palette: neutral canvas, white sheets, deep ledger green as the accent (the `blue-*` scale now means "accent"); Scope 2 keeps its blue. Radii 3–10 px, shadows flattened to a hairline. | `src/index.css`, `tailwind.config.js` |
| T2 layers | Named z-scale (raised 10 … tooltip 90) replaces every ad-hoc `z-[n]`. | tailwind config + 20 components |
| T3 top bar | Nine pills grouped into Inventory / Products / Outputs / Factors menus (one underline for the active group, Escape and outside-click close). Workspace text only at 2xl, Save at xl, so the right-hand actions are always on screen. Grouped phone drawer with 44 px rows. Logo unchanged. | `components/layout/TopBar.tsx` |
| T4 bars | `useBottomBar` publishes each page's bottom-bar height as `--bottombar-h` and pads the page by it. Sync pill, conflict alert and toasts sit above the bar. Bars made solid (no blur ghosting). | `components/layout/useBottomBar.ts`, Scope 1/2/3, Dashboard, `InventorySync.tsx`, `App.tsx` |
| T5 charts | Scope bar fills its card. The donut draws an empty ring with "Nothing calculated yet" when there is nothing to show. Sankey labels keep both ends of a long name, and the full name shows on hover. | `charts/*`, `DashboardPage.tsx` |
| T6 rail | The Scope 1 and Hub right column is sticky under the header and scrolls on its own when taller than the screen. | `Scope1Page.tsx`, `ScopeHubPage.tsx` |
| T7 phone | Category grids are full-width 40–44 px buttons. The trial banner shows a one-line headline on phones (full terms from md), with 32 px Keep Premium and Dismiss targets. Back links, AR5/AR6 toggles, "clear", "Add" and "Delete my account" are at least 32–36 px. | `PlanStatus.tsx`, `ScopeHubPage.tsx`, `Scope3Page.tsx`, several |
| T8 collapsed | Checked rather than changed: closed `<details>` and unmounted Accordion content are never reached by Tab (250 Tab presses on CBAM and Scope 3; none landed inside). U10 was an audit false positive; the audit now skips closed `<details>`. | — |
| T9 voice | 46 uppercase letter-spaced kickers changed to sentence case (table headers kept). Hub chip rows removed; Product carbon and CBAM moved below the inventory as secondary tools. Tooltips wrap instead of running off screen. | pages + components |
| T10 deps | papaparse ^5.7.2 (advisory fixed). zod 3 → 4 deferred: a major-version API change in the schemas that load saved data, and the advisory (memory use on oversized collections) can only affect the user's own tab. Logged as a follow-up. | `package.json` |

Parked pages (BRSR, CEMS, Supplier Portal) were not touched.
