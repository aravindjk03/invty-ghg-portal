# Staff Engineer — settings-redesign
- Follow the ADR-001 tokens and layer scale.
- Sentence case throughout. Help text 12–13 px.
- Keep existing services: `authService`, `orgService`, `backupService`, `usePlan`, `useGHG`.
- Keep the test ids `plan-usage`, `team-card` and `invite-link`.
- Motion: framer-motion, 150–200 ms, honour `useReducedMotion`.
- Accessibility: `nav` + `aria-current`, a labelled region, focus to the heading on switch, dialogs via Modal.
