# ADR-002: Settings as sidebar sections with one saving rule

**Status:** Accepted · **Date:** 2026-12-22 · **Feature:** settings-redesign · **Author:** 10x-Team (Architect + Staff Engineer)

## Context
Settings is one long page with four inconsistent save mechanisms and browser confirm boxes for destructive actions. The owner chose a sidebar layout (option A).

## Decision
- `SettingsPage` holds the active section in local state.
  - It starts from the `?section=` parameter, then the `#hash`, then `organisation`.
  - It mirrors the section to the hash with `history.replaceState`.
  - It listens to `hashchange` and to the `invty:navigate` event's `section`.
- Sections are plain components under `components/settings/`, built from shared primitives in `components/settings/SettingsKit.tsx`: `SettingsPanel`, `SettingsRow`, `PanelFooter`, `SavedHint`/`useSavedFlash` and `ConfirmDialog`.
  - `ConfirmDialog` is built on the existing `Modal` and supports a typed confirmation word.
- Autosaving workspace fields stay autosaving and get a "Saved" hint.
- Server-backed forms compute `dirty` against their loaded value and show a Discard/Save footer.
- No router library: the app already routes with its own `?page=` state.

## Alternatives considered
| Alternative | Pros | Cons | Why not |
|---|---|---|---|
| One page with a scroll-spy menu (B) | Least change | Still a 3,000 px page | The owner chose A |
| One draft for the whole page with a global Save bar | One save button | Period and boundary drive live calculations; drafting them changes behaviour and risks lost edits | Breaks "keep autosave working" |
| Add react-router for sections | Real URLs | A new dependency and a second routing model | The hash plus `replaceState` is enough |

## Consequences
- **Positive:** short and focused screens, one clear saving rule, destructive actions isolated and confirmed in-app, deep links.
- **Negative:** content that was visible together is now behind menu items. The Organisation section leads, and Plan & usage is reachable by link.
- **Risks:** the existing `#plan` flow and the e2e expectations on test ids. Mitigation: the hash maps to sections, and the test ids are kept.
