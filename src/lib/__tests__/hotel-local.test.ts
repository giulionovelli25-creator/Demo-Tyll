// Step 3, local settings per hotel: defaults, Lisbon unchanged, the checks on what an admin saves, and the hotel's
// number and date format applied to text written the app's one way.
import { describe, expect, it } from "vitest";
import { propertyById } from "../data/catalog";
import { checkLocal, countryLocal, displayFormat, localOf } from "../domain/hotel-local";
import { hotelText } from "../i18n/hotel-format";

const TODAY = "2026-10-13";

describe("settings per hotel", () => {
  it("keeps Lisbon exactly as it was: no format rewritten", () => {
    const lis = localOf(propertyById.lis);
    expect(lis).toMatchObject({ country: "PT", currency: "EUR", timeZone: "Europe/Lisbon", numberFormat: "language", dateFormat: "short" });
    expect(lis.vat).toEqual({ food: 0.06, drinks: 0.23, inventory: 0.23 });
    expect(displayFormat(lis)).toBeNull();
  });

  it("gives a new hotel Germany's settings unless it says otherwise", () => {
    const fresh = localOf({ currency: "EUR", timeZone: "" });
    expect(fresh).toMatchObject({ country: "DE", currency: "EUR", timeZone: "Europe/Berlin", numberFormat: "1.234,56", dateFormat: "dd.mm.yyyy" });
    expect(fresh.vat).toEqual({ food: 0.07, drinks: 0.19, inventory: 0.19 });
    expect(localOf({ currency: "OMR", timeZone: "Asia/Muscat", locale: { country: "OM" } })).toMatchObject({ currency: "OMR", vat: { food: 0.05, drinks: 0.05, inventory: 0.05 } });
  });

  it("checks what an admin saves, and keeps the currency once the hotel has records", () => {
    const de = countryLocal("DE");
    expect(checkLocal({ vat: { food: 0.07, drinks: 0.19 } }, de, true)).toMatchObject({ ok: true });
    expect(checkLocal({ currency: "USD" }, de, true)).toMatchObject({ ok: false });
    expect(checkLocal({ currency: "USD" }, de, false)).toMatchObject({ ok: true, local: { currency: "USD" } });
    expect(checkLocal({ vat: { food: 0.9 } }, de, true)).toMatchObject({ ok: false });
    expect(checkLocal({ timeZone: "Mars/Olympus" }, de, true)).toMatchObject({ ok: false });
    expect(checkLocal({ country: "XX" }, de, true)).toMatchObject({ ok: false });
    expect(checkLocal({ numberFormat: "1'234.56" }, de, true)).toMatchObject({ ok: false });
  });
});

describe("a hotel's number and date format", () => {
  const de = displayFormat(countryLocal("DE"))!;
  const om = displayFormat(countryLocal("OM"))!;
  const fr = displayFormat(countryLocal("FR"))!;

  it("writes German amounts, figures and dates as a German hotel does", () => {
    expect(hotelText("€12,450 lost since 13 Oct", de, TODAY)).toBe("12.450 € lost since 13.10.2026");
    expect(hotelText("Unit price €43.90, 1,234.5 kg", de, TODAY)).toBe("Unit price 43,90 €, 1.234,5 kg");
    expect(hotelText("−€180 on Tue 13 Oct", de, TODAY)).toBe("−180 € on Tue 13.10.2026");
  });

  it("keeps three decimals in Oman and puts the rial first", () => {
    expect(hotelText("OMR 4.125 a kg, OMR 1,234 in all, due 2 Jan", om, TODAY)).toBe("OMR 4.125 a kg, OMR 1,234 in all, due 02/01/2027");
  });

  it("leaves codes, times and plain counts alone", () => {
    expect(hotelText("PR-LIS-0005 at 8:55 PM, 12 items, MER-1013-198", de, TODAY)).toBe("PR-LIS-0005 at 8:55 PM, 12 items, MER-1013-198");
    expect(hotelText("€1,200.50", fr, TODAY)).toBe("1 200,50 €");
  });
});
