# ADR-003: Import assistant runs on the AI service, maps only, validates twice

**Status:** Accepted · **Date:** 2026-12-22 · **Feature:** import-assistant · **Author:** 10x-Team (Architect + Staff Engineer)

## Context
Rule-based import (detect.ts, matchSource.ts) leaves unusual sheets unread and local fuel names unmatched; the owner wants this automatic, with no API key handled by users. Standing rules: no browser-side emission maths, never invent factors, keys never in the browser.

## Decision
A new endpoint on the existing AI service (`service/`, which already holds GEMINI_API_KEY, session checks and rate limiting) returns a schema-fixed mapping: column indices and catalogue keys only. It is called only for what the rules could not do, once per upload. The server checks indices and keys against the request; the page checks again against its catalogue and runs the existing `buildLines`/`assessLine`, so every row passes the same unit and period checks as a typed row. Any failure degrades to rules-only.

## Alternatives considered
| Alternative | Pros | Cons | Why not |
|---|---|---|---|
| AI reads every whole sheet | One path, simplest UI | More data leaves, slower, costlier, AI-read quantities | Quantities must stay code-read; privacy |
| Browser calls the model with a visitor key (like browserAi.ts) | No server work | Users must hold a key | Owner: "no API, nothing" |
| No AI, more synonyms | Free, private | Keeps failing on unusual sheets | Doesn't meet the ask |
| Validate keys against the server's own catalogue | Single source | `data/` and frontend catalogues differ today | Would reject valid keys; the page re-checks anyway |

## Consequences
+ No user setup; offline and unconfigured paths unchanged; AI output can't carry a number.
− Sheet snippets go to Google; needs a notice. − One more endpoint to rate-limit and monitor.
Risks: prompt injection inside cells → output is enum/integer only and re-validated, so worst case is a wrong mapping shown with an AI badge and Undo.

## Dependencies
GEMINI_API_KEY on `iinvty-insity-edge-ai` (already set; rotation still owed). Frontend `VITE_PCF_API_BASE_URL`.
