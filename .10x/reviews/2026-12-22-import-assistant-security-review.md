# Security review — import assistant (2026-12-22)

- **No user key:** the provider key stays in Render env on the AI service. The browser sends only the signed-in session token; the request model refuses extra fields such as `api_key` (tested).
- **AuthN and abuse:** signed-in only (trial and offline sessions are refused in the browser and get 401 on the server); per-person sliding limit of 30 an hour; payload limits enforced server-side.
- **Prompt injection:** cell text is labelled as data in the prompt. The output is schema-limited (integer columns, a source enum of the sent keys) and then re-validated on the server and again in the browser. The AI can only choose columns and catalogue keys and never supplies a number, so injected text cannot change a quantity or factor.
- **Data sent:** up to 25 rows of an unclear sheet and up to 60 unrecognised names go to Gemini through the server. This is disclosed in the upload box. The lawyer-written privacy notice must cover it (open item for the owner).
- **Logs:** counts and the provider name only; no cells, names or keys. The key goes in a header, never in the URL, and is never echoed in errors (tested).
- Secret scan of the diff: clean.
