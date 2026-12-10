// Approved suppliers and contract prices (Step 4). Plain rules, tested in `__tests__/contracts.test.ts`.
// A catalogue line can carry contract prices, each valid from one day to another. The one in force on a day is the
// agreed price that day, in the supplier's currency; a supplier billing in another currency is converted at the rate
// finance set, to the hotel's smallest unit. A new price above today's by more than the hotel's threshold opens an alert.
import type { CatalogueLine, ContractPrice, Currency, SupplierApproval } from "../types";
import { convert, decimalsOf, toMinor, type FxRate } from "./money";

/** The default price rise that opens an alert: 5%. Each hotel can set its own in Settings. */
export const PRICE_RISE_ALERT = 0.05;

/** The contract in force on a day: from and to inclusive; the one recorded last wins if two overlap. */
export function contractOn(c: Pick<CatalogueLine, "contracts">, day: string): ContractPrice | undefined {
  return (c.contracts ?? []).filter((x) => x.from <= day && day <= x.to).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
}

/** The next contract to start after a day, if one is recorded. */
export function nextContract(c: Pick<CatalogueLine, "contracts">, day: string): ContractPrice | undefined {
  return (c.contracts ?? []).filter((x) => x.from > day).sort((a, b) => a.from.localeCompare(b.from))[0];
}

/** A price in the supplier's currency, in the hotel's, at a stored rate, to the hotel's smallest unit. */
export function inHotelCurrency(price: number, from: Currency, to: Currency, rates: FxRate[]): number | null {
  if (from === to) return price;
  const rate = rates.find((r) => r.from === from && r.to === to);
  if (!rate) return null;
  return convert({ currency: from, minor: toMinor(price, from) }, rate).minor / 10 ** decimalsOf(to);
}

/**
 * The catalogue line as it stands on a day: the contract in force sets the agreed price (and the billed price, for a
 * supplier in another currency). With no contract in force the line keeps the price it was given.
 */
export function lineOn<T extends CatalogueLine>(c: T, day: string, hotelCurrency: Currency, rates: FxRate[]): T {
  const k = contractOn(c, day);
  if (!k) return c;
  const agreed = inHotelCurrency(k.price, k.currency, hotelCurrency, rates);
  if (agreed === null) return c;
  return { ...c, agreedPrice: agreed, ...(k.currency !== hotelCurrency ? { billedPrice: k.price } : {}) };
}

/** How much a new price is above an old one, as a fraction (0.072 is 7.2%), to one decimal of a percent. */
export const riseOf = (was: number, now: number) => (was > 0 ? Math.round(((now - was) / was) * 1000) / 1000 : 0);

/** Whether a supplier is approved for a hotel: for the whole group, for that hotel, or not at all. */
export function approvalFor(approvals: SupplierApproval[], supplierId: string, propertyId: string): "group" | "hotel" | null {
  if (approvals.some((a) => a.supplierId === supplierId && a.level === "group")) return "group";
  if (approvals.some((a) => a.supplierId === supplierId && a.level === "hotel" && a.propertyId === propertyId)) return "hotel";
  return null;
}

// ---- Price list import ----------------------------------------------------------------------------------------------

/** One row of a supplier's price list as read from the file: the item's code (or name), the price and its dates. */
export interface PriceRow { item: string; price: string; from: string; to: string }

export type PriceRowStatus = "unchanged" | "lower" | "higher" | "alert" | "new" | "error";
export interface PriceRowCheck {
  row: number;
  item: string;
  ingredientId: string | null;
  name: string | null;
  price: number | null;
  from: string;
  to: string;
  /** Today's contract price, in the supplier's currency, when the line has one. */
  was: number | null;
  rise: number | null;
  status: PriceRowStatus;
  problem?: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** A date as typed in a spreadsheet: 2026-12-11, 11.12.2026 or 11/12/2026 (day first), to ISO. */
export function isoDate(v: string): string | null {
  const t = v.trim();
  if (ISO.test(t)) return t;
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(t);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso ? null : iso;
}

/** A price as typed: digits with a decimal point or comma, no thousands separators, up to the currency's decimals. */
export function priceOf(v: string, currency: Currency): number | null {
  const t = v.trim().replace(",", ".");
  if (!/^\d{1,6}(?:\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  const d = decimalsOf(currency);
  return n > 0 && Math.round(n * 10 ** d) / 10 ** d === n ? n : null;
}

/**
 * Checks a price list against one supplier's catalogue at one hotel, row by row, before anything is saved. The same
 * check runs in the preview and again on the server when the buyer saves.
 */
export function checkPriceList(rows: PriceRow[], lines: (CatalogueLine & { name: string })[], currency: Currency, today: string, threshold: number): PriceRowCheck[] {
  const seen = new Set<string>();
  return rows.slice(0, 500).map((r, i) => {
    const key = r.item.trim().toLowerCase();
    const line = lines.find((l) => l.code.toLowerCase() === key || l.barcode === r.item.trim() || l.name.toLowerCase() === key);
    const price = priceOf(r.price, currency);
    const from = isoDate(r.from) ?? "";
    const to = isoDate(r.to) ?? "";
    const base = { row: i + 2, item: r.item.trim(), ingredientId: line?.ingredientId ?? null, name: line?.name ?? null, price, from, to, was: null, rise: null };
    const err = (problem: string): PriceRowCheck => ({ ...base, status: "error", problem });
    if (!line) return err("Not in this supplier's catalogue");
    if (seen.has(line.ingredientId)) return err("Listed twice");
    seen.add(line.ingredientId);
    if (price === null) return err(`Price must be a number above 0 with up to ${decimalsOf(currency)} decimals`);
    if (!from || !to) return err("Dates must be like 2026-12-11 or 11.12.2026");
    if (to < from) return err("Ends before it starts");
    if (to < today) return err("Already ended");
    const ref = contractOn(line, today);
    const was = ref ? ref.price : (line.billedPrice ?? line.agreedPrice);
    const rise = riseOf(was, price);
    const status: PriceRowStatus = !ref && !line.contracts?.length ? "new" : price === was ? "unchanged" : price < was ? "lower" : rise > threshold ? "alert" : "higher";
    return { ...base, was, rise, status };
  });
}
