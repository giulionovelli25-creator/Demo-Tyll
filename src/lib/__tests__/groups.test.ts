// Step 1, data separation: one hotel group can never see or reach another group's data. A second group, made only for
// these tests, is added beside the demo's own (Lumière Hotels, Lisbon). Every API read is called as a person of each
// group and checked for the other group's data; the record files, the access log, the security page and two-step
// sign-in are checked too.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-groups-"));
process.env.TYLL_AUTH_STORE = path.join(dir, "auth.json");
process.env.TYLL_PURCHASING_STORE = path.join(dir, "purchasing.json");
process.env.TYLL_PUBLIC_DEMO = "off";

const catalog = await import("../data/catalog");
const { getDataset } = await import("../data/generate");
const orgs = await import("../domain/orgs");
const types = await import("../types");
void types;

// The demo dataset is built for the demo hotel first, so the test group starts with no sales, deliveries or counts.
getDataset();

// ---- A second hotel group, for these tests only ------------------------------------------------------------------
const B = "test-group";
const B_HOTEL = { id: "tb", name: "Hotel Borealis", city: "Tromsø", currency: "EUR" as const, rooms: 80, costFactor: 1, timeZone: "Europe/Oslo", orgId: B };
const B_OUTLET = { ...catalog.OUTLETS[0], id: "tb-bar", propertyId: "tb", name: "Polar Bar", code: "POL", menu: [] };
const B_OWNER = { id: "u-tb-owner", name: "Ingrid Solberg", role: "owner" as const, title: "Owner, Borealis Hotels", propertyIds: "all" as const, outletIds: "all" as const, orgId: B };
const B_GM = { id: "u-tb-gm", name: "Henrik Dahl", role: "gm" as const, title: "General Manager, Hotel Borealis", propertyIds: ["tb"], outletIds: "all" as const, orgId: B };
orgs.ORGS.push({ id: B, name: "Borealis Hotels" });
catalog.PROPERTIES.push(B_HOTEL);
catalog.propertyById[B_HOTEL.id] = B_HOTEL;
catalog.OUTLETS.push(B_OUTLET);
catalog.outletById[B_OUTLET.id] = B_OUTLET;
for (const u of [B_OWNER, B_GM]) {
  catalog.USERS.push(u);
  catalog.userById[u.id] = u;
}
const seedAccounts = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config", "demo-accounts.json"), "utf8")) as { accounts: unknown[] };
const accountsFile = path.join(dir, "accounts.json");
fs.writeFileSync(accountsFile, JSON.stringify({ accounts: [...seedAccounts.accounts, { userId: B_OWNER.id, email: "ingrid@borealis.example", password: "Borealis-Owner-1", pin: "1357" }, { userId: B_GM.id, email: "henrik@borealis.example", password: "Borealis-GM-1", pin: "2468" }] }));
process.env.TYLL_DEMO_ACCOUNTS = accountsFile;

const auth = await import("../server/auth");
const { allowedProperties, allowedOutlets } = await import("../domain/access");
const { inOrg, TenantError } = await import("../server/tenant");
const { loadStore, mutateStore, resetPurchasingStore } = await import("../server/purchasing-store");
const { codeAt, matchCode, stepAt, base32Encode } = await import("../server/totp");
const { securityLog } = await import("../server/security");

// The demo group's data, as it would show in a response: its hotel, outlets, suppliers and people.
const A_MARKERS = ["Lumière", "Lisbon", "\"lis\"", "lis-terrace", "lis-lobby", "Mercado", "Azulejo", "Carnes Ribeiro", "Marco Bellini", "Nadia Rahman", "James Whitfield"];
// The test group's data: its hotel, outlet, people, and a record planted in its own file.
const B_SECRET = "PR-TB-SECRET-0001";
const B_MARKERS = ["Borealis", "Polar Bar", "\"tb\"", "tb-bar", "Ingrid Solberg", "Henrik Dahl", B_SECRET];

const signIn = (email: string, password: string, pin: string) => {
  const r = auth.login(email, password, "test");
  if (!r.ok) throw new Error(r.error);
  const p = auth.verifyPin(r.token, pin, "test");
  if (!p.ok) throw new Error(p.error);
  return r.token;
};
const accountOf = (userId: string) => (JSON.parse(fs.readFileSync(accountsFile, "utf8")) as { accounts: { userId: string; email: string; password: string; pin: string }[] }).accounts.find((a) => a.userId === userId)!;
const sessionFor = (userId: string) => { const a = accountOf(userId); return signIn(a.email, a.password, a.pin); };
const req = (url: string, token: string, init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(`http://localhost${url}`, {
    method: init.method ?? "GET",
    headers: { cookie: `${auth.SESSION_COOKIE}=${token}`, origin: "http://localhost", host: "localhost", ...(init.body !== undefined ? { "content-type": "application/json" } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

/** Plants a purchase order in the test group's own record file, as its general manager would. */
function plantInB() {
  inOrg(B, () => mutateStore((s) => {
    s.requests.push({ id: B_SECRET, propertyId: "tb", outletIds: ["tb-bar"], period: { from: "2026-10-13", to: "2026-10-13" }, createdBy: B_GM.id, createdAt: "2026-10-13T08:00:00.000Z", updatedAt: "2026-10-13T08:00:00.000Z", status: "draft", lines: [], history: [{ at: "2026-10-13T08:00:00.000Z", by: B_GM.id, action: "Draft created", status: "draft" }] } as never);
  }));
}

/** Every API route file, with its path as a URL and the module's handlers. */
function routeFiles(): { url: string; file: string }[] {
  const root = path.join(process.cwd(), "src", "app", "api");
  const out: { url: string; file: string }[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "route.ts") out.push({ file: p, url: "/api/" + path.relative(root, path.dirname(p)).split(path.sep).map((s) => (s.startsWith("[") ? "x" : s)).join("/") });
    }
  };
  walk(root);
  return out.sort((a, b) => a.url.localeCompare(b.url));
}

/** Calls every GET handler as one person and returns each response's text. Errors count as responses too. */
async function sweep(token: string) {
  const params = { params: Promise.resolve(new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : "x") })) };
  const out: { url: string; status: number; text: string }[] = [];
  for (const r of routeFiles()) {
    const mod = (await import(/* @vite-ignore */ r.file)) as { GET?: (req: NextRequest, ctx: unknown) => Promise<Response> };
    if (!mod.GET) continue;
    try {
      const res = await mod.GET(req(r.url, token), params);
      out.push({ url: r.url, status: res.status, text: await res.text() });
    } catch (err) {
      out.push({ url: r.url, status: 500, text: String(err) });
    }
  }
  return out;
}

// The sign-in page's list of fictional demo accounts is public by design while demo mode is on (TYLL_DEMO_MODE), before
// anyone signs in, and is switched off for a real install. It is the one answer that names every group's demo people.
const PUBLIC_BEFORE_SIGN_IN = new Set(["/api/auth/demo-accounts"]);
const leaks = (rows: { url: string; text: string }[], markers: string[]) => rows.filter((r) => !PUBLIC_BEFORE_SIGN_IN.has(r.url)).flatMap((r) => markers.filter((m) => r.text.includes(m)).map((m) => `${r.url}: ${m}`));

beforeAll(() => {
  auth.resetAuthStore();
});

beforeEach(() => {
  resetPurchasingStore();
  inOrg(B, () => resetPurchasingStore());
});

describe("who belongs where", () => {
  it("gives each person only hotels and outlets of their own group", () => {
    expect(allowedProperties(B_OWNER)).toEqual(["tb"]);
    expect(allowedOutlets(B_OWNER)).toEqual(["tb-bar"]);
    expect(allowedProperties(catalog.userById["u-owner"])).toEqual(["lis"]);
    expect(allowedOutlets(catalog.userById["u-owner"])).not.toContain("tb-bar");
    // A hotel of another group named in someone's own list is dropped, so a wrong user record opens nothing.
    expect(allowedProperties({ ...B_GM, propertyIds: ["tb", "lis"] })).toEqual(["tb"]);
    expect(allowedProperties({ ...catalog.userById["u-gm"], propertyIds: ["lis", "tb"] })).toEqual(["lis"]);
  });
});

describe("record files", () => {
  it("keeps each group's records in its own file, and the demo group's file where it always was", () => {
    plantInB();
    expect(fs.existsSync(path.join(dir, "purchasing.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "orgs", B, "purchasing.json"))).toBe(true);
    expect(loadStore().requests.some((r) => r.id === B_SECRET)).toBe(false);
    expect(inOrg(B, () => loadStore().requests.map((r) => r.id))).toEqual([B_SECRET]);
    expect(loadStore().orgId ?? "lumiere").toBe("lumiere");
    expect(inOrg(B, () => loadStore().orgId)).toBe(B);
  });

  it("starts a new group with none of the demo hotel's records, settings or people", () => {
    const text = inOrg(B, () => JSON.stringify(loadStore()));
    expect(leaks([{ url: "store", text }], A_MARKERS)).toEqual([]);
    for (const r of loadStore().requests.slice(0, 20)) expect(text).not.toContain(r.id);
  });

  it("refuses to read a file of another group, whatever path led to it", () => {
    loadStore();
    fs.mkdirSync(path.join(dir, "orgs", B), { recursive: true });
    fs.copyFileSync(path.join(dir, "purchasing.json"), path.join(dir, "orgs", B, "purchasing.json"));
    // The copy says it belongs to the demo group, so the test group never gets to read it.
    const raw = JSON.parse(fs.readFileSync(path.join(dir, "purchasing.json"), "utf8")) as { orgId?: string };
    if (!raw.orgId) {
      raw.orgId = "lumiere";
      fs.writeFileSync(path.join(dir, "orgs", B, "purchasing.json"), JSON.stringify(raw));
    }
    expect(() => inOrg(B, () => loadStore())).toThrow(TenantError);
    inOrg(B, () => resetPurchasingStore());
  });

  it("does not plant the demo's stories in another group's records", async () => {
    const token = sessionFor(B_GM.id);
    for (const url of ["/api/plan/month", "/api/stock/expiry", "/api/deliveries/risk", "/api/data"]) {
      const file = routeFiles().find((r) => r.url === url);
      if (!file) continue;
      const mod = (await import(/* @vite-ignore */ file.file)) as { GET?: (r: NextRequest) => Promise<Response> };
      await mod.GET?.(req(url, token));
    }
    expect(leaks([{ url: "store", text: inOrg(B, () => JSON.stringify(loadStore())) }], A_MARKERS)).toEqual([]);
  });
});

describe("every API read", () => {
  it("gives a person of the test group nothing of the demo group", async () => {
    const rows = await sweep(sessionFor(B_OWNER.id));
    expect(rows.length).toBeGreaterThan(40);
    expect(leaks(rows, A_MARKERS)).toEqual([]);
  }, 120000);

  it("gives a person of the demo group nothing of the test group", async () => {
    plantInB();
    auth.audit(B_GM.id, "Signed in", "", "test");
    const rows = await sweep(sessionFor("u-owner"));
    expect(leaks(rows, B_MARKERS)).toEqual([]);
    // The same reads do return the demo group's own data, so the sweep is looking at real answers.
    expect(leaks(rows, A_MARKERS).length).toBeGreaterThan(20);
  }, 120000);
});

describe("changes across groups", () => {
  it("refuses changes to another group's records", async () => {
    const token = sessionFor(B_OWNER.id);
    const recordsRoute = await import("../../app/api/records/route");
    const story = getDataset().exceptions[0];
    const res = await recordsRoute.POST(req("/api/records", token, { method: "POST", body: { key: "x1", op: { kind: "investigation.note", id: story.id, text: "From another group." } } }));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(loadStore().records?.investigations ?? {})).not.toContain("From another group.");
    const security = await import("../../app/api/security/route");
    const reset = await security.POST(req("/api/security", token, { method: "POST", body: { action: "reset", userId: "u-fnb" } }));
    expect(reset.status).toBe(404);
  });
});

describe("access log and security page", () => {
  it("shows each group only its own sign-ins and changes", () => {
    plantInB();
    sessionFor(B_GM.id);
    sessionFor("u-fnb");
    const a = auth.readAudit(1000, "lumiere");
    const b = auth.readAudit(1000, B);
    expect(a.some((x) => x.userId === B_GM.id)).toBe(false);
    expect(b.some((x) => x.userId === "u-fnb")).toBe(false);
    expect(b.some((x) => x.userId === B_GM.id)).toBe(true);
    const logA = securityLog(catalog.userById["u-owner"]);
    expect(leaks([{ url: "log", text: JSON.stringify(logA) }], B_MARKERS)).toEqual([]);
    const logB = inOrg(B, () => securityLog(B_OWNER));
    expect(leaks([{ url: "log", text: JSON.stringify(logB) }], A_MARKERS)).toEqual([]);
    expect(logB.some((e) => e.kind === "Order" && e.detail.includes(B_SECRET))).toBe(true);
  });

  it("logs orders, approvals and price changes for the demo group", () => {
    const log = securityLog(catalog.userById["u-owner"], 2000);
    expect(log.some((e) => e.kind === "Order")).toBe(true);
    expect(log.some((e) => e.kind === "Approval")).toBe(true);
    expect(log.some((e) => e.kind === "Sign-in")).toBe(true);
  });

  it("shows admins the page and lets only the owner or general manager change it", async () => {
    const security = await import("../../app/api/security/route");
    const view = await (await security.GET(req("/api/security", sessionFor("u-fc")))).json();
    expect(view).toMatchObject({ group: "Lumière Hotels", requireMfa: false, canManage: false, https: false });
    expect(view.people.map((p: { id: string }) => p.id)).not.toContain(B_OWNER.id);
    expect((await security.GET(req("/api/security", sessionFor("u-fnb")))).status).toBe(403);
    expect((await security.POST(req("/api/security", sessionFor("u-fc"), { method: "POST", body: { action: "require", on: true } }))).status).toBe(403);
  });

  it("reports encryption as a hosted HTTPS install sees it", async () => {
    const security = await import("../../app/api/security/route");
    const token = sessionFor("u-fc");
    const via = async (headers: Record<string, string>) => {
      const r = req("/api/security", token);
      for (const [k, v] of Object.entries(headers)) r.headers.set(k, v);
      return (await (await security.GET(r)).json()) as { https: boolean; atRest: string | null };
    };
    // Behind the host's proxy, which ends HTTPS and passes the request on.
    expect((await via({ "x-forwarded-proto": "https" })).https).toBe(true);
    expect((await via({ "x-forwarded-proto": "https,http" })).https).toBe(true);
    expect((await via({ forwarded: "for=203.0.113.7;proto=https;host=demo.example" })).https).toBe(true);
    expect((await via({ "x-forwarded-ssl": "on" })).https).toBe(true);
    expect((await via({ "x-forwarded-proto": "http" })).https).toBe(false);
    // At rest is what the host states, never assumed.
    expect((await via({})).atRest).toBeNull();
    process.env.TYLL_ENCRYPTION_AT_REST = "AES-256, managed disk";
    try {
      expect((await via({})).atRest).toBe("AES-256, managed disk");
    } finally {
      delete process.env.TYLL_ENCRYPTION_AT_REST;
    }
  });
});

describe("two-step sign-in", () => {
  it("makes the standard codes (RFC 6238 test vector)", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(codeAt(secret, stepAt(59 * 1000))).toBe("287082");
    expect(codeAt(secret, stepAt(1111111109 * 1000))).toBe("081804");
    expect(matchCode(secret, "081804", 1111111109 * 1000)).toBe(stepAt(1111111109 * 1000));
    expect(matchCode(secret, "081804", 1111111109 * 1000, stepAt(1111111109 * 1000))).toBeNull();
  });

  it("is set up with a first code, then asked for after the password, and each code works once", async () => {
    auth.resetAuthStore();
    const a = accountOf("u-gm");
    let token = signIn(a.email, a.password, a.pin);
    const setup = auth.startMfaSetup(token);
    if (!setup.ok) throw new Error(setup.error);
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\/Tyll%3A/);
    expect(auth.confirmMfaSetup(token, "000000", "test").ok).toBe(false);
    expect(auth.confirmMfaSetup(token, codeAt(setup.secret, stepAt(Date.now())), "test").ok).toBe(true);
    auth.logout(token, "test");

    const r = auth.login(a.email, a.password, "test");
    if (!r.ok) throw new Error(r.error);
    expect(r.mfa).toBe("code");
    token = r.token;
    // Nothing opens until the code is in.
    const dataRoute = await import("../../app/api/data/route");
    const locked = await dataRoute.GET(req("/api/data", token));
    expect(locked.status).toBe(423);
    expect(await locked.json()).toMatchObject({ mfa: "code" });
    // The code used to confirm the setup cannot be used again.
    expect(auth.verifyMfa(token, codeAt(setup.secret, stepAt(Date.now())), "test").ok).toBe(false);
    expect(auth.verifyMfa(token, codeAt(setup.secret, stepAt(Date.now()) + 1), "test").ok).toBe(true);
    expect(auth.resolveSession(token)?.mfa).toBeNull();
    expect(auth.mfaStatus(["u-gm", "u-fnb"])).toEqual({ "u-gm": true, "u-fnb": false });
  });

  it("ends the session after five wrong codes", () => {
    auth.resetAuthStore();
    const a = accountOf("u-gm");
    const t = auth.login(a.email, a.password, "test");
    if (!t.ok) throw new Error(t.error);
    const setup = auth.startMfaSetup(t.token);
    if (!setup.ok) throw new Error(setup.error);
    auth.confirmMfaSetup(t.token, codeAt(setup.secret, stepAt(Date.now())), "test");
    const r = auth.login(a.email, a.password, "test");
    if (!r.ok) throw new Error(r.error);
    let last: ReturnType<typeof auth.verifyMfa> = { ok: true };
    for (let i = 0; i < 5; i++) last = auth.verifyMfa(r.token, "000000", "test");
    expect(last).toMatchObject({ ok: false, signedOut: true });
    expect(auth.resolveSession(r.token)).toBeNull();
  });

  it("asks everyone in a group to set it up once the group requires it, and only that group", () => {
    auth.resetAuthStore();
    auth.setRequireMfa(B, true, B_OWNER.id, "test");
    const b = accountOf(B_GM.id);
    const rb = auth.login(b.email, b.password, "test");
    const fnb = accountOf("u-fnb");
    const ra = auth.login(fnb.email, fnb.password, "test");
    if (!rb.ok || !ra.ok) throw new Error("sign-in failed");
    expect(rb.mfa).toBe("enrol");
    expect(ra.mfa).toBeNull();
    // While it is required, nobody in the group can switch it off for themselves.
    const setup = auth.startMfaSetup(rb.token);
    if (!setup.ok) throw new Error(setup.error);
    expect(auth.confirmMfaSetup(rb.token, codeAt(setup.secret, stepAt(Date.now())), "test").ok).toBe(true);
    expect(auth.turnOffMfa(rb.token, codeAt(setup.secret, stepAt(Date.now()) + 1), "test")).toMatchObject({ ok: false, status: 403 });
    expect(auth.readAudit(50, B).some((x) => x.action === "Two-step sign-in required for everyone")).toBe(true);
    expect(auth.readAudit(50, "lumiere").some((x) => x.action === "Two-step sign-in required for everyone")).toBe(false);
  });

  it("is never a step in the public demo, which opens straight into the app", async () => {
    // Even with two-step sign-in on for a person and required for the group, as a sign-in install could have left it.
    auth.setRequireMfa("lumiere", true, "u-gm", "test");
    process.env.TYLL_PUBLIC_DEMO = "on";
    try {
      const demo = auth.startDemoSession("u-fnb", "test");
      expect(demo.ok).toBe(true);
      const token = (demo as { token: string }).token;
      expect(auth.resolveSession(token, { touch: false, pinActivity: false })?.mfa).toBeNull();
      const { guard } = await import("../server/guard");
      const g = guard(req("/api/security", token), { pin: false });
      expect(g.ok).toBe(true);
      // Turning it on or requiring it is refused in the public demo, so it stays a feature to look at.
      const mfaRoute = await import("../../app/api/auth/mfa/route");
      expect((await mfaRoute.POST(req("/api/auth/mfa", token, { method: "POST", body: { action: "setup" } }))).status).toBe(403);
    } finally {
      process.env.TYLL_PUBLIC_DEMO = "off";
      auth.setRequireMfa("lumiere", false, "u-gm", "test");
    }
  });

  it("can be reset by an admin after a lost phone, ending the person's sessions", () => {
    auth.resetAuthStore();
    const a = accountOf("u-fnb");
    const t = signIn(a.email, a.password, a.pin);
    const setup = auth.startMfaSetup(t);
    if (!setup.ok) throw new Error(setup.error);
    auth.confirmMfaSetup(t, codeAt(setup.secret, stepAt(Date.now())), "test");
    expect(auth.resetMfa("u-fnb", "u-gm", "test").ok).toBe(true);
    expect(auth.resolveSession(t)).toBeNull();
    expect(auth.mfaStatus(["u-fnb"])).toEqual({ "u-fnb": false });
  });
});
