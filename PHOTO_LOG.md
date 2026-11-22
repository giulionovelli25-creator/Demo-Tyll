# Photo capture: working log

Brief: "In Tyll, you don't type. You take a photo, check what Tyll read, and approve." Five features: requisition slip
(with requisitions and transfers), menu photo, recipe photo, receiving photos (scale, damage, label) and empty bottles photo.
Branch `feature/photo-capture`, made from `feature/delivery-whatsapp-margins` (e6866d3), the most recent of the listed
branches. Nothing is pushed to main, deployed, or connected to a real service.

This log is updated after every step so a fresh session can resume from it.

## Resume here

- Current step: 1 (thin slice), not started. See "Plan" below.
- Build: `export PATH=~/.local/share/node-lts/bin:/usr/bin:/bin:$PATH; unset PORT FORCE_COLOR; node node_modules/next/dist/bin/next build` (run again if it stops on SecurityFatalError).
- Preview: config `tyll-late` (port 3220, production build, public demo on).
- End to end: Chrome on this Mac over the DevTools protocol (`scripts/e2e-hero.mjs` is the pattern). Playwright is not installed: installing it is a download the owner has not approved, and its MCP server failed to connect this session.

## Section 2: what already exists

| Brief asks for | What exists (file) | How the photo features use it |
|---|---|---|
| Delivery note capture and sample notes | `components/stock/delivery-notes.tsx` (CaptureDrawer: samples, phone camera `capture="environment"`, upload matched to a sample and said so, confidence per line, low confidence highlighted, unreadable state, Confirm delivery); `lib/server/delivery-notes.ts` (`sampleNotes`, `readNote`, `confirmNote`); `public/samples/delivery-note-*.svg` | The shared capture and review pattern is built from this drawer, once, and the delivery note drawer moves onto it. Scale, damage and label photos are optional steps per line inside this same drawer. |
| "Difference" types and credit requests | `lib/domain/delivery-note.ts` (`findDifferences`, `DIFFERENCE_LABEL`: short delivery, missing item, substitution, extra item, price above agreed); `CreditRequest` with reminders after 1, 3, 7 days | "Short weight" and "Damaged" are added as difference types and go through the same credit requests, with the photo attached as evidence. |
| Weighted average cost | `lib/server/ingredient-prices.ts` (WAC from approved invoices and confirmed notes) | Requisitions are valued and charged at this cost. Recipe photos are costed at it. |
| Goods receipts | `PurchaseRequest.receipts` (`Receipt`, `ReceiptLine` with `batch`, `expiry`, `damaged`, `accepted`); `actOnRequest(..."receive")` | Label photo fills `batch`, `expiry` and a new `allergens`; damage fills `damaged`. |
| Expiry tracking | `lib/server/expiry.ts`: batches from deliveries (shelf life) and receipts (`useBy: "label"` when the receipt has an expiry) | A label photo's use-by date reaches Expiring soon through the receipt, marked as from the label. |
| Recipes, sub-recipes, ingredient prices | Recipes are fixed in `lib/data/catalog.ts` (`MENU_ITEMS[].recipe`); confirmed recipes for new dishes live in `menuSync.newDishes[].confirmed`. **No sub-recipes exist.** | Recipe photo creates a normal recipe (the same `confirmed` record, or a recipe override for an existing dish). Sub-recipes are added in the smallest form: a house sub-recipe (for example lemon butter sauce) costed from its own lines and used as one line in a dish. |
| Menu sync and "new dish needs a recipe" | `lib/server/menu-sync.ts` (Simphony demo connection at 06:00: price changes, archive, new dishes with a suggested recipe and standard cost, chef notified `menu-new-dish`); `components/stock/menu-sync.tsx` | Menu photo results go through the same records: prices, `archived`, `newDishes` with `needs_recipe`, and the same chef notice. |
| Margin alerts | `lib/server/margin.ts`, `lib/domain/margin-alerts.ts` (alert when a confirmed price rise costs a dish 3 points or more) | Unchanged; a menu photo price change updates margins on Recipes and costs. |
| Empty bottle scan and over pouring | `lib/domain/empties.ts` (`EmptyScan`, `withScans`, `scanningFrom`; Bar Azulejo scans since 17 days ago, Mercado since 9, simulated history), `lib/server/empties.ts`, `lib/server/pour.ts`, `components/drinks/empty-scans.tsx` | A crate photo saves one `EmptyScan` per bottle confirmed, with `method: "photo"`, for its outlet and shift, so it feeds the existing calculation. The shift is marked "Based on empty bottles photographed". |
| Main store and outlet stock | Stock levels is the main store position (`stockPosition`: last count + deliveries − usage − waste ± `Transfer`); outlet working stock from counts at close (`lib/data/outlet-stock.ts`); "Top up outlets from the main store" on To order | Requisitions issue stock as `Transfer` records out of the main store to the outlet, the same records the stock position already reads. |
| Transfers or requisitions | **Not built.** `Dataset.transfers` (five simulated moves, `generate.ts buildTransfers`) feed the stock position; nothing records a transfer on screen. THREE_FEATURES_REPORT says so. | Build requisitions and transfers first (one tab in Stock). The five simulated transfers are shown as history; the one with no request behind it is the "issued without a request" leakage example. |
| Reset mechanism and "How this is worked out" | `lib/server/story.ts` (`ensureHeroStory`, `resetHeroStory`, planted records, `story`/`planted` flags keep planted history out of stock), `/api/demo/story`, `StoryReset` in `components/shell/saved-changes.tsx`; `Section` "How this is worked out" rows | A second story module for the photo stories, each story reset on its own ("Reset this story" per story), and the same planted flags. |
| Roles | storekeeper (`purchase.receive`, `stock.count`), purchasing, chef (Head Chef in the demo), restaurant manager (Mercado, Sara Haddad), bar manager (Bar Azulejo, Karim Nassar, role `restaurant_manager`), employee staff, F&B director. Public demo roles: Purchasing, F&B Director, Head Chef, Financial Controller. | See decisions. |
| Quick action in the menu bar | One "Log waste" pill at the top of the sidebar; on phones Log waste is in the bottom bar | "Scan" sits next to it. |
| First visit hints, guided paths | `components/first-hint.tsx`; `components/shell/early-access.tsx` (Guided path, 6 steps; Purchasing tour, 3 steps) | One hint per feature; a separate "Photo tour", 5 steps. |
| Adapters | `lib/adapters.ts` (interfaces), `lib/server/adapters.ts` and `lib/server/integrations/*` (demo implementations), `DATA_SOURCES` on Settings | `ScanProvider` interface there, a demo implementation reading prepared results, and a `DATA_SOURCES` row saying it is simulated. |

## Decisions

1. **Branch base:** `feature/delivery-whatsapp-margins`, the most recent listed branch.
2. **Requisitions are transfers.** An issue writes `Transfer` records (out of the main store, into the outlet), the records the stock position already reads, so Stock levels follows. Planted history (the seeded finished examples) is flagged and stands in for moves the dataset already holds, so it moves no other number, as in the WhatsApp story.
3. **Tonic and gin are new stock items.** The dataset has no tonic or gin. They are added to the catalogue as bar items with no sales of their own, counted in the storeroom at the last full count (like housekeeping supplies), so they appear on Stock levels with a real main store figure and never enter the order plan.
4. **The partial issue is on tonic, not lemons.** The main store holds 117 lemons in the dataset (about 14 kg). Showing "only 2 kg available" would contradict Stock levels and move the order plan for lemons. The slip still asks for 3 kg of lemons (Tyll converts it to 24 lemons by a written rule, 8 a kilo, and highlights the conversion); the main store has 18 tonic, so the storekeeper issues 18 of 24 and the bar sees "6 tonic still to come".
5. **Handwriting font:** this Mac has no open licence handwriting font (only Apple and Microsoft fonts, which are not open licence), and downloading one needs the owner's approval. The sample images draw handwriting from a small single stroke alphabet written for this project (in `scripts/samples/`), with Inter and Noto Sans Arabic (both open licence, already in the project) for print.
6. **Bar Manager joins the public demo roles,** so the requisition and empty bottle stories can be shown from the bar. Purchasing stands in for the storekeeper, as the brief allows ("Storekeeper (or Purchasing)").

## Plan

1. Thin slice: ScanProvider and the shared capture pattern; requisitions and transfers with the slip photo; menu photo. Tests. Commit.
2. Recipe photo. 3. Receiving photos. 4. Empty bottles photo. 5. Scan quick action, hints, Photo tour, Arabic, failure states, polish. 6. Brutal review, report.

## Steps
