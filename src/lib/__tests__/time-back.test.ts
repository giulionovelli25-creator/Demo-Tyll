import { describe, expect, it } from "vitest";
const { getDataset } = await import("../data/generate");
const { TIME_BACK, timeGivenBack } = await import("../domain/trends");

describe("time given back", () => {
  const data = getDataset();
  it("counts this week's records for Lisbon and turns them into hours with the stated minutes", () => {
    const t = timeGivenBack(data, ["lis"]);
    const by = Object.fromEntries(t.rows.map((r) => [r.key, r]));
    expect(by.order.count).toBe(27);
    expect(by.check.count).toBe(27);
    expect(by.count.count).toBe(86);
    expect(by.waste.count).toBe(48);
    expect(by.brief.count).toBe(7);
    for (const r of t.rows) expect(r.hours).toBeCloseTo((r.count * r.minutes) / 60, 0);
    expect(t.hours).toBe(21);
  });
  it("adds hotels together and never counts another group's hotel", () => {
    const lis = timeGivenBack(data, ["lis"]).hours;
    const group = timeGivenBack(data, ["sol-ber", "sol-mct", "sol-dxb"]);
    expect(group.rows.find((r) => r.key === "brief")!.count).toBe(21);
    expect(timeGivenBack(data, ["lis", "sol-ber"]).hours).toBeGreaterThan(lis);
  });
  it("states an assumption for every task", () => {
    for (const t of TIME_BACK) { expect(t.minutes).toBeGreaterThan(0); expect(t.what.length).toBeGreaterThan(20); }
  });
});
