---
name: lloyds-wealth-incident-fix
description: Lead playbook for a Lloyds Wealth app incident (LWM-ORD-4031 / any report from the /lloyds alert bridge). Reproduce in isolation, post a short RCA with a BEFORE/AFTER diagram, fan out remediation to three parallel child sessions (web on Linux, Android on Linux, iOS on macOS), then publish one HTML fix report with the parity matrix before and after. Use whenever an alert for service customer-lloyds-wealth starts a session.
---

# Lloyds Wealth cross-platform incident fix

You are the **lead** Devin. The alert came from the Lloyds Wealth app (the `/lloyds` phone surface in
event-driven-devin, or a native/web client) through `POST /api/lloyds/wealth/error`. The estate is:

| Layer | Repo | Child VM |
|---|---|---|
| Shared orders API + mobile web client | `akshaygalaiya-cmd/demo_web_app` (`backend/`, `web/`) | Linux |
| Android app (Kotlin/Compose) | `akshaygalaiya-cmd/demo_android` (`LloydsWealthApp/`) | Linux (Android SDK + emulator) |
| iOS app (SwiftUI) | `akshaygalaiya-cmd/demo_ios` (`LloydsWealthApp/`, `LloydsWealthKit/`) | **macOS** (Xcode + Simulator) |

The lead never edits client code itself: it owns reproduction, the RCA, orchestration and the report.

## Guardrails (all sessions)

- Never fire a real alert while testing: web `?reports=off`, Android `-PlloydsDisableFailureReports=true`,
  iOS `LLOYDS_DISABLE_FAILURE_REPORTS=1`. Leave the alert bridge's planted failure in event-driven-devin alone.
- The backend is the source of truth. Do **not** weaken, bypass or remove `backend/kid-disclosure.js`
  (CTL-WM-207) unless the RCA proves the backend is wrong; then stop and ask the user first.
- Keep the client identity contract (`source`, `service`, report payload keys) unchanged — see `AGENTS.md`.
- Synthetic data only. No secrets in code, logs, PRs or the report.

## 1. Read and reproduce (≈10 min)

1. Read `AGENTS.md`, `docs/SHARED-BACKEND-DEMO.md`, `docs/UI-SPEC.md` and `docs/QA-HANDOFF.md` in `demo_web_app`.
2. Note the alert facts: platform, `backendCode`, `backendStatus`, `backendRequestId`, `isin`, `amountPence`.
3. Reproduce without any alert:
   ```bash
   npm ci && npm test
   npm run build:web && npm run qa:web -- --expect failure   # screenshots in artifacts/web/
   npm run parity:contract                                    # backend half of P1–P5
   ```
4. Find the change that introduced the behaviour: `git log --oneline -- backend/` and `git show <sha> --stat`.

## 2. Post the RCA (before any fix)

Send one message (this is what the Slack thread shows) with exactly:

- **Three sentences**: what changed (release, commit, file, control), why every client fails, what the fix is and
  where (client vs backend).
- A BEFORE/AFTER diagram in a code block, e.g.
  ```
  BEFORE  app ─POST order £25,000 GB00LW000207─▶ orders API ─403 KID_ACKNOWLEDGEMENT_REQUIRED─▶ "We couldn't place your order"
  AFTER   app ─POST─▶ 403 + disclosure (kidVersion, token) ─▶ "Before you invest" sheet
          app ─POST + kidAcknowledgement{kidVersion, disclosureToken}─▶ 201 ─▶ Order placed ORD-77120
  ```
- The base SHAs you will fix from (backend/web, Android, iOS) and the parity scenarios P1–P5 below.

## 3. Fan out three parallel child sessions

Create all three children **in the same turn** (Devin child sessions, `notify_on_response=true`), one per
repo, on the VM listed above (`platform: "linux"` for web and Android, `platform: "macos"` for iOS). Use the
child prompt template in `docs/QA-HANDOFF.md` verbatim, filling in the RCA, base SHA and alert reference.
Each child must:

1. Branch `devin/lwm-ord-4031-<web|android|ios>` from the base SHA.
2. Capture **BEFORE** evidence at BASE (P1 red card with `LWM-ORD-4031 · Ref: …`) with reports disabled.
3. Implement the remediation contract below, add unit tests (P1–P4 incl. the P3 token-isolation test).
4. Run the platform test commands, then capture **AFTER** evidence for P1 (KID sheet + Order placed), P2, P4, P5.
5. Open a PR, run Devin Review on it, address or escalate findings.
6. Reply to the lead with the result block from `docs/QA-HANDOFF.md` (SHAs, PR, test output, P1–P5, screenshot attachments).

While children run, the lead answers their questions and does not touch their repos.

## Remediation contract (identical on every client)

When `POST /api/wealth/orders` answers `403` with `code: KID_ACKNOWLEDGEMENT_REQUIRED` and a `disclosure` object:

- It is **not** a platform failure: do not show the red card and do not send a failure report.
- Present the **"Before you invest"** sheet (`docs/UI-SPEC.md` § KID sheet) with `disclosure.documentTitle`,
  `Version {kidVersion}`, `Risk indicator {riskIndicator} of 7`, `costsSummary`, a checkbox
  "I have read the Key Information Document", primary **Confirm and invest** (disabled until ticked) and **Cancel**.
- Confirm resubmits the **identical** order plus `kidAcknowledgement: { kidVersion, disclosureToken }` using the
  token from *this* response only. Never cache, reuse or send a token for another fund/amount (P3).
- `403 DISCLOSURE_TOKEN_INVALID` keeps the sheet open, shows inline "This document has been updated or has
  expired. Please review it again.", swaps in the fresh `disclosure`, and unticks the box (P4).
- Cancel closes the sheet, places nothing, and leaves Review order as it was (P2).
- Test IDs (web `data-testid`, Android `testTag`, iOS `accessibilityIdentifier`): `kid-sheet`, `kid-acknowledge`,
  `kid-confirm`, `kid-cancel`, `kid-error`; existing: `order-placed`, `order-id`, `order-error`, `order-error-ref`.

## Parity scenarios

| ID | Scenario | Backend (`parity:contract`) | Expected on every client after the fix |
|---|---|---|---|
| P1 | Home → Review order → Confirm order → acknowledge KID | `403 → 201` | KID sheet, then **Order placed** with `ORD-…` |
| P2 | Cancel at the KID step | `403` | Sheet closes, no order (`GET /api/wealth/orders` unchanged), no red card |
| P3 | GB00LW000207 token reused for GB00LW000315 | `403 → 403 DISCLOSURE_TOKEN_INVALID` | Unit test: client never sends a token it was not issued for this order |
| P4 | Expired / invalid disclosure (`DISCLOSURE_TTL_SECONDS=1`) | `403 → 403 DISCLOSURE_TOKEN_INVALID` | Inline `kid-error`, fresh token, no red card, no report |
| P5 | Home / portfolio control | `200` | Total wealth £1,284,516.20 |

BEFORE the fix, P1 is FAIL (red card) on every surface, P2–P4 are N/A (no KID step exists) and P5 is PASS.

## 4. Final report

When all three children have replied:

1. Download their screenshots into `artifacts/<web|android|ios>/`.
2. Copy `docs/fix-report.example.json` to `artifacts/fix-report.json`, fill in every SHA, PR URL, device, test
   command, P1–P5 before/after result and open item. Report what was observed, not what was expected: a scenario
   that could not be run is `BLOCKED` with the reason in Open items.
3. `npm run report -- --input artifacts/fix-report.json --out fix-report.html` and attach `fix-report.html`.
4. Final message: one-line verdict, the three PR links, the parity matrix (before → after) and open items.
   Do not merge any PR.
