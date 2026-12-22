# Senior Engineer — settings-redesign
- `resolveSection(search, hash)`: a pure function, unit tested.
- `isDirty(a, b)`: a shallow compare of string records.
- Sections receive `onNavigate` where needed.
- Delete-account logic moves from `AccountCard` to `DangerSection`, with the same `authService.deleteAccount` call and the same confirm word.
- `OrgDetailsForm`: the server reset applies only when not dirty, so a late load cannot wipe edits.
- Restore: read the file, then ask in `ConfirmDialog`, then call the existing `restoreBackup`. The same messages and reload are kept.
