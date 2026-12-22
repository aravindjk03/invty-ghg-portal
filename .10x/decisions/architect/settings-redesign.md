# Architect — settings-redesign
See ADR-002.

**Components:**
- `SettingsPage`: shell, menu and section state.
- `SettingsKit`: the shared primitives.
- Sections: `OrganisationSection` (+ `OrgDetailsForm`), `ReportingSection`, `TeamCard` → `TeamSection`, `PlanUsageCard` → `PlanSection`, `DataSection`, `AccountCard` → `AccountSection`, `DangerSection`.

**Failure modes:**
- A server save fails: the inline error is kept, the footer stays dirty and nothing is lost.
- Restore with a bad file: nothing is changed, as today.
- The organisation loads late: the form resets from the server only while it is not dirty.
