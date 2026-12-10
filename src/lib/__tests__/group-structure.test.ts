// Step 2, group structure: Group > Region (optional) > Hotel > Outlet, and the regional manager, who sees and switches
// between the hotels of their region. A group made only for these tests has two regions; the demo's own group (Lumière
// Hotels, one hotel, no regions) must look exactly as before.
import { describe, expect, it } from "vitest";
import * as catalog from "../data/catalog";
import { allowedOutlets, allowedProperties, can, canOpen, clampScope, scopeOutlets } from "../domain/access";
import { REGIONS, ORGS, hotelsByRegion, regionOfProperty } from "../domain/orgs";
import type { Outlet, Property, User } from "../types";

const G = "test-regions";
ORGS.push({ id: G, name: "Fjord and Desert Hotels" });
REGIONS.push({ id: "tr-north", orgId: G, name: "Nordics" }, { id: "tr-gulf", orgId: G, name: "Gulf" }, { id: "lumiere-x", orgId: "lumiere", name: "Not this group's" });
const hotel = (id: string, name: string, regionId?: string): Property => ({ id, name, city: name.split(" ").pop()!, currency: "EUR", rooms: 100, costFactor: 1, timeZone: "Europe/Oslo", orgId: G, regionId });
const HOTELS = [hotel("tr-osl", "Fjord Oslo", "tr-north"), hotel("tr-brg", "Fjord Bergen", "tr-north"), hotel("tr-dxb", "Desert Dubai", "tr-gulf"), hotel("tr-odd", "Fjord Odda"),
  // A hotel naming a region of another group is in no region at all.
  hotel("tr-x", "Fjord Stray", "lumiere-x")];
const outlet = (id: string, propertyId: string, name: string): Outlet => ({ ...catalog.OUTLETS[0], id, propertyId, name, menu: [] });
const OUTLETS = [outlet("tr-osl-bar", "tr-osl", "Oslo Bar"), outlet("tr-osl-kit", "tr-osl", "Oslo Kitchen"), outlet("tr-brg-bar", "tr-brg", "Bergen Bar"), outlet("tr-dxb-bar", "tr-dxb", "Dubai Bar")];
for (const p of HOTELS) { catalog.PROPERTIES.push(p); catalog.propertyById[p.id] = p; }
for (const o of OUTLETS) { catalog.OUTLETS.push(o); catalog.outletById[o.id] = o; }

const person = (id: string, role: User["role"], extra: Partial<User>): User => ({ id, name: id, role, title: id, propertyIds: [], outletIds: "all", orgId: G, ...extra });
const RM_NORTH = person("u-tr-rm", "regional_manager", { regionIds: ["tr-north"] });
const OWNER = person("u-tr-owner", "owner", { propertyIds: "all" });
const GM_OSLO = person("u-tr-gm", "gm", { propertyIds: ["tr-osl"] });
const LUMIERE = ["u-owner", "u-gm", "u-fc", "u-fnb", "u-rm", "u-chef", "u-emp"].map((id) => catalog.userById[id]);

describe("group structure", () => {
  it("places each hotel in its region, and never in a region of another group", () => {
    expect(regionOfProperty(catalog.propertyById["tr-osl"])?.name).toBe("Nordics");
    expect(regionOfProperty(catalog.propertyById["tr-odd"])).toBeUndefined();
    expect(regionOfProperty(catalog.propertyById["tr-x"])).toBeUndefined();
    expect(regionOfProperty(catalog.propertyById.lis)).toBeUndefined();
  });

  it("lists hotels under their regions, hotels with no region last", () => {
    expect(hotelsByRegion(allowedProperties(OWNER)).map((g) => [g.region?.name ?? null, g.hotels])).toEqual([
      ["Nordics", ["tr-osl", "tr-brg"]], ["Gulf", ["tr-dxb"]], [null, ["tr-odd", "tr-x"]],
    ]);
    // The demo group has no regions: one plain list, as before.
    expect(hotelsByRegion(allowedProperties(catalog.userById["u-owner"]))).toEqual([{ region: undefined, hotels: ["lis"] }]);
  });
});

describe("regional manager", () => {
  it("sees every hotel and outlet of their region, and nothing outside it", () => {
    expect(allowedProperties(RM_NORTH)).toEqual(["tr-osl", "tr-brg"]);
    expect(allowedOutlets(RM_NORTH)).toEqual(["tr-osl-bar", "tr-osl-kit", "tr-brg-bar"]);
  });

  it("gets a hotel added to the region with no change to their record", () => {
    const added = hotel("tr-trd", "Fjord Trondheim", "tr-north");
    catalog.PROPERTIES.push(added);
    try {
      expect(allowedProperties(RM_NORTH)).toEqual(["tr-osl", "tr-brg", "tr-trd"]);
    } finally {
      catalog.PROPERTIES.splice(catalog.PROPERTIES.indexOf(added), 1);
    }
  });

  it("never gets another group's hotels, even by naming their region or hotel", () => {
    expect(allowedProperties({ ...RM_NORTH, regionIds: ["tr-north", "lumiere-x"], propertyIds: ["lis"] })).toEqual(["tr-osl", "tr-brg"]);
    expect(allowedProperties({ ...RM_NORTH, orgId: undefined })).toEqual([]);
  });

  it("works as the general manager does in each hotel, without the group's security settings", () => {
    for (const p of ["purchase.approveManager", "finance.view", "stock.review", "settings.audit", "investigation.close"] as const) expect(can(RM_NORTH, p)).toBe(true);
    expect(can(RM_NORTH, "security.manage")).toBe(false);
    expect(canOpen(RM_NORTH, "overview")).toBe(true);
    expect(catalog.ROLE_LABEL.regional_manager).toBe("Regional manager");
  });

  it("switches between their hotels, or keeps all of them in view", () => {
    // All hotels: every outlet of both hotels.
    const all = clampScope(RM_NORTH, { propertyId: "all", outletId: "all", dept: "all" });
    expect(all.propertyId).toBe("all");
    expect(scopeOutlets(RM_NORTH, all)).toEqual(["tr-osl-bar", "tr-osl-kit", "tr-brg-bar"]);
    // One hotel: its outlets only.
    expect(scopeOutlets(RM_NORTH, { propertyId: "tr-brg", outletId: "all", dept: "all" })).toEqual(["tr-brg-bar"]);
    // A hotel outside the region falls back to all of theirs, never to that hotel.
    expect(clampScope(RM_NORTH, { propertyId: "tr-dxb", outletId: "all", dept: "all" }).propertyId).toBe("all");
    expect(scopeOutlets(RM_NORTH, { propertyId: "lis", outletId: "lis-terrace", dept: "all" })).not.toContain("lis-terrace");
  });
});

describe("everyone else", () => {
  it("sees no change: a general manager keeps one hotel, chosen for them", () => {
    expect(allowedProperties(GM_OSLO)).toEqual(["tr-osl"]);
    expect(clampScope(GM_OSLO, { propertyId: "all", outletId: "all", dept: "all" }).propertyId).toBe("tr-osl");
  });

  it("leaves the demo group exactly as it was: one hotel, picked for everyone, no regions", () => {
    for (const u of LUMIERE) {
      expect(allowedProperties(u)).toEqual(["lis"]);
      expect(clampScope(u, { propertyId: "all", outletId: "all", dept: "all" }).propertyId).toBe("lis");
    }
    expect(catalog.USERS.some((u) => !u.orgId && u.role === "regional_manager")).toBe(false);
  });
});
