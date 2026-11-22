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

## 4.1 Thin slice: screens and end to end (done)
- **Order page:** `components/forecast/whatsapp-thread.tsx`. The thread with timestamps and the PDF, each "Proposed change" with old and new value and the effect on the order total, "Apply change" and "Keep order as it is", "Needs a person" with a reply box, "How Tyll reads replies". The Next step box points to the reply while a change waits.
- **Deliveries and invoices:** `components/stock/delivery-notes.tsx`. Waiting deliveries, "Use a sample delivery note" (desktop) and "Photograph delivery note" (phone, rear camera), the note beside what Tyll read with confidence (low confidence highlighted and editable), differences with the sum behind each euro value, a credit request per difference (keep, skip or change the amount), the reminder schedule, "Confirm delivery". Failure states: unreadable, no matching order (choose the order), partial match.
- **"To query" replaced** by "Found with suppliers" with "recovered, being chased" beneath, and the Credit requests panel: "€X found, €Y recovered, €Z being chased", the list (top 4, Show all) with Stop chasing, Restart, Mark credited, Write off (reason required), and a table showing where each figure comes from.
- **Alerts:** `components/alerts/margin-alert.tsx` at `/alerts?margin=<id>`: cause, cost and margin before and after, the monthly effect with its sum, the threshold, four options with the margin each leaves, "Record decision" (F&B director only; the chef sees it read only).
- **Feed:** three new alert kinds, at most one alert each: Supplier reply (from the orders the feed already reads), Delivery note (deliveries due today without a receipt), Margin alert (a short list added to the existing `/api/menu` answer). No new request on page load.
- **"Reset this story"** in Settings, Demo data.
- **End to end:** `scripts/e2e-hero.mjs`, run twice from a reset: both runs pass, the same numbers, no console errors.

**Decisions taken in this step**
4. **The story does not move other stories' numbers.** Planting it first added the hero's 8 kg of lobster on top of the dataset's own fish deliveries, which created a new "Lobster tail: 10.99 kg more bought than used" case on the Overview and changed Predictions (lobster low to fine) and the expiry alert. The story's orders are now marked (`story`), their planted past receipts (`planted`) are left out of stock, batches and the bought against used check, and their open orders are not counted as on order; a delivery a person confirms during the demo counts like any other. A test pins that planting the story leaves plan, stock quantities, bought against used, expiring batches and flagged cases exactly as they were. The only figure that moves is stock value through the weighted average cost, because the confirmed €98 lobster price is the point of the story.
5. **The found line adds up to the cent with the Overview.** The server's three way check of dataset deliveries said €624 not asked for while the screens (which apply recorded receiving corrections) say a different figure in some states, so the line now takes the dataset part from the same client calculation as the Overview and only the delivery note and credit request part from the server. Found = recovered + being chased + not asked for (+ written off), shown under "Where these figures come from".
6. **The margin alert is not forced into the top three.** "Needs you today" keeps its rule (one from each area, red first), so the existing red alerts stay; the margin alert is in the list, in the bell, and opens from the guided path. Changing the ranking would move other stories.
7. **Sample images** are drawn SVG delivery notes in Portuguese (`public/samples`), labelled "Simulated sample"; the proxy lets `/samples/` through like `/brand/`.
8. **`DATA_VERSION` 7**, so stores built with the unmarked story are rebuilt.

## 5. Deepen each feature (done)
- **WhatsApp:** a WhatsApp option in Suppliers > Edit (the server checks for a number in international form); the supplier list says how each supplier takes orders. The reply reader now also accepts a confirmation with pleasantries ("Confirmed, thank you. See you tomorrow.") when it has no number, names no item and has no word that announces a change; "ok ok maybe less tmrw" still needs a person.
- **Delivery notes:** a sample note marked "The note for PO-…" when opened from a waiting delivery; links to `#notes` and `#credits` land on their panel; words printed on the note and supplier messages are never translated on screen.
- **Margins:** the threshold in Settings > Purchasing (F&B director only, 1 to 15 points, checked on the server); Recipes and costs marks a dish with a margin alert ("New price: 62.7% to 57.7%", or the decision once made), from the existing `/api/menu` answer.
- **Purchasing tour:** three steps on the guided path strip (Order sent on WhatsApp, Delivery note, Margin alert), each as the right role, started on a reset of this story only. Offered on the Overview's guided path line and in Settings > Demo data. No new menu item.
- **Translations:** German, Italian and Arabic for every new text (about 280 entries). Walked in Arabic with every drawer and state open; what is left untranslated on those pages was untranslated before this build (order receiving texts, supplier delivery days, some alert lines) and is listed in the report.
- **Tests:** `three-features-rules.test.ts`, 28 tests: reading replies in English, Portuguese (decimal comma) and Arabic (Arabic digits); confirmations; replies that need a person; nothing changes until a person applies it, one change kept and one applied; only purchasing applies, only the storekeeper or purchasing confirms a note, only the F&B director decides or sets the threshold; each difference type with its value; unreadable, no matching order, partial match, corrections, uploaded photos; reminders after 1, 3 and 7 days, stop and restart, credited, written off with a reason; a skipped price rise becoming the new price; margin effect, threshold, 7 day grouping, the four options, switching supplier and its reset. 622 tests pass.

## 6. Verification
- **End to end** (`scripts/e2e-hero.mjs`, the Mac's Chrome): two runs from "Reset this story", five steps each, the same numbers both times (found €1,290 to €1,377, €185 being chased, lobster linguine 5.0 points, €44.50 recommended), no console errors. Run after every build since the thin slice.
- **Screenshots:** `three-features-screenshots/`, 21 states at 1440 and 375 wide, English and Arabic (84 files): the proposed changes, the thread, a reply that needs a person, the found line, choosing a note, a note read with confidence, differences and credit requests, unreadable, partial match, no matching order, credit requests being chased, where the figures come from, the WhatsApp channel, Alerts, the margin alert and its options, the Recipes marker, the threshold, Reset this story, the Overview with the tour, the head chef's read only alert.
- **Found while checking, fixed:** a substitute line was listed as "Not on the order" (it is the substitution); the credit table was cramped on a phone (now one card per request); a Purchasing user opening a margin alert link made a refused request (the drawer now opens only for roles that see margin alerts).
- **Crawl:** 66 pages for each of F&B Director, Purchasing, Head Chef and Financial Controller: no console errors, no failed requests from this build. One older one remains: the Head Chef opening the Douro Cellars order link gets "not found" (the chef cannot see that order); it was there in the Radisson crawl too.
- **Roles:** 24 of 24 role switch checks pass.
- **Overview:** still five cards (Stock levels, Drinks not billed, Predictions, Orders, Supplier invoices). "€624 to query" on the Overview equals "€624 not asked for yet" on Deliveries.
- **Load time after** (F&B Director, two runs): Overview 112 and 117 ms, 12 requests (before 114 and 124, 12); Deliveries 138 and 125 ms, 11 requests (before 127 and 140, 10: the one new request carries the notes and credit requests); Orders 139 and 126, 10 (before 140 and 133, 10); Recipes 134 and 129, 11 (before 131 and 129, 11); Alerts 133 and 126, 10 (before 135 and 126, 10).
- **Other stories:** a test pins that planting the story leaves the order plan, stock quantities, bought against used, expiring batches, flagged cases and stock missing at counts exactly as they were. All 622 tests pass.

## 7. Brutal review
After scores (as a demo): 9, 9, 9, 9, 9, 10, 9, 10, 10, 9. Iterated on what the review found: margin options were radio buttons without arrow keys (now toggle buttons, `aria-pressed`); the note photo filled a phone screen (capped at 45% of the height). What keeps each 9 from 10 is in the report: simulated reading, the margin alert not forced into the F&B top three, a longer Deliveries page, the photo still large on a phone, older untranslated text.

## Status
Done. Report in THREE_FEATURES_REPORT.md. Nothing pushed or deployed.
