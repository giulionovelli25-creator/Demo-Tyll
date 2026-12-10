// The separate demo group (Solenne Hotels: Berlin in euros, Muscat in rials with three decimals, Dubai in dirhams): its
// records are its own, Lisbon is untouched, and the regional manager sees all three hotels.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-group-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { OUTLETS, propertyById, userById } = await import("../data/catalog");
const { getDataset } = await import("../data/generate");
const { allowedProperties, allowedOutlets } = await import("../domain/access");
const { hotelsByRegion } = await import("../domain/orgs");
const { loadStore, mutateStore } = await import("../server/purchasing-store");
const { inOrg } = await import("../server/tenant");
const { PRICE_RISE } = await import("../server/demo-group-seed");
const { serviceShares } = await import("../server/late-delivery");
const { requestsFor, budgetFor } = await import("../server/purchasing");
const { financeAlerts } = await import("../server/finance");
const { approvalFor } = await import("../domain/contracts");

describe("the demo group", () => {
  it("has Berlin with 4 outlets, Muscat with 3 and Dubai with 3, each in its own currency", () => {
    expect(OUTLETS.filter((o) => o.propertyId === "sol-ber")).toHaveLength(4);
    expect(OUTLETS.filter((o) => o.propertyId === "sol-mct")).toHaveLength(3);
    expect(OUTLETS.filter((o) => o.propertyId === "sol-dxb")).toHaveLength(3);
    expect(["sol-ber", "sol-mct", "sol-dxb"].map((p) => propertyById[p].currency)).toEqual(["EUR", "OMR", "AED"]);
  });

  it("gives the regional manager all three hotels, by region, and Lumière's people none of them", () => {
    const rm = userById["u-sol-rm"];
    expect(allowedProperties(rm)).toEqual(["sol-ber", "sol-mct", "sol-dxb"]);
    expect(hotelsByRegion(allowedProperties(rm)).map((g) => [g.region?.name, g.hotels])).toEqual([["Europe", ["sol-ber"]], ["Gulf", ["sol-mct", "sol-dxb"]]]);
    for (const id of ["u-owner", "u-fc", "u-gm"]) expect(allowedOutlets(userById[id]).every((o) => o.startsWith("lis-"))).toBe(true);
    expect(allowedProperties(userById["u-sol-owner"])).toEqual(["sol-ber", "sol-mct", "sol-dxb"]);
  });

  it("keeps rooms and guest data to Lisbon", () => {
    const d = getDataset();
    expect(d.roomCharges.every((c) => c.propertyId === "lis")).toBe(true);
    expect(d.rooms.every((r) => r.propertyId === "lis")).toBe(true);
  });

  it("bills Muscat's seafood in dirhams, with the rate and its date on every invoice", () => {
    const sea = getDataset().deliveries.filter((d) => d.propertyId === "sol-mct" && d.supplierId === "sea" && d.status === "delivered");
    expect(sea.length).toBeGreaterThan(5);
    for (const d of sea) {
      expect(d.billing).toMatchObject({ currency: "AED", rate: "0.1047" });
      const rials = d.lines.reduce((t, l) => t + l.invoiced * l.invoicePrice, 0);
      expect(Math.abs(d.billing!.net * 0.1047 - rials)).toBeLessThan(0.01);
    }
    expect(getDataset().deliveries.filter((d) => d.propertyId !== "sol-mct").every((d) => !d.billing)).toBe(true);
  });

  it("starts its own records: suppliers, approvals, contract prices, the price rise, orders and audit entries", () => {
    const s = inOrg("solenne", () => loadStore());
    expect(s.orgId).toBe("solenne");
    const p = s.procurement!;
    expect(new Set(p.suppliers.map((x) => x.propertyId))).toEqual(new Set(["sol-ber", "sol-mct", "sol-dxb"]));
    expect(p.suppliers.find((x) => x.propertyId === "sol-mct" && x.id === "sea")?.currency).toBe("AED");
    expect(p.approvals?.some((a) => a.level === "group")).toBe(true);
    const alert = p.priceAlerts![0];
    expect(alert).toMatchObject({ propertyId: PRICE_RISE.propertyId, ingredientId: "salmon", currency: "AED", status: "open" });
    expect(alert.rise).toBeGreaterThan(0.05);
    // Muscat prices are to the baisa: never more than three decimals.
    for (const c of p.catalogue.filter((x) => x.propertyId === "sol-mct")) expect(Math.round(c.agreedPrice * 1000) / 1000).toBe(c.agreedPrice);
    expect(s.requests.map((r) => r.id)).toEqual(["PR-MCT-0001", "PR-MCT-0002", "PR-BER-0001", "PR-DXB-0001"]);
    expect(s.requests[0].billing).toMatchObject({ currency: "AED" });
    expect(s.records!.audit.length).toBeGreaterThanOrEqual(4);
    // Lumière's store has none of it.
    const lis = loadStore();
    expect(lis.procurement?.suppliers.every((x) => x.propertyId === "lis")).toBe(true);
    expect(lis.requests.every((r) => r.propertyId === "lis")).toBe(true);
  });
  it("keeps Lisbon's late delivery story to Lisbon's outlets, as before the group's sales existed", () => {
    const lisbon = new Set(OUTLETS.filter((o) => o.propertyId === "lis").map((o) => o.id));
    for (const share of serviceShares("lis").values()) {
      for (const svc of ["breakfast", "lunch", "dinner"] as const) {
        for (const id of Object.keys(share.outlets[svc])) expect(lisbon.has(id)).toBe(true);
      }
    }
  });
  it("warns on an order from a supplier off the hotel's approved list, and never in Lisbon, which keeps no list", () => {
    expect(requestsFor(userById["u-gm"]).some((r) => r.unapproved)).toBe(false);
    const s = inOrg("solenne", () => loadStore());
    const seen = inOrg("solenne", () => requestsFor(userById["u-sol-rm"]));
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) expect(!!r.unapproved).toBe(!!r.supplierId && !approvalFor(s.procurement!.approvals ?? [], r.supplierId, r.propertyId));
    // Nothing is written back: the flag exists only on the way out.
    expect(s.requests.some((r) => "unapproved" in r)).toBe(false);
    // Every seeded order is from an approved supplier; take one off the list and its orders carry the warning.
    const target = seen.find((r) => r.supplierId)!;
    inOrg("solenne", () => mutateStore((x) => { x.procurement!.approvals = (x.procurement!.approvals ?? []).filter((a) => a.supplierId !== target.supplierId); }));
    const after = inOrg("solenne", () => requestsFor(userById["u-sol-rm"]));
    expect(after.filter((r) => r.supplierId === target.supplierId).every((r) => r.unapproved)).toBe(true);
    expect(after.filter((r) => r.supplierId !== target.supplierId).some((r) => r.unapproved)).toBe(false);
  });
  it("shows no budget for a hotel that has none set, instead of failing to open its orders", () => {
    const seen = inOrg("solenne", () => requestsFor(userById["u-sol-rm"]));
    for (const r of seen) expect(inOrg("solenne", () => budgetFor(r))).toBeNull();
    expect(() => inOrg("solenne", () => financeAlerts(userById["u-sol-rm"]))).not.toThrow();
    expect(inOrg("solenne", () => financeAlerts(userById["u-sol-rm"])).some((a) => a.id.startsWith("fin-budget"))).toBe(false);
  });
});
