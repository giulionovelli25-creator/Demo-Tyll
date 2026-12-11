// Settings > Hotel on the server: each hotel's country, currency, VAT, time zone, date and number format. Admins of the
// hotel change them; each change is kept in the group's audit log. The rules are in `lib/domain/hotel-local.ts`.
import { outletById, propertyById } from "../data/catalog";
import { STOCK_AREAS, stockAreaOf } from "../data/locations";
import { allowedProperties, can } from "../domain/access";
import { COUNTRIES, DATE_FORMATS, NUMBER_FORMATS, TIME_ZONES, checkLocal, displayFormat, localOf, type DisplayFormat, type HotelLocal, type VatArea } from "../domain/hotel-local";
import { CURRENCIES, decimalsOf } from "../domain/money";
import type { Currency, User } from "../types";
import { DEMO_TODAY, fmtPct } from "../util";
import { getDataset } from "../data/generate";
import { loadStore, mutateStore, recordAudit, type Shape } from "./purchasing-store";
import { settingsOf, procurementOf, vatLabel } from "./procurement";
import { seedProcurement } from "./procurement-seed";
import type { Result } from "./purchasing";

const fail = (status: number, error: string) => ({ ok: false as const, status, error });

/** The settings a hotel works with now. */
export const localFor = (propertyId: string, s?: Shape): HotelLocal => localOf(propertyById[propertyId], settingsOf(propertyId, s).local);

/** A hotel's VAT rate on purchases for one kind of item. */
export const vatRateFor = (propertyId: string, area: VatArea, s?: Shape) => localFor(propertyId, s).vat[area];


/** Once a hotel has any sale, delivery, order or invoice, its currency is fixed: changing it would relabel past amounts. */
export function hasRecords(propertyId: string, s: Shape = loadStore()): boolean {
  const d = getDataset();
  return d.deliveries.some((x) => x.propertyId === propertyId) || d.dayOutlets.some((x) => outletById[x.outletId]?.propertyId === propertyId)
    || s.requests.some((r) => r.propertyId === propertyId);
}

export interface HotelLocalView {
  propertyId: string;
  hotel: string;
  local: HotelLocal;
  decimals: number;
  vatLabel: string;
  currencyLocked: boolean;
  mayChange: boolean;
  saved: { by: string; at: string } | null;
  /** The exchange rates into this hotel's currency that finance keeps, and what each is used for. Never a live feed. */
  rates: { from: Currency; to: Currency; rate: string; date: string; source: string; usedFor: string }[];
  options: { countries: { value: string; label: string }[]; currencies: { value: Currency; label: string; decimals: number }[]; timeZones: string[]; dateFormats: typeof DATE_FORMATS; numberFormats: typeof NUMBER_FORMATS; areas: { id: VatArea; name: string }[] };
}

export function hotelLocalView(user: User, propertyId: string): Result<{ view: HotelLocalView }> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  const s = loadStore();
  const saved = settingsOf(propertyId, s).local;
  const local = localFor(propertyId, s);
  return {
    ok: true,
    view: {
      propertyId, hotel: propertyById[propertyId].name, local, decimals: decimalsOf(local.currency), vatLabel: vatLabel(local),
      currencyLocked: hasRecords(propertyId, s), mayChange: can(user, "hotel.settings"), saved: saved ? { by: saved.by, at: saved.at } : null,
      rates: ratesInto(propertyId, s),
      options: {
        countries: Object.entries(COUNTRIES).map(([value, c]) => ({ value, label: c.name })).sort((a, b) => a.label.localeCompare(b.label)),
        currencies: (Object.keys(CURRENCIES) as Currency[]).map((c) => ({ value: c, label: `${c}, ${CURRENCIES[c].name}`, decimals: CURRENCIES[c].decimals })),
        timeZones: [...new Set([...TIME_ZONES, local.timeZone])].sort(), dateFormats: DATE_FORMATS, numberFormats: NUMBER_FORMATS,
        areas: STOCK_AREAS.map((a) => ({ id: a.id as VatArea, name: a.name })),
      },
    },
  };
}

/** The number and date format of each hotel the person can open, for the page layer. Null keeps the language's own. */
export function displayFormatsFor(user: User): Record<string, DisplayFormat | null> {
  const s = loadStore();
  return Object.fromEntries(allowedProperties(user).map((p) => [p, displayFormat(localFor(p, s))]));
}

/** Each hotel's time zone as saved in Settings, Hotel, for the screens that show its records' times (order history). */
export function timeZonesFor(user: User): Record<string, string> {
  const s = loadStore();
  return Object.fromEntries(allowedProperties(user).map((p) => [p, localFor(p, s).timeZone]));
}

const pct = (v: number) => fmtPct(v, v * 100 % 1 ? 1 : 0);

/** Rates into a hotel's currency: for a supplier that bills in another currency, or to add the group's hotels together. */
function ratesInto(propertyId: string, s: Shape): HotelLocalView["rates"] {
  const own = localFor(propertyId, s).currency;
  const suppliers = s.procurement?.suppliers ?? [];
  return (s.procurement?.rates ?? []).filter((r) => r.to === own).map((r) => {
    const billing = suppliers.filter((x) => x.propertyId === propertyId && x.currency === r.from).map((x) => x.name);
    return { ...r, usedFor: billing.length ? `${billing.join(", ")} bills in ${r.from}` : `Group totals in ${own}` };
  });
}

/** A rate typed by finance: a positive decimal with up to 6 places. */
const RATE_TEXT = /^(?:0|[1-9]\d{0,6})(?:\.\d{1,6})?$/;

export function saveHotelLocal(user: User, propertyId: string, body: Record<string, unknown>): Result<{ view: HotelLocalView }> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  if (!can(user, "hotel.settings")) return fail(403, "Only the hotel's general manager, the financial controller or the owner can change the hotel's settings.");
  const before = localFor(propertyId);
  const checked = checkLocal(body, before, hasRecords(propertyId));
  if (!checked.ok) return fail(400, checked.error);
  const next = checked.local;
  const changes: string[] = [];
  if (next.country !== before.country) changes.push(`country ${COUNTRIES[before.country].name} to ${COUNTRIES[next.country].name}`);
  if (next.currency !== before.currency) changes.push(`currency ${before.currency} to ${next.currency}`);
  for (const a of ["food", "drinks", "inventory"] as const) if (next.vat[a] !== before.vat[a]) changes.push(`VAT on ${a} ${pct(before.vat[a])} to ${pct(next.vat[a])}`);
  if (next.timeZone !== before.timeZone) changes.push(`time zone ${before.timeZone} to ${next.timeZone}`);
  if (next.dateFormat !== before.dateFormat) changes.push(`dates ${DATE_FORMATS.find((d) => d.value === before.dateFormat)!.label} to ${DATE_FORMATS.find((d) => d.value === next.dateFormat)!.label}`);
  if (next.numberFormat !== before.numberFormat) changes.push(`numbers ${NUMBER_FORMATS.find((d) => d.value === before.numberFormat)!.label} to ${NUMBER_FORMATS.find((d) => d.value === next.numberFormat)!.label}`);
  // Exchange rates into this hotel's currency, changed by finance: dated today, by name, never a live feed.
  const rates = ratesInto(propertyId, loadStore());
  const newRates: Record<string, string> = {};
  const typed = body.rates && typeof body.rates === "object" ? (body.rates as Record<string, unknown>) : {};
  for (const r of rates) {
    const v = typed[r.from];
    if (v === undefined) continue;
    const text = String(v).trim();
    if (!RATE_TEXT.test(text) || Number(text) <= 0) return fail(400, `Type the ${r.from} rate as a number above 0, with up to 6 decimals.`);
    if (Number(text) !== Number(r.rate)) { newRates[r.from] = text; changes.push(`rate 1 ${r.from} = ${r.rate} ${r.to} to ${text} ${r.to}`); }
  }
  if (changes.length === 0) return hotelLocalView(user, propertyId);
  const at = new Date().toISOString().slice(0, 16);
  mutateStore((x) => {
    x.procurement ??= seedProcurement();
    x.procurement.settings[propertyId] = { ...settingsOf(propertyId, x), local: { ...next, by: user.id, at } };
    // Catalogue lines on the standard rate for their kind move to the new rate; a line given its own rate keeps it.
    for (const c of procurementOf(x).catalogue) {
      if (c.propertyId !== propertyId) continue;
      const area = areaOf(c.ingredientId);
      if (area && c.vatRate === before.vat[area]) c.vatRate = next.vat[area];
    }
    const own = next.currency;
    for (const r of x.procurement.rates ?? []) if (r.to === own && newRates[r.from]) Object.assign(r, { rate: newRates[r.from], date: DEMO_TODAY, source: `Set by ${user.name}` });
    recordAudit(x, user, "Hotel settings changed", `${propertyById[propertyId].name}: ${changes.join(", ")}.`, propertyId);
    return x;
  });
  return hotelLocalView(user, propertyId);
}

const areaOf = (ingredientId: string): VatArea | null => {
  const a = stockAreaOf(ingredientId);
  return a === "food" || a === "drinks" || a === "inventory" ? a : null;
};
