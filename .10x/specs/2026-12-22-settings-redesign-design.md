# Settings redesign — design (approved: option A, sidebar settings)

**Date:** 2026-12-22 · **Feature:** `settings-redesign` · **Approved by owner:** "A Sidebar settings"

## Problem
The Settings page is about 3,100 px of six stacked cards with no navigation. It saves in four inconsistent ways (instant fields, "Save company details", "Save name"/"Change password", and a "Save Settings & Return" that does nothing extra). Destructive actions sit beside ordinary ones and confirm with browser `confirm`/`prompt` boxes.

## Design
Reference pattern: Vercel, Linear, GitHub and Stripe settings.

1. **Layout.**
   - Page header: "Settings", one line of context, and the organisation and period.
   - Desktop: a 220 px sticky left menu.
   - Phones: the menu becomes a horizontal, scrollable tab strip.
   - One section is shown at a time, with a short fade and slide (off when the user prefers reduced motion).
2. **Sections.**
   - **Organisation:** name, turnover and company details.
   - **Reporting:** period, boundary and steel method.
   - **Team.**
   - **Plan & usage.**
   - **Data & backup:** download, restore, recalculate, worked example, earlier copy.
   - **Account:** picture, name, sign-in identity, password.
   - **Danger zone**, set apart at the bottom of the menu: clear activity rows, delete the company inventory from the server (admins only), delete my account.
3. **Panels and rows.**
   - Each panel has a title and description, rows with dividers, and an optional footer.
   - A row has the label and description on the left (about 40% width) and the control on the right; rows stack on phones.
4. **Saving: one rule.**
   - Fields that already autosave to the workspace (name, turnover, period, boundary, steel method) show a brief "Saved ✓" beside the row after a change.
   - Server-backed forms (company details, your name) track changes. Their panel footer shows "Unsaved changes · Discard · Save" only when something changed; otherwise it shows a muted note.
   - The password has its own form with a footer.
   - "Save Settings & Return" is removed.
5. **Confirmations.** Every destructive or overwriting action opens an in-app dialog in place of `window.confirm`/`prompt`:
   - restore backup;
   - clear rows;
   - delete the server inventory (type DELETE);
   - remove a member or leave the company;
   - delete account (type the email, or the trial word).
6. **Links.**
   - `#<section>` or `?section=<id>` opens that section, and `#plan` keeps working.
   - The upgrade dialog's navigate event with `section: 'plan'` switches section even when Settings is already open.
   - The hash is cleared on leaving Settings.
7. **Accessibility.**
   - The menu is a `<nav>` with `aria-current`.
   - The content region is labelled by the section heading, and focus moves to the heading on a section change.
   - The dialogs use the existing Modal (Escape closes).
   - Targets are at least 36 px.

## Unchanged
- Every setting and what it does.
- Autosave, backup and restore format, pilot code, invitations, roles, sign-in and password rules.
- `ghg_core`, calculations, API contracts and stored formats.
- Logo.
- `data-testid` values `plan-usage`, `team-card` and `invite-link` are kept.

## Testing
- tsc, Vitest (plus new tests for section resolution and the dirty-state helper).
- Layout audit of Settings at 5 sizes.
- Click-through of every section and dialog.
- Backup, download and restore round trip.
- Deep links `#plan` and `#team`.
