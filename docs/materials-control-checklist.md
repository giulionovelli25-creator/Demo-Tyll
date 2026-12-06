# What Materials Control did, and where Tyll stands

One page to hand over before the hotel group sends its own list of requirements. Each line says honestly where Tyll is
today: **Yes** (built and in the demo), **Partly** (built, with a limit stated), or **Not yet**. Written 6 December 2026.
The demo runs on simulated data for one fictional hotel.

## Purchasing

| Function | Tyll | Where, or what is missing |
|---|---|---|
| Suppliers with delivery days, cut-off, minimum order, payment terms | Yes | Purchasing, Suppliers |
| Catalogue per supplier: packs, units, agreed prices | Yes | Each pack converted to the unit counted (a case of 12 × 75 cl is 9 L) |
| Minimum and maximum per item and store | Yes | To order, Par levels |
| What to order, one order per supplier for the whole hotel | Yes | To order, built from stock, sales and expiry |
| Daily automatic orders, held for approval when a rule says so | Yes | Automatic ordering, with the reason written on the order |
| Approval by amount (accounting, F&B director, general manager) | Yes | Limits set on screen by finance or the GM; nobody approves their own order |
| Purchase order sent to the supplier | Partly | PDF by email, WhatsApp or the supplier's ordering system. In the demo, emails are prepared and logged, not sent |
| Supplier changes (quantity, price) answered on the order | Yes | Accept or keep, recorded in the order's history |
| Receiving against the order: part deliveries, damage, batch, use-by | Yes | Deliveries and invoices; stock goes up by what arrived |
| Invoice checked against order and delivery | Yes | Deliveries and invoices, Invoice approval (the Financial Controller) |
| Prices above the contract flagged | Yes | On the invoice, and again on the next order before it is sent |
| Credit requests chased until paid back | Yes | Deliveries and invoices |
| EDI with suppliers | Not yet | |

## Stock

| Function | Tyll | Where, or what is missing |
|---|---|---|
| Stock on hand by item, store and value | Yes | Stock levels |
| Several stores and outlets, transfers and requisitions | Yes | Stock levels, Requisitions and transfers, charged to the outlet |
| Stock take by area, on phone or tablet, with barcode scanner | Partly | Scanner and EAN codes built; camera scanning not yet tried on a real device |
| Variance against the system, in units and money | Yes | Stock takes and missing stock; nothing changes until a manager who did not count approves |
| Month-end report | Yes | Stock takes and missing stock, Month-end report, with CSV |
| Valuation: FIFO, weighted average or last purchase price | Yes | Chosen per hotel in Settings; every stock value says which |
| Batches and expiry, what to use first | Yes | Expiring soon: use first, a special, move to another outlet, staff meal |
| Waste and breakage with a reason | Yes | Log waste, on every page |

## Recipes, sales and cost

| Function | Tyll | Where, or what is missing |
|---|---|---|
| Menu items and prices from Simphony | Partly | Recipes and costs, and Connections. Runs on recorded Simphony responses in the documented format; a live link needs a Simphony test system |
| Recipes and house sub-recipes, cost per portion | Yes | Recipes and costs; a recipe photo can be read into lines |
| Sales used up against recipes, so stock falls with each sale | Yes | From the till data |
| Cost of sales, food and beverage, as a share of sales | Yes | Stock takes and missing stock, at the foot: Cost of sales: recipe cost, bought and waste. An estimate until month-end stock takes are approved |
| Bought against used | Yes | Stock takes and missing stock, Bought against used |

## Finance and control

| Function | Tyll | Where, or what is missing |
|---|---|---|
| Export to the accounting system | Partly | Orders, receipts and invoices as CSV and JSON files; no live accounting link |
| Roles and rights, checked on the server | Yes | Each role sees only what it may |
| Record of every change, with who and when | Yes | Settings, Audit trail |
| VAT on orders and invoices | Yes | Per hotel |
| Currencies AED and SAR, VAT for the UAE and Saudi Arabia | Partly | Built; the demo hotel is in euros |
| Cash on hand against cash sales | Yes | Revenue and reconciliation, Flagged transactions, Cash against sales |

## Group

| Function | Tyll | Where, or what is missing |
|---|---|---|
| Several hotels, each with its own suppliers, limits and currency | Partly | Settings are per hotel; the demo shows one hotel |
| One view across all hotels, central purchasing | Not yet | |
| Live Simphony interface | Not yet | Needs a Simphony test system to connect |

## How it runs

In any browser, on laptop, tablet or phone. Nothing to install. The quantities Tyll suggests come from fixed rules shown
on screen with their working, not from AI.
