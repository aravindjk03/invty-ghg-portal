# Architect — index

[DISCOVERED] Single-page app; pages chosen by `?page=` in `frontend/src/App.tsx`.
Shared chrome: `components/layout/TopBar.tsx` (sticky header, desktop nav `AnimatedMenuBar`, mobile drawer),
`components/PlanStatus.tsx` (trial banner), `components/InventorySync.tsx` (save pill and alert),
toasts in `App.tsx`, `components/ui/*` primitives (Modal, Tooltip, Table, KPITile, ActivityRow).
Per-page fixed bottom action bars in Scope1/2/3 and Dashboard pages.
[DISCOVERED] No z-index scale: six raw values used in 25 places.

Active features: `ui-hardening-and-refresh`.
Active features: `settings-redesign`.

- `import-assistant` (2026-12-22): see import-assistant.md
