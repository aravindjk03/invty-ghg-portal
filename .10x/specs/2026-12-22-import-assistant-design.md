# Import assistant: design (2026-12-22)

**Feature:** `import-assistant` · **Approved by owner:** "Add an AI import assistant … we are not giving an API key or anything, we just need to upload".

## Goal
Uploading an Excel/CSV log fills the inventory with as little hand work as possible. Where today's rules cannot read a sheet or name a fuel, a small AI step reads it, on the IINVTY server, with no key, setting or prompt for the person.

## Rules this keeps
- The AI never produces a number, factor or emission. It only says which column is which and which catalogue source a name is. Quantities are read from the cells by code; the engine calculates every row.
- No key in the browser, ever. The import assistant calls only the IINVTY AI service, which holds the provider key in its own environment. There is no "enter a key" fallback for this feature.
- If the service is unreachable, not configured, rate-limited or the person is not signed in to a company account, the upload works exactly as today (rules only), with one quiet line saying AI help was not available.

## Flow
1. Rules first (unchanged): `analyseUploads` reads every sheet.
2. If any sheet read nothing, or any line has no source, the page sends ONE request for that upload: per sheet, the first 25 non-empty rows (cells cut to 80 chars, at most 30 columns) and the unclear names (at most 60), plus the list of allowed sources (key and name) for this plan.
3. The server asks the model for JSON fixed by a schema: per sheet, the header row index and the column index of date, site, fuel/activity, quantity, unit, opening, closing, cost, notes; per unclear name, one source key from the list or none.
4. The server validates: indices inside the sent rows and columns; keys from the sent list only; anything else dropped.
5. The page re-validates against its own catalogue, rebuilds the unread sheets with the AI columns, and sets the AI-matched sources with confidence "check". Those lines are added like today's best guesses and listed under "added on a best guess" with an **AI** badge; one Undo removes the whole upload.
6. The layout the AI found is remembered by the existing layout memory, so the same sheet next month needs no AI call.

## Server (service/, FastAPI)
- `POST /v1/import/assist`, Bearer session required (same check as the estimator), per-user limit `IMPORT_ASSIST_PER_HOUR` (default 30), not counted against AI product estimates.
- Provider: the Gemini profile from `PCF_AI_PROVIDER` with `GEMINI_API_KEY`; none → 503 `assist_unavailable`.
- Identical requests are answered from an in-memory cache (no second call).
- Logs: user, sheets, model, token counts. Never cell contents, never the key.

## Privacy
The upload box says, in one line, that unclear headings, up to 25 sample rows and unclear names may be sent through the IINVTY server to Google's Gemini to recognise them. The owner's lawyer-written privacy notice should cover it (not written here).

## Out of scope
Detailed (column-by-column) import screen; PDFs and images; any AI arithmetic.

## Testing
pytest with a fake transport (valid answer, invented key dropped, out-of-range column dropped, not signed in → 401, limit → 429, no provider → 503, key never in errors). Vitest for applying an answer. Browser test with the service answer intercepted.
