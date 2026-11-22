// The rules behind WhatsApp ordering, delivery note capture and margin alerts, one by one: reading replies in English,
// Portuguese and Arabic, nothing changing without a person, each difference type, chasing and stopping credit requests,
// the margin threshold, grouping and options, who may do what, and the failure states.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-three-rules-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { resetPurchasingStore, loadStore } = await import("../server/purchasing-store");
const { userById } = await import("../data/catalog");
const { readReply, normalise } = await import("../domain/reply-reader");
const { findDifferences } = await import("../domain/delivery-note");
const { alerts, dishEffect, groupsWith, optionEffects, DEFAULT_THRESHOLD } = await import("../domain/margin-alerts");
const STORY = await import("../server/story");
const DN = await import("../server/delivery-notes");
const WA = await import("../server/whatsapp");
const MG = await import("../server/margin");
const { DEMO_TODAY, addDays } = await import("../util");

const U = (id: string) => userById[id];
const order = (id: string) => loadStore().requests.find((r) => r.id === id)!;
const lines = [{ ingredientId: "salmon", qty: 12, unitPrice: 35 }, { ingredientId: "lobster", qty: 3, unitPrice: 85 }];
const read = (text: string) => readReply(text, lines, addDays(DEMO_TODAY, 1), DEMO_TODAY);

beforeEach(() => resetPurchasingStore());

describe("Reading a supplier's reply", () => {
  it("reads English: a quantity and a price on one item", () => {
    const r = read("Good morning, only 8 kg salmon tomorrow, price now €38.50/kg. Lobster ok.");
    expect(r.lang).toBe("en");
    expect(r.proposals.map((p) => [p.kind, p.ingredientId, p.from, p.to])).toEqual([["qty", "salmon", "12", "8"], ["price", "salmon", "35.00", "38.50"]]);
    expect(r.needsPerson).toBe(false);
  });
  it("reads Portuguese, with a decimal comma", () => {
    const r = read("Bom dia! Só 9 quilos de salmão, preço 36,40 €. Lagosta ok.");
    expect(r.lang).toBe("pt");
    expect(r.proposals.map((p) => [p.kind, p.ingredientId, p.to])).toEqual([["qty", "salmon", "9"], ["price", "salmon", "36.40"]]);
  });
  it("reads Arabic, with Arabic digits", () => {
    expect(normalise("٤ كغ")).toBe("4 كغ");
    const r = read("صباح الخير، فقط ٤ كغ سلمون");
    expect(r.lang).toBe("ar");
    expect(r.proposals.map((p) => [p.kind, p.ingredientId, p.to])).toEqual([["qty", "salmon", "4"]]);
  });
  it("reads a plain confirmation as no change", () => {
    const r = read("Confirmed, thank you. See you tomorrow.");
    expect(r.confirms).toBe(true);
    expect(r.proposals).toEqual([]);
    expect(r.needsPerson).toBe(false);
  });
  it("sends a reply it cannot tie to the order to a person, and proposes nothing from it", () => {
    const r = read("ok ok maybe less tmrw, the van is full, call me 🙏");
    expect(r.needsPerson).toBe(true);
    expect(r.reason).toBeTruthy();
    const loose = read("Only 5 tomorrow");
    expect(loose.needsPerson).toBe(true);
  });
  it("leaves items that are not on the order alone", () => {
    const r = read("Asparagus only 2 kg");
    expect(r.proposals.filter((p) => p.ingredientId === "asparagus")).toEqual([]);
  });
});

describe("Nothing changes without a person", () => {
  it("a reply only proposes: the order keeps its lines until purchasing applies each change", () => {
    STORY.ensureHeroStory();
    const r = order(DN.STORY.reply.id);
    expect(r.lines.find((l) => l.ingredientId === "salmon")!.qty).toBe(12);
    const [qty, price] = r.proposals!;
    // Keep one, apply the other: each is decided on its own, with who and when.
    const kept = WA.decideProposal(U("u-buy"), r.id, { proposalId: price.id, decision: "keep" });
    expect(kept.ok).toBe(true);
    expect(order(r.id).lines.find((l) => l.ingredientId === "salmon")!.unitPrice).toBe(35);
    const applied = WA.decideProposal(U("u-buy"), r.id, { proposalId: qty.id, decision: "apply" });
    expect(applied.ok).toBe(true);
    const after = order(r.id);
    expect(after.lines.find((l) => l.ingredientId === "salmon")!.qty).toBe(8);
    expect(after.proposals!.map((p) => [p.status, p.decided?.by])).toEqual([["applied", "u-buy"], ["kept", "u-buy"]]);
    // Decided once: a second tap is refused.
    expect(WA.decideProposal(U("u-buy"), r.id, { proposalId: qty.id, decision: "apply" }).ok).toBe(false);
  });
  it("only purchasing applies a change; the chef and the F&B director cannot", () => {
    STORY.ensureHeroStory();
    const r = order(DN.STORY.reply.id);
    for (const who of ["u-chef", "u-fnb", "u-store"]) {
      const res = WA.decideProposal(U(who), r.id, { proposalId: r.proposals![0].id, decision: "apply" });
      expect(res.ok, who).toBe(false);
    }
    expect(order(r.id).proposals!.every((p) => p.status === "proposed")).toBe(true);
  });
  it("a reply that needs a person gets a written answer on the thread, logged and not sent", () => {
    STORY.ensureHeroStory();
    const r = loadStore().requests.find((x) => x.thread?.some((m) => m.read?.needsPerson))!;
    const res = WA.replyAsPerson(U("u-buy"), r.id, { text: "Please send what you have; we will take the rest Thursday." });
    expect(res.ok).toBe(true);
    const last = order(r.id).thread!.at(-1)!;
    expect(last).toMatchObject({ from: "person", by: "u-buy" });
  });
  it("only the storekeeper or purchasing confirms a delivery note; the confirmation is the credit request's authorisation", () => {
    STORY.ensureHeroStory();
    expect(DN.confirmNote(U("u-chef"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id }).ok).toBe(false);
    expect(DN.confirmNote(U("u-fnb"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id }).ok).toBe(false);
    expect(order(DN.STORY.live.id).credits ?? []).toEqual([]);
    const ok = DN.confirmNote(U("u-store"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id });
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.credits.every((k) => k.by === "u-store")).toBe(true);
  });
  it("only the F&B director records a margin decision or sets the threshold", () => {
    STORY.ensureHeroStory();
    const list = MG.marginAlertsFor(U("u-chef"));
    if (!list.ok) throw new Error(list.error);
    const id = list.alerts[0].id;
    expect(list.mayDecide).toBe(false);
    expect(MG.decideMarginAlert(U("u-chef"), { id, option: "accept" }).ok).toBe(false);
    expect(MG.decideMarginAlert(U("u-buy"), { id, option: "accept" }).ok).toBe(false);
    expect(MG.saveThreshold(U("u-chef"), { threshold: 5 }).ok).toBe(false);
    const done = MG.decideMarginAlert(U("u-fnb"), { id, option: "accept" });
    if (!done.ok) throw new Error(done.error);
    expect(done.alert.decision).toMatchObject({ option: "accept", by: "u-fnb" });
  });
});

describe("Differences on a delivery note", () => {
  const order5 = [{ ingredientId: "salmon", qty: 10, agreed: 35 }, { ingredientId: "lobster", qty: 4, agreed: 85 }, { ingredientId: "asparagus", qty: 5, agreed: 18 }, { ingredientId: "herbs", qty: 2, agreed: 14 }];
  const invoice = [{ ingredientId: "salmon", qty: 10, unitPrice: 35 }, { ingredientId: "lobster", qty: 4, unitPrice: 98 }, { ingredientId: "herbs", qty: 2, unitPrice: 14 }];
  const note = [
    { ingredientId: "salmon", text: "Salmão", qty: 9, unit: "kg", price: 35, confidence: 0.96 },
    { ingredientId: "lobster", text: "Lagosta", qty: 4, unit: "kg", price: 98, confidence: 0.9 },
    { ingredientId: "romaine", text: "Alface romana", qty: 6, unit: "kg", price: 4.2, confidence: 0.9, substituteFor: "asparagus" },
    { ingredientId: "lemon", text: "Limões", qty: 20, unit: "units", price: 0.5, confidence: 0.62 },
  ];
  const diffs = findDifferences(note, order5, invoice);
  const of = (t: string) => diffs.find((d) => d.type === t)!;
  it("finds each type, with the money owed back", () => {
    expect(diffs.map((d) => d.type).sort()).toEqual(["extra_item", "missing_item", "price_above_agreed", "short_delivery", "substitution"]);
    expect(of("short_delivery")).toMatchObject({ ingredientId: "salmon", invoiced: 10, delivered: 9, value: 35 });
    expect(of("price_above_agreed")).toMatchObject({ ingredientId: "lobster", price: 98, agreed: 85, value: 52 });
    expect(of("substitution")).toMatchObject({ ingredientId: "asparagus", noteText: "Alface romana", value: 0 });
    expect(of("missing_item")).toMatchObject({ ingredientId: "herbs", invoiced: 2, value: 28 });
    expect(of("extra_item")).toMatchObject({ ingredientId: "lemon", noteText: "Limões", value: 0 });
  });
  it("finds nothing when the note matches the order and the invoice", () => {
    expect(findDifferences([{ ingredientId: "salmon", text: "Salmão", qty: 10, unit: "kg", price: 35, confidence: 1 }], [{ ingredientId: "salmon", qty: 10, agreed: 35 }], [{ ingredientId: "salmon", qty: 10, unitPrice: 35 }])).toEqual([]);
  });
});

describe("Reading a note: the failure states", () => {
  beforeEach(() => STORY.ensureHeroStory());
  it("a blurred photo cannot be read and cannot be confirmed", () => {
    const r = DN.readNote(U("u-buy"), { sampleId: "blurred" });
    if (!r.ok) throw new Error(r.error);
    expect(r.read.match).toBe("unreadable");
    expect(DN.confirmNote(U("u-buy"), { sampleId: "blurred", requestId: DN.STORY.live.id }).ok).toBe(false);
  });
  it("a note for an order already received has no matching order, and offers the supplier's waiting orders", () => {
    const r = DN.readNote(U("u-buy"), { sampleId: "peixaria-hero" });
    if (!r.ok) throw new Error(r.error);
    expect(r.read.match).toBe("none");
    expect(r.read.candidates.map((c) => c.id)).toContain(DN.STORY.live.id);
  });
  it("a note with a substitute and an extra line is a partial match", () => {
    const r = DN.readNote(U("u-buy"), { sampleId: "hortas-today" });
    if (!r.ok) throw new Error(r.error);
    expect(r.read.match).toBe("partial");
    expect(r.read.lowConfidence).toBe(1);
    // The substitute is accounted for as the substitution; only the line nobody ordered is "not on the order".
    expect(r.read.unmatched).toEqual(["Limões"]);
  });
  it("a person's correction is read again before confirming, and counts as certain", () => {
    const r = DN.readNote(U("u-buy"), { sampleId: "peixaria-today", lines: [{ ingredientId: "salmon", qty: 10 }] });
    if (!r.ok) throw new Error(r.error);
    expect(r.read.differences.map((d) => d.type)).toEqual(["price_above_agreed"]);
    expect(r.read.sample.lines.find((l) => l.ingredientId === "salmon")!.confidence).toBe(1);
  });
  it("an uploaded photo is matched to the sample for the chosen order, and says so", () => {
    const r = DN.readNote(U("u-buy"), { uploaded: true, requestId: DN.STORY.live.id });
    if (!r.ok) throw new Error(r.error);
    expect(r.read.uploaded).toBe(true);
    expect(r.read.sample.id).toBe("peixaria-today");
  });
});

describe("Credit requests: chased on a schedule, stopped in one tap", () => {
  beforeEach(() => STORY.ensureHeroStory());
  it("sends a reminder after 1, 3 and 7 days, on the supplier's channel", () => {
    const res = DN.confirmNote(U("u-buy"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id }, { at: `${addDays(DEMO_TODAY, -7)}T08:00` });
    if (!res.ok) throw new Error(res.error);
    DN.ensureReminders();
    const k = order(DN.STORY.live.id).credits!.find((c) => c.schedule)!;
    expect(k.reminders!.map((r) => r.at.slice(0, 10))).toEqual([1, 3, 7].map((d) => addDays(DEMO_TODAY, -7 + d)));
    expect(k.status).toBe("reminder_sent");
    expect(order(DN.STORY.live.id).thread!.filter((m) => m.kind === "reminder").length).toBe(3 * 2);
  });
  it("a stopped chase sends no more reminders, and can be restarted", () => {
    const res = DN.confirmNote(U("u-buy"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id }, { at: `${addDays(DEMO_TODAY, -2)}T08:00` });
    if (!res.ok) throw new Error(res.error);
    const k = res.credits[0];
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: k.id, action: "stop" }).ok).toBe(true);
    DN.ensureReminders();
    expect(order(DN.STORY.live.id).credits!.find((c) => c.id === k.id)!.reminders).toEqual([]);
    const list = DN.creditsFor(U("u-buy"));
    if (!list.ok) throw new Error(list.error);
    expect(list.credits.find((c) => c.id === k.id)!.nextReminder).toBeNull();
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: k.id, action: "resume" }).ok).toBe(true);
    DN.ensureReminders();
    expect(order(DN.STORY.live.id).credits!.find((c) => c.id === k.id)!.reminders!.length).toBe(1);
  });
  it("credited moves the money to recovered; written off needs a reason; neither can change again", () => {
    const res = DN.confirmNote(U("u-buy"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id });
    if (!res.ok) throw new Error(res.error);
    const [a, b] = res.credits;
    const before = DN.creditsFor(U("u-buy"));
    if (!before.ok) throw new Error(before.error);
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: a.id, action: "credited" }).ok).toBe(true);
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: b.id, action: "written_off" }).ok).toBe(false);
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: b.id, action: "written_off", note: "Supplier will not pay, agreed with the F&B director" }).ok).toBe(true);
    const after = DN.creditsFor(U("u-buy"));
    if (!after.ok) throw new Error(after.error);
    expect(after.totals.recovered - before.totals.recovered).toBeCloseTo(a.amount, 2);
    expect(after.totals.writtenOff).toBeCloseTo(b.amount, 2);
    expect(after.totals.chasing).toBeCloseTo(before.totals.chasing - a.amount - b.amount, 2);
    expect(DN.creditAction(U("u-buy"), { requestId: DN.STORY.live.id, creditId: a.id, action: "stop" }).ok).toBe(false);
    // Only purchasing acts on credit requests.
    expect(DN.creditAction(U("u-store"), { requestId: DN.STORY.live.id, creditId: a.id, action: "stop" }).ok).toBe(false);
  });
  it("a credit can be skipped or its amount changed before confirming; a skipped price rise becomes the new price", () => {
    const read = DN.readNote(U("u-buy"), { sampleId: "peixaria-today" });
    if (!read.ok) throw new Error(read.error);
    const short = read.read.differences.find((d) => d.type === "short_delivery")!;
    const price = read.read.differences.find((d) => d.type === "price_above_agreed")!;
    const res = DN.confirmNote(U("u-buy"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id, credits: [{ key: short.key, include: true, amount: 30 }, { key: price.key, include: false }] });
    if (!res.ok) throw new Error(res.error);
    expect(res.credits.map((k) => k.amount)).toEqual([30]);
    expect(loadStore().priceChanges!.some((c) => c.ingredientId === "lobster" && c.to === 98 && c.source === "Delivery note")).toBe(true);
  });
});

describe("Margin alerts", () => {
  const recipe = [{ ingredientId: "lobster", qty: 0.15 }, { ingredientId: "linguine", qty: 0.12 }];
  const unit = (p: number) => (g: string) => (g === "lobster" ? p : 2);
  const e = dishEffect("lobster", 39, recipe, unit(85), unit(98), 122);
  it("works the rise through the recipe, at the new price", () => {
    expect(e.costBefore).toBeCloseTo(12.99, 2);
    expect(e.costAfter).toBeCloseTo(14.94, 2);
    expect(e.drop).toBeCloseTo(5.0, 1);
    expect(e.monthlyImpact).toBeCloseTo(1.95 * 122, 1);
  });
  it("alerts at the threshold and above, not below", () => {
    expect(DEFAULT_THRESHOLD).toBe(3);
    expect(alerts(e)).toBe(true);
    expect(alerts(e, 5.5)).toBe(false);
    expect(alerts(dishEffect("lobster", 39, recipe, unit(85), unit(88), 122))).toBe(false);
  });
  it("groups rises within 7 days", () => {
    expect(groupsWith("2026-10-01", "2026-10-08")).toBe(true);
    expect(groupsWith("2026-10-01", "2026-10-09")).toBe(false);
  });
  it("offers four options, each with the margin it leaves", () => {
    const o = optionEffects(e, recipe, "lobster", unit(98), { supplier: "Mar Azul Pescados", price: 82.45, terms: "" });
    expect(o.map((x) => x.option)).toEqual(["raise_price", "switch_supplier", "adjust_portion", "accept"]);
    const raise = o[0];
    expect(raise.value! * 2).toBe(Math.round(raise.value! * 2));
    expect(raise.margin).toBeGreaterThanOrEqual(e.marginBefore - 1e-9);
    expect(Math.round(o[2].value! * 1000) % 5).toBe(0);
    expect(o[2].margin).toBeGreaterThanOrEqual(e.marginBefore - 0.01);
    expect(o[3].margin).toBeCloseTo(e.marginAfter, 6);
  });
  it("two small wine rises in a week make one alert, and the threshold the F&B director sets applies to the next change", () => {
    STORY.ensureHeroStory();
    const list = MG.marginAlertsFor(U("u-fnb"));
    if (!list.ok) throw new Error(list.error);
    const wine = list.alerts.filter((a) => a.causes.every((c) => c.ingredientId === "wine"));
    expect(wine.length).toBeGreaterThan(0);
    for (const a of wine) expect(a.causes.map((c) => [c.from, c.to])).toEqual([[27, 28.1], [28.1, 29.3]]);
    // Each wine rise alone stays under the threshold; together they cross it.
    expect(MG.saveThreshold(U("u-fnb"), { threshold: 20 }).ok).toBe(false);
    expect(MG.saveThreshold(U("u-fnb"), { threshold: 6 })).toMatchObject({ ok: true, threshold: 6 });
    STORY.resetHeroStory();
    const again = MG.marginAlertsFor(U("u-fnb"));
    if (!again.ok) throw new Error(again.error);
    expect(again.threshold).toBe(6);
    expect(again.alerts.some((a) => a.itemId === "lobster")).toBe(false);
  });
  it("switching supplier makes the other supplier preferred for the next orders", () => {
    STORY.ensureHeroStory();
    const list = MG.marginAlertsFor(U("u-fnb"));
    if (!list.ok) throw new Error(list.error);
    const lobster = list.alerts.find((a) => a.itemId === "lobster")!;
    const r = MG.decideMarginAlert(U("u-fnb"), { id: lobster.id, option: "switch_supplier" });
    if (!r.ok) throw new Error(r.error);
    const preferred = loadStore().procurement!.catalogue.find((c) => c.propertyId === "lis" && c.ingredientId === "lobster" && c.preferred)!;
    expect(preferred.supplierId).not.toBe("sea");
    STORY.resetHeroStory();
    expect(loadStore().procurement!.catalogue.find((c) => c.propertyId === "lis" && c.ingredientId === "lobster" && c.preferred)!.supplierId).toBe("sea");
  });
});
