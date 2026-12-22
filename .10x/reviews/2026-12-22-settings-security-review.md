# Security review: settings redesign (2026-12-22)

Scope: 13 frontend files. Threats considered: accidental destructive action, spoofed restore file, XSS via names or file names, privilege escalation through hidden controls.

- Accidental destruction: in-app ConfirmDialog for restore, worked example, remove/leave, clear rows (type CLEAR), server delete (type DELETE), account delete (type email or trial word). Pass.
- Restore file: validated by `restoreBackup`; invalid JSON changes nothing; the file name is rendered as React text. Pass.
- XSS: no raw HTML sinks in new code. Pass.
- Privilege: admin-only controls are still hidden for non-admins, and the server enforces roles independently (unchanged). Pass.
- Secrets: staged diff scanned, clean.
