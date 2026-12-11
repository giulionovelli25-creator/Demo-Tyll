// The group features work for any hotel group, not only the demo's three hotels (11 December 2026, the owner asked that
// they be universal). A made-up group in Switzerland and the US, reporting in dollars, is added for these tests only:
// its totals are in its own reporting currency, conversions need one rate per currency, list prices and menu prices
// are in each hotel's own currency, and each hotel's saved time zone reaches the screens.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-universal-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const catalog = await import("../data/catalog");
const orgs = await import("../domain/orgs");
const { scopeCurrency } = await import("../domain/access");
const { countryLocal } = await import("../domain/hotel-local");
const { fxRate, setFxRates, hotelTimeZone, setHotelTimeZones, round2 } = await import("../util");
const { basePriceAt, hotelPriceAt, ingredientCostAt, ingredientCostIn } = await import("../domain/pricing");
const { priceTable } = await import("../server/ingredient-prices");
const { loadStore } = await import("../server/purchasing-store");
const { inOrg } = await import("../server/tenant");
const { timeZonesFor } = await import("../server/hotel-local");
const { getDataset } = await import("../data/generate");

// The demo dataset is built for the demo hotels first, so the test group starts with no sales, deliveries or invoices.
getDataset();

// ---- A made-up group, for these tests only ------------------------------------------------------------------------
const G = "test-universal";
const ZRH = { id: "uz", name: "Hotel Limmat", city: "Zurich", currency: "CHF" as const, rooms: 90, costFactor: 1.6, timeZone: "Europe/Zurich", orgId: G };
const NYC = { id: "un", name: "Hotel Hudson", city: "New York", currency: "USD" as const, rooms: 300, costFactor: 1.2, timeZone: "America/New_York", orgId: G };
const outlets = [{ ...catalog.OUTLETS[0], id: "uz-rest", propertyId: "uz", name: "Limmat Kitchen", code: "LIM", priceFactor: 1.7 }, { ...catalog.OUTLETS[0], id: "un-rest", propertyId: "un", name: "Hudson Grill", code: "HUD", priceFactor: 1.15 }];
const RM = { id: "u-un-rm", name: "Test Manager", role: "regional_manager" as const, title: "Regional Manager", propertyIds: ["uz", "un"], outletIds: "all" as const, orgId: G };
orgs.ORGS.push({ id: G, name: "Universal Test Hotels", currency: "USD" });
for (const p of [ZRH, NYC]) { catalog.PROPERTIES.push(p); catalog.propertyById[p.id] = p; }
for (const o of outlets) { catalog.OUTLETS.push(o); catalog.outletById[o.id] = o; }
catalog.USERS.push(RM); catalog.userById[RM.id] = RM;

afterAll(() => setFxRates([]));

describe("Group features for any hotel group", () => {
  it("adds a group's hotels up in the group's own reporting currency, and a single hotel in its own", () => {
    expect(scopeCurrency(RM, { propertyId: "all", outletId: "all", dept: "all" })).toBe("USD");
    expect(scopeCurrency(RM, { propertyId: "uz", outletId: "all", dept: "all" })).toBe("CHF");
    // The demo group keeps euros, and a group that sets nothing reports in euros.
    expect(scopeCurrency(catalog.userById["u-sol-rm"], { propertyId: "all", outletId: "all", dept: "all" })).toBe("EUR");
    expect(orgs.reportingCurrency("no-such-group")).toBe("EUR");
  });

  it("converts between two currencies through a third when finance set no rate between them", () => {
    setFxRates([{ from: "OMR", to: "EUR", rate: "2.3870" }, { from: "AED", to: "EUR", rate: "0.2499" }, { from: "CHF", to: "USD", rate: "1.1300" }]);
    expect(fxRate("AED", "OMR")).toBeCloseTo(0.2499 / 2.387, 8);
    expect(fxRate("EUR", "AED")).toBeCloseTo(1 / 0.2499, 8);
    expect(fxRate("USD", "CHF")).toBeCloseTo(1 / 1.13, 8);
    // With no path at all the amount is shown as missing, never as a wrong total.
    expect(Number.isNaN(fxRate("CHF", "OMR"))).toBe(true);
  });

  it("gives Switzerland the Swiss franc, not the euro", () => {
    expect(countryLocal("CH").currency).toBe("CHF");
  });

  it("prices a dish and an ingredient in each hotel's own currency; Lisbon's figures do not change", () => {
    expect(ingredientCostIn("wagyu", "lis", "2026-10-13")).toBe(ingredientCostAt("wagyu", "2026-10-13"));
    expect(ingredientCostIn("wagyu", "uz", "2026-10-13")).toBeCloseTo(ingredientCostAt("wagyu", "2026-10-13") * 1.6, 8);
    expect(hotelPriceAt("burger", "lis", "2026-10-13")).toBe(round2(basePriceAt("burger", "2026-10-13")));
    expect(hotelPriceAt("burger", "un", "2026-10-13")).toBe(round2(basePriceAt("burger", "2026-10-13") * 1.15));
    // Three decimal currencies price to the tenth, as their menus do.
    const muscat = hotelPriceAt("burger", "sol-mct", "2026-10-13");
    expect(Math.round(muscat * 10) / 10).toBe(muscat);
  });

  it("falls back to the list price in the hotel's own currency when a hotel has no invoice for an ingredient", () => {
    inOrg(G, () => {
      const table = priceTable(loadStore(), "uz", "2026-10-13");
      const lamb = table.find((p) => p.ingredientId === "lamb")!;
      expect(lamb.wac).toBeNull();
      expect(lamb.effective).toBe(round2(ingredientCostIn("lamb", "uz", "2026-10-13")));
    });
  });

  it("sends each hotel's time zone to the screens, and uses it for order history", () => {
    const zones = inOrg(G, () => timeZonesFor(RM));
    expect(zones).toEqual({ uz: "Europe/Zurich", un: "America/New_York" });
    setHotelTimeZones(zones);
    expect(hotelTimeZone("un", "Europe/Lisbon")).toBe("America/New_York");
    expect(hotelTimeZone("unknown", "Europe/Lisbon")).toBe("Europe/Lisbon");
    setHotelTimeZones({});
  });
});
