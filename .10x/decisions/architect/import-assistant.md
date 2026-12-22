# Architect: import-assistant
Components: `service/import_assist.py` (schemas, prompt, Gemini JSON call, validation, cache, limiter) + route in `service/app.py`; `frontend/src/services/importAssist.ts` (fetch, timeout 25 s, null on any failure); `frontend/src/import/assist.ts` (build request, apply answer); `QuickUpload.tsx` (status, badge, notice). Boundaries and failure modes in ADR-003.
