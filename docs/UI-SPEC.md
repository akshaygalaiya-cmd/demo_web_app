# Lloyds Wealth · UI spec (shared by web, Android, iOS and the /lloyds phone surface)

All four surfaces render the same screens, copy, data and test IDs. Change them together.

## Tokens

| Token | Value | Use |
|---|---|---|
| brand | `#006A4D` | buttons, links, active tab |
| brandDeep | `#024731` | header, log-on hero (gradient to brand) |
| accent | `#11B67A` | wordmark tile, total-wealth gradient end, success tick |
| page | `#F3F5F4` | screen background |
| card | `#FFFFFF`, radius 16 | cards |
| ink / soft / line | `#1D1D1B` / `#5F6B66` / `#E3E8E5` | text / secondary text / dividers |
| red / redBg | `#C8102E` / `#FDECEF` | platform failure card |

System font (SF Pro / Roboto). Phone frame 390×844.

## Screens

1. **Log on** — gradient hero with wordmark (green tile ◆ + "Lloyds" / "WEALTH"), headline "Your business wealth,
   in one place.", panel "Welcome back", identity card (avatar DO, Hartwell Engineering Ltd, Business ID
   LW-4821-0937), primary **Log on** (`log-on`), fine print "Demo app · synthetic data · not affiliated with Lloyds Banking Group".
2. **Home** (tab) — deep-green header (wordmark, avatar), "Good morning, Daniel", company; total-wealth gradient
   card "£1,284,516.20" (`total-wealth`) "▲ £18,402.77 (1.45%) this month"; **Ready to invest** card
   "£25,000.00 cash ready to invest", "Business Investment Account · LW Sustainable Global Equity Fund",
   **Review order** (`review-order`); "Your accounts" list (4 accounts).
3. **Invest** (tab) — holdings in BIA-20417 and "Explore funds" (3 funds with risk and OCF).
4. **Payments** (tab) — Corporate Cash Reserve, **Make a payment** (toast "Payments are not part of this demo"), 3 recent payments.
5. **More** (tab) — profile, relationship manager Priya Shah, failure-report mode, app version, **Log off** (`log-off`).
6. **Review order** — nav "‹ Home" / "Review order"; fund card (name, B Acc · GB00LW000207, pills "Risk 5 of 7",
   "OCF 0.32%"); rows From, Amount £25,000.00 (`order-amount`), Indicative price 248.15p, Estimated units
   10,074.55, Dealing charge £0.00, Settlement T+3; forward-pricing note; **Confirm order** (`confirm-order`), Cancel.
   - Platform failure card (`order-error`): "We couldn't place your order" / "Please try again later or contact your
     relationship manager." / `LWM-ORD-4031 · Ref: <requestId>` (`order-error-ref`) / Retry · Dismiss.
7. **Order placed** (`order-placed`) — green tick, "Order placed", fund name, rows Order (`order-id`), Amount,
   Estimated units, Settlement; **Done** (`done`).

## KID sheet (added by the LWM-ORD-4031 remediation)

Bottom sheet over Review order (`kid-sheet`):
- Title **Before you invest**
- "Please read the Key Information Document for {fundName} before you place this order."
- Document row: 📄 `{documentTitle}` / `Version {kidVersion}`
- `Risk indicator {riskIndicator} of 7` · `{costsSummary}`
- Checkbox **I have read the Key Information Document** (`kid-acknowledge`)
- Inline error (`kid-error`, red): "This document has been updated or has expired. Please review it again."
- Primary **Confirm and invest** (`kid-confirm`, disabled until ticked) · link **Cancel** (`kid-cancel`)
