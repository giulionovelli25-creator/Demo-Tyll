// WhatsApp ordering, delivery note capture and margin alerts: the hero story end to end on the server, replayed after a
// reset, and the rules of each feature.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-three-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { resetPurchasingStore, loadStore } = await import("../server/purchasing-store");
const { userById } = await import("../data/catalog");
const STORY = await import("../server/story");
const DN = await import("../server/delivery-notes");
const WA = await import("../server/whatsapp");
const MG = await import("../server/margin");
const { DEMO_TODAY, addDays } = await import("../util");
const SNAP = await import("../server/snapshot");
const BU = await import("../server/bought-used");
const EX = await import("../server/expiry");
const PU = await import("../server/purchasing");
const ST = await import("../server/stock");
const VA = await import("../server/variance");

const U = (id: string) => userById[id];
const order = (id: string) => loadStore().requests.find((r) => r.id === id)!;

beforeEach(() => resetPurchasingStore());

/** The hero story live, as a presenter does it: apply the reply, confirm the sample note, decide the margin alert. */
function playStory() {
  STORY.ensureHeroStory();
  // 1. The WhatsApp reply on today's order: two proposed changes, nothing changed until a person taps.
  const reply = order(DN.STORY.reply.id);
  const proposals = reply.proposals!.filter((p) => p.status === "proposed");
  expect(proposals.map((p) => [p.kind, p.from, p.to])).toEqual([["qty", "12", "8"], ["price", "35.00", "38.50"]]);
  expect(reply.lines.find((l) => l.ingredientId === "salmon")!.qty).toBe(12);
  for (const p of proposals) {
    const r = WA.decideProposal(U("u-buy"), reply.id, { proposalId: p.id, decision: "apply" });
    if (!r.ok) throw new Error(r.error);
  }
  const after = order(DN.STORY.reply.id).lines.find((l) => l.ingredientId === "salmon")!;
  expect([after.qty, after.unitPrice]).toEqual([8, 38.5]);
  // 2. The sample delivery note for this morning's delivery: one short delivery and one price above agreed.
  const read = DN.readNote(U("u-store"), { action: "read", sampleId: "peixaria-today" });
  if (!read.ok) throw new Error(read.error);
  expect(read.read.request?.id).toBe(DN.STORY.live.id);
  expect(read.read.differences.map((d) => [d.type, d.ingredientId, d.value])).toEqual([["short_delivery", "salmon", 35], ["price_above_agreed", "lobster", 52]]);
  const stockBefore = order(DN.STORY.live.id).receipts?.length ?? 0;
  const done = DN.confirmNote(U("u-store"), { sampleId: "peixaria-today", requestId: DN.STORY.live.id });
  if (!done.ok) throw new Error(done.error);
  expect(done.credits.map((k) => k.amount)).toEqual([35, 52]);
  expect(order(DN.STORY.live.id).status).toBe("received");
  expect(order(DN.STORY.live.id).receipts!.length).toBe(stockBefore + 1);
  // 3. The margin alert: Lobster linguine down about 5 points, an option recorded by the F&B director.
  const list = MG.marginAlertsFor(U("u-fnb"));
  if (!list.ok) throw new Error(list.error);
  const lob = list.alerts.find((a) => a.itemId === "lobster")!;
  expect(lob.status).toBe("open");
  expect(lob.effect.drop).toBeGreaterThan(4.5);
  expect(lob.effect.drop).toBeLessThan(5.5);
  expect(lob.options.map((o) => o.option)).toEqual(["raise_price", "switch_supplier", "adjust_portion", "accept"]);
  const d = MG.decideMarginAlert(U("u-fnb"), { id: lob.id, option: "raise_price" });
  if (!d.ok) throw new Error(d.error);
  expect(d.alert.decision).toMatchObject({ option: "raise_price", by: "u-fnb" });
  return { credits: done.credits, alertId: lob.id };
}

describe("The hero story, end to end", () => {
  it("is planted as done for the hero order: reply applied, note confirmed, credit chased with a reminder today", () => {
    STORY.ensureHeroStory();
    const hero = order(DN.STORY.hero.id);
    expect(hero.thread![0]).toMatchObject({ from: "tyll", kind: "order" });
    expect(hero.proposals!.map((p) => [p.kind, p.status, p.decided?.by])).toEqual([["qty", "applied", "u-buy"], ["price", "applied", "u-buy"]]);
    const lob = hero.lines.find((l) => l.ingredientId === "lobster")!;
    expect([lob.qty, lob.unitPrice, lob.received]).toEqual([8, 98, 8]);
    const credit = hero.credits!.find((k) => k.schedule)!;
    expect(credit).toMatchObject({ amount: 98, channel: "whatsapp", status: "reminder_sent" });
    expect(credit.reminders!.map((r) => r.at.slice(0, 10))).toEqual([DEMO_TODAY]);
    expect(hero.receipts![0].at.slice(0, 10)).toBe(addDays(DEMO_TODAY, -1));
  });
  it("plays live, resets, and plays again with the same numbers", () => {
    const first = playStory();
    STORY.resetHeroStory();
    // Back to the start: the reply unapplied, the delivery waiting, the alert open.
    expect(order(DN.STORY.reply.id).proposals!.every((p) => p.status === "proposed")).toBe(true);
    expect(order(DN.STORY.live.id).status).toBe("approved");
    const list = MG.marginAlertsFor(U("u-fnb"));
    if (!list.ok) throw new Error(list.error);
    expect(list.alerts.find((a) => a.itemId === "lobster")!.status).toBe("open");
    const second = playStory();
    expect(second.credits.map((k) => k.amount)).toEqual(first.credits.map((k) => k.amount));
  });
  it("resetting the story touches no other story or record", () => {
    STORY.ensureHeroStory();
    const others = loadStore().requests.filter((r) => !r.id.startsWith("PR-LIS-09")).map((r) => `${r.id}:${r.status}:${r.updatedAt}`);
    STORY.resetHeroStory();
    expect(loadStore().requests.filter((r) => !r.id.startsWith("PR-LIS-09")).map((r) => `${r.id}:${r.status}:${r.updatedAt}`)).toEqual(others);
  });
  it("planting the story leaves the other stories' numbers as they were", () => {
    // The story's past orders stand in for deliveries the dataset already holds, so stock, the order plan (Predictions),
    // the bought against used check, expiring batches, the flagged cases and stock missing at counts do not move when it
    // is planted.
    const fnb = U("u-fnb");
    const E = { waste: [], counts: [], overrides: [], recipes: [], receipts: [] };
    const take = () => {
      const plan = PU.monthPlanFor(fnb, "lis", E);
      const bu = BU.boughtUsedFor(fnb, "lis");
      if (!plan.ok || !bu.ok) throw new Error("not available");
      const exp = EX.expiringFor(fnb, "lis", E, 3) as { totals: { batches: number; atRisk: number; atRiskValue: number; expired: number } };
      return {
        plan: plan.plan.items.map((i) => `${i.ingredientId}:${i.health}:${i.nextQty}`),
        // Quantities only: the value follows the weighted average cost, which the story's confirmed prices move on purpose.
        stock: ST.stockFor(fnb, "lis", E).map((r) => `${r.ingredientId}:${r.received}:${r.usage}:${r.estimated}`),
        bought: bu.summary,
        expiring: { batches: exp.totals.batches, atRisk: exp.totals.atRisk, atRiskValue: exp.totals.atRiskValue, expired: exp.totals.expired },
        cases: SNAP.snapshotFor(fnb).exceptions.map((x) => `${x.id}:${JSON.stringify(x).length}`),
        // Stock missing at counts, one of the Overview's six kinds of money lost.
        counts: JSON.stringify(VA.periodsFor(fnb, "lis")),
      };
    };
    const before = take();
    STORY.ensureHeroStory();
    expect(take()).toEqual(before);
  });
});
