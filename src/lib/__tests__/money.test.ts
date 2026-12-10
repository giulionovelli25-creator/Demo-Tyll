// Step 3, exact money: minor units, three decimal currencies, conversion at a stored rate, and the euro unchanged.
import { describe, expect, it } from "vitest";
import { CURRENCIES, addMoney, convert, decimalsOf, fromMinor, minorText, parseMinor, toMinor } from "../domain/money";
import { fmtMoney } from "../util";

describe("minor units", () => {
  it("knows each currency's decimals", () => {
    expect(decimalsOf("EUR")).toBe(2);
    for (const c of ["OMR", "KWD", "BHD"] as const) expect(decimalsOf(c)).toBe(3);
    expect(Object.keys(CURRENCIES)).toEqual(expect.arrayContaining(["EUR", "AED", "SAR", "OMR", "KWD", "BHD"]));
  });

  it("reads typed amounts exactly, and refuses more decimals than the currency has", () => {
    expect(parseMinor("1,234.567", "OMR")).toBe(1234567);
    expect(parseMinor("0.1", "OMR")).toBe(100);
    expect(parseMinor("12", "EUR")).toBe(1200);
    expect(parseMinor("-3.5", "EUR")).toBe(-350);
    expect(parseMinor("1.005", "EUR")).toBeNull();
    expect(parseMinor("1,23.4", "EUR")).toBeNull();
    expect(parseMinor("abc", "EUR")).toBeNull();
  });

  it("adds without binary fractions: 0.1 + 0.2 is 0.3, to the baisa", () => {
    const a = { currency: "OMR" as const, minor: parseMinor("0.1", "OMR")! };
    const b = { currency: "OMR" as const, minor: parseMinor("0.2", "OMR")! };
    expect(addMoney(a, b)).toEqual({ currency: "OMR", minor: 300 });
    expect(minorText(addMoney(a, b).minor, "OMR")).toBe("0.300");
    // A thousand 0.001 rial lines are exactly one rial.
    expect(addMoney(...Array.from({ length: 1000 }, () => ({ currency: "OMR" as const, minor: 1 }))).minor).toBe(1000);
  });

  it("never adds two currencies", () => {
    expect(() => addMoney({ currency: "EUR", minor: 100 }, { currency: "AED", minor: 100 })).toThrow(/different currencies/);
  });

  it("reads older decimal records by their decimal text", () => {
    expect(toMinor(1.005, "EUR")).toBe(101);
    expect(toMinor(0.1 + 0.2, "EUR")).toBe(30);
    expect(toMinor(12.3456, "OMR")).toBe(12346);
    expect(toMinor(-2.5, "EUR")).toBe(-250);
    expect(toMinor(1e-7, "EUR")).toBe(0);
    expect(fromMinor(1234567, "OMR")).toBe(1234.567);
  });

  it("writes amounts with every decimal, in the hotel's separators", () => {
    expect(minorText(1234567, "OMR")).toBe("1,234.567");
    expect(minorText(1234567, "EUR", { group: ".", decimal: "," })).toBe("12.345,67");
    expect(minorText(-5, "EUR")).toBe("−0.05");
  });
});

describe("conversion at a stored rate", () => {
  const rate = (from: "AED" | "OMR" | "EUR", to: "AED" | "OMR" | "EUR", r: string) => ({ from, to, rate: r, date: "2026-10-13", source: "test" });

  it("converts between two and three decimal currencies exactly", () => {
    // 1,000.00 AED at 0.10482 OMR per AED is 104.820 OMR.
    expect(convert({ currency: "AED", minor: 100000 }, rate("AED", "OMR", "0.10482"))).toEqual({ currency: "OMR", minor: 104820 });
    // 104.820 OMR at 9.5402 AED per OMR is 1,000.00 AED (1,000.0038, rounded to the fil).
    expect(convert({ currency: "OMR", minor: 104820 }, rate("OMR", "AED", "9.5402"))).toEqual({ currency: "AED", minor: 100000 });
  });

  it("rounds half away from zero to the minor unit", () => {
    expect(convert({ currency: "EUR", minor: 1 }, rate("EUR", "AED", "0.5")).minor).toBe(1);
    expect(convert({ currency: "EUR", minor: -1 }, rate("EUR", "AED", "0.5")).minor).toBe(-1);
    expect(convert({ currency: "EUR", minor: 1 }, rate("EUR", "AED", "0.49")).minor).toBe(0);
  });

  it("refuses a rate for another currency or one that is not a rate", () => {
    expect(() => convert({ currency: "EUR", minor: 1 }, rate("AED", "OMR", "1"))).toThrow();
    expect(() => convert({ currency: "AED", minor: 1 }, rate("AED", "OMR", "-1"))).toThrow();
  });
});

describe("the euro looks exactly as before", () => {
  it("formats whole euros and unit prices the same way", () => {
    expect(fmtMoney(12450, "EUR")).toBe("€12,450");
    expect(fmtMoney(-180, "EUR")).toBe("−€180");
    expect(fmtMoney(43.9, "EUR", { decimals: true })).toBe("€43.90");
    expect(fmtMoney(1200, "AED")).toBe("AED 1,200");
  });

  it("shows unit prices in three decimal currencies with all three", () => {
    expect(fmtMoney(4.125, "OMR", { decimals: true })).toBe("OMR 4.125");
    expect(fmtMoney(4125, "OMR")).toBe("OMR 4,125");
  });
});
