// Hotels (the regional manager's page): only the regional manager gets it, its rollout steps come from each hotel's
// records and change when the records do, use is by team and never names anyone, and the group's value is the sum of
// its hotels' values.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-hotels-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");

const { USERS, userById } = await import("../data/catalog");
const { DEMO_GROUP_USERS } = await import("../data/demo-group");
const { can, canOpenPath } = await import("../domain/access");
const { HOURLY_RATE, tyllValue } = await import("../domain/trends");
const { mutateStore } = await import("../server/purchasing-store");
const { inOrg } = await import("../server/tenant");
const { groupRollout, rolloutOf } = await import("../server/group");
const { resetDemo } = await import("../server/demo");
const { loadStore } = await import("../server/purchasing-store");

describe("Hotels", () => {
  it("is the regional manager's alone: no Lisbon role, and no other Solenne role, may open it", () => {
    expect(can(userById["u-sol-rm"], "group.view")).toBe(true);
    expect(canOpenPath(userById["u-sol-rm"], "/group")).toBe(true);
    for (const u of USERS.filter((x) => x.id !== "u-sol-rm")) {
      expect(can(u, "group.view")).toBe(false);
      expect(canOpenPath(u, "/group")).toBe(false);
      const r = groupRollout(u);
      expect(r.ok).toBe(false);
    }
  });

  it("checks each hotel's rollout against its records: Berlin and Muscat are done, Dubai has two steps to do", () => {
    const r = inOrg("solenne", () => groupRollout(userById["u-sol-rm"]));
    if (!r.ok) throw new Error(r.error);
    expect(r.hotels.map((h) => [h.propertyId, h.steps.filter((s) => s.done).length, h.steps.length, h.status.ok])).toEqual([["sol-ber", 7, 7, true], ["sol-mct", 7, 7, true], ["sol-dxb", 5, 7, false]]);
    const dubai = r.hotels.find((h) => h.propertyId === "sol-dxb")!;
    expect(dubai.steps.filter((s) => !s.done).map((s) => s.id)).toEqual(["auto", "team"]);
    expect(dubai.teams.find((t) => t.team === "Kitchen")!.active / dubai.teams.find((t) => t.team === "Kitchen")!.accounts).toBeLessThan(0.6);
  });

  it("ticks a step as soon as the record changes: switching on Dubai's automatic ordering", () => {
    inOrg("solenne", () => mutateStore((x) => { x.autoOrder!.settings["sol-dxb"].on = true; }));
    const after = inOrg("solenne", () => rolloutOf("sol-dxb"));
    expect(after.steps.find((s) => s.id === "auto")!.done).toBe(true);
    inOrg("solenne", () => mutateStore((x) => { x.autoOrder!.settings["sol-dxb"].on = false; }));
  });

  it("never names a person: use is by team, and no account name or id is in the answer", () => {
    const r = inOrg("solenne", () => groupRollout(userById["u-sol-rm"]));
    const text = JSON.stringify(r);
    for (const u of [...DEMO_GROUP_USERS, ...USERS]) {
      expect(text).not.toContain(u.name);
      expect(text).not.toContain(`"${u.id}"`);
    }
  });

  it("never invents a date: a step without a recorded date has none", () => {
    const h = inOrg("solenne", () => rolloutOf("sol-ber"));
    expect(h.steps.find((s) => s.id === "pars")!.at).toBeUndefined();
    expect(h.steps.find((s) => s.id === "hotel")!.at).toBeUndefined();
  });

  it("adds hours saved per hotel, so a group's value is its hotels' values added up", () => {
    const one = tyllValue(1000, 50000);
    expect(one.hours).toBe(one.hoursWeek * 52 * HOURLY_RATE);
    const three = tyllValue(3000, 150000, { hotels: 3 });
    expect(three.hours).toBe(one.hours * 3);
  });

  it("a demo reset in the hotel group brings back the group's own records, never Lisbon's", () => {
    const before = inOrg("solenne", () => { const r = groupRollout(userById["u-sol-rm"]); return r.ok ? r.hotels.map((h) => h.steps.filter((x) => x.done).length) : null; });
    const r = inOrg("solenne", () => resetDemo(userById["u-sol-owner"], "all"));
    expect(r.ok).toBe(true);
    inOrg("solenne", () => {
      const s = loadStore();
      expect(s.requests.some((q) => q.id === "PR-MCT-0001")).toBe(true);
      expect(s.requests.some((q) => q.propertyId === "lis")).toBe(false);
      expect(s.procurement?.suppliers?.length ?? 0).toBeGreaterThan(0);
      const after = groupRollout(userById["u-sol-rm"]);
      if (!after.ok) throw new Error(after.error);
      expect(after.hotels.map((h) => h.steps.filter((x) => x.done).length)).toEqual(before);
    });
  });
});
