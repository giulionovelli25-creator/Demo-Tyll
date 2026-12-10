// A second, separate demo group for the multi-hotel story: Solenne Hotels, a fictional group with a hotel in Berlin
// (euros), one in Muscat (Omani rials, three decimals) and one in Dubai (dirhams), in two regions, overseen by one regional
// manager. Its records live in their own files (`lib/server/tenant.ts`); nothing here touches Lumière Hotels or Lisbon.
// Every company, person, phone number and address is invented.
import type { Currency, Outlet, OutletMenuEntry, Property, User } from "../types";

export const DEMO_GROUP = "solenne";
export const DEMO_GROUP_NAME = "Solenne Hotels";
export const DEMO_REGIONS = [
  { id: "sol-europe", orgId: DEMO_GROUP, name: "Europe" },
  { id: "sol-gulf", orgId: DEMO_GROUP, name: "Gulf" },
];

export const DEMO_GROUP_PROPERTIES: Property[] = [
  { id: "sol-ber", name: "Solenne Berlin Mitte", city: "Berlin", currency: "EUR", rooms: 210, costFactor: 1.08, timeZone: "Europe/Berlin", orgId: DEMO_GROUP, regionId: "sol-europe", locale: { country: "DE" } },
  { id: "sol-mct", name: "Solenne Muscat Bay", city: "Muscat", currency: "OMR", rooms: 180, costFactor: 0.44, timeZone: "Asia/Muscat", orgId: DEMO_GROUP, regionId: "sol-gulf", locale: { country: "OM" } },
  { id: "sol-dxb", name: "Solenne Dubai Creek", city: "Dubai", currency: "AED", rooms: 320, costFactor: 4.2, timeZone: "Asia/Dubai", orgId: DEMO_GROUP, regionId: "sol-gulf", locale: { country: "AE" } },
];

const menu = (entries: [string, number][]): OutletMenuEntry[] => entries.map(([itemId, weight]) => ({ itemId, weight }));
const ALL_DAY = menu([["breakfast", 30], ["burger", 10], ["club", 7], ["caesar", 7], ["pizza", 6], ["salmon", 5], ["tenderloin", 3], ["risotto", 3], ["mezze", 5], ["shawarma", 4], ["fries", 5], ["soup", 3], ["kidspasta", 3], ["fondant", 3], ["cheesecake", 3], ["coke", 10], ["oj", 8], ["cappuccino", 9], ["still", 8], ["sparkling", 3], ["wine", 4], ["beer", 3]]);
const BAR = menu([["wine", 14], ["martini", 7], ["mojito", 9], ["beer", 11], ["cappuccino", 8], ["oj", 5], ["coke", 7], ["still", 7], ["sparkling", 4], ["club", 3], ["mezze", 4], ["fries", 5], ["cheesecake", 2]]);
const LOUNGE = menu([["cappuccino", 16], ["oj", 9], ["coke", 7], ["still", 9], ["sparkling", 5], ["club", 5], ["mezze", 6], ["cheesecake", 5], ["fondant", 3], ["mojito", 4]]);
const BANQUETS = menu([["banqlunch", 9], ["banqdinner", 6], ["coffeebreak", 10], ["still", 4], ["sparkling", 2], ["winepkg", 3]]);
const IRD = menu([["breakfast", 10], ["burger", 9], ["club", 9], ["caesar", 6], ["pizza", 6], ["salmon", 4], ["shawarma", 4], ["soup", 4], ["kidspasta", 3], ["cheesecake", 4], ["coke", 7], ["oj", 8], ["cappuccino", 7], ["still", 8], ["sparkling", 3]]);

/** Running costs are in the hotel's own currency: the euro figures of a similar Lisbon outlet times the hotel's price level. */
const outlet = (id: string, propertyId: string, name: string, kind: string, code: string, price: number, base: Omit<Outlet, "id" | "propertyId" | "name" | "kind" | "code" | "priceFactor">): Outlet => ({
  id, propertyId, name, kind, code, priceFactor: price, ...base, laborFixed: Math.round(base.laborFixed * price), opexDaily: Math.round(base.opexDaily * price),
});
const day = { openMin: 6 * 60 + 30, closeMin: 23 * 60, targetMinutes: 18, reservable: false };
const bar = { openMin: 11 * 60, closeMin: 23 * 60 + 59, targetMinutes: 10, reservable: false };

export const DEMO_GROUP_OUTLETS: Outlet[] = [
  outlet("sol-ber-kitchen", "sol-ber", "Markthalle", "All-day dining", "BMH", 1.05, { menu: ALL_DAY, baseOrders: 78, linesPerOrder: 3.3, roomChargeShare: 0.32, laborFixed: 1800, laborVariable: 0.09, opexDaily: 780, ...day }),
  outlet("sol-ber-bar", "sol-ber", "Spree Bar", "Lobby bar", "BSB", 1.05, { menu: BAR, baseOrders: 64, linesPerOrder: 2.7, roomChargeShare: 0.22, laborFixed: 720, laborVariable: 0.07, opexDaily: 270, ...bar }),
  outlet("sol-ber-banquets", "sol-ber", "Banquets and Events", "Banquets and events", "BBE", 1.05, { menu: BANQUETS, baseOrders: 12, linesPerOrder: 8, roomChargeShare: 0.05, laborFixed: 1200, laborVariable: 0.08, opexDaily: 520, ...day, openMin: 8 * 60, targetMinutes: 25 }),
  outlet("sol-ber-ird", "sol-ber", "In-Room Dining", "In-room dining", "BIR", 1.2, { menu: IRD, baseOrders: 24, linesPerOrder: 2.6, roomChargeShare: 0.94, laborFixed: 560, laborVariable: 0.08, opexDaily: 230, ...day, openMin: 6 * 60, closeMin: 23 * 60 + 59, targetMinutes: 35 }),
  outlet("sol-mct-dining", "sol-mct", "Al Bahr", "All-day dining", "MAB", 0.44, { menu: ALL_DAY, baseOrders: 70, linesPerOrder: 3.4, roomChargeShare: 0.4, laborFixed: 1500, laborVariable: 0.08, opexDaily: 700, ...day }),
  outlet("sol-mct-lounge", "sol-mct", "Majlis Lounge", "Lobby lounge", "MML", 0.44, { menu: LOUNGE, baseOrders: 58, linesPerOrder: 2.5, roomChargeShare: 0.3, laborFixed: 640, laborVariable: 0.07, opexDaily: 240, ...bar, openMin: 9 * 60 }),
  outlet("sol-mct-ird", "sol-mct", "In-Room Dining", "In-room dining", "MIR", 0.5, { menu: IRD, baseOrders: 22, linesPerOrder: 2.6, roomChargeShare: 0.95, laborFixed: 520, laborVariable: 0.08, opexDaily: 210, ...day, openMin: 6 * 60, closeMin: 23 * 60 + 59, targetMinutes: 35 }),
  outlet("sol-dxb-dining", "sol-dxb", "Creek Kitchen", "All-day dining", "DCK", 4.2, { menu: ALL_DAY, baseOrders: 96, linesPerOrder: 3.4, roomChargeShare: 0.36, laborFixed: 2000, laborVariable: 0.08, opexDaily: 860, ...day }),
  outlet("sol-dxb-rooftop", "sol-dxb", "Skyline Rooftop", "Rooftop bar", "DSR", 4.2, { menu: BAR, baseOrders: 82, linesPerOrder: 2.9, roomChargeShare: 0.18, laborFixed: 900, laborVariable: 0.07, opexDaily: 340, ...bar, openMin: 17 * 60 }),
  outlet("sol-dxb-banquets", "sol-dxb", "Banquets and Events", "Banquets and events", "DBE", 4.2, { menu: BANQUETS, baseOrders: 16, linesPerOrder: 8, roomChargeShare: 0.05, laborFixed: 1400, laborVariable: 0.08, opexDaily: 600, ...day, openMin: 8 * 60, targetMinutes: 25 }),
];

const person = (id: string, name: string, role: User["role"], title: string, extra: Partial<User> = {}): User => ({ id, name, role, title, propertyIds: [], outletIds: "all", orgId: DEMO_GROUP, ...extra });

export const DEMO_GROUP_USERS: User[] = [
  // Sees and switches between all three hotels, and their totals together.
  person("u-sol-rm", "Katarina Vogel", "regional_manager", "Regional Manager, Solenne Hotels", { regionIds: ["sol-europe", "sol-gulf"] }),
  person("u-sol-owner", "Omar Al Habsi", "owner", "Owner, Solenne Hotels", { propertyIds: "all" }),
  person("u-sol-fc", "Ingrid Larsen", "controller", "Group Financial Controller, Solenne Hotels", { propertyIds: "all" }),
  person("u-sol-buy", "Salim Al Rawahi", "purchasing", "Purchasing Manager, Solenne Muscat Bay", { propertyIds: ["sol-mct"] }),
  person("u-sol-fnb", "Priyanka Menon", "fnb_director", "F&B Director, Solenne Muscat Bay", { propertyIds: ["sol-mct"] }),
  person("u-sol-gm-mct", "Hamed Al Balushi", "gm", "General Manager, Solenne Muscat Bay", { propertyIds: ["sol-mct"] }),
  person("u-sol-gm-ber", "Jonas Richter", "gm", "General Manager, Solenne Berlin Mitte", { propertyIds: ["sol-ber"] }),
  person("u-sol-gm-dxb", "Aisha Al Marri", "gm", "General Manager, Solenne Dubai Creek", { propertyIds: ["sol-dxb"] }),
];

/** One set of suppliers serves the whole group, under the group's own names. Muscat's seafood supplier is in Dubai and bills in dirhams. */
export const DEMO_GROUP_SUPPLIER_NAMES: Record<string, string> = {
  meat: "Atlas Prime Meats", sea: "Harbourline Seafood", produce: "Verdant Fields Produce", dry: "Kestrel Foodservice", wine: "Cellar Route Wines",
  bev: "Clearwell Beverages", ware: "Tablecraft Hotelware", hk: "Linenhall Hospitality",
  "meat-alt": "Falcon Butchery", "sea-alt": "Coral Bay Fish", "produce-alt": "Oasis Greens", "bakery-alt": "Stone Oven Bakery", "dry-alt": "Meridian Wholesale", "bev-alt": "Summit Drinks",
};

/** Suppliers that bill a hotel in another currency: Muscat's seafood comes from Dubai and is billed in dirhams. */
export const DEMO_GROUP_BILLING: Record<string, Record<string, Currency>> = { "sol-mct": { sea: "AED" } };

/**
 * The exchange rates the group's financial controller keeps, as hotel currency per unit of another. Illustrative demo
 * rates, dated the day the records are made; never a live feed. AED and OMR are both pegged to the US dollar.
 */
/** The rates were set this many days before the business date. */
export const DEMO_GROUP_RATE_DAY = -30;
export const DEMO_GROUP_RATE_TEXT: { from: Currency; to: Currency; rate: string }[] = [
  { from: "AED", to: "OMR", rate: "0.1047" },
  { from: "OMR", to: "EUR", rate: "2.3870" },
  { from: "AED", to: "EUR", rate: "0.2499" },
];
