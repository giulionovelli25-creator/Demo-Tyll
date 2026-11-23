// Photo capture: the demo reader, unit rules, requisitions and transfers with the slip photo, the menu photo, and the
// guard that planting the photo stories moves no other story's numbers.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-photo-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { resetPurchasingStore, loadStore } = await import("../server/purchasing-store");
const { userById } = await import("../data/catalog");
const { DemoScanProvider } = await import("../server/scan/demo-provider");
const U = await import("../domain/units");
const RQ = await import("../domain/requisitions");
const MP = await import("../domain/menu-photo");
const SRV = await import("../server/requisitions");
const MENU = await import("../server/menu-photo");
const STORIES = await import("../server/photo-stories");
const RP = await import("../domain/recipe-photo");
const RECIPE = await import("../server/recipe-photo");
const DN = await import("../server/delivery-notes");
const DNOTE = await import("../domain/delivery-note");
const EXP = await import("../server/expiry");
const MS = await import("../server/menu-sync");
const { DEMO_TODAY, addDays } = await import("../util");
const CRATE = await import("../server/empties-photo");
const SAMPLES = await import("../server/scan/samples");
const ST = await import("../server/stock");
const POUR = await import("../server/pour");
const SNAP = await import("../server/snapshot");

const user = (id: string) => userById[id];
beforeEach(() => resetPurchasingStore());

describe("the demo ScanProvider", () => {
  const p = new DemoScanProvider();
  it("reads a sample from its prepared result, with a confidence per value", async () => {
    const r = await p.read("requisition", { sampleId: "slip-azulejo-note" });
    expect(r.quality).toBe("ok");
    expect(r.matchedToSample).toBe(false);
    expect(r.data!.lines.map((l) => [l.text, l.qty.value])).toEqual([["Lemons 3 kg", 3], ["Tonic x 24", 24], ["House gin - 2 btls", 2]]);
    expect(r.data!.lines[2].qty.confidence).toBeLessThan(0.8);
  });
  it("matches a taken or uploaded photo to the sample for the step, and says so", async () => {
    const r = await p.read("requisition", { uploaded: true, fallbackSampleId: "slip-azulejo-note" });
    expect(r.matchedToSample).toBe(true);
    expect(r.sampleId).toBe("slip-azulejo-note");
  });
  it("reads nothing from a blurred photo, or from a photo of something else", async () => {
    expect((await p.read("requisition", { sampleId: "slip-blurred" })).data).toBeNull();
    const menuAsSlip = await p.read("requisition", { sampleId: "menu-mercado-winter" });
    expect(menuAsSlip.looksLike).toBe("menu");
    expect(menuAsSlip.data).toBeNull();
  });
});

describe("unit rules", () => {
  it("converts written units to the stock unit by a written rule", () => {
    expect(U.convert("lemon", 3, "kg")).toMatchObject({ qty: 24, unit: "each", confirm: false });
    expect(U.convert("gin", 2, "btls")).toMatchObject({ qty: 1.4, unit: "l" });
    expect(U.convert("potato", 150, "g")).toMatchObject({ qty: 0.15, unit: "kg" });
    expect(U.convert("oliveoil", 1, "tbsp")).toMatchObject({ qty: 0.015, unit: "l" });
    expect(U.convert("butter", 2, "tablespoons")).toMatchObject({ qty: 0.028 });
  });
  it("asks a person for vague amounts and units with no rule", () => {
    expect(U.convert("herbs", null, "handful")).toMatchObject({ qty: 0.01, confirm: true, why: "vague" });
    expect(U.convert("herbs", null, "to taste")).toMatchObject({ qty: null, confirm: true, why: "to_taste" });
    expect(U.convert("eggs", 2, "cups")).toMatchObject({ qty: null, confirm: true, why: "no_rule" });
  });
});

describe("requisition rules", () => {
  const base = (): import("../domain/requisitions").Requisition => ({ id: "RQ-1", propertyId: "lis", kind: "requisition", from: "main", to: "lis-lobby", lines: [{ ingredientId: "lemon", requested: 24 }, { ingredientId: "tonic", requested: 24 }], issues: [], requested: { at: "2026-10-13T10:00", by: "u-lby", role: "restaurant_manager", via: "app" } });
  it("moves through requested, partly issued, issued and received", () => {
    const r = base();
    expect(RQ.statusOf(r)).toBe("requested");
    r.issues.push({ id: "i1", at: "2026-10-13T10:20", by: "u-store", role: "storekeeper", lines: [{ ingredientId: "lemon", qty: 24, unitCost: 0.5 }, { ingredientId: "tonic", qty: 18, unitCost: 0.95 }] });
    expect(RQ.statusOf(r)).toBe("partly_issued");
    expect(RQ.stillToCome(r)).toEqual([{ ingredientId: "tonic", qty: 6 }]);
    expect(RQ.itemsText(RQ.stillToCome(r))).toBe("6 tonic");
    r.issues[0].received = { at: "2026-10-13T10:40", by: "u-lby", role: "restaurant_manager" };
    expect(RQ.statusOf(r)).toBe("received");
    r.issues.push({ id: "i2", at: "2026-10-13T15:00", by: "u-store", role: "storekeeper", lines: [{ ingredientId: "tonic", qty: 6, unitCost: 0.95 }] });
    expect(RQ.statusOf(r)).toBe("issued");
  });
  it("charges the receiving outlet, and a transfer moves the cost from the sender", () => {
    const r = base();
    r.issues.push({ id: "i1", at: "2026-10-13T10:20", by: "u-store", role: "storekeeper", lines: [{ ingredientId: "lemon", qty: 24, unitCost: 0.5 }] });
    const t = { ...base(), id: "RQ-2", kind: "transfer" as const, from: "lis-terrace", issues: [{ id: "i3", at: "2026-10-13T11:00", by: "u-rm", role: "restaurant_manager" as const, lines: [{ ingredientId: "lemon", qty: 10, unitCost: 0.5 }] }] };
    expect(RQ.chargedByOutlet([r, t], "2026-10-13")).toEqual({ "lis-lobby": 17, "lis-terrace": -5 });
  });
  it("flags items issued with no request and quantities above the request", () => {
    const r = base();
    r.issues.push({ id: "i1", at: "2026-10-13T10:20", by: "u-store", role: "storekeeper", lines: [{ ingredientId: "lemon", qty: 30, unitCost: 0.5 }, { ingredientId: "soda", qty: 2, unitCost: 2 }] });
    const l = RQ.leaks([r], () => 1, [{ id: "T-1", to: "lis-banquets", ingredientId: "wine", qty: 4.5, date: "2026-10-12", why: "4.5 L house wine to Banquets, with no requisition" }]);
    expect(l.map((x) => [x.kind, x.ingredientId, x.qty, x.value])).toEqual([["no_request", "wine", 4.5, 4.5], ["no_request", "soda", 2, 4], ["above_request", "lemon", 6, 3]]);
  });
  it("matches written words to stock items in English, Portuguese and Arabic", () => {
    expect(RQ.matchItem("Lemons 3 kg")?.ingredientId).toBe("lemon");
    expect(RQ.matchItem("Tónica x 12")?.ingredientId).toBe("tonic");
    expect(RQ.matchItem("Limões 2 kg")?.ingredientId).toBe("lemon");
    expect(RQ.matchItem("ليمون 2 كغ")?.ingredientId).toBe("lemon");
    expect(RQ.matchItem("House gin - 2 btls")?.ingredientId).toBe("gin");
    expect(RQ.matchItem("Saffron 5 g")).toBeNull();
    expect(RQ.matchOutlet("Bar Azulejo - please send")).toBe("lis-lobby");
  });
});

describe("the requisition slip photo, end to end on the server", () => {
  const read = async (who: string, body: Record<string, unknown>) => {
    const r = await SRV.readSlip(user(who), body);
    if (!r.ok || !("review" in r)) throw new Error("no review");
    return r.review;
  };
  it("reads Bar Azulejo's slip: three lines matched, lemons converted, gin highlighted, the store short of tonic", async () => {
    await STORIES.ensurePhotoStories();
    const rv = await read("u-buy", { sampleId: "slip-azulejo-note" });
    expect(rv.outlet.outletId).toBe("lis-lobby");
    expect(rv.lines.map((l) => [l.ingredientId, l.qty, l.unit])).toEqual([["lemon", 24, "each"], ["tonic", 24, "each"], ["gin", 1.4, "l"]]);
    expect(rv.lines[0].rule).toBe("1 kg of lemons is about 8 lemons");
    expect(rv.lines.map((l) => l.highlight)).toEqual([[], [], ["qty"]]);
    expect(rv.lines[1].available).toBe(18);
    expect(rv.mayIssue).toBe(true);
  });

  it("confirms only once the highlighted fields are checked; stock moves only on the issue, the bar is charged and sees what is still to come", async () => {
    await STORIES.ensurePhotoStories();
    const store = user("u-store");
    const before = SRV.mainStock(store);
    const rv = await read("u-store", { sampleId: "slip-azulejo-note" });
    expect(SRV.mainStock(store)).toEqual(before);
    const lines = rv.lines.map((l) => ({ key: l.key, ingredientId: l.ingredientId, qty: l.qty, issue: Math.min(l.qty!, l.available!) }));
    const body = { sampleId: "slip-azulejo-note", outletId: "lis-lobby", issueNow: true, lines };
    expect(await SRV.confirmSlip(store, { ...body, checked: [] })).toMatchObject({ ok: false, status: 400 });
    const ok = await SRV.confirmSlip(store, { ...body, checked: ["l2:qty"] });
    if (!ok.ok) throw new Error(ok.error);
    const r = ok.requisition;
    expect(RQ.statusOf(r)).toBe("partly_issued");
    expect(RQ.itemsText(RQ.stillToCome(r))).toBe("6 tonic");
    expect(r.slip).toMatchObject({ sampleId: "slip-azulejo-note", scannedBy: "u-store" });
    expect(r.issues[0]).toMatchObject({ by: "u-store", role: "storekeeper" });
    const after = SRV.mainStock(store);
    expect(after.get("tonic")).toBe(0);
    expect(Math.round((before.get("lemon")! - after.get("lemon")!) * 1000) / 1000).toBe(24);
    expect(Math.round((before.get("gin")! - after.get("gin")!) * 1000) / 1000).toBe(1.4);
    // The same slip is never recorded twice.
    expect(await SRV.confirmSlip(store, { ...body, checked: ["l2:qty"] })).toMatchObject({ ok: false, status: 409 });
    // The bar sees it, is charged for it, and confirms what arrived; the tonic still to come stays.
    const bar = SRV.requisitionsFor(user("u-lby"));
    if (!bar.ok) throw new Error(bar.error);
    const mine = bar.requisitions.find((x) => x.id === r.id)!;
    expect(mine.mayReceive).toBe(true);
    expect(bar.charged.find((c) => c.outletId === "lis-lobby")!.value).toBeGreaterThan(0);
    const got = SRV.receiveRequisition(user("u-lby"), { id: r.id });
    if (!got.ok) throw new Error(got.error);
    expect(RQ.statusOf(got.requisition)).toBe("received");
    expect(RQ.stillToCome(got.requisition)).toEqual([{ ingredientId: "tonic", qty: 6 }]);
  });

  it("never issues more than the main store holds", async () => {
    await STORIES.ensurePhotoStories();
    const asked = SRV.requestInApp(user("u-lby"), { to: "lis-lobby", lines: [{ key: "a", ingredientId: "tonic", qty: 30 }] });
    if (!asked.ok) throw new Error(asked.error);
    expect(SRV.issueRequisition(user("u-buy"), { id: asked.requisition.id, lines: [{ ingredientId: "tonic", qty: 30 }] })).toMatchObject({ ok: false, status: 409 });
    expect(SRV.issueRequisition(user("u-buy"), { id: asked.requisition.id, lines: [{ ingredientId: "tonic", qty: 18 }] })).toMatchObject({ ok: true });
  });

  it("is enforced by role on the server", async () => {
    await STORIES.ensurePhotoStories();
    expect(await SRV.readSlip(user("u-fc"), { sampleId: "slip-azulejo-note" })).toMatchObject({ ok: false, status: 403 });
    const asked = SRV.requestInApp(user("u-lby"), { to: "lis-lobby", lines: [{ key: "a", ingredientId: "lemon", qty: 10 }] });
    if (!asked.ok) throw new Error(asked.error);
    for (const who of ["u-chef", "u-fnb", "u-lby", "u-emp"]) expect(SRV.issueRequisition(user(who), { id: asked.requisition.id, lines: [{ ingredientId: "lemon", qty: 10 }] })).toMatchObject({ ok: false, status: 403 });
    expect(SRV.requestInApp(user("u-emp"), { to: "lis-lobby", lines: [{ key: "a", ingredientId: "lemon", qty: 10 }] })).toMatchObject({ ok: false, status: 403 });
    expect(SRV.receiveRequisition(user("u-rm"), { id: asked.requisition.id })).toMatchObject({ ok: false });
  });

  it("handles each failure: blurred, torn, the wrong document", async () => {
    await STORIES.ensurePhotoStories();
    expect((await read("u-buy", { sampleId: "slip-blurred" })).scan.quality).toBe("blurred");
    const torn = await read("u-buy", { sampleId: "slip-azulejo-torn" });
    expect(torn.scan.partial).toMatchObject({ lines: 1 });
    expect(torn.lines).toHaveLength(2);
    expect(await SRV.readSlip(user("u-buy"), { sampleId: "wrong-delivery-note" })).toMatchObject({ ok: true, wrongDocument: { looksLike: "delivery_note" } });
    expect(await SRV.confirmSlip(user("u-buy"), { sampleId: "slip-blurred", outletId: "lis-lobby", lines: [] })).toMatchObject({ ok: false, status: 400 });
  });

  it("shows this week's charge per outlet and one leakage list: above the request and no request", async () => {
    await STORIES.ensurePhotoStories();
    const r = SRV.requisitionsFor(user("u-fnb"));
    if (!r.ok) throw new Error(r.error);
    expect(r.leaks.map((l) => [l.kind, l.ingredientId, l.to])).toEqual(expect.arrayContaining([["above_request", "potato", "lis-terrace"], ["no_request", "wine", "lis-banquets"]]));
    expect(r.charged.map((c) => c.outletId)).toEqual(expect.arrayContaining(["lis-terrace", "lis-lobby", "lis-ird", "lis-banquets"]));
    // Outlet roles see their own outlet only, and no leakage checks.
    const bar = SRV.requisitionsFor(user("u-lby"));
    if (!bar.ok) throw new Error(bar.error);
    expect(bar.requisitions.every((x) => x.to === "lis-lobby" || x.from === "lis-lobby")).toBe(true);
    expect(bar.leaks).toEqual([]);
  });
});

describe("the menu photo", () => {
  const now = [
    { itemId: "caesar", name: "Chicken Caesar salad", price: 16, section: "Starters" }, { itemId: "soup", name: "Roasted tomato soup", price: 9, section: "Starters" },
    { itemId: "fishchips", name: "Fish and chips", price: 21, section: "Mains" }, { itemId: "club", name: "Club sandwich", price: 18, section: "Mains" }, { itemId: "coke", name: "Coca-Cola", price: 5, section: "Soft drinks" },
  ];
  it("shows only the differences: new, price changes, removed, renamed; sections not printed are not compared", () => {
    const d = MP.diffMenuPhoto({ sections: ["Starters", "Mains"], items: [{ text: "Caesar salad, grilled chicken", section: "Starters", price: 16, confidence: 0.95 }, { text: "Roasted tomato soup", section: "Starters", price: 9.5, confidence: 0.95 }, { text: "Club sandwich", section: "Mains", price: 18, confidence: 0.9 }, { text: "Bacalhau à Brás", section: "Mains", price: 22, confidence: 0.9 }] }, now);
    expect(d.priceChanged.map((p) => [p.itemId, p.from, p.to])).toEqual([["soup", 9, 9.5]]);
    expect(d.renamed.map((r) => [r.itemId, r.to])).toEqual([["caesar", "Caesar salad, grilled chicken"]]);
    expect(d.added.map((a) => a.name)).toEqual(["Bacalhau à Brás"]);
    expect(d.removed.map((r) => r.itemId)).toEqual(["fishchips"]);
    expect(d).toMatchObject({ same: 1, notCompared: 1 });
  });

  it("reads the winter menu: 3 new dishes, 4 price changes, 1 removed, 1 renamed; applies them once checked; reset puts it back", async () => {
    await STORIES.ensurePhotoStories();
    const fnb = user("u-fnb");
    const r = await MENU.readMenu(fnb, { sampleId: "menu-mercado-winter" });
    if (!r.ok || !("review" in r)) throw new Error("no review");
    const d = r.review.diff!;
    expect(d.added.map((a) => a.name)).toEqual(["Octopus salad, smoked paprika", "Bacalhau à Brás", "Pastel de nata, two pieces"]);
    expect(d.priceChanged.map((p) => [p.itemId, p.from, p.to])).toEqual([["soup", 9, 9.5], ["club", 18, 19], ["salmon", 28, 29], ["cheesecake", 10, 10.5]]);
    expect(d.removed.map((x) => x.itemId)).toEqual(["fishchips"]);
    expect(d.renamed.map((x) => x.itemId)).toEqual(["caesar"]);
    expect(r.review.highlight).toEqual(["price-club", "rename-caesar"]);
    expect(r.review.till.club).toBe(18);
    expect(r.review.margins.salmon.after).toBeGreaterThan(r.review.margins.salmon.before);
    expect(await MENU.applyMenu(user("u-chef"), { sampleId: "menu-mercado-winter", checked: r.review.highlight })).toMatchObject({ ok: false, status: 403 });
    expect(await MENU.applyMenu(fnb, { sampleId: "menu-mercado-winter", checked: [] })).toMatchObject({ ok: false, status: 400 });
    const done = await MENU.applyMenu(fnb, { sampleId: "menu-mercado-winter", checked: r.review.highlight, choices: { "price-club": "till" } });
    if (!done.ok) throw new Error(done.error);
    expect(done.newDishes).toBe(3);
    const s = loadStore().menuSync!;
    expect(s.prices.soup).toBe(9.5);
    expect(s.prices.club ?? 18).toBe(18);
    expect(s.archived.fishchips).toBeTruthy();
    expect(s.names?.caesar).toBe("Caesar salad, grilled chicken");
    expect(s.newDishes.filter((n) => n.source === "photo" && n.status === "needs_recipe")).toHaveLength(3);
    expect(loadStore().notify.notices.some((n) => n.to === "u-chef" && n.title === "3 new dishes need a recipe")).toBe(true);
    expect(await MENU.applyMenu(fnb, { sampleId: "menu-mercado-winter", checked: r.review.highlight })).toMatchObject({ ok: false, status: 409 });
    // The restaurant manager may apply menu changes too.
    await STORIES.resetPhotoStory("menu");
    const back = loadStore().menuSync!;
    expect(back.prices.soup ?? 9).toBe(9);
    expect(back.archived.fishchips).toBeUndefined();
    expect(back.names?.caesar).toBeUndefined();
    expect(back.newDishes.some((n) => n.source === "photo")).toBe(false);
    expect((await MENU.applyMenu(user("u-rm"), { sampleId: "menu-mercado-winter", checked: r.review.highlight })).ok).toBe(true);
  });

  it("a price taken from the printed menu is not undone by the next morning's till sync", async () => {
    await STORIES.ensurePhotoStories();
    const r = await MENU.readMenu(user("u-fnb"), { sampleId: "menu-mercado-winter" });
    if (!r.ok || !("review" in r)) throw new Error("no review");
    await MENU.applyMenu(user("u-fnb"), { sampleId: "menu-mercado-winter", checked: r.review.highlight });
    expect(loadStore().menuSync!.fromPhoto?.club).toMatchObject({ price: 19, till: 18 });
  });
});

describe("the recipe photo", () => {
  const sauce = { id: "SUB-014", name: "Lemon butter sauce", yieldQty: 1, yieldUnit: "kg" as const, lines: [{ ingredientId: "butter", qty: 0.6 }, { ingredientId: "cream", qty: 0.3 }, { ingredientId: "lemon", qty: 4 }, { ingredientId: "herbs", qty: 0.02 }], by: "u-chef", at: "2026-10-11" };
  const r = (value: number | null, confidence = 0.95) => ({ value, confidence });
  it("converts units, asks for a yield on whole fish, links the sauce, and flags a handful and to taste", () => {
    const out = RP.readLines([
      { text: "1 whole sea bass (about 600 g)", qty: r(0.6, 0.88), unit: "whole" }, { text: "150 g potatoes", qty: r(150), unit: "g" }, { text: "60 ml lemon butter sauce", qty: r(60, 0.84), unit: "ml" },
      { text: "1 tbsp olive oil", qty: r(1), unit: "tbsp" }, { text: "a handful of parsley", qty: r(null, 0.74), unit: "handful" }, { text: "salt to taste", qty: r(null), unit: "to taste" }, { text: "a pinch of saffron", qty: r(null), unit: "pinch" },
    ], [sauce], 1);
    expect(out.map((l) => [l.kind, l.ingredientId ?? l.subId, l.qty, l.flags.join("+"), l.leftOut])).toEqual([
      ["item", "hammour", 0.27, "yield", false], ["item", "potato", 0.15, "", false], ["sub", "SUB-014", 0.06, "", false],
      ["item", "oliveoil", 0.015, "", false], ["item", "herbs", 0.01, "qty+vague", false], ["none", null, null, "to_taste", true], ["none", null, null, "item", false],
    ]);
    expect(out[2].rule).toBe(RP.SAUCE_RULE);
  });
  it("expands a linked sub-recipe into its ingredients and adds the same item together", () => {
    expect(RP.expand([{ subId: "SUB-014", qty: 0.06 }, { ingredientId: "herbs", qty: 0.01 }], [sauce])).toEqual([{ ingredientId: "butter", qty: 0.036 }, { ingredientId: "cream", qty: 0.018 }, { ingredientId: "lemon", qty: 0.24 }, { ingredientId: "herbs", qty: 0.0112 }]);
    expect(RP.costOf([{ subId: "SUB-014", qty: 1 }], [sauce], () => 1)).toBe(4.92);
  });
  it("reads Portuguese and Arabic cards, per plate", () => {
    const pt = RP.readLines([{ text: "250 g farinha", qty: r(250), unit: "g" }, { text: "6 gemas", qty: r(6), unit: "each" }, { text: "500 ml leite", qty: r(500), unit: "ml" }, { text: "canela q.b.", qty: r(null), unit: "q.b." }], [], 6);
    expect(pt.map((l) => [l.ingredientId, l.qty, l.leftOut])).toEqual([["flour", 0.0417, false], ["eggs", 1, false], ["milk", 0.0833, false], [null, null, true]]);
    const ar = RP.readLines([{ text: "زبدة", qty: r(200), unit: "غ" }, { text: "ليمون", qty: r(2), unit: "حبة" }], [], 1);
    expect(ar.map((l) => [l.ingredientId, l.qty])).toEqual([["butter", 0.2], ["lemon", 2]]);
    expect(RP.piecesOnPlate("Pastel de nata, two pieces")).toBe(2);
  });
  it("the chef turns the sea bass card into a costed recipe by checking only the highlighted lines; reset puts it back", async () => {
    await STORIES.ensurePhotoStories();
    const chef = user("u-chef");
    const seaBass = loadStore().menuSync!.newDishes.find((d) => d.name.startsWith("Sea bass"))!;
    const read = await RECIPE.readRecipe(chef, { sampleId: "recipe-seabass-notebook" });
    if (!read.ok || !("review" in read)) throw new Error("no review");
    const rv = read.review;
    expect(rv.target).toBe(`dish:${seaBass.posId}`);
    expect(rv.lines.filter((l) => l.flags.length).map((l) => l.text)).toEqual(["1 whole sea bass (about 600 g)", "a handful of parsley", "salt to taste"]);
    expect(rv.lines.find((l) => l.subId)?.subId).toBe("SUB-014");
    expect(rv.cost).toBeGreaterThan(5);
    expect(rv.margin).toBeGreaterThan(0.5);
    const lines = rv.lines.map((l) => ({ key: l.key, ingredientId: l.ingredientId, subId: l.subId, qty: l.qty ?? 0, leftOut: l.leftOut }));
    expect(await RECIPE.acceptRecipe(user("u-buy"), { sampleId: "recipe-seabass-notebook", lines, checked: rv.highlight })).toMatchObject({ ok: false, status: 403 });
    expect(await RECIPE.acceptRecipe(chef, { sampleId: "recipe-seabass-notebook", lines, checked: [] })).toMatchObject({ ok: false, status: 400 });
    const ok = await RECIPE.acceptRecipe(chef, { sampleId: "recipe-seabass-notebook", lines, checked: rv.highlight });
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.record.cost).toBe(rv.cost);
    const d = loadStore().menuSync!.newDishes.find((x) => x.posId === seaBass.posId)!;
    expect(d.status).toBe("confirmed");
    expect(d.confirmed!.fromPhoto).toBe(ok.record.id);
    expect(d.confirmed!.subs).toEqual([{ subId: "SUB-014", qty: 0.06 }]);
    expect(d.confirmed!.recipe.map((l) => l.ingredientId).sort()).toEqual(["asparagus", "butter", "cream", "hammour", "herbs", "lemon", "oliveoil", "potato"]);
    await STORIES.resetPhotoStory("recipe");
    expect(loadStore().menuSync!.newDishes.find((x) => x.posId === seaBass.posId)!.status).toBe("needs_recipe");
    expect(loadStore().subRecipes!.map((x) => x.id)).toEqual(["SUB-014"]);
  });
});

describe("receiving photos", () => {
  const note = [{ ingredientId: "lobster", text: "Lagosta", qty: 4, unit: "kg", price: 98, confidence: 0.9 }, { ingredientId: "salmon", text: "Salmão", qty: 9, unit: "kg", price: 35, confidence: 0.9 }];
  it("finds short weight above the tolerance only, and damaged goods rejected or kept with a credit", () => {
    const d = (checks: Record<string, import("../domain/delivery-note").LineChecks>, t?: number) => DNOTE.photoDifferences(note, checks, (g) => (g === "lobster" ? 98 : 35), t).map((x) => [x.type, x.ingredientId, x.value]);
    expect(d({ lobster: { scale: { weight: 3.8 } } })).toEqual([["short_weight", "lobster", 19.6]]);
    expect(d({ lobster: { scale: { weight: 3.95 } } })).toEqual([]);
    expect(d({ lobster: { scale: { weight: 3.8 } } }, 0.05)).toEqual([]);
    expect(d({ salmon: { damage: { qty: 1, outcome: "reject" } } })).toEqual([["damaged", "salmon", 35]]);
    expect(d({ salmon: { damage: { qty: 1, outcome: "credit" } } })).toEqual([["damaged", "salmon", 35]]);
    expect(d({ salmon: { damage: { qty: 1, outcome: "accept" } } })).toEqual([]);
  });

  it("this morning's fish: a short weight and a crushed carton become credit requests with their photos; the label's use-by reaches Expiring soon", async () => {
    await STORIES.ensurePhotoStories();
    const buy = user("u-buy");
    const label = { sampleId: "label-salmon", useBy: addDays(DEMO_TODAY, 2), batch: "PA-TEST-07", allergens: ["Fish"] };
    const photos = { lobster: { scale: { sampleId: "scale-lobster", weight: 3.8 }, label: { sampleId: "label-lobster", useBy: addDays(DEMO_TODAY, 4), batch: "PA-TEST-12", allergens: ["Crustaceans"] } }, salmon: { damage: { sampleId: "damage-salmon", qty: 1, outcome: "reject" }, label } };
    expect(DN.readNote(buy, { sampleId: "peixaria-today", requestId: DN.STORY.live.id, photos })).toMatchObject({ ok: false, status: 400 });
    const checked = { ...photos, lobster: { ...photos.lobster, label: { ...photos.lobster.label, checked: true } } };
    const read = DN.readNote(buy, { sampleId: "peixaria-today", requestId: DN.STORY.live.id, photos: checked });
    if (!read.ok) throw new Error(read.error);
    expect(read.read.differences.map((x) => [x.type, x.ingredientId, x.value])).toEqual([["short_delivery", "salmon", 35], ["price_above_agreed", "lobster", 52], ["short_weight", "lobster", 19.6], ["damaged", "salmon", 35]]);
    const done = DN.confirmNote(buy, { sampleId: "peixaria-today", requestId: DN.STORY.live.id, photos: checked });
    if (!done.ok) throw new Error(done.error);
    const rc = done.request.receipts!.at(-1)!;
    expect(rc.lines.find((l) => l.ingredientId === "lobster")).toMatchObject({ delivered: 3.8, accepted: 3.8, batch: "PA-TEST-12", allergens: ["Crustaceans"] });
    expect(rc.lines.find((l) => l.ingredientId === "salmon")).toMatchObject({ delivered: 9, damaged: 1, accepted: 8, expiry: addDays(DEMO_TODAY, 2) });
    expect(done.credits.map((k) => [k.lines[0].reason, k.amount, k.evidence?.image ?? null])).toEqual([["short", 35, null], ["price", 52, null], ["short", 19.6, "/api/scan/sample/scale-lobster"], ["damaged", 35, "/api/scan/sample/damage-salmon"]]);
    expect(done.note.photos?.salmon?.damage?.outcome).toBe("reject");
    const salmon = EXP.batchesFor("lis").find((b) => b.batch === "PA-TEST-07")!;
    expect(salmon).toMatchObject({ expiry: addDays(DEMO_TODAY, 2), useBy: "label" });
    const m = await MS.menuFor(user("u-chef"));
    if (!m.ok) throw new Error("menu");
    expect(m.menu.allergens.salmon.allergens).toEqual(["Fish"]);
    // Reset puts this morning's delivery back, waiting for its note; yesterday's photographed note stays.
    await STORIES.resetPhotoStory("receiving");
    const again = loadStore().requests.find((r) => r.id === DN.STORY.live.id)!;
    expect(again.status).toBe("approved");
    expect(again.receipts ?? []).toEqual([]);
    expect(loadStore().deliveryNotes!.find((n) => n.id === "DN-LIS-0901")!.photos?.lobster?.scale?.weight).toBe(8);
    expect(loadStore().requests.find((r) => r.id === DN.STORY.hero.id)!.status).toBe("received");
  });

  it("the short weight tolerance is set by purchasing, not by the chef", () => {
    expect(DN.saveTolerance(user("u-chef"), { pct: 5 })).toMatchObject({ ok: false, status: 403 });
    expect(DN.saveTolerance(user("u-buy"), { pct: 12 })).toMatchObject({ ok: false, status: 400 });
    expect(DN.saveTolerance(user("u-buy"), { pct: 5 })).toMatchObject({ ok: true, tolerance: 0.05 });
  });
});

describe("the empty bottles photo", () => {
  it("counts Bar Azulejo's Friday late crate by label; once confirmed, over pouring works from it, marked as photographed, with the same gap", async () => {
    await STORIES.ensurePhotoStories();
    const bar = user("u-lby");
    const at = SAMPLES.CRATE.live();
    const shiftId = `${at.date}|lis-lobby|late|red`;
    const p0 = POUR.pourFor(bar, "lis"); if (!p0.ok) throw new Error("pour");
    const red0 = p0.pour.empties.shifts.find((x) => x.id === shiftId)!;
    expect(red0.photographed).toBe(false);
    const read = await CRATE.readCrate(bar, { sampleId: "crate-azulejo-fri" });
    if (!read.ok) throw new Error(read.error);
    expect(read.review).toMatchObject({ outletId: "lis-lobby", date: at.date, shift: "late", duplicate: null, mayConfirm: true });
    const red = read.review.lines.find((l) => l.skuId === "red")!;
    expect(red.uncertain).toBe(1);
    expect(red.count).toBe(red0.figures.scanned);
    expect(red.figures.gapValue).toBe(red0.figures.gapValue);
    expect(await CRATE.confirmCrate(bar, { sampleId: "crate-azulejo-fri", checked: [] })).toMatchObject({ ok: false, status: 400 });
    expect(await CRATE.confirmCrate(user("u-chef"), { sampleId: "crate-azulejo-fri", checked: ["red"] })).toMatchObject({ ok: false, status: 403 });
    expect(await CRATE.confirmCrate(user("u-emp"), { sampleId: "crate-azulejo-fri", checked: ["red"] })).toMatchObject({ ok: false, status: 403 });
    const ok = await CRATE.confirmCrate(bar, { sampleId: "crate-azulejo-fri", checked: ["red"] });
    if (!ok.ok) throw new Error(ok.error);
    const p1 = POUR.pourFor(bar, "lis"); if (!p1.ok) throw new Error("pour");
    const red1 = p1.pour.empties.shifts.find((x) => x.id === shiftId)!;
    expect(red1.photographed).toBe(true);
    expect(red1.figures).toEqual(red0.figures);
    expect(red1.scans.every((x) => x.method === "photo")).toBe(true);
    // The same crate is never counted twice: the outlet and shift already have one.
    expect(await CRATE.confirmCrate(bar, { sampleId: "crate-azulejo-fri", checked: ["red"] })).toMatchObject({ ok: false, status: 409 });
    // A different count changes the shift's bottles: one more red bottle is one more bottle opened.
    await STORIES.resetPhotoStory("empties");
    const more = await CRATE.confirmCrate(bar, { sampleId: "crate-azulejo-fri", checked: ["red"], counts: { red: red.count + 1 } });
    if (!more.ok) throw new Error(more.error);
    const p2 = POUR.pourFor(bar, "lis"); if (!p2.ok) throw new Error("pour");
    expect(p2.pour.empties.shifts.find((x) => x.id === shiftId)!.figures.scanned).toBe(red.count + 1);
  });
});

describe("planting the photo stories moves no other story", () => {
  it("leaves stock, over pouring and flagged cases as they were", async () => {
    const fnb = user("u-fnb");
    // Over pouring's figures, without how each empty was logged (a photographed crate stands in for its scans).
    const pourFigures = () => { const p = POUR.pourFor(fnb, "lis"); if (!p.ok) throw new Error("pour"); return JSON.stringify({ wine: p.pour.wine, spirits: p.pour.spirits, staff: p.pour.staff, shifts: p.pour.empties.shifts.map((x) => [x.id, x.figures]) }); };
    const before = { stock: ST.stockFor(fnb, "lis", ST.cleanEntries(fnb, {})).map((r) => [r.ingredientId, r.estimated]), pour: pourFigures(), cases: JSON.stringify(SNAP.snapshotFor(fnb).seedInvestigations) };
    await STORIES.ensurePhotoStories();
    const after = { stock: ST.stockFor(fnb, "lis", ST.cleanEntries(fnb, {})).map((r) => [r.ingredientId, r.estimated]), pour: pourFigures(), cases: JSON.stringify(SNAP.snapshotFor(fnb).seedInvestigations) };
    expect(after).toEqual(before);
    expect((loadStore().requisitions ?? []).every((r) => r.planted)).toBe(true);
  });
});
