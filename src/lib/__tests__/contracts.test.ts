// Approved suppliers, contract prices, price list imports and price rise alerts (Step 4), on the demo group.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-contracts-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { userById } = await import("../data/catalog");
const { checkPriceList, contractOn, inHotelCurrency, isoDate, lineOn, priceOf, riseOf } = await import("../domain/contracts");
const { inOrg } = await import("../server/tenant");
const { catalogueLine, suppliersFor, createPurchaseOrders, mayManage } = await import("../server/procurement");
const { checkPrices, closePriceAlert, saveApproval, savePrices, saveThreshold } = await import("../server/price-lists");
const { loadStore } = await import("../server/purchasing-store");
const { DEMO_TODAY, addDays } = await import("../util");

const rates = [{ from: "AED" as const, to: "OMR" as const, rate: "0.1047", date: DEMO_TODAY, source: "test" }];
const k = (price: number, from: string, to: string, at = "2026-01-01T00:00") => ({ id: `k${price}`, price, currency: "AED" as const, from, to, ref: "r", source: "seed" as const, by: "u", at });

describe("contract prices", () => {
  it("uses the contract in force today, inclusive of both dates, and the next one after", () => {
    const line = { contracts: [k(30, addDays(DEMO_TODAY, -10), DEMO_TODAY), k(33, addDays(DEMO_TODAY, 1), addDays(DEMO_TODAY, 90))] };
    expect(contractOn(line, DEMO_TODAY)?.price).toBe(30);
    expect(contractOn(line, addDays(DEMO_TODAY, 1))?.price).toBe(33);
    expect(contractOn(line, addDays(DEMO_TODAY, 91))).toBeUndefined();
  });

  it("converts a dirham price to rials to the baisa, never by floating point", () => {
    expect(inHotelCurrency(30.5, "AED", "OMR", rates)).toBe(3.193);
    expect(inHotelCurrency(30.5, "AED", "EUR", rates)).toBeNull();
    const line = { propertyId: "sol-mct", supplierId: "sea", ingredientId: "salmon", code: "X", barcode: "1", packSize: 1, packLabel: "kg", agreedPrice: 3, vatRate: 0.05, preferred: true, contracts: [k(30.5, addDays(DEMO_TODAY, -1), DEMO_TODAY)] };
    expect(lineOn(line, DEMO_TODAY, "OMR", rates)).toMatchObject({ agreedPrice: 3.193, billedPrice: 30.5 });
  });

  it("reads prices and dates as spreadsheets write them, and refuses the rest", () => {
    expect(isoDate("11.12.2026")).toBe("2026-12-11");
    expect(isoDate("11/12/2026")).toBe("2026-12-11");
    expect(isoDate("31.02.2026")).toBeNull();
    expect(priceOf("4,125", "OMR")).toBe(4.125);
    expect(priceOf("4.1255", "OMR")).toBeNull();
    expect(priceOf("1,234.50", "EUR")).toBeNull();
    expect(riseOf(30, 32.16)).toBe(0.072);
  });

  it("checks a price list row by row: unknown items, duplicates, bad dates, and rises above the threshold", () => {
    const lines = [{ propertyId: "p", supplierId: "s", ingredientId: "a", name: "Salmon fillet", code: "SAL", barcode: "29001", packSize: 1, packLabel: "kg", agreedPrice: 30, vatRate: 0, preferred: true, contracts: [{ ...k(30, addDays(DEMO_TODAY, -5), addDays(DEMO_TODAY, 5)), currency: "EUR" as const }] }];
    const rows = checkPriceList([
      { item: "SAL", price: "32.40", from: addDays(DEMO_TODAY, 1), to: addDays(DEMO_TODAY, 60) },
      { item: "sal", price: "31", from: addDays(DEMO_TODAY, 1), to: addDays(DEMO_TODAY, 60) },
      { item: "Lobster", price: "80", from: addDays(DEMO_TODAY, 1), to: addDays(DEMO_TODAY, 60) },
      { item: "29001", price: "abc", from: "x", to: "y" },
    ], lines, "EUR", DEMO_TODAY, 0.05);
    expect(rows.map((r) => r.status)).toEqual(["alert", "error", "error", "error"]);
    expect(rows[0]).toMatchObject({ was: 30, rise: 0.08, row: 2 });
    expect(rows[1].problem).toBe("Listed twice");
    expect(rows[2].problem).toBe("Not in this supplier's catalogue");
  });
});

describe("the demo group's suppliers", () => {
  const buyer = userById["u-sol-buy"];
  it("shows approvals, today's contract price and tomorrow's rise above 5% at Muscat", () => inOrg("solenne", () => {
    const r = suppliersFor(buyer, "sol-mct");
    if (!r.ok) throw new Error(r.error);
    expect(r.suppliers.find((s) => s.id === "sea")).toMatchObject({ approval: "group", currency: "AED" });
    const salmon = r.catalogue.find((c) => c.supplierId === "sea" && c.ingredientId === "salmon")!;
    expect(salmon.contract?.currency).toBe("AED");
    expect(salmon.next).toMatchObject({ from: addDays(DEMO_TODAY, 1), alert: true });
    expect(salmon.next!.rise).toBeGreaterThan(0.05);
    expect(r.alerts).toHaveLength(1);
    expect(r.threshold).toBe(0.05);
    expect(r.mayApprove).toEqual({ group: false, hotel: false });
  }));

  it("lets the regional manager approve for the group, the general manager only for the hotel, and the buyer neither", () => inOrg("solenne", () => {
    expect(saveApproval(userById["u-sol-gm-mct"], "sol-mct", { supplierId: "sea-alt", level: "group" })).toMatchObject({ ok: false, status: 403 });
    expect(saveApproval(userById["u-sol-gm-mct"], "sol-mct", { supplierId: "sea-alt", level: "hotel" })).toMatchObject({ ok: true, approval: "hotel" });
    expect(saveApproval(buyer, "sol-mct", { supplierId: "sea-alt", level: "none" })).toMatchObject({ ok: false, status: 403 });
    expect(saveApproval(userById["u-sol-rm"], "sol-ber", { supplierId: "produce", level: "group" })).toMatchObject({ ok: true, approval: "group" });
    // A general manager cannot take away a group approval.
    expect(saveApproval(userById["u-sol-gm-ber"], "sol-ber", { supplierId: "produce", level: "none" })).toMatchObject({ ok: false, status: 403 });
    expect(loadStore().records!.audit.some((a) => a.action === "Supplier approved for the group" && a.userId === "u-sol-rm")).toBe(true);
    // Lisbon's people cannot reach the group's hotels.
    expect(saveApproval(userById["u-gm"], "sol-mct", { supplierId: "sea", level: "hotel" })).toMatchObject({ ok: false, status: 403 });
  }));

  it("imports a price list after a preview, opens an alert above the threshold, and the agreed price follows from its start", () => inOrg("solenne", () => {
    const rows = [{ item: "lamb", price: "999", from: DEMO_TODAY, to: addDays(DEMO_TODAY, 30) }];
    const lamb = catalogueLine("sol-mct", "meat", "lamb")!;
    rows[0].item = lamb.code;
    rows[0].price = String(Math.round(lamb.agreedPrice * 1.2 * 1000) / 1000);
    const check = checkPrices(buyer, "sol-mct", { supplierId: "meat", rows });
    if (!check.ok) throw new Error(check.error);
    expect(check.check.rows[0].status).toBe("alert");
    const saved = savePrices(buyer, "sol-mct", { supplierId: "meat", rows, ref: "Atlas list", source: "xlsx" });
    expect(saved).toMatchObject({ ok: true, saved: 1, alerts: 1 });
    expect(catalogueLine("sol-mct", "meat", "lamb")!.agreedPrice).toBe(Number(rows[0].price));
    expect(loadStore().notify.notices.some((n) => n.type === "price_rise" && n.to === "u-sol-rm")).toBe(true);
    // A new order uses today's contract price.
    const po = createPurchaseOrders(buyer, "sol-mct", [{ ingredientId: "lamb", supplierId: "meat", qty: 5 }]);
    if (!po.ok) throw new Error(po.error);
    expect(po.orders[0].lines[0].unitPrice).toBe(Number(rows[0].price));
    // Importing follows the rule for changing the catalogue; Lisbon's head chef cannot. An alert closes with who checked it.
    expect(checkPrices(userById["u-sol-fnb"], "sol-mct", { supplierId: "meat", rows }).ok).toBe(mayManage(userById["u-sol-fnb"]));
    expect(checkPrices(userById["u-chef"], "sol-mct", { supplierId: "meat", rows }).ok).toBe(false);
    const open = loadStore().procurement!.priceAlerts!.filter((a) => a.status === "open");
    expect(closePriceAlert(buyer, "sol-mct", { id: open[0].id })).toMatchObject({ ok: true });
    expect(loadStore().procurement!.priceAlerts!.find((a) => a.id === open[0].id)).toMatchObject({ status: "accepted", decidedBy: "u-sol-buy" });
  }));

  it("orders from the dirham supplier keep the rate and its date", () => inOrg("solenne", () => {
    const po = createPurchaseOrders(buyer, "sol-mct", [{ ingredientId: "hammour", supplierId: "sea", qty: 4 }]);
    if (!po.ok) throw new Error(po.error);
    expect(po.orders[0].billing).toMatchObject({ currency: "AED", rate: "0.1047" });
  }));

  it("lets only the controller or the general manager set the alert threshold, from 1% to 50%", () => inOrg("solenne", () => {
    expect(saveThreshold(buyer, "sol-mct", { threshold: 0.1 })).toMatchObject({ ok: false, status: 403 });
    expect(saveThreshold(userById["u-sol-fc"], "sol-mct", { threshold: 0.6 })).toMatchObject({ ok: false, status: 400 });
    expect(saveThreshold(userById["u-sol-fc"], "sol-mct", { threshold: 0.08 })).toMatchObject({ ok: true, threshold: 0.08 });
  }));
});

