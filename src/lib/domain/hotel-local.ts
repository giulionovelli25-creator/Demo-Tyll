// Step 3, local settings per hotel: country, currency, VAT, time zone, date and number format (Settings > Hotel).
// Every hotel has them. A hotel's own catalogue entry may set some (`Property.locale`), an admin may change them later
// (saved per hotel in the group's records), and anything not set comes from the hotel's country, Germany by default.
// Lisbon's entry keeps exactly the look it always had: numbers as the chosen language writes them, dates as "13 Oct".
import type { Currency, Property } from "../types";
import { CURRENCIES, decimalsOf, isCurrency } from "./money";

export type VatArea = "food" | "drinks" | "inventory";
/** "language" writes numbers as the chosen language does (the demo's look); the others are fixed for the hotel. */
export type NumberFormat = "language" | "1,234.56" | "1.234,56" | "1 234,56";
/** "short" is the demo's "13 Oct"; the others are written in full. */
export type DateFormat = "short" | "dd.mm.yyyy" | "dd/mm/yyyy" | "yyyy-mm-dd";

export interface HotelLocal {
  country: string;
  currency: Currency;
  /** VAT on purchases by kind of item, as fractions (0.19 is 19%). */
  vat: Record<VatArea, number>;
  timeZone: string;
  dateFormat: DateFormat;
  numberFormat: NumberFormat;
}

export interface SavedLocal extends HotelLocal {
  by: string;
  at: string;
}

interface Country {
  name: string;
  currency: Currency;
  vat: Record<VatArea, number>;
  vatName: string;
  timeZone: string;
  dateFormat: DateFormat;
  numberFormat: NumberFormat;
}

/** Standard rates on purchases for each kind of item. Hotels confirm their own at onboarding and can change them here. */
export const COUNTRIES: Record<string, Country> = {
  DE: { name: "Germany", currency: "EUR", vat: { food: 0.07, drinks: 0.19, inventory: 0.19 }, vatName: "USt", timeZone: "Europe/Berlin", dateFormat: "dd.mm.yyyy", numberFormat: "1.234,56" },
  AT: { name: "Austria", currency: "EUR", vat: { food: 0.1, drinks: 0.2, inventory: 0.2 }, vatName: "USt", timeZone: "Europe/Vienna", dateFormat: "dd.mm.yyyy", numberFormat: "1.234,56" },
  CH: { name: "Switzerland", currency: "EUR", vat: { food: 0.026, drinks: 0.081, inventory: 0.081 }, vatName: "MWST", timeZone: "Europe/Zurich", dateFormat: "dd.mm.yyyy", numberFormat: "1.234,56" },
  NL: { name: "Netherlands", currency: "EUR", vat: { food: 0.09, drinks: 0.21, inventory: 0.21 }, vatName: "btw", timeZone: "Europe/Amsterdam", dateFormat: "dd/mm/yyyy", numberFormat: "1.234,56" },
  BE: { name: "Belgium", currency: "EUR", vat: { food: 0.06, drinks: 0.21, inventory: 0.21 }, vatName: "btw/TVA", timeZone: "Europe/Brussels", dateFormat: "dd/mm/yyyy", numberFormat: "1.234,56" },
  FR: { name: "France", currency: "EUR", vat: { food: 0.055, drinks: 0.2, inventory: 0.2 }, vatName: "TVA", timeZone: "Europe/Paris", dateFormat: "dd/mm/yyyy", numberFormat: "1 234,56" },
  IT: { name: "Italy", currency: "EUR", vat: { food: 0.1, drinks: 0.22, inventory: 0.22 }, vatName: "IVA", timeZone: "Europe/Rome", dateFormat: "dd/mm/yyyy", numberFormat: "1.234,56" },
  ES: { name: "Spain", currency: "EUR", vat: { food: 0.1, drinks: 0.21, inventory: 0.21 }, vatName: "IVA", timeZone: "Europe/Madrid", dateFormat: "dd/mm/yyyy", numberFormat: "1.234,56" },
  PT: { name: "Portugal", currency: "EUR", vat: { food: 0.06, drinks: 0.23, inventory: 0.23 }, vatName: "IVA", timeZone: "Europe/Lisbon", dateFormat: "dd/mm/yyyy", numberFormat: "1 234,56" },
  IE: { name: "Ireland", currency: "EUR", vat: { food: 0.135, drinks: 0.23, inventory: 0.23 }, vatName: "VAT", timeZone: "Europe/Dublin", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  GB: { name: "United Kingdom", currency: "GBP", vat: { food: 0, drinks: 0.2, inventory: 0.2 }, vatName: "VAT", timeZone: "Europe/London", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  AE: { name: "United Arab Emirates", currency: "AED", vat: { food: 0.05, drinks: 0.05, inventory: 0.05 }, vatName: "VAT", timeZone: "Asia/Dubai", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  OM: { name: "Oman", currency: "OMR", vat: { food: 0.05, drinks: 0.05, inventory: 0.05 }, vatName: "VAT", timeZone: "Asia/Muscat", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  SA: { name: "Saudi Arabia", currency: "SAR", vat: { food: 0.15, drinks: 0.15, inventory: 0.15 }, vatName: "VAT", timeZone: "Asia/Riyadh", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  BH: { name: "Bahrain", currency: "BHD", vat: { food: 0.1, drinks: 0.1, inventory: 0.1 }, vatName: "VAT", timeZone: "Asia/Bahrain", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
  KW: { name: "Kuwait", currency: "KWD", vat: { food: 0, drinks: 0, inventory: 0 }, vatName: "No VAT", timeZone: "Asia/Kuwait", dateFormat: "dd/mm/yyyy", numberFormat: "1,234.56" },
};

export const DEFAULT_COUNTRY = "DE";
export const NUMBER_FORMATS: { value: NumberFormat; label: string }[] = [
  { value: "language", label: "As the chosen language" }, { value: "1,234.56", label: "1,234.56" }, { value: "1.234,56", label: "1.234,56" }, { value: "1 234,56", label: "1 234,56" },
];
export const DATE_FORMATS: { value: DateFormat; label: string }[] = [
  { value: "short", label: "13 Oct" }, { value: "dd.mm.yyyy", label: "13.10.2026" }, { value: "dd/mm/yyyy", label: "13/10/2026" }, { value: "yyyy-mm-dd", label: "2026-10-13" },
];
export const TIME_ZONES = [...new Set(Object.values(COUNTRIES).map((c) => c.timeZone))].sort();

/** A country's own settings, for a hotel that has set nothing else. */
export function countryLocal(code: string, currency?: Currency): HotelLocal {
  const c = COUNTRIES[code] ?? COUNTRIES[DEFAULT_COUNTRY];
  return { country: COUNTRIES[code] ? code : DEFAULT_COUNTRY, currency: currency ?? c.currency, vat: { ...c.vat }, timeZone: c.timeZone, dateFormat: c.dateFormat, numberFormat: c.numberFormat };
}

/** The settings a hotel works with: saved by an admin, else its catalogue entry, else its country's (Germany unless set). */
export function localOf(p: Pick<Property, "currency" | "timeZone" | "locale">, saved?: HotelLocal | null): HotelLocal {
  if (saved) return saved;
  const base = countryLocal(p.locale?.country ?? DEFAULT_COUNTRY, p.currency);
  return { ...base, timeZone: p.timeZone || base.timeZone, ...p.locale, vat: { ...base.vat, ...p.locale?.vat } };
}

/** Decimals follow the currency: two for the euro, three for the Omani rial. They are never set apart from it. */
export const decimalsOfLocal = (l: HotelLocal) => decimalsOf(l.currency);

/** What the page layer rewrites for this hotel, or null when the hotel keeps the demo's look (Lisbon). */
export interface DisplayFormat {
  group: string;
  decimal: string;
  /** "12.450 €" rather than "€12,450". */
  signAfter: boolean;
  date: DateFormat;
}
export function displayFormat(l: HotelLocal): DisplayFormat | null {
  if (l.numberFormat === "language" && l.dateFormat === "short") return null;
  const [group, decimal] = l.numberFormat === "1.234,56" ? [".", ","] : l.numberFormat === "1 234,56" ? [" ", ","] : [",", "."];
  return { group, decimal, signAfter: decimal === ",", date: l.dateFormat };
}

const isTimeZone = (v: unknown): v is string => {
  if (typeof v !== "string" || !v) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: v }); return true; } catch { return false; }
};

/** Checks what an admin sent. The currency stays as it is once the hotel has records, so no amount is relabelled. */
export function checkLocal(body: Record<string, unknown>, current: HotelLocal, currencyLocked: boolean): { ok: true; local: HotelLocal } | { ok: false; error: string } {
  const country = typeof body.country === "string" ? body.country : current.country;
  if (!COUNTRIES[country]) return { ok: false, error: "Choose a country from the list." };
  const currency = body.currency === undefined ? current.currency : body.currency;
  if (!isCurrency(currency)) return { ok: false, error: "Choose a currency from the list." };
  if (currencyLocked && currency !== current.currency) return { ok: false, error: "The currency cannot change once the hotel has records, or past amounts would be relabelled." };
  const vat = { ...current.vat };
  const sent = (body.vat ?? {}) as Record<string, unknown>;
  for (const area of ["food", "drinks", "inventory"] as const) {
    if (sent[area] === undefined) continue;
    const v = Number(sent[area]);
    if (!Number.isFinite(v) || v < 0 || v > 0.5) return { ok: false, error: "VAT rates are between 0% and 50%." };
    vat[area] = Math.round(v * 10000) / 10000;
  }
  const timeZone = body.timeZone === undefined ? current.timeZone : body.timeZone;
  if (!isTimeZone(timeZone)) return { ok: false, error: "Choose a time zone from the list." };
  const dateFormat = (body.dateFormat ?? current.dateFormat) as DateFormat;
  if (!DATE_FORMATS.some((d) => d.value === dateFormat)) return { ok: false, error: "Choose a date format from the list." };
  const numberFormat = (body.numberFormat ?? current.numberFormat) as NumberFormat;
  if (!NUMBER_FORMATS.some((n) => n.value === numberFormat)) return { ok: false, error: "Choose a number format from the list." };
  return { ok: true, local: { country, currency, vat, timeZone, dateFormat, numberFormat } };
}

export const currencyName = (c: Currency) => CURRENCIES[c].name;
