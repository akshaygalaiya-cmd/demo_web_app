# demo_web_app · Lloyds Wealth (shared backend + mobile web client)

Synthetic Lloyds Wealth estate used by the event-driven Devin `/lloyds` demo. Not affiliated with Lloyds Banking Group.

- `backend/` — shared orders API (Express, port 4010). See `docs/SHARED-BACKEND-DEMO.md`.
- `web/` — React/Vite mobile web client, served by the backend from `web/dist`.
- `scripts/` — `parity-contract.mjs` (backend P1–P5), `qa-web.mjs` (headless Chrome flow + screenshots),
  `fix-report.mjs` (HTML fix report).
- `.agents/skills/lloyds-wealth-incident-fix/SKILL.md` — lead playbook for an LWM-ORD-4031 alert.
- Sibling apps: `akshaygalaiya-cmd/demo_android`, `akshaygalaiya-cmd/demo_ios`. Keep screens, copy, data and test
  IDs in sync with `docs/UI-SPEC.md`.

```bash
npm ci
npm test
npm run build:web && npm start            # http://127.0.0.1:4010/?reports=off
npm run qa:web -- --expect failure        # BASE; --expect success after the fix
npm run parity:contract
```

## Client identity contract

`web/src/reporter.js` reports platform failures with exactly: service `customer-lloyds-wealth`, source
`lloyds-wealth/web`, release `lloyds-wealth-web@<version>`, endpoint `POST /api/lloyds/wealth/error` on the
alert base URL. Remediation work must not change these values or the payload keys.

## Reproduction safety

Reporting is off unless an alert base URL is configured (`VITE_LLOYDS_ALERT_BASE_URL` or localStorage
`lloydsWealth.alertBaseURL`). Always add `?reports=off` when one is configured and you are not intentionally
demonstrating the alert chain. Validation errors (400/422) stay inline and are never reported.

`backend/kid-disclosure.js` (CTL-WM-207) is correct behaviour, and the web client intentionally does not handle
`KID_ACKNOWLEDGEMENT_REQUIRED` yet (the planted LWM-ORD-4031). Only add the KID step when the remediation task asks for it.
