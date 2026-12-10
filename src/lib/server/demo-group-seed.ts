// The demo group's starting records (Solenne Hotels: Berlin, Muscat, Dubai): purchasing master data for each hotel,
// exchange rates, approved suppliers with contract prices, one price rise above the alert threshold, example orders and
// audit entries. Written once into the group's own store files; Lumière Hotels never sees any of it. All fictional.
import { ingredientById, propertyById, userById } from "../data/catalog";
import { DEMO_GROUP_BILLING, DEMO_GROUP_PROPERTIES, DEMO_GROUP_RATE_DAY, DEMO_GROUP_RATE_TEXT } from "../data/demo-group";
import { convert, decimalsOf, toMinor, type FxRate } from "../domain/money";
import { nextDeliveryDate } from "../domain/procurement";
import type { AutoShape } from "../domain/auto-order";
import type { AuditEntry } from "../types";
import type { Billing, CatalogueLine, ContractPrice, PriceRiseAlert, PurchaseRequest, PurchasingSettings, RequestEvent, RequestLine, RequestStatus, SupplierApproval } from "../types";
import { DEMO_TODAY, rel, round2 } from "../util";
import { seedProcurement, type ProcurementShape, type Terms } from "./procurement-seed";

const HOTELS = DEMO_GROUP_PROPERTIES.map((p) => p.id);

/** One set of supplier terms for the group. Contacts, phones and addresses are invented (.example). */
const TERMS: Record<string, Terms> = {
  meat: { contact: "Lena Brandt", phone: "+49 30 0000 0101", orderEmail: "orders@atlas-prime.example", deliveryDays: [1, 2, 3, 4, 5, 6], cutOff: "14:00", minOrderValue: 150, paymentTerms: "30 days from invoice", leadDays: 1 },
  sea: { contact: "Rashid Al Suwaidi", phone: "+971 4 000 0102", orderEmail: "orders@harbourline.example", deliveryDays: [0, 2, 4], cutOff: "12:00", minOrderValue: 120, paymentTerms: "30 days from invoice", leadDays: 1 },
  produce: { contact: "Meera Pillai", phone: "+968 2400 0103", orderEmail: "orders@verdant-fields.example", deliveryDays: [1, 2, 3, 4, 5, 6], cutOff: "16:00", minOrderValue: 80, paymentTerms: "30 days from invoice", leadDays: 1 },
  dry: { contact: "Tom Fischer", phone: "+49 30 0000 0104", orderEmail: "orders@kestrel-foodservice.example", deliveryDays: [1, 3, 5], cutOff: "15:00", minOrderValue: 200, paymentTerms: "30 days end of month", leadDays: 2 },
  wine: { contact: "Clara Weiss", phone: "+49 30 0000 0105", orderEmail: "orders@cellar-route.example", deliveryDays: [2, 4], cutOff: "12:00", minOrderValue: 250, paymentTerms: "45 days end of month", leadDays: 2 },
  bev: { contact: "Yusuf Haddad", phone: "+971 4 000 0106", orderEmail: "orders@clearwell.example", deliveryDays: [1, 3, 5], cutOff: "14:00", minOrderValue: 150, paymentTerms: "30 days end of month", leadDays: 1 },
  ware: { contact: "Nina Kovac", phone: "+49 30 0000 0107", orderEmail: "sales@tablecraft.example", deliveryDays: [3], cutOff: "12:00", minOrderValue: 300, paymentTerms: "60 days end of month", leadDays: 5 },
  hk: { contact: "Sara Lindqvist", phone: "+971 4 000 0108", orderEmail: "orders@linenhall.example", deliveryDays: [2, 5], cutOff: "12:00", minOrderValue: 200, paymentTerms: "30 days end of month", leadDays: 3 },
  "meat-alt": { contact: "Faisal Noor", phone: "+971 4 000 0201", orderEmail: "orders@falcon-butchery.example", deliveryDays: [0, 1, 2, 3, 4, 5, 6], cutOff: "22:00", minOrderValue: 150, paymentTerms: "30 days from invoice", leadDays: 1, notes: "Backup butcher. Orders by 22:00 arrive by 09:30 the next morning." },
  "sea-alt": { contact: "Daniel Ortiz", phone: "+968 2400 0202", orderEmail: "orders@coral-bay.example", deliveryDays: [2, 4, 6], cutOff: "11:00", minOrderValue: 200, paymentTerms: "30 days from invoice", leadDays: 2 },
  "produce-alt": { contact: "Hana Saleh", phone: "+968 2400 0203", orderEmail: "orders@oasis-greens.example", deliveryDays: [1, 3, 5], cutOff: "15:00", minOrderValue: 120, paymentTerms: "30 days from invoice", leadDays: 1 },
  "dry-alt": { contact: "Paul Meyer", phone: "+49 30 0000 0204", orderEmail: "orders@meridian-wholesale.example", deliveryDays: [2, 4], cutOff: "14:00", minOrderValue: 300, paymentTerms: "30 days end of month", leadDays: 2 },
  "bev-alt": { contact: "Leila Karimi", phone: "+971 4 000 0205", orderEmail: "orders@summit-drinks.example", deliveryDays: [2, 4], cutOff: "13:00", minOrderValue: 200, paymentTerms: "30 days end of month", leadDays: 2 },
};

const SETTINGS: Record<string, PurchasingSettings> = {
  "sol-ber": { valuation: "wac", priceRiseAlert: 0.05, costCentres: [{ id: "4100", name: "F&B food" }, { id: "4200", name: "F&B beverage" }, { id: "4300", name: "Banquets" }, { id: "4500", name: "Operating supplies" }] },
  "sol-mct": { valuation: "wac", priceRiseAlert: 0.05, costCentres: [{ id: "5100", name: "F&B food" }, { id: "5200", name: "F&B beverage" }, { id: "5500", name: "Operating supplies" }] },
  "sol-dxb": { valuation: "wac", priceRiseAlert: 0.05, costCentres: [{ id: "6100", name: "F&B food" }, { id: "6200", name: "F&B beverage" }, { id: "6300", name: "Banquets" }, { id: "6500", name: "Operating supplies" }] },
};

/** Approved for every hotel of the group by the regional manager, and a few local suppliers approved by a hotel. */
const GROUP_APPROVED = ["meat", "sea", "dry", "bev", "wine"];
const HOTEL_APPROVED: Record<string, string[]> = { "sol-ber": ["produce", "ware"], "sol-mct": ["produce", "hk"], "sol-dxb": ["produce", "ware", "hk"] };

/** The price rise the demo shows: Muscat's salmon from Harbourline Seafood, up 7.2% on the new price list from tomorrow. */
export const PRICE_RISE = { propertyId: "sol-mct", supplierId: "sea", ingredientId: "salmon", rise: 0.072, ref: "Harbourline price list, next quarter" } as const;

const rateOf = (rates: FxRate[], from: string, to: string) => rates.find((r) => r.from === from && r.to === to);

export function seedDemoGroupProcurement(): ProcurementShape {
  const p = seedProcurement(HOTELS, TERMS, (id) => SETTINGS[id]);
  const at = `${rel(-45)}T09:30`;
  p.rates = DEMO_GROUP_RATE_TEXT.map((r) => ({ ...r, date: rel(DEMO_GROUP_RATE_DAY), source: "Set by the group financial controller" }));
  p.approvals = [
    ...GROUP_APPROVED.map((supplierId): SupplierApproval => ({ supplierId, level: "group", by: "u-sol-rm", at })),
    ...Object.entries(HOTEL_APPROVED).flatMap(([propertyId, ids]) => ids.map((supplierId): SupplierApproval => ({ supplierId, level: "hotel", propertyId, by: propertyId === "sol-mct" ? "u-sol-gm-mct" : propertyId === "sol-ber" ? "u-sol-gm-ber" : "u-sol-gm-dxb", at }))),
  ];
  // Suppliers billing in another currency: the price list is in their currency, the agreed price is it in the hotel's.
  for (const [propertyId, bySupplier] of Object.entries(DEMO_GROUP_BILLING)) {
    for (const [supplierId, currency] of Object.entries(bySupplier)) {
      const acct = p.suppliers.find((s) => s.propertyId === propertyId && s.id === supplierId);
      if (acct) acct.currency = currency;
      const rate = rateOf(p.rates, currency, propertyById[propertyId].currency)!;
      for (const c of p.catalogue.filter((x) => x.propertyId === propertyId && x.supplierId === supplierId)) {
        c.billedPrice = round2(c.agreedPrice / Number(rate.rate));
        c.agreedPrice = hotelPrice(c.billedPrice, currency, rate);
      }
    }
  }
  // Contract prices: every line of an approved supplier has this quarter's contract, from 45 days ago to 45 days ahead.
  const approved = (propertyId: string, supplierId: string) => GROUP_APPROVED.includes(supplierId) || HOTEL_APPROVED[propertyId]?.includes(supplierId);
  for (const c of p.catalogue) {
    if (!approved(c.propertyId, c.supplierId)) continue;
    const currency = DEMO_GROUP_BILLING[c.propertyId]?.[c.supplierId] ?? propertyById[c.propertyId].currency;
    c.contracts = [contract(c, currency, c.billedPrice ?? c.agreedPrice, rel(-45), rel(45), "Group agreement, this quarter", "seed", "u-sol-rm", at)];
  }
  // The price rise: Harbourline's new list starts tomorrow, 7.2% above today's contract price for salmon at Muscat.
  const line = p.catalogue.find((c) => c.propertyId === PRICE_RISE.propertyId && c.supplierId === PRICE_RISE.supplierId && c.ingredientId === PRICE_RISE.ingredientId)!;
  const today = line.contracts![0];
  const now = round2(today.price * (1 + PRICE_RISE.rise));
  today.to = DEMO_TODAY;
  const imported = `${rel(0)}T08:40`;
  line.contracts!.push(contract(line, today.currency, now, rel(1), rel(91), PRICE_RISE.ref, "xlsx", "u-sol-buy", imported));
  const alert: PriceRiseAlert = {
    id: `PRA-${PRICE_RISE.propertyId.toUpperCase()}-1`, propertyId: PRICE_RISE.propertyId, supplierId: PRICE_RISE.supplierId, ingredientId: PRICE_RISE.ingredientId,
    was: today.price, now, currency: today.currency, rise: Math.round(((now - today.price) / today.price) * 1000) / 1000, from: rel(1), source: "Excel import", at: imported, status: "open",
  };
  p.priceAlerts = [alert];
  return p;
}

/** A price in the hotel's currency, from one in the supplier's at the stored rate, to the hotel's smallest unit. */
function hotelPrice(price: number, currency: Billing["currency"], rate: FxRate): number {
  const m = convert({ currency, minor: toMinor(price, currency) }, rate);
  return m.minor / 10 ** decimalsOf(rate.to);
}

let contractSeq = 0;
function contract(c: CatalogueLine, currency: ContractPrice["currency"], price: number, from: string, to: string, ref: string, source: ContractPrice["source"], by: string, at: string): ContractPrice {
  contractSeq += 1;
  return { id: `CP-${c.propertyId.replace("sol-", "").toUpperCase()}-${c.supplierId.toUpperCase()}-${c.ingredientId}-${contractSeq}`, price, currency, from, to, ref, source, by, at };
}

// ---- Example orders ----------------------------------------------------------------------------------------------

const stamp = (day: number, time: string) => `${rel(day)}T${time}:00.000Z`;
const ev = (when: string, by: string, action: string, status: RequestStatus, comment?: string): RequestEvent => ({ at: when, by, action, status, ...(comment ? { comment } : {}) });

export function seedDemoGroupRequests(proc: ProcurementShape): PurchaseRequest[] {
  const line = (propertyId: string, supplierId: string, ingredientId: string, qty: number): RequestLine => {
    const c = proc.catalogue.find((x) => x.propertyId === propertyId && x.supplierId === supplierId && x.ingredientId === ingredientId)!;
    return { ingredientId, qty, suggested: qty, requirement: qty, available: 0, incoming: 0, safety: 0, supplierId, unitPrice: c.agreedPrice, vatRate: c.vatRate, packSize: c.packSize, packLabel: c.packLabel, ...(c.billedPrice !== undefined ? { billedPrice: c.billedPrice } : {}) };
  };
  const order = (code: string, n: number, propertyId: string, outletIds: string[], supplierId: string, by: string, created: string, status: RequestStatus, lines: RequestLine[], history: RequestEvent[], extra: Partial<PurchaseRequest> = {}): PurchaseRequest => {
    const acct = proc.suppliers.find((s) => s.propertyId === propertyId && s.id === supplierId)!;
    const r: PurchaseRequest = {
      id: `PR-${code}-${String(n).padStart(4, "0")}`, propertyId, outletIds, period: { from: rel(1), to: rel(3) }, createdBy: by, createdAt: created, updatedAt: history.at(-1)?.at ?? created,
      status, lines, supplierId, deliveryDate: nextDeliveryDate(DEMO_TODAY, 11 * 60, acct.cutOff, acct.leadDays, acct.deliveryDays), history: [ev(created, by, "Request created", "draft"), ...history], ...extra,
    };
    if (acct.currency) {
      const rate = rateOf(proc.rates ?? [], acct.currency, propertyById[propertyId].currency)!;
      r.billing = { currency: acct.currency, rate: rate.rate, rateDate: rate.date, source: rate.source, net: round2(lines.reduce((t, l) => t + l.qty * (l.billedPrice ?? 0), 0)) };
    }
    return r;
  };
  return [
    // Muscat: seafood from Harbourline Seafood, billed in dirhams, waiting for purchasing. The rial amount is shown beside it.
    order("MCT", 1, "sol-mct", ["sol-mct-dining"], "sea", "u-sol-fnb", stamp(0, "07:50"), "purchasing", [line("sol-mct", "sea", "salmon", 12), line("sol-mct", "sea", "hammour", 18), line("sol-mct", "sea", "lobster", 2)],
      [ev(stamp(0, "07:58"), "u-sol-fnb", "Submitted to purchasing", "purchasing")], { comment: "Friday brunch seafood." }),
    order("MCT", 2, "sol-mct", ["sol-mct-dining"], "meat", "u-sol-buy", stamp(-1, "10:20"), "approved", [line("sol-mct", "meat", "tenderloin", 10), line("sol-mct", "meat", "chicken", 40), line("sol-mct", "meat", "lamb", 12)],
      [ev(stamp(-1, "10:24"), "u-sol-buy", "Submitted to purchasing", "purchasing"), ev(stamp(-1, "10:40"), "u-sol-buy", "Purchasing review approved", "accounting"), ev(stamp(-1, "13:05"), "u-sol-fc", "Accounting review approved", "approved"), ev(stamp(-1, "13:20"), "u-sol-buy", "Sent to Atlas Prime Meats (simulated)", "approved", "Arrives tomorrow morning.")],
      { poNumber: "PO-MCT-0002", sentAt: `${rel(-1)}T13:20`, expectedAt: `${rel(1)}T07:30` }),
    // Berlin: dry goods at accounting.
    order("BER", 1, "sol-ber", ["sol-ber-kitchen"], "dry", "u-sol-gm-ber", stamp(0, "09:10"), "accounting", [line("sol-ber", "dry", "flour", 50), line("sol-ber", "dry", "butter", 20), line("sol-ber", "dry", "parmesan", 6)],
      [ev(stamp(0, "09:12"), "u-sol-gm-ber", "Submitted to purchasing", "purchasing"), ev(stamp(0, "09:40"), "u-sol-gm-ber", "Purchasing review approved", "accounting")]),
    // Dubai: a draft for the rooftop bar.
    order("DXB", 1, "sol-dxb", ["sol-dxb-rooftop"], "bev", "u-sol-gm-dxb", stamp(0, "11:30"), "draft", [line("sol-dxb", "bev", "coke", 96), line("sol-dxb", "bev", "water", 240)], [], { comment: "Weekend rooftop stock." }),
  ];
}

/** What the audit log shows from the first visit: who approved suppliers, imported prices and changed settings. */
export function seedDemoGroupAudit(proc: ProcurementShape): AuditEntry[] {
  const e = (at: string, userId: string, action: string, detail: string, ref?: string): AuditEntry => ({ at, userId, role: userById[userId].role, action, detail, ...(ref ? { ref } : {}) });
  const name = (id: string) => proc.suppliers.find((s) => s.id === id)?.name ?? id;
  const salmon = proc.priceAlerts?.[0];
  return [
    ...(salmon ? [e(`${rel(0)}T08:40:00.000Z`, "u-sol-buy", "Contract prices imported", `Solenne Muscat Bay: ${PRICE_RISE.ref} from ${name("sea")} (Excel). ${ingredientById.salmon.name} up ${Math.round(salmon.rise * 1000) / 10}% from tomorrow: price alert opened.`, salmon.id)] : []),
    e(`${rel(-45)}T09:30:00.000Z`, "u-sol-rm", "Supplier approved for the group", GROUP_APPROVED.map(name).join(", ")),
    e(`${rel(-45)}T09:30:00.000Z`, "u-sol-gm-mct", "Supplier approved for the hotel", `Solenne Muscat Bay: ${HOTEL_APPROVED["sol-mct"].map(name).join(", ")}`),
    e(`${rel(-45)}T09:35:00.000Z`, "u-sol-rm", "Contract prices set", "Group agreement, this quarter: every approved supplier, all three hotels."),
    e(`${rel(DEMO_GROUP_RATE_DAY)}T11:00:00.000Z`, "u-sol-fc", "Exchange rates set", DEMO_GROUP_RATE_TEXT.map((r) => `1 ${r.from} = ${r.rate} ${r.to}`).join(", ")),
  ];
}

/** Automatic ordering at each hotel, each limit in the hotel's own currency. Runs at 06:00 like Lisbon's, once switched on. */
export function seedDemoGroupAuto(): AutoShape {
  const set = (sendUnder: number, changedBy: string, on = true) => ({ on, time: "06:00", sendUnder, never: ["lobster", "wagyu"], changedBy, changedAt: `${rel(-14)}T10:00` });
  // Dubai is still rolling out: its rules are written but not switched on yet (a step on Hotels).
  return { settings: { "sol-ber": set(1500, "u-sol-gm-ber"), "sol-mct": set(600, "u-sol-fnb"), "sol-dxb": set(6000, "u-sol-gm-dxb", false) }, runs: [] };
}
