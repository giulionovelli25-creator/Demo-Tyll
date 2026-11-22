# WhatsApp ordering, delivery note capture and margin alerts: log

Branch `feature/delivery-whatsapp-margins`, from `feature/radisson-feedback` (091e30e), the most recent of the listed branches. Nothing is pushed to main or deployed. No message, document or AI service is called: everything below is simulated and labelled.

**To resume:** read this log top to bottom; the last "Status" line says where work stopped.

## 2. What already exists (read before building)

Read: AUDIT_LOG.md, REPORT.md, MORNING_REPORT.md, FEATURE_REPORT.md, SIMPLIFY_REPORT.md, RADISSON_REPORT.md, RADISSON_LOG.md, git log.

| Needed | Exists | Where | This build |
|---|---|---|---|
| Order state machine, idempotent sending, safe retry | Yes | `lib/domain/dispatch.ts`, `sendPurchaseOrder` in `lib/server/procurement.ts` | Reuse: WhatsApp is one more channel through the same sending |
| Per supplier sending channel | Yes: email, portal, manual | `SupplierAccount.channel`, Suppliers > Edit | Add `whatsapp` |
| Supplier confirmations with a change to accept or decline | Yes, one answer per order, accepted or declined as a whole | `SupplierConfirmation`, `decideSupplierChange` | Extend: a WhatsApp reply becomes one "Proposed change" per value, each applied or kept on its own |
| Weighted average cost from invoices | Yes, approved invoices only | `lib/server/ingredient-prices.ts`, `approvedInvoiceLines` | Extend: a confirmed delivery note's prices count too (until its invoice is approved) |
| Goods receipts and "Received" | Yes | `actOnRequest` receive, `recordArrival` (one delivery record) | Delivery note confirmation fills the goods receipt through the same action |
| Supplier invoices and the three way match | Yes | `lib/server/finance.ts`, `matchFor` | Reuse for differences against the invoice |
| Credit requests | Yes, draft and sent (logged), from the three way match | `CreditRequest`, `draftCredit`, `sendCredit` | Extend: requested, reminder sent, credited, written off; reminders on a schedule; stop |
| Delivery history and supplier reliability | Yes | `lib/data/delivery-history.ts`, `lib/server/late-delivery.ts` | Untouched |
| Deliveries and invoices: "To query with suppliers" and "Credited" | Yes, a static figure | `components/stock/suppliers.tsx` | Replace the figure with one line: found, recovered, being chased |
| Recipes, prices, margins | Yes | Recipes and costs (tabs), `lib/domain/pricing.ts`, menu sync prices | Margin markers on affected dishes |
| Margin issues | Yes, a dish's margin down 2 points in the period, from sales | `lib/domain/issues.ts` (`margin` alerts) | Separate: a "Margin alert" from a confirmed price change, with options |
| Alerts feed and "Needs you today" | Yes | `lib/alert-feed.tsx`, `topAlerts` | One alert per feature at most |
| Reset | Yes: Settings > Demo data, per scope; guided path starts on a fresh copy | `lib/server/demo.ts` | Add "Reset this story" for these three steps only |
| "How this is calculated" pattern | Yes, a closed Section with a one line summary | Predictions, worked examples | Reuse for "How Tyll reads replies" |
| Roles | Purchasing Manager (u-buy), F&B Director (u-fnb), Head Chef (u-chef), Financial Controller (u-fc) in the public demo; Storekeeper (u-store, Ahmed Karimi) exists but is not in the public demo's switcher | `lib/data/catalog.ts`, `lib/domain/access.ts` | Storekeeper and Purchasing (`purchase.receive`) photograph and confirm notes |
| Playwright | Not installed | | Installing it means downloading packages and browsers, which needs the owner's approval. The end to end test runs on the Chrome already on this Mac through the same DevTools protocol the earlier screenshot scripts use (`scripts/e2e-hero.mjs`) |

**Main store to outlet transfers:** they exist only as simulated records in the dataset (`Transfer`, `OutletMovement`, used in the stock arithmetic). Recording a transfer on screen is not built ("In progress" in `docs/feature-checklist.md`). Not built here.

## 3. The demo before this build

Branch `feature/radisson-feedback`, clicked through as Purchasing, F&B Director, Head Chef and Financial Controller (the storekeeper is not in the public demo's switcher).

| # | Criterion | Before | Evidence |
|---|---|---|---|
| 1 | Removes manual work | 6 | Orders go out on their own and the supplier's answer is simulated, but a buyer still types differences from paper notes, chases credits by hand and finds margin damage only in period reports |
| 2 | "We need this" | 7 | Purchasing approval and sending are strong; the daily WhatsApp reality of small suppliers and the paper delivery note are missing |
| 3 | One story | 6 | Ordering, receiving and margins are separate screens with separate examples |
| 4 | Clear to use | 8 | Guided path and tabs; no delivery note flow to learn yet |
| 5 | No clutter | 8 | Five Overview cards, one item per page |
| 6 | Honest | 9 | Everything labelled simulated or estimate |
| 7 | Phone | 7 | Pages work on a phone; receiving is a typed form |
| 8 | Numbers reconcile | 9 | Checked across Overview, Deliveries, Orders |
| 9 | Replayable | 8 | Reset per scope and a fresh-copy guided path; no story-level reset |
| 10 | Polish, speed, accessibility | 8 | Pages ready in 0.11 to 0.14 s; some English left in Arabic |

**Load time before** (production build, F&B Director, two runs): Overview 114 and 124 ms, 12 requests; Deliveries 127 and 140 ms, 10; Orders 140 and 133 ms, 10; Recipes 131 and 129 ms, 11; Alerts 135 and 126 ms, 10.

## Decisions

1. **Hero pairing: Peixaria Atlântico and lobster tail, not salmon.** Salmon is 22% of Grilled salmon's price, so a 10% rise moves its margin by 2.2 points, under the 3 point threshold: no alert, no story. Lobster linguine uses 150 g of lobster tail: €85 to €98 a kilo (about 15%, the nearest to "about 10%" that gives the brief's "about 5 points") takes its margin down 5.0 points. The hero order is 12 kg of lobster tail and 10 kg of salmon; the reply is "only 8 kg lobster this week, price now €98/kg". The live reply (to apply on stage) is a 10% salmon rise, which stays under the threshold.
2. **Margins are worked out at the new price** (what the hotel pays from now on). Stock on hand stays at weighted average cost, which moves towards the new price as older stock is used; the explanation says so.
3. **End to end test on the Mac's Chrome**, not Playwright (see the table).

## 4.1 Thin slice: server (done)
- **Rules:** `lib/domain/reply-reader.ts` (English, Portuguese, Arabic; Arabic digits; decimals), `lib/domain/delivery-note.ts` (the five difference types, low confidence under 0.8), `lib/domain/margin-alerts.ts` (effect at the new price, threshold 3, grouping within 7 days, four options).
- **WhatsApp:** a fourth channel (`whatsapp`) through the same `sendPurchaseOrder` (idempotent, one reference); the order message and replies on `PurchaseRequest.thread`; `ReplyProposal` per value; `decideProposal` (Purchasing only, one tap each, kept with who and when); `replyAsPerson` for "Needs a person". Peixaria Atlântico, Hortas do Tejo and Mar Azul take orders on WhatsApp (`DATA_VERSION` 6).
- **Delivery notes:** four samples (`sampleNotes`), `readNote` (saves nothing), `confirmNote` (the goods receipt through the same receive action; the invoice record from the note when the supplier's is not in; a credit request per difference worth money, on the supplier's channel, reminders after 1, 3 and 7 days); `creditsFor` with found, recovered, being chased; `creditAction` (stop, resume, credited, written off). Confirmed notes count in the weighted average until the order's invoice is approved.
- **Margins:** `onPriceChange` (applied WhatsApp price, a note price accepted without a credit), `marginAlertsFor`, `decideMarginAlert` (F&B director only; a new selling price is a recommendation for the till; switching supplier changes the catalogue's preferred supplier), `saveThreshold`.
- **Story:** `lib/server/story.ts`, planted where its data is read; `resetHeroStory` removes only this story's orders (PR-LIS-0901 to 0908), their invoices, notes, credits, price changes, margin alerts and notices, and plants it again.
- **API:** `/api/delivery-notes`, `/api/credits`, `/api/margin-alerts`, `/api/demo/story`, and `reply-decide` and `reply-send` on `/api/purchasing/[id]`.
- **Test:** `three-features.test.ts`: the hero as planted; played live (apply, read, confirm, decide), reset, played again with the same numbers; reset touches nothing else.

## Status
Thin slice: server done and tested. Next: thin slice screens (order thread, delivery note drawer, margin alert), then the browser end to end script.
