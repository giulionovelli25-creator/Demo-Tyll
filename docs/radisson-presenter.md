# Click script for Michael (the full demo)

About 20 minutes. Grand Hotel Lumière, Lisbon, prices in euros. Everything is simulated data; nothing reaches a real supplier or system.

**The one sentence.** "Tyll builds the supplier order from stock, sales and expiry, gets the approvals, sends the PO, and checks the delivery and the invoice, so you buy less waste and spend less time chasing paperwork."

Every page says what it does in one line under its title, and the same line shows when you hover a menu item. If you lose the thread, read that line out.

## Before the meeting

1. Start the server with launch config `tyll-original-radisson` and open http://localhost:3290. It holds the business date on the most recent Saturday (`TYLL_DEMO_DATE=last-saturday`), so the story below reads as written whatever day you meet. The date shows at the foot of the menu.
2. Open each page once, so they load instantly.
3. Check the stories: Orders has an **Automatic** order from Mercearia Lusa waiting; Stock takes has one waiting for approval. If either is missing: Settings, Demo data and tours (at the foot), reset purchasing and stock records.
4. Hand over `docs/materials-control-checklist.md` at the start: what Materials Control did and where Tyll stands, line by line.

## The easy way: the Full story tour

Overview, **Full story** in the tour strip (or Settings and help, **Full story tour**). It resets the demo, then walks the 11 steps below in order, switching role for you; each step says what the page shows, with Next and Back. Use it to rehearse, or to present without hunting for pages.

## Open (30 seconds)

"When we spoke with your franchise team, Adam asked five things we could not show then. Each one is on screen today: purchase orders raised, approved and sent from Tyll; the menu taken from Simphony; expiry tracked by batch; a stock take that shows the variance before anything changes; and it runs in a browser, nothing to install."

Ask: "How do you build tomorrow's order today, and how long does it take?"

## The purchasing loop (start as the F&B Director)

| # | Click | Show | Say |
|---|---|---|---|
| 1 | Overview | Stock levels card: 2 critical. Predictions card: 2 to approve | The hotel on one screen. Two items are critical; two automatic orders wait for a check. |
| 2 | Role picker: **Purchasing Manager**, then Purchasing, **To order** | Supplier rows with delivery day, cut-off and minimum; "14 more covered by open orders"; the brioche note "Use first: 139 units expires tomorrow" | One order per supplier for the whole hotel. What this morning's automatic orders cover is not ordered twice. Expiring stock is used before buying more. |
| 3 | **Orders**, the Automatic order from Mercearia Lusa | "Why it waits"; the brioche line; Preview the PDF | Built at 06:00 by the rules, nobody typed it. It waits for a written reason: brioche keeps 3 days and this covers 4. On the brioche line: last invoiced above the agreed price. |
| 4 | Same order: **Approve**, then **Approve as … (demo)** until sent | Status history; the supplier's reply | Approval by amount; nobody approves their own order. The PO goes with its PDF. The supplier can only send 56 kg of butter: **Accept the change**. |
| 5 | Same order: **Record the delivery** (216 brioche buns), then **Deliveries and invoices** | "Partly received"; yesterday's meat 4 kg short but invoiced in full | Stock goes up by what arrived, not what was ordered. Differences are found at the door and the credit is chased. |
| 6 | On Deliveries and invoices: **See the invoices as the Financial Controller** | Invoice approval; Mercearia Lusa DRY invoice, €180 | Invoices are checked by accounting, against order and delivery. The brioche price flagged on the order shows up here too. |

## Stock (as the F&B Director: role picker)

| # | Click | Show | Say |
|---|---|---|---|
| 7 | Stock and waste, **Stock levels**, Show all items, an item | Waste since the last count; Units: bought, counted, used | Every movement of an item, and how it is bought, counted and used in recipes. |
| 8 | **Expiring soon** | The first batches and what to do with each | "Bacon expires tomorrow, put a special on": it is here. |
| 9 | **Stock takes and missing stock** | The take waiting for approval; Month-end report (November, approved); Cost of sales at the foot | Expected against counted, in units and money; nothing changes until a manager who did not count approves. Cost of sales for food and beverage, with CSV. |
| 10 | **Recipes and costs** | "Menu synced from Simphony at 06:00", 2 new dishes | The menu comes from Simphony each morning; a new dish is flagged until it has a recipe. |

## Systems and control

| # | Click | Show | Say |
|---|---|---|---|
| 11 | Settings and help, **Connections** | Connecting your Simphony: a recorded check beside what Tyll reads, and the four steps to connect; then the data mapping and Finance export | "Here is exactly what we read from Simphony. Give us a sandbox account and we connect it." A demo connection on recorded responses. |
| 12 | **Settings** | Purchasing: valuation, VAT, approval limits | As the Financial Controller or GM, the approval limits can be changed here; orders follow them from their next step. |
| 13 | Revenue and reconciliation, **Flagged transactions** | Cash against sales; a meal with no drink | Cash against cash sales per shift; bills that look wrong, flagged from the sales alone. To check, never an accusation. |

## Close

Overview, **Money saved**, then **Tyll value this year**: under **For your hotel**, type Michael's monthly food and beverage purchases and the estimate for his hotel appears, every assumption listed. Ask: "Which of these would you want running first at your hotel?"

## If asked

- **Connected to our Simphony?** No. Recorded Simphony responses in the documented format; connecting needs a sandbox account.
- **Real emails to suppliers?** No. Every email is logged with its PDF; supplier replies are simulated.
- **AI?** No. Fixed rules, shown on screen with their working.
- **Several hotels?** Settings are per hotel (suppliers, limits, currency, VAT); the demo shows one hotel. A group view is not built yet.
- **Web or desktop?** Any browser, laptop, tablet or phone.
