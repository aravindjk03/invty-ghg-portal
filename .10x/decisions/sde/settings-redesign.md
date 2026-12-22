# SDE: settings-redesign

**Date:** 2026-12-22 · **ADR:** 002

## Built (S1–S7)
| Task | Files |
|---|---|
| S1 kit | `components/settings/SettingsKit.tsx`: SectionHeader, SettingsPanel, SettingsRow, PanelFooter (sticky while dirty), useSavedFlash + SavedHint, SectionTransition (onEnter after mount), ConfirmDialog (type-to-confirm), fieldClass, isDirty |
| S2 shell | `pages/SettingsPage.tsx`: header with org and period chip, 220px sticky menu (framer layoutId indicator, aria-current, roving tabindex, arrow/Home/End keys), phone/tablet tab strip, `sections.ts` (`resolveSection`, aliases), hash mirroring with `?section=` dropped after first use, `hashchange` + `invty:navigate` section listener, focus to heading after a switch, hash cleared on leaving |
| S3 | `WorkspaceSections.tsx`: Organisation (name, turnover with ₹/crore adornments), Reporting (period month + length controls, boundary and steel method as radio cards). `OrgDetailsForm.tsx` rewritten as a panel with a dirty footer |
| S4 | `TeamCard.tsx` → `TeamSection` (members list, invite panel, ConfirmDialog for remove/leave). `PlanUsageCard.tsx` → `PlanSection` (plan + AI usage, progressbar ARIA, redeem panel) |
| S5/S7 | `DataSections.tsx`: DataSection (backup, restore via dialog, earlier copy, recalc, worked example via dialog) and DangerSection (clear rows: type CLEAR; server delete: admin, type DELETE; delete account: type email/trial word) |
| S6 | `AccountCard.tsx` moved to `settings/AccountSection.tsx`: picture, name with dirty footer, sign-in method chip, password form with its own footer. Delete moved to Danger zone; `accountIdentity()` shared |
| Shared fix | `ui/Modal.tsx`: `role="dialog"`, `aria-modal`, `aria-labelledby` (was missing for every modal) |
| Small | `ui/PeriodPicker.tsx`: `LENGTHS` exported as `PERIOD_LENGTHS` (same values) |

## Deviations from plan
- "Load the worked example" now asks first (it replaces rows); the old page ran it at once.
- "Clear all activity rows" now needs the word CLEAR typed (old: one browser confirm).
- Provider labels use the stored values `email`, `google`, `microsoft`, `mobile_otp`, `browser`.

## Unchanged on purpose
Same context setters and storage keys, same service calls and messages (`createBackup`, `restoreBackup`, `orgService.*`, `authService.*`), same file names, same test ids (`plan-usage`, `team-card`, `invite-link`), `id="plan"`. No engine, formula, factor or API change.

## Tech debt
- ESLint has no flat config in the repo (pre-existing); not run.
- `MountSignal` disables exhaustive-deps on purpose (mount-only callback).
