# SDE — import-assistant (2026-12-22)

## What was built
- `service/import_assist.py`: request/response models with hard limits (5 sheets, 25 rows, 30 columns, 80-character cells, 60 names, 400 sources, extra fields refused); a fixed prompt; a JSON output schema whose source keys are an enum of the keys sent; `validate_answer` re-checks every column, header row and key; Gemini (REST, key in the `x-goog-api-key` header) and Anthropic callers; `ImportAssistant` with an LRU cache (256) and provider fall-through.
- `service/app.py`: `POST /v1/import/assist` (signed-in Bearer session; per-person limit `IMPORT_ASSIST_PER_HOUR`, default 30; 401/429/503 with plain messages). `/health` reports `import_assist_ready`.
- `frontend/src/import/autoImport.ts`: `analyseUploads(..., { help })` applies the answer only to sheets the rules read nothing from and to lines with no source; `helpRequestFor` builds the request (unread sheets first, at most 5); lines carry `sheetId` and `ai`.
- `frontend/src/import/detect.ts`: `HowFound` gains `'ai'`; `layoutWithMapping` builds a layout from a header row and column choice.
- `frontend/src/import/buildLines.ts`: `numberWithUnit` reads "1200 ltr" in one cell (only units `canonicalUnit` knows). This is used for every sheet, not only AI ones.
- `frontend/src/services/importAssist.ts`: calls the service with the signed-in session; any failure returns a reason, and the upload keeps the rules-only result. There is no key entry anywhere.
- `QuickUpload.tsx`: "AI is reading…" state, AI badge on lines, a count line, a quiet note when AI could not help, a privacy line in the upload box, and the AI-found layout remembered for next time.

## Deviations from plan
- Added `numberWithUnit`: without it, the AI's column answer could not read the commonest unclear layout ("1200 ltr" in one cell).
- Lines the AI did not touch keep their original `include` rule; only AI-named lines get the check-and-add rule.

## Tech debt
- The browser and the service each hold their own copy of the limits (25/30/60/5). They are documented in both places.
