# Shared backend · Lloyds Wealth orders API

`backend/` is the only backend of the Lloyds Wealth estate. The web client (`web/`), the Android app
(`akshaygalaiya-cmd/demo_android`) and the iOS app (`akshaygalaiya-cmd/demo_ios`) all call it.

```bash
npm ci
npm start                 # http://127.0.0.1:4010 (LLOYDS_WEALTH_PORT to change)
DISCLOSURE_TTL_SECONDS=1 npm start   # short-lived disclosure tokens for P4
```

Android emulator reaches it at `http://10.0.2.2:4010`, the iOS Simulator at `http://127.0.0.1:4010`.

## Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/api/wealth/portfolio` | client, accounts, holdings, `readyToInvest`, payments |
| GET | `/api/wealth/funds` | 3 funds; `kidRequired`, `kidVersion` |
| GET | `/api/wealth/orders` | orders placed since start (P2 evidence) |
| POST | `/api/wealth/orders` | `{ accountId, isin, side: "BUY", amountPence, channel, kidAcknowledgement? }` |

Every response carries `requestId` (also `X-Request-Id`).

## POST /api/wealth/orders responses

| Status | `code` | When |
|---|---|---|
| 201 | — (`success: true`, `order`) | accepted |
| 400 | `INVALID_ORDER` | malformed body (inline on clients) |
| 422 | `INSUFFICIENT_CASH` | amount above account cash (inline on clients) |
| 403 | `KID_ACKNOWLEDGEMENT_REQUIRED` | KID fund without `kidAcknowledgement`; body has `disclosure` |
| 403 | `DISCLOSURE_TOKEN_INVALID` | token unknown, reused, expired, bound to another order, or stale `kidVersion`; `reason` + fresh `disclosure` |

`disclosure` = `{ isin, fundName, kidVersion, kidUrl, documentTitle, riskIndicator, costsSummary,
acknowledgementField: "kidAcknowledgement", token, expiresInSeconds, control }`.

## History

- **26.11** — orders accepted directly.
- **26.12** — `backend/kid-disclosure.js`, control CTL-WM-207 (pre-trade KID disclosure). The clients were not
  updated in the same release, which is the planted LWM-ORD-4031 incident.
