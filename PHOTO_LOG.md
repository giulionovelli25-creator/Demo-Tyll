# Photo capture: working log

Brief: "In Tyll, you don't type. You take a photo, check what Tyll read, and approve." Five features: requisition slip
(with requisitions and transfers), menu photo, recipe photo, receiving photos (scale, damage, label) and empty bottles photo.
Branch `feature/photo-capture`, made from `feature/delivery-whatsapp-margins` (e6866d3), the most recent of the listed
branches. Nothing is pushed to main, deployed, or connected to a real service.

This log is updated after every step so a fresh session can resume from it.

## Resume here

- Done. All six steps are committed; see PHOTO_REPORT.md.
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
6. **Sample photos are SVG drawn by the project** (`lib/server/scan/art.ts`, `hand.ts`), served by `/api/scan/sample/<id>` and shown inline, so printed text uses the page's Inter. Several show the business date (label use-by dates, slip dates) or a shift's bottles, which move with the demo date: a fixed picture would show a stale date tomorrow. Each is small (about 20 to 60 KB) and loads only when a capture drawer opens.
7. **An uploaded photo is not kept.** The demo cannot read it, so the record keeps the sample it was matched to, and the screen says so. A real provider would keep the original photo with the record.
8. **Bar Manager joins the public demo roles,** so the requisition and empty bottle stories can be shown from the bar. Purchasing stands in for the storekeeper, as the brief allows ("Storekeeper (or Purchasing)").

## Plan

1. Thin slice: ScanProvider and the shared capture pattern; requisitions and transfers with the slip photo; menu photo. Tests. Commit.
2. Recipe photo. 3. Receiving photos. 4. Empty bottles photo. 5. Scan quick action, hints, Photo tour, Arabic, failure states, polish. 6. Brutal review, report.

## Steps

### Before (section 3)

Timings, production build, F&B Director, first page load, two runs (ms, API requests):

| Page | Run 1 | Run 2 |
|---|---|---|
| Overview | 307, 12 | 229, 12 |
| Stock levels | 245, 12 | 367, 12 |
| Recipes and costs | 148, 11 | 179, 11 |
| Deliveries and invoices | 159, 11 | 158, 11 |
| Over pouring | 182, 11 | 160, 11 |

Scores before (out of 10):

| # | Criterion | Before | Evidence |
|---|---|---|---|
| 1 | Removes typing | 4 | Only the delivery note can be photographed. Requisitions do not exist; menus, recipes, labels, weights and empties are typed or simulated. |
| 2 | Cuts leakage | 5 | Delivery differences are chased; stock moved to outlets is untracked (five simulated transfers, one with no request behind it); bottles opened are simulated or scanned one by one. |
| 3 | One system | 6 | One capture flow (delivery notes); the rest has no capture at all. |
| 4 | Clear to use | 8 | Hints, "How this is worked out", tours. |
| 5 | Phone | 7 | The delivery note opens the rear camera; nothing else does. |
| 6 | Demoable on a laptop | 8 | Sample delivery notes only. |
| 7 | Honest | 9 | Everything simulated is labelled. |
| 8 | No clutter | 8 | Organisation is clean after the simplify pass. |
| 9 | Numbers reconcile, replayable | 9 | Three way check and credit requests reconcile; stories reset. |
| 10 | Polish, speed, accessibility | 8 | Fast; some English-only text in Arabic. |

### Step 1: thin slice (done)

- `ScanProvider` in `lib/adapters.ts` with `DemoScanProvider` (`lib/server/scan/demo-provider.ts`) reading prepared results (`lib/server/scan/samples.ts`); a `DATA_SOURCES` row says it is simulated.
- Shared capture and review pattern, `components/scan/capture.tsx`: `CaptureStart` (Take photo on phones with the rear camera, Use a sample photo, photos with a problem, upload on laptops), `PhotoPane` (tap to zoom), `ReadField` (confidence, highlighted until "Looks right" or an edit), `ItemPicker` (Match to stock item, Create new item), `ConfirmBar` (one Confirm with a plain summary, "Check highlighted fields (n left)"), `ReadProblem` (blurred, wrong document, partial, uploaded).
- Unit rules, `lib/domain/units.ts` (written rules, vague amounts and "to taste" need a person, yields for whole fish).
- Requisitions and transfers (they did not exist): `lib/domain/requisitions.ts`, `lib/server/requisitions.ts`, `lib/server/requisition-moves.ts` (issues become `Transfer` records in the stock position), `/api/requisitions`, `components/stock/requisitions.tsx`, a third tab on Stock levels ("Requisitions and transfers", `/stock?tab=requisitions`). Permissions `stock.requisition` and `stock.issue`, checked on the server. The highlighted fields are re-checked on the server: a confirm without them is refused.
- Menu photo: `lib/domain/menu-photo.ts` (differences only, renamed dishes by shared words in the same section, sections not printed are not compared), `lib/server/menu-photo.ts` (through the menu sync records; the morning sync leaves a price taken from the printed menu until the till agrees), `/api/menu-photo`, `components/stock/menu-photo.tsx`, "Update menu from photo" on Recipes and costs. Permission `menu.update`.
- Stories: `lib/server/photo-stories.ts` (planted, per story reset), Settings › Demo data › Photo capture stories, `/api/demo/story` with `story`.
- Tests: `photo-capture.test.ts` (19). All 641 tests pass. End to end: `scripts/e2e-photo.mjs --runs 2`, both runs passed with no console errors.
- Found and fixed on the way: the Requisitions tab showed "Back to Stock levels" (now part of the main page in `lib/back.ts`); counted items showed part units ("129.3 units" of lemons); a slip said "Asked by" the person who photographed it.
- Checked: tonic and gin enter the plan as fine only; Critical and Low counts are unchanged.

### Step 2: recipe photo (done)

- `lib/domain/recipe-photo.ts`: lines matched to a stock item or a house sub-recipe (by name), units converted by the written rules, divided by plates, a yield where the card uses the whole product, flags for a hard to read quantity, no match, a vague amount, "to taste" (left out of the cost) and no rule. Sub-recipes are expanded into their ingredients when saved, so stock and every existing cost read an ordinary recipe; the dish keeps the link (`confirmed.subs`).
- Sub-recipes did not exist: `SubRecipe` in the store, made from a recipe card ("A house sub-recipe" as the target).
- `lib/server/recipe-photo.ts`, `/api/recipe-photo`, `components/stock/recipe-photo.tsx`; "Add recipe from photo" on Recipes and costs and on each dish waiting for a recipe. Permission: the chef (`prep.plan`) or a manager who sets prices.
- Story: the lemon butter sauce accepted two days ago from its typed spec sheet (finished); the sea bass card waits for Sea bass with lemon butter (live). Reset puts photo recipes back to waiting and plants the sauce again.
- Decision: **New dishes are now costed at weighted average cost**, like the rest of Recipes and costs. Before, they used list prices, so a recipe from a photo showed €11.54 a plate in the review and €12.09 once saved. Now both read the same.
- Tests: 4 more (23 in `photo-capture.test.ts`). End to end: the recipe story added, both runs passed.

### Step 3: receiving photos (done)

- Inside the existing delivery note drawer, each line has three optional photo steps (`components/stock/receiving-photos.tsx`): Scale photo (items sold by weight), Damaged (Accept, Reject or Accept with credit), Label photo (use-by date, batch, allergens). Each is read through the ScanProvider (`/api/scan/read`); the person's checked values go with Confirm delivery.
- `lib/domain/delivery-note.ts`: new differences "Short weight" (above a tolerance, 2% unless set, adjustable in Settings › Purchasing) and "Damaged" (rejected or kept with a credit). They go through the same credit requests and reminders, with the photo attached (`CreditRequest.evidence`, "Photo attached" on Credit requests).
- The goods receipt follows the photos: delivered is the scale's weight, rejected goods are damaged and stay out of stock, the label fills batch, use-by (`useBy: "label"` in Expiring soon) and the new `ReceiptLine.allergens`. Recipes and costs shows "Allergens from supplier labels" under each recipe using a labelled item.
- Story: yesterday's lobster (finished: weighed at 8.00 kg as on the note, label read); this morning's fish (live: lobster 3.80 kg against 4 on the note, €19.60 short weight; one 1 kg salmon pack crushed, €35; the salmon label sets use-by in 2 days, sooner than the usual 3). "Reset this story" puts only this morning's delivery back (`resetLiveDelivery` in `story.ts`).
- Decision: **the receiving story reuses the WhatsApp story's delivery PO-LIS-0903**, as the brief asks. The brief's numbers (7.6 kg against 8) are not used: that delivery has 4 kg of lobster, so the scale reads 3.80 kg (5% short, above the 2% tolerance). Its earlier numbers (short delivery €35, price €52) are unchanged when no photo is taken.
- Found on the way: `scripts/e2e-hero.mjs` had yesterday's margins written in (62.7% to 57.7%). The margins move a little each day, because weighted average cost covers a moving 90 days; at today's date they are 62.6% to 57.6% with or without this build (checked with the current code at both dates). The script now checks the day's own figures.
- Tests: 3 more (26 in `photo-capture.test.ts`). End to end: six steps, both runs passed; `e2e-hero.mjs` passes twice.

### Step 4: empty bottles photo (done)

- `lib/server/empties-photo.ts`, `/api/empties-photo`, `components/drinks/empties-photo.tsx`; "Photograph empty bottles" in Over pouring › Empty bottle scans (people who log empties at an outlet that scans: the bar manager, bar staff, managers). `?scan=empties` opens it.
- A confirmed crate is a `CrateRecord` (outlet, date, shift, counts by label, photo, who and when). `emptyScans()` replaces that shift's scans with one `EmptyScan` per bottle, method "photo", so `withScans` and every over pouring figure work from it unchanged. One crate per outlet and shift: a second is refused.
- The review compares each label with the till for that shift (sold, what the bottles should give, not billed). A bottle half under a bar towel is highlighted.
- Over pouring marks each scanned shift "Based on empty bottles photographed" or "Scanned one by one"; outlets that neither scan nor photograph stay "Simulated".
- Story: the late shift before last Friday (finished, confirmed by the bar manager); last Friday's late shift, the house red worked example (live). The sample crate shows exactly the empties of that shift in the simulated history, drawn for the day (see decision 6), so confirming it leaves the over pouring figures as they were and changes only where they come from.
- Tests: 1 more (27). The "moves no other story" guard now compares over pouring's figures, not how each empty was logged. End to end: seven steps, both runs passed.

### Step 5: Scan, hints, Photo tour, Arabic, failure states, polish (done)

- "Scan" (`components/shell/scan-action.tsx`): beside Log waste in the sidebar (full width for roles without Log waste), a camera button in the phone top bar. It asks "What are you photographing?" and lists only what the role may do (requisition slip, delivery note, empty bottles, recipe, menu); each opens its capture by address (`?scan=`).
- One dismissible hint per feature, in the existing style (requisitions, menu, recipe, receiving, empties).
- "Photo tour", 5 steps (`PHOTO_TOUR` in `early-access.tsx`): requisition slip, menu, recipe, receiving, empty bottles, each as the role that does it, starting from fresh copies of the five photo stories only. Offered beside the Purchasing tour on the Overview's one-line offer and in Settings › Demo data.
- Failure states, shared: blurred (retake or enter by hand), wrong document ("This looks like a delivery note. Open delivery note capture?"), partial (a torn slip: confirm what was read, add the rest by hand), duplicate (a slip, a menu or a crate is never counted twice), uploaded photo matched to a sample and said so.
- Translations: about 400 entries in German, Italian and Arabic, collected by walking every new screen in Arabic with `window.__tyllMissing` (214 strings at first, 0 new ones left; the only untranslated text left on these screens is older: people's initials, the page title). Item lists are rendered item by item, so "24 lemons, 18 tonic and 1.4 L house gin" translates without a key per combination. Words read from a photo (dish names on a card, a slip's writer) are shown as written.
- Test hooks: `data-sample` on sample tiles, `data-action` on the main buttons, `data-ingredient` on note lines, so scripts work in every language.
- Screenshots: `photo-screenshots/`, 19 states × 1440 and 375 wide × English and Arabic (76 files), from `walk-ar.mjs` plans.
- Fixed on the way: the photo boxes on a note line squeezed their text into a narrow column (now full width).

### Step 6: review and report (done)

- After timings (F&B Director, two runs): Overview 113/114 ms, Stock 232/231, Recipes 131/118, Deliveries 140/142, Over pouring 127/137; the same request counts as before on every page.
- Crawl: 5 roles × 55 pages, no console errors or failed requests. `e2e-photo.mjs` and `e2e-hero.mjs` each passed twice. 649 tests pass.
- Scores and the full explanation: `PHOTO_REPORT.md`.
- Last fixes from the screenshot review: the Scan sheet rendered inside the sidebar (whose background blur traps fixed positioning) and showed cut off; it now renders at the page root. Photo thumbnails no longer stretch to the full width. Screenshots retaken; `e2e-photo.mjs` passed twice again.
