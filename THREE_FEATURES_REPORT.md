# WhatsApp ordering, delivery note capture and margin alerts: report

Branch `feature/delivery-whatsapp-margins` (from `feature/radisson-feedback`). Nothing was pushed to main, deployed, or connected to a real service. The working notes are in `THREE_FEATURES_LOG.md`.

## The story in one paragraph

An order goes to Peixaria Atlântico on WhatsApp. The supplier replies "only 8 kg, price now €38.50", and Tyll turns each value into a proposed change that purchasing applies with one tap. The fish arrives. The storekeeper photographs the delivery note. Tyll finds 1 kg of salmon missing and lobster charged above the agreed price (€87 in all) and sends the credit requests, which are then chased on a schedule anyone can see. The lobster price rise takes Lobster linguine down 5 points of margin (about €238 a month), and the F&B director chooses what to do about it.

## What already existed, and what I extended

| Already there | What I did |
|---|---|
| Sending approved orders by email, portal or phone, with safe retries | Added WhatsApp as a fourth channel, through the same sending |
| A supplier's answer, accepted or declined as a whole | Each value in a WhatsApp reply becomes its own proposed change, applied or kept on its own |
| Receiving a delivery by typing it in | Photograph the delivery note (or use a sample). Confirming it fills in the same goods receipt |
| Credit requests drafted from the three way check | Credit requests from delivery notes, with reminders after 1, 3 and 7 days until credited, written off or stopped |
| Average cost from approved invoices | Confirmed delivery notes count too, until the invoice is approved |
| "To query with suppliers" as one figure | One line: found, recovered, being chased, with the list behind it |
| Margin changes visible only in period reports | A margin alert as soon as a confirmed price rise costs a dish 3 points or more |

## How to present it in 5 minutes

Start: **Settings › Demo data › Reset this story** (or, on the Overview, click **Purchasing tour, 3 steps**, which resets the story and walks you through the three steps below).

1. **WhatsApp reply** (Purchasing), `/forecast?tab=approvals&request=PR-LIS-0902`
   - The Next step box says "The supplier proposed 2 changes on WhatsApp". Click **Go to the reply**.
   - Show the thread and the two proposed changes. Each card shows the old value, the new value and the effect on the order total.
   - Click **Apply change** on both. Salmon goes from 12 kg at €35 to 8 kg at €38.50. Point out the line "both applied by Nadia Rahman".
   - Open **How Tyll reads replies**: fixed rules, no AI, in three languages.
2. **Delivery note** (Purchasing), `/deliveries`
   - Under Delivery notes, click **Check delivery note** for Peixaria Atlântico, then the card marked **The note for PO-LIS-0903**.
   - Show the photo beside what Tyll read. The lobster line is highlighted as low confidence.
   - Show the two differences: a short delivery (€35.00) and a price above the agreed one (€52.00). Each shows its sum.
   - Click **Confirm delivery**.
   - The Credit requests panel now reads "€1,377 found, €568 recovered, €185 being chased", with Stop chasing in one tap.
3. **Margin alert** (switch to F&B Director), `/alerts?margin=first`
   - Lobster linguine is down 5.0 points (62.7% to 57.7%), about €238 a month less.
   - There are four options, each with the margin it leaves.
   - Choose **Raise selling price** (€39.00 to €44.50) and click **Record decision**. It is recorded as a recommendation for the till: Tyll does not change the till.
   - Then show **Stock › Recipes and costs**, where the dish carries its before and after marker.

**Supporting cases, if asked:**
- A Portuguese reply that was kept: PR-LIS-0904.
- An Arabic reply that was applied: PR-LIS-0905.
- An unreadable reply, "Needs a person", with a reply box: PR-LIS-0906.
- A credit recovered by email (PR-LIS-0907) and one agreed on WhatsApp (PR-LIS-0908), both in the Credit requests list.
- Two small house wine rises within a week grouped into one alert (Other margin alerts, in the drawer).

To replay it, use **Reset this story** again. It touches nothing else in the demo.

## The three features

| Feature | What it does | Who uses it | Where |
|---|---|---|---|
| **WhatsApp ordering** | Orders go out on WhatsApp with the PDF. Replies are read into proposed changes, applied one tap at a time. Unreadable replies go to "Needs a person" with a reply box. | Purchasing applies changes and sets each supplier's channel. Others see the thread. | The order page (Orders); Suppliers › Edit for the channel |
| **Delivery note capture** | Photograph the note (phone camera) or use a sample note. Tyll shows what it read, with confidence, and the differences in euros. Confirm delivery updates stock, the goods receipt, the invoice record and the average cost, and sends the credit requests. Each request can be edited or skipped first. | The storekeeper or purchasing confirms. Purchasing stops, credits or writes off requests. | Deliveries and invoices |
| **Margin alerts** | A confirmed price rise is worked through every recipe. A dish losing 3 points or more gets one alert, with the cause, the monthly cost and four options. | The F&B director decides and sets the threshold. The head chef sees the same alert. | Alerts (and the bell); Recipes and costs markers; Settings › Purchasing |

These live inside pages that already existed. There are no new menu items, no new pages and no new Overview card, and each feature has at most one alert in the feed.

## Scores, before and after (as a demo)

| # | Criterion | Before | After | Why |
|---|---|---|---|---|
| 1 | Removes manual work | 6 | 9 | No more typing differences from paper, chasing credits by hand or finding margin damage a month late. Not 10 because the reading is simulated. |
| 2 | "We need this" | 7 | 9 | WhatsApp suppliers and paper delivery notes are the daily reality the RFP described. |
| 3 | One story | 6 | 9 | One supplier and one lobster price carry all three steps, and the tour links them. Not 10: the margin alert sits in the full Alerts list, not in the F&B director's top three, because the existing red alerts rank first and I did not change that rule. |
| 4 | Clear to use | 8 | 9 | First-visit hints, "How this is worked out" on every figure, and a 3-step tour. |
| 5 | No clutter | 8 | 9 | Nothing new in the menu. Deliveries and invoices is a longer page (delivery notes and credit requests). |
| 6 | Honest | 9 | 10 | Every message, reading and reminder is labelled simulated. An uploaded photo says it was matched to a sample. |
| 7 | Phone | 7 | 9 | The rear camera opens from the phone, and credit requests are cards. The note photo is still tall on a small screen. |
| 8 | Numbers reconcile | 9 | 10 | Found = recovered + being chased + not asked for, and "not asked for" equals the Overview's "€624 to query". Pinned by tests. |
| 9 | Replayable | 8 | 10 | Reset this story, the tour, and a browser test that plays the story twice. |
| 10 | Polish, speed, accessibility | 8 | 9 | No slowdown, and all new text is in German, Italian and Arabic. Some older order-page text was already in English only. |

## Load time, before and after

Production build, F&B Director, two runs each.

| Page | Before | After |
|---|---|---|
| Overview | 114 and 124 ms, 12 requests | 112 and 117 ms, 12 requests |
| Deliveries and invoices | 127 and 140 ms, 10 requests | 138 and 125 ms, 11 requests (the one new request carries notes and credit requests) |
| Orders | 140 and 133 ms, 10 requests | 139 and 126 ms, 10 requests |
| Recipes and costs | 131 and 129 ms, 11 requests | 134 and 129 ms, 11 requests |
| Alerts | 135 and 126 ms, 10 requests | 133 and 126 ms, 10 requests |

The feed's new alerts ride on answers the page already fetched, so first load makes no new requests.

## Main store transfers

They exist only as simulated records in the dataset, used in the stock arithmetic. Recording a transfer on screen is not built, and this work did not build it.

## Decisions I made

1. **Lobster, not salmon, is the margin story.** A 10% salmon rise moves Grilled salmon by only 2.2 points, under the threshold. Lobster at €85 → €98 a kilo moves Lobster linguine by 5.0 points.
2. **Margins are worked out at the new price.** That is what the hotel pays from now on. Stock already on the shelf stays at its average cost.
3. **The story doesn't move any other story.** At first, planting it created a false "lobster bought but not used" case and changed Predictions. The story's past deliveries now stand in for ones the dataset already holds. A test pins that stock, Predictions, expiry, bought against used, flagged cases and stock missing at counts are unchanged. Deliveries a person confirms during the demo count normally.
4. **The found line uses the same calculation as the Overview,** so the figures match to the euro.
5. **The margin alert is not forced into "Needs you today".** The ranking rule (red first, one per area) is unchanged.
6. **The browser test uses the Chrome already on this Mac,** not Playwright. Installing Playwright means a download you have not approved.
7. **Confirmations with pleasantries count as confirmations.** "Confirmed, thank you. See you tomorrow." no longer goes to a person. "ok ok maybe less tmrw" still does.
8. **Words printed on notes and messages from suppliers are never translated on screen.** They show exactly as written.

## What is simulated, and what the real version needs

- **WhatsApp:**
  - Simulated: no message is sent or received. The replies are planted.
  - Real: the WhatsApp Business API (a Meta business account, an approved number and message templates), plus a webhook to receive replies.
- **Reading replies:**
  - Real already: Tyll's own fixed rules, in English, Portuguese and Arabic.
  - Real version: a wider vocabulary per supplier.
- **Reading delivery notes:**
  - Simulated: the demo reads its four sample notes only. A real photo is matched to the sample for the chosen order, and the screen says so.
  - Real: a document reading service (OCR with table extraction, for example Azure Document Intelligence, Google Document AI or AWS Textract). People would still confirm low-confidence lines, exactly as on screen.
- **Credit requests and reminders:**
  - Simulated: logged, not sent. Reminders are worked out when the page is opened.
  - Real: a daily scheduled job and the email or WhatsApp connection.
- **Selling prices:** a "raise selling price" decision is a recommendation. Changing the till would need the POS (Simphony) write access the demo does not have.

## Not finished, or worth knowing

- Some older text on the order page, in supplier delivery days and in a few alert lines was English-only before this build, and still is in Arabic, German and Italian.
- The storekeeper role is not in the public demo's role switcher, so in the demo Purchasing confirms delivery notes. The storekeeper can confirm them too (this is tested).
- On a phone, the delivery note photo takes about half the screen before what Tyll read.
- Older issue, not from this build: the head chef opening the Douro Cellars order link gets "not found".

## Checks run

- **Type check, lint, 622 unit tests and build** after every step. 28 of the tests are new, for these features' rules.
- **The browser test** (`scripts/e2e-hero.mjs`) played the whole story twice from a reset. Both runs passed with the same numbers and no console errors.
- **Every page** was crawled for four roles, 66 pages each. The only error was the older head chef link above.
- **Role switching:** 24 of 24 checks passed.
- **Screenshots** of 21 states, at 1440 and 375 wide, in English and Arabic, are in `three-features-screenshots/`.

## How to run the branch locally

```bash
git checkout feature/delivery-whatsapp-margins
export PATH=~/.local/share/node-lts/bin:$PATH; unset PORT FORCE_COLOR
node node_modules/next/dist/bin/next build   # run it again if the first run stops on the known SecurityFatalError
node node_modules/next/dist/bin/next start -p 3220
node scripts/e2e-hero.mjs --runs 2           # optional: plays the story twice in Chrome
```
