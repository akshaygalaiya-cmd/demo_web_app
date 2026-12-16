# QA handoff · child session template and result block

## Child prompt template (lead fills the `<…>` fields)

```
You are the <WEB|ANDROID|IOS> remediation child for Lloyds Wealth incident LWM-ORD-4031
(alert ref <reference>, backendRequestId <id>). Lead session: <lead session URL>.

Repo: akshaygalaiya-cmd/<demo_web_app|demo_android|demo_ios>, base SHA <sha>.
Shared backend: akshaygalaiya-cmd/demo_web_app @ <sha> — run it locally with `npm ci && npm start` (port 4010).

RCA (from the lead):
<three sentences + BEFORE/AFTER diagram>

Do, in order:
1. Read AGENTS.md in your repo and in demo_web_app: docs/UI-SPEC.md, docs/QA-HANDOFF.md, and
   .agents/skills/lloyds-wealth-incident-fix/SKILL.md § "Remediation contract" and § "Parity scenarios".
2. Branch devin/lwm-ord-4031-<platform> from the base SHA.
3. BEFORE (at BASE, failure reports disabled): reproduce P1 and screenshot the red card with LWM-ORD-4031 · Ref.
4. Implement the remediation contract exactly (copy, test IDs, behaviour). Backend unchanged.
5. Unit tests for P1–P4 (P3 = token isolation). Run the platform test commands from your AGENTS.md.
6. AFTER (at FIX): screenshot the KID sheet, Order placed, and run P2, P4 (DISCLOSURE_TTL_SECONDS=1), P5.
7. Open a PR, run Devin Review, fix or escalate findings. Do not merge.
8. Reply to the lead with the result block below and attach every screenshot.
```

## Result block (child → lead)

```json
{
  "platform": "web|android|ios",
  "repo": "akshaygalaiya-cmd/…",
  "base": "<sha>",
  "fix": "<sha>",
  "pr": "https://github.com/…/pull/N",
  "device": "Chrome 390×844 | Pixel 6 emulator API 34 | iPhone 16 Simulator iOS 18",
  "tests": "<command> → <N passed>",
  "parity": {
    "before": { "P1": "FAIL", "P2": "N/A", "P3": "N/A", "P4": "N/A", "P5": "PASS" },
    "after":  { "P1": "PASS", "P2": "PASS", "P3": "PASS", "P4": "PASS", "P5": "PASS" }
  },
  "network": { "P1": "403 → 201", "P2": "403", "P4": "403 → 403 DISCLOSURE_TOKEN_INVALID" },
  "screenshots": { "before": "<attachment>", "verification": "<attachment>", "after": "<attachment>" },
  "openItems": []
}
```

## Platform commands

| Platform | Tests | Run without alerts | Screenshots |
|---|---|---|---|
| Web | `npm test` | `npm run build:web && npm start` → `http://127.0.0.1:4010/?reports=off` | `npm run qa:web -- --expect failure` (BASE) / `--expect success` (FIX) |
| Android | `./gradlew :LloydsWealthApp:testDebugUnitTest` (JDK 17) | `make run` (API `http://10.0.2.2:4010`, reports forced off) | `scripts/qa-android.sh` · `EXPECT=success scripts/qa-android.sh` |
| iOS | `swift test --package-path LloydsWealthKit` · `make test` | `LLOYDS_DISABLE_FAILURE_REPORTS=1 make run` | `xcrun simctl io booted screenshot <file>.png` |
