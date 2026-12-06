import { describe, expect, it } from "vitest";
import { OVER_ORDERING_SHARE, valueForHotel } from "../domain/trends";
import { SAMPLE_CHECK_READ } from "../server/integrations/simphony-mapping";

describe("value for a visitor's own hotel", () => {
  it("adds losses stopped, less over-ordering and hours, a year, rounded to hundreds", () => {
    const v = valueForHotel({ purchasesMonth: 100000, savedShare: 0.02, hoursWeek: 10, rate: 30 });
    expect(v.stopped).toBe(24000);
    expect(v.ordering).toBe(Math.round((100000 * OVER_ORDERING_SHARE * 12) / 100) * 100);
    expect(v.hours).toBe(15600);
    expect(v.total).toBe(v.stopped + v.ordering + v.hours);
  });
  it("treats empty or negative figures as nothing", () => {
    expect(valueForHotel({ purchasesMonth: NaN, savedShare: -1, hoursWeek: -3, rate: 30 }).total).toBe(0);
  });
});

describe("a recorded Simphony check, as Tyll reads it", () => {
  it("names the outlet, the dishes, the condiment and the payment", () => {
    const text = SAMPLE_CHECK_READ.map((r) => r.tyll).join(" | ");
    expect(text).toContain("Mercado");
    expect(text).toContain("covers");
    expect(text).toMatch(/recipe on line 1 changes/);
    expect(text).toMatch(/Paid by card or cash|Room charge/);
  });
});
