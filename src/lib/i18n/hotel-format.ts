// A hotel's own number and date format (Settings > Hotel), applied to text written the app's one way: "€12,450",
// "OMR 4.125", "1,234.5", "13 Oct". The page layer runs it over every text on screen, so figures built in the browser
// and on the server read the same, and the server runs it over purchase order PDFs. Lisbon keeps the demo's look, so
// nothing runs for it. Pure functions: no browser, no clock.
import type { DisplayFormat } from "../domain/hotel-local";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SIGNS = ["€", "£", "AED", "SAR", "OMR", "KWD", "BHD", "USD", "CHF"];
const SP = "[\\u00a0 ]";

export const HOTEL_MONEY = `[−-]?(?:€|£|(?:AED|SAR|OMR|KWD|BHD|USD)${SP})[−-]?\\d{1,3}(?:,\\d{3})*(?:\\.\\d+)?[kKmM]?(?!\\d|[,.]\\d)`;
export const HOTEL_DATE = `(?:(?:${DAYS.join("|")}) )?\\d{1,2} (?:${MONTHS.join("|")})(?: \\d{4})?\\b`;
const CODE = "\\b[A-Z]{2,8}-[A-Za-z0-9-]*\\d[A-Za-z0-9-]*\\b";
const TIME = "(?<![\\d:])\\d{1,2}:\\d{2}(?::\\d{2})?(?: (?:AM|PM)\\b)?";
export const HOTEL_NUMBER = "(?<![\\w.,])\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?(?![\\d,.]*\\d)|(?<![\\w.,])\\d+\\.\\d+(?![\\d.]*\\d)";
const TOKEN = new RegExp(`${CODE}|${HOTEL_MONEY}|${HOTEL_DATE}|${TIME}|${HOTEL_NUMBER}`, "g");

/** "1,234.5" in the hotel's separators. Only figures written the app's way are touched. */
export function hotelNumber(value: string, f: DisplayFormat): string {
  if (f.group === "," && f.decimal === ".") return value;
  return value.replace(/[,.]/g, (c) => (c === "," ? "\u0000" : f.decimal)).replace(/\u0000/g, f.group);
}

/** "€12,450" as "12.450 €" or "OMR 4.125" as "4,125 OMR" where the hotel writes amounts that way. */
export function hotelMoney(value: string, f: DisplayFormat): string | undefined {
  const m = new RegExp(`^([−-]?)(€|£|AED|SAR|OMR|KWD|BHD|USD)${SP}?([−-]?)([\\d,]+(?:\\.\\d+)?)([kKmM]?)$`).exec(value);
  if (!m || !SIGNS.includes(m[2])) return undefined;
  const sign = m[1] || m[3];
  const figure = hotelNumber(m[4], f) + m[5];
  const code = m[2];
  if (f.signAfter) return `${sign}${figure}\u00a0${code}`;
  return `${sign}${code.length > 1 ? `${code}\u00a0` : code}${figure}`;
}

/** The year of a "13 Oct" with none written: the one that puts it nearest to today. */
function yearOf(month: number, day: number, today: string): number {
  const y = Number(today.slice(0, 4));
  const t = Date.UTC(y, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
  return [y - 1, y, y + 1].reduce((best, c) => (Math.abs(Date.UTC(c, month, day) - t) < Math.abs(Date.UTC(best, month, day) - t) ? c : best), y);
}

/** "Tue 13 Oct" as "Tue 13.10.2026", or as it is where the hotel keeps the short form. */
export function hotelDate(value: string, f: DisplayFormat, today: string): { day?: string; text: string } | undefined {
  const m = new RegExp(`^(?:(${DAYS.join("|")}) )?(\\d{1,2}) (${MONTHS.join("|")})(?: (\\d{4}))?$`).exec(value);
  if (!m) return undefined;
  if (f.date === "short") return { day: m[1], text: `${m[2]} ${m[3]}${m[4] ? ` ${m[4]}` : ""}` };
  const month = MONTHS.indexOf(m[3]);
  const day = Number(m[2]);
  const year = m[4] ? Number(m[4]) : yearOf(month, day, today);
  const dd = String(day).padStart(2, "0");
  const mm = String(month + 1).padStart(2, "0");
  const text = f.date === "dd.mm.yyyy" ? `${dd}.${mm}.${year}` : f.date === "dd/mm/yyyy" ? `${dd}/${mm}/${year}` : `${year}-${mm}-${dd}`;
  return { day: m[1], text };
}

/** One token as the hotel writes it. Codes and times stay as they are. */
export function hotelToken(value: string, f: DisplayFormat, today: string): string {
  const money = hotelMoney(value, f);
  if (money) return money;
  const date = hotelDate(value, f, today);
  if (date) return `${date.day ? `${date.day} ` : ""}${date.text}`;
  if (/^\d|^[−-]\d/.test(value) && !/:/.test(value) && /[,.]/.test(value)) return hotelNumber(value, f);
  return value;
}

/** A whole text with every amount, figure and date in the hotel's format. */
export function hotelText(text: string, f: DisplayFormat, today: string): string {
  return text.replace(TOKEN, (m) => hotelToken(m, f, today));
}

/** For the page layer, in English: only figures and dates change. */
export class HotelFormatter {
  constructor(private readonly f: DisplayFormat, private readonly today: string) {}
  translate(text: string): string {
    return /\d/.test(text) ? hotelText(text, this.f, this.today) : text;
  }
}
