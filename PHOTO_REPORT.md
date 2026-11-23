# Photo capture: report

**"In Tyll, you don't type. You take a photo, check what Tyll read, and approve."**

Branch `feature/photo-capture` (from `feature/delivery-whatsapp-margins`). Nothing was pushed to main, deployed, or connected to a real service. The working notes are in `PHOTO_LOG.md`.

## In one paragraph

Five things that people type today become a photo and one Confirm.
- The storekeeper photographs Bar Azulejo's handwritten slip and issues what the store has; the bar is charged and sees what is still to come.
- The F&B director photographs the new menu and applies only what changed.
- The head chef photographs a recipe card and gets a costed recipe.
- The person at the door photographs the scale, a crushed carton and the label; the credits go out with their photos, and the use-by date goes to Expiring soon.
- The bar manager photographs the crate of empties; over pouring now runs on bottles actually counted.

Every feature looks and works the same way: photo on one side, "What Tyll read" on the other, uncertain fields highlighted, one Confirm button that says in plain words what will change.

## What already existed, and what I extended

| Already there | What I did |
|---|---|
| Delivery note photo with sample notes, confidence per line, differences and chased credit requests | Built the shared capture and review pattern from it. Added **scale, damage and label photos** as optional steps on each line of the same drawer. |
| Difference types (short delivery, missing item, substitution, extra item, price above agreed) | Added **Short weight** (above a tolerance, 2% unless set in Settings › Purchasing) and **Damaged** (rejected, or accepted with credit). Both go through the same credit requests, with the photo attached. |
| Goods receipts with batch and use-by; Expiring soon reading the label's date | The label photo fills batch, use-by and a new **allergens** field. Recipes and costs shows a dish's allergens from supplier labels. |
| Menu sync from Simphony, "new dish needs a recipe", standard cost until confirmed | **Menu photo** goes through the same records. The morning sync no longer undoes a price taken from the printed menu. |
| Recipes fixed in the catalogue, confirmed recipes for new dishes, **no sub-recipes** | **Recipe photo** saves a normal recipe. **House sub-recipes** (sauces, doughs) added in the smallest form, and expanded into ingredients so stock and every cost read them as an ordinary recipe. |
| Empty bottle scans one by one, at Bar Azulejo and Mercado | **Crate photo**: the counts stand in for that shift's scans, so the existing over pouring calculation runs on them unchanged. |
| Main store position on Stock levels; five simulated transfers, nothing recorded on screen. **No requisitions.** | **Requisitions and transfers built from scratch.** They have a tab on Stock levels, and issues are written as transfer records that the stock position already reads. |
| Story reset, "How this is worked out", first-visit hints, guided paths | One reset per photo story, a **Photo tour** in 5 steps, a hint on each feature. |
| Adapters in `lib/adapters.ts` | A **`ScanProvider`** interface with a demo reader, listed as simulated on Settings. |

## The hero stories: exact clicks, about 5 minutes in all

To start: Overview › **Photo tour, 5 steps** (it resets the five photo stories and switches role at each step). Or reset one story in Settings › Demo data › Photo capture stories › **Reset this story**. Each reset touches nothing else.

### 1. Requisition slip (Purchasing, about 1 minute), `/stock?tab=requisitions`

1. Click **Scan a requisition slip** and choose **Bar Azulejo, notepad slip**.
2. Tyll reads: Bar Azulejo; lemons 3 kg, converted to **24 lemons** by a written rule (1 kg is about 8); 24 tonic; house gin, 2 bottles, which is 1.4 L.
   - The gin line is highlighted: tick **Looks right**.
   - The store has only 18 tonic, so Issue shows 18: "6 short".
3. Click **Confirm**. The summary reads: "Moves 24 lemons, 18 tonic and 1.4 L house gin from Main store to Bar Azulejo, €82.30 charged to Bar Azulejo. 6 tonic still to come."
4. Switch to **Bar Manager**, open the same tab, and click **Confirm received**. The bar still sees **6 tonic still to come**.

### 2. Menu photo (F&B Director, about 1 minute), `/stock?tab=recipes`

1. Click **Update menu from photo** and choose **Mercado, new winter menu**.
2. Only the differences are shown:
   - **3 new dishes**: octopus salad, bacalhau à brás and pastel de nata.
   - **4 price changes**: soup €9.50, club sandwich €19, salmon €29, cheesecake €10.50. Each shows the till's price and the new margin. The club sandwich price sat under a glare and is highlighted.
   - **1 removed**: fish and chips.
   - **1 renamed**: Chicken Caesar salad is now "Caesar salad, grilled chicken". It is offered as a match to accept.
   - Drinks are not on this menu, so they are not compared.
3. Tick the two highlighted fields and click **Apply changes**. Prices and margins update and the dish is archived. The head chef is told: "3 new dishes need a recipe".

### 3. Recipe photo (Head Chef, about 1 minute), `/stock?tab=recipes&view=new`

1. On **Sea bass with lemon butter**, click **Add recipe from photo** and choose **Sea bass, handwritten**.
2. Tyll reads each line:
   - "1 whole sea bass (about 600 g)" becomes **270 g of fillet** by the 45% yield. This is highlighted.
   - "60 ml lemon butter sauce" is **linked to the house sub-recipe**.
   - "a handful of parsley" becomes 10 g. It is highlighted as a rule of thumb.
   - "salt to taste" is left out of the cost.
3. The review shows the **cost per plate, €11.54, and the margin, 60.2% at €29.00**.
4. Tick the three highlighted lines and click **Accept recipe**. The Portuguese card (pastel de nata) shows the same in Portuguese.

### 4. Receiving photos (Purchasing, about 1.5 minutes), `/deliveries#notes`

1. Click **Check delivery note** for PO-LIS-0903, then the sample **The note for PO-LIS-0903**.
2. On the lobster line, add a **Scale photo**: 3.80 kg against 4 on the note. That is **Short weight, €19.60** (5%, above the 2% tolerance).
3. On the salmon line:
   - Choose **Damaged**, the crushed carton, and **Reject**: **€35**, with the photo attached.
   - Add a **Label photo**: use-by in 2 days (sooner than the usual 3), batch and **Allergens: Fish**.
4. Click **Confirm delivery**. Under Credit requests, the two new requests show **Photo attached**. The salmon batch is in **Expiring soon** with the label's date.

### 5. Empty bottles (Bar Manager, about 1 minute), `/drinks?open=empties`

1. Click **Photograph empty bottles** and choose **Bar Azulejo, Friday late shift**.
2. Tyll counts the bottles by wine and checks them against the till for that shift. One house red is half under a bar towel and highlighted.
3. Tick **Looks right** and click **Confirm**.
4. The over pouring worked example now reads: "Fri, late shift, Bar Azulejo: House red, **Based on empty bottles photographed**, €315 not billed".

**Seeded finished examples:**
- this morning's Mercado form slip, issued with 12 kg potatoes against 10 asked;
- last week's drinks list, all matching;
- the lemon butter sauce from its typed spec;
- yesterday's lobster, weighed and labelled;
- Thursday's crate.

## The five features

| Feature | What it does | Who uses it | Where | The leak it closes |
|---|---|---|---|---|
| **Requisition slip**, with requisitions and transfers | A paper slip becomes a requisition. The storekeeper issues what the store has, in full or in part, and the outlet confirms receipt. Stock moves and the cost is charged to the outlet only on issue. Transfers between outlets work the same way. | Outlet managers and staff ask; the storekeeper or purchasing issues; the F&B director sees all and the leakage checks. | Stock levels › **Requisitions and transfers** (the one new tab); Scan | Stock leaving the store with no record. One calm line flags **items issued without a request and quantities above the request** (this week: 2 kg potatoes to Mercado, 4.5 L house wine to Banquets). Each outlet's food and beverage cost lands where the stock went. |
| **Menu photo** | Only the differences: new dishes, price changes (with the till's price beside them), dishes gone, renamed dishes as a suggestion. Apply updates prices and margins, archives, and sends new dishes to the chef. | F&B director, restaurant managers | Recipes and costs › **Update menu from photo**; Scan | Dishes sold at a price Tyll does not know, so margins are wrong, and new dishes nobody costs. |
| **Recipe photo** | Lines matched to stock items, units converted by written rules, yields, sub-recipes linked, vague amounts flagged, cost per plate and margin. Works in English, Portuguese and Arabic. | Head chef | Recipes and costs › **Add recipe from photo**, and on each dish waiting for a recipe; Scan | Dishes costed at a guess (the standard cost), so their real margin and real stock use are unknown. |
| **Receiving photos** | Scale against the note (short weight), damaged goods (accept, reject, accept with credit), label (use-by, batch, allergens). | Storekeeper or purchasing | Deliveries and invoices › delivery note, on each line; Scan › Delivery note | Paying for weight that did not arrive, damaged goods with no evidence, and stock binned because its real use-by was not known. |
| **Empty bottles photo** | The crate counted by label, checked against the till, confirmed; it stands in for the shift's bottles opened. One crate per outlet and shift. | Bar manager, bar staff | Over pouring › Empty bottle scans › **Photograph empty bottles**; Scan | Pours and unbilled drinks hidden behind estimated bottles. |

Nothing new went into the menu, there are no new pages and no new Overview card, and Needs you today is unchanged. The one new tab is Requisitions and transfers inside Stock levels, which the brief allows. **Scan** sits next to Log waste.

## Scores, before and after

| # | Criterion | Before | After | Why |
|---|---|---|---|---|
| 1 | Removes typing | 4 | 9 | Five daily typing jobs are now a photo and a check, each for a named person: the storekeeper, the F&B director, the head chef, the person at the door and the bar manager. Not 10: the reading is simulated, so a real photo is matched to a sample. |
| 2 | Cuts leakage | 5 | 9 | Each feature closes a named leak (table above), with figures that reconcile. Not 10: requisitions are not yet tied to the outlet stock counts, so a missing issue is found by rule, not by count. |
| 3 | One system | 6 | 9 | Requisitions, menus, recipes, empties and the receiving photos use one set of parts (capture, photo pane, confidence, highlighted fields, one Confirm, problem states). Not 10: the delivery note's own first step predates the pattern; it looks the same but is its own code. |
| 4 | Clear to use | 8 | 9 | A hint on each feature, "Check highlighted fields (n left)", a plain summary before every Confirm, and the Photo tour. Not 10: a first-time user does not yet know which sample to choose without the "not yet issued" marker. |
| 5 | Phone | 7 | 9 | Take photo opens the rear camera everywhere. The review stacks the photo (a third of the screen, tap to zoom) above the fields, and Confirm stays at the bottom. Not 10: the receiving photos add three steps per line, which is long on a phone. |
| 6 | Demoable on a laptop | 8 | 10 | Sample photos for every feature and failure, a Photo tour, a reset per story, and a browser test playing all five stories twice. |
| 7 | Honest | 9 | 10 | "Simulated reading: the demo reads its sample photos only" on every capture. A taken photo is matched to a sample, the screen says so, and it is not kept. A Settings row says no OCR or recognition service is called. |
| 8 | No clutter | 8 | 10 | No new menu items, pages or Overview cards. One tab in Stock; Scan beside Log waste. The Bar Manager role was added to the role switcher. |
| 9 | Numbers reconcile, replayable | 9 | 10 | Tests pin that planting the stories moves no other figure. The recipe review equals the saved cost. A confirmed crate leaves the over pouring gap exactly as it was. Each story resets alone, and both browser tests pass twice. |
| 10 | Polish, speed, accessibility | 8 | 9 | Same load times (below). All new text is in German, Italian and Arabic, right to left. Keyboard and Escape work, and contrast uses the tokens. Not 10: the drawn sample photos look like illustrations rather than photographs. |

## Load time, before and after

Production build, F&B Director, first page load, two runs each (milliseconds, API requests):

| Page | Before | After |
|---|---|---|
| Overview | 307 and 229, 12 requests | 113 and 114, 12 requests |
| Stock levels | 245 and 367, 12 | 232 and 231, 12 |
| Recipes and costs | 148 and 179, 11 | 131 and 118, 11 |
| Deliveries and invoices | 159 and 158, 11 | 140 and 142, 11 |
| Over pouring | 182 and 160, 11 | 127 and 137, 11 |

The "before" runs include the server warming up; the point is that no page got slower and none makes an extra request.

Nothing new loads on first page load. Sample photos load only when a capture drawer opens; each is a small SVG (about 20 to 60 KB). Recipes and costs makes no new request, because the menu data carries the allergens. The requisitions request is made only when its tab opens.

## Decisions I made

1. **Requisitions are transfer records.** An issue writes the transfer records the stock position already reads, so Stock levels follows. The seeded history stands in for moves the dataset already made, and moves nothing again.
2. **Tonic and gin are new stock items.** The dataset had none. They are counted in the storeroom (18 tonic, 4.2 L gin) and never enter the order plan; Critical and Low counts are unchanged.
3. **The partial issue is on tonic, not lemons.** The store holds 117 lemons in the dataset (about 14 kg). "Only 2 kg available" would have contradicted Stock levels. The slip still asks for 3 kg of lemons, which Tyll converts to 24 by a written rule.
4. **The receiving story reuses this morning's fish delivery.** It has 4 kg of lobster, so the scale reads 3.80 kg (5% short) instead of the brief's 7.6 against 8. Without photos, its earlier numbers are unchanged.
5. **The empties story uses the over pouring worked example** (last Friday's late shift at Bar Azulejo). The crate shows exactly that shift's empties, so confirming changes where the figure comes from, not the figure.
6. **Sample photos are drawn by the project as SVG**, including a handwriting alphabet written for it, because no open licence handwriting font is on this Mac and downloading one needs your approval. Several show the business date or a shift's bottles, which move every day, so they are drawn on request rather than saved as pictures.
7. **New dishes are costed at weighted average cost**, like the rest of Recipes and costs, so a recipe from a photo shows the same cost in the review and once saved.
8. **A price taken from the printed menu stays** until the till agrees; the morning sync no longer reverts it.
9. **The Bar Manager joins the public demo roles,** to show the bar's side. Purchasing stands in for the storekeeper, as the brief allows.
10. **Uploaded photos are not kept.** The demo cannot read them, so the record keeps the sample it was matched to, and says so.
11. **The browser tests use the Chrome already on this Mac**, not Playwright. Installing Playwright is a download you have not approved, and its connector did not connect in this session.

## What is simulated, and what a real version needs

- **Reading photos:** the demo's `ScanProvider` returns prepared results for its sample photos.
  - A real version plugs a provider into `ScanProvider` in `lib/adapters.ts`, without changing a screen. That means document reading with table extraction for slips, notes, menus and recipe cards (for example Azure Document Intelligence, Google Document AI or AWS Textract), and image recognition for bottle labels, scale displays and damage.
  - **How accurate it must be:** Tyll already highlights anything below 80% confidence and asks a person to check it. The bar is therefore not "never wrong" but "rarely wrong when sure":
    - for printed text (menus, labels, typed specs), about 98% of fields read correctly at high confidence;
    - for handwriting, about 90%, with the rest falling into the highlighted fields;
    - for bottle counts, labels and quantities exact on at least 95% of crates, with hidden bottles flagged rather than guessed.
- **Matching words to stock items, unit conversions, yields, differences and leakage checks** are Tyll's own written rules. They are real already; a hotel would extend the vocabulary and the rules.
- **Credit requests and their photos** are logged, not sent, as before.
- **Selling prices** from a menu photo do not change the till.

## Not finished, or worth knowing

- Requisitions move the main store, but the outlets' counted working stock (the Usage periods) does not yet include requisitions received after the last count.
- "Create new item" on a slip asks purchasing to add the item; it does not add it to the catalogue itself.
- The delivery note's own first step (choosing the note) predates the shared pattern and uses its own code, with the same look.
- Two older strings on these screens are still English in other languages (people's initials and the browser tab title).
- The earlier report's figures drift a little day to day (weighted average cost over a moving 90 days); `e2e-hero.mjs` now checks the day's own figures.

## Checks run

- **Type check, lint and build** after every step. **649 tests pass, 27 of them new** (`photo-capture.test.ts`): the demo reader, units, requisitions, partial issues, stock moving only on confirmation, charges, leakage checks, menu differences and renames, unit conversions, sub-recipes, yields, vague amounts, short weight tolerance, damage outcomes, label dates in Expiring soon, empties feeding over pouring, crates never counted twice, every failure state, permissions per role, and planting the stories moving no other figure.
- **Browser test** `scripts/e2e-photo.mjs --runs 2`: the five stories, seven steps, each from a reset, checking the numbers on the affected pages. Both runs passed with no console errors. `scripts/e2e-hero.mjs` (the earlier story) also passed twice.
- **Crawl:** every page for five roles (F&B Director, Purchasing, Head Chef, Financial Controller, Bar Manager), plus the new capture addresses: 55 pages each, no console errors and no failed requests.
- **Screenshots:** `photo-screenshots/`, 19 states at 1440 and 375 wide, in English and Arabic.

## How to run the branch

```bash
git checkout feature/photo-capture
export PATH=~/.local/share/node-lts/bin:$PATH; unset PORT FORCE_COLOR
node node_modules/next/dist/bin/next build   # run it again if the first run stops on the known SecurityFatalError
node node_modules/next/dist/bin/next start -p 3220
node scripts/e2e-photo.mjs --runs 2          # optional: plays the five photo stories twice in Chrome
```
