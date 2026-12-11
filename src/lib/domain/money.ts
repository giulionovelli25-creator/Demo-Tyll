// Exact money for new records (Step 3). Amounts are whole minor units of their currency: cents for EUR and AED, baisa
// for OMR, fils for KWD and BHD (three decimals). They are parsed from text, added and converted with integer arithmetic
// only, so 0.1 + 0.2 never turns into 0.30000000000000004 and a 3 decimal price stays exact.
// Older records keep their decimal numbers as they are ("exact units for new money only", agreed 10 December 2026).
import type { Currency } from "../types";

const [B0, B1, B2, B10] = [BigInt(0), BigInt(1), BigInt(2), BigInt(10)];

export const CURRENCIES: Record<Currency, { decimals: 2 | 3; sign: string; name: string }> = {
  EUR: { decimals: 2, sign: "€", name: "Euro" },
  AED: { decimals: 2, sign: "AED ", name: "UAE dirham" },
  SAR: { decimals: 2, sign: "SAR ", name: "Saudi riyal" },
  OMR: { decimals: 3, sign: "OMR ", name: "Omani rial" },
  KWD: { decimals: 3, sign: "KWD ", name: "Kuwaiti dinar" },
  BHD: { decimals: 3, sign: "BHD ", name: "Bahraini dinar" },
  USD: { decimals: 2, sign: "USD ", name: "US dollar" },
  GBP: { decimals: 2, sign: "£", name: "Pound sterling" },
  CHF: { decimals: 2, sign: "CHF ", name: "Swiss franc" },
};

export const isCurrency = (v: unknown): v is Currency => typeof v === "string" && v in CURRENCIES;
export const decimalsOf = (c: Currency) => CURRENCIES[c].decimals;

/** An exact amount: a whole number of minor units of one currency. */
export interface Money {
  minor: number;
  currency: Currency;
}

const safe = (n: bigint): number => {
  if (n > BigInt(Number.MAX_SAFE_INTEGER) || n < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError("Amount too large.");
  return Number(n);
};

/** Text as typed ("1,234.567", "12.5", "-3") to minor units, or null if it is not an amount or has too many decimals. */
export function parseMinor(text: string, currency: Currency): number | null {
  const d = decimalsOf(currency);
  const m = /^\s*([−-])?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*$/.exec(text);
  if (!m) return null;
  const frac = m[3] ?? "";
  if (frac.length > d) return null;
  const whole = BigInt(m[2].replace(/,/g, ""));
  const minor = whole * B10 ** BigInt(d) + BigInt((frac + "0".repeat(d)).slice(0, d) || "0");
  return safe(m[1] ? -minor : minor);
}

/** A decimal number from an older record to minor units, read through its shortest decimal text so 1.005 stays 1.005. */
export function toMinor(amount: number, currency: Currency): number {
  const d = decimalsOf(currency);
  const [mant, exp] = String(amount).toLowerCase().split("e");
  const neg = mant.startsWith("-");
  const [w, f = ""] = mant.replace("-", "").split(".");
  const shift = d + Number(exp ?? 0);
  // Digits as one integer, then moved by the decimals; rounding half away from zero on the first dropped digit.
  const digits = BigInt(w + f);
  const scale = shift - f.length;
  let minor: bigint;
  if (scale >= 0) minor = digits * B10 ** BigInt(scale);
  else {
    const div = B10 ** BigInt(-scale);
    minor = digits / div + ((digits % div) * B2 >= div ? B1 : B0);
  }
  return safe(neg ? -minor : minor);
}

/** Minor units as a decimal number, for display and charts only. Never add these: add minor units. */
export const fromMinor = (minor: number, currency: Currency) => minor / 10 ** decimalsOf(currency);

export function addMoney(...parts: Money[]): Money {
  if (!parts.length) throw new Error("Nothing to add.");
  const currency = parts[0].currency;
  if (parts.some((p) => p.currency !== currency)) throw new Error("Amounts in different currencies are never added: convert them first.");
  return { currency, minor: safe(parts.reduce((s, p) => s + BigInt(p.minor), B0)) };
}

/**
 * An exchange rate as stored on an order or invoice: how many units of `to` one unit of `from` buys, written as decimal
 * text (up to 8 decimals) so it is kept exactly, with the date it applies to and where it came from.
 */
export interface FxRate {
  from: Currency;
  to: Currency;
  rate: string;
  date: string;
  source: string;
}

const RATE = /^\d{1,7}(?:\.\d{1,8})?$/;
export const isRateText = (v: unknown): v is string => typeof v === "string" && RATE.test(v) && Number(v) > 0;

/** Converts at a stored rate, exactly, rounding half away from zero to the minor unit of the target currency. */
export function convert(m: Money, fx: FxRate): Money {
  if (m.currency !== fx.from) throw new Error(`This rate converts ${fx.from}, not ${m.currency}.`);
  if (!isRateText(fx.rate)) throw new Error("Not a rate.");
  const [w, f = ""] = fx.rate.split(".");
  const rateScaled = BigInt(w + f); // rate × 10^f.length
  // minor_to = minor_from × rate × 10^(dTo − dFrom)
  const num = BigInt(m.minor) * rateScaled * B10 ** BigInt(Math.max(0, decimalsOf(fx.to) - decimalsOf(fx.from)));
  const den = B10 ** BigInt(f.length + Math.max(0, decimalsOf(fx.from) - decimalsOf(fx.to)));
  const neg = num < B0;
  const a = neg ? -num : num;
  const q = a / den + ((a % den) * B2 >= den ? B1 : B0);
  return { currency: fx.to, minor: safe(neg ? -q : q) };
}

/** Minor units as text with every decimal of the currency, such as 1,234.567, never through a binary fraction. */
export function minorText(minor: number, currency: Currency, separators: { group: string; decimal: string } = { group: ",", decimal: "." }): string {
  const d = decimalsOf(currency);
  const neg = minor < 0;
  const s = String(Math.abs(minor)).padStart(d + 1, "0");
  const whole = s.slice(0, s.length - d).replace(/\B(?=(\d{3})+(?!\d))/g, separators.group);
  return `${neg ? "−" : ""}${whole}${separators.decimal}${s.slice(s.length - d)}`;
}
