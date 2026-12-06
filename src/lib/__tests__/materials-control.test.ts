// Materials control gaps closed after the Radisson call (5 December 2026): approval limits set on screen, and cost of sales.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-materials-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { userById } = await import("../data/catalog");
const { costOfSales } = await import("../server/cost-of-sales");
const { approvalPolicyFor, approvalStepsAt, stepAfter } = await import("../server/approval-policy");
const { savePurchasingSettings } = await import("../server/procurement");
const { resetPurchasingStore: resetStore } = await import("../server/purchasing-store");

describe("cost of sales", () => {
  it("gives sales, recipe cost, bought and waste for food and beverage, at hotel-like shares", () => {
    const r = costOfSales(userById["u-buy"], "lis");
    if (!r.ok) throw new Error(r.error);
    expect(r.lines.map((l) => l.dept)).toEqual(["food", "beverage"]);
    for (const l of r.lines) {
      expect(l.sales).toBeGreaterThan(0);
      expect(l.recipeCost / l.sales).toBeGreaterThan(0.15);
      expect(l.recipeCost / l.sales).toBeLessThan(0.4);
      expect(l.bought / l.sales).toBeGreaterThan(0.15);
      expect(l.bought / l.sales).toBeLessThan(0.4);
    }
    expect(r.total.sales).toBeCloseTo(r.lines[0].sales + r.lines[1].sales, 1);
  });
  it("needs the whole hotel: the head chef sees one outlet only", () => {
    expect(costOfSales(userById["u-chef"], "lis").ok).toBe(false);
  });
});

describe("approval limits set on screen", () => {
  beforeEach(() => resetStore());
  it("only the financial controller or the general manager change them, in order", () => {
    expect(savePurchasingSettings(userById["u-buy"], "lis", { limits: { accountingAbove: 0, fnbAbove: 3000, managerAbove: 8000 } }).ok).toBe(false);
    expect(savePurchasingSettings(userById["u-fc"], "lis", { limits: { accountingAbove: 0, fnbAbove: 9000, managerAbove: 8000 } }).ok).toBe(false);
    expect(savePurchasingSettings(userById["u-fc"], "lis", { limits: { accountingAbove: 0, fnbAbove: 3000, managerAbove: 8000 } }).ok).toBe(true);
    expect(approvalPolicyFor("lis")).toMatchObject({ accountingAbove: 0, fnbAbove: 3000, managerAbove: 8000, fnbLabel: "F&B director" });
    expect(approvalStepsAt("lis", 2500)).toEqual(["purchasing", "accounting"]);
    expect(approvalStepsAt("lis", 9000)).toEqual(["purchasing", "accounting", "fnb", "manager"]);
  });
  it("an order never goes back a step when a limit moves", () => {
    savePurchasingSettings(userById["u-gm"], "lis", { limits: { accountingAbove: 0, fnbAbove: 10000, managerAbove: 20000 } });
    // Waiting at the F&B step from before the change: the next step is the manager's only if the total is still above it.
    expect(stepAfter("lis", 6000, "fnb")).toBe("approved");
    expect(stepAfter("lis", 25000, "fnb")).toBe("manager");
    expect(stepAfter("lis", 500, "purchasing")).toBe("accounting");
  });
});

describe("last month's closing count", () => {
  beforeEach(() => resetStore());
  it("is approved and shows in last month's report, while today's stock take still waits", async () => {
    const { ensureStockTakeStory, monthEnd, stockTakesFor } = await import("../server/stocktake");
    const { DEMO_TODAY, addDays } = await import("../util");
    ensureStockTakeStory("lis");
    ensureStockTakeStory("lis");
    const end = addDays(`${DEMO_TODAY.slice(0, 7)}-01`, -1);
    const all = stockTakesFor(userById["u-fnb"], "lis");
    if (!all.ok) throw new Error(all.error);
    const closing = all.takes.filter((t) => t.kind === "full" && t.date === end);
    expect(closing).toHaveLength(1);
    expect(closing[0].status).toBe("approved");
    expect(all.takes.some((t) => t.status === "submitted" && t.date === DEMO_TODAY)).toBe(true);
    const r = monthEnd(userById["u-fnb"], "lis", end.slice(0, 7));
    if (!r.ok) throw new Error(r.error);
    expect(r.takes).toHaveLength(1);
    expect(r.totals.net).toBeLessThan(0);
  });
});
