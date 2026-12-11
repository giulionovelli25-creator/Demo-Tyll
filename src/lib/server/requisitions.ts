// Requisitions and transfers on the server: outlets ask, the storekeeper issues, the outlet confirms it arrived. A paper
// slip becomes the same request through photo capture: Tyll reads it (ScanProvider), matches each line to a stock item by
// its written rules, and a person checks the highlighted fields and confirms. Stock moves only on an issue; its cost is
// charged to the outlet that receives it. Every step is kept with who, which role and when; a slip keeps its photo.
import { getDataset } from "../data/generate";
import { ingredientById, outletById, outletsOfProperty, userById } from "../data/catalog";
import { allowedOutlets, allowedProperties, can, homeHotel } from "../domain/access";
import { ingredientCostIn } from "../domain/pricing";
import { STATUS_LABEL, chargedByOutlet, issuedOf, itemsText, leaks, matchItem, matchOutlet, placeName, statusOf, stillToCome, type Leak, type ReqLine, type Requisition } from "../domain/requisitions";
import { convert, normUnit } from "../domain/units";
import type { User } from "../types";
import { DEMO_TODAY, addDays, round2 } from "../util";
import { priceTable } from "./ingredient-prices";
import { notify, peopleWith, resolve } from "./notify";
import { loadStore, mutateStore, nextNumber } from "./purchasing-store";
import { scanProvider } from "./scan/demo-provider";
import { WRONG_DOCUMENT, sampleById } from "./scan/samples";
import { cleanEntries, stockFor } from "./stock";

type Fail = { ok: false; status: number; error: string };
type Result<T> = ({ ok: true } & T) | Fail;
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });
const nowLocal = () => `${DEMO_TODAY}T${new Date().toISOString().slice(11, 16)}`;
/** Fields below this confidence are highlighted and must be looked at before confirming. */
export const CHECK_BELOW = 0.8;

const mayIssue = (u: User) => can(u, "stock.issue");
const mayRequest = (u: User) => can(u, "stock.requisition");
const seesAll = (u: User) => mayIssue(u) || ["owner", "regional_manager", "gm", "fnb_director", "controller"].includes(u.role);

/** What the main store holds now: the stock position on Stock levels, which issues already reduce. */
export function mainStock(user: User, propertyId = homeHotel(user)): Map<string, number> {
  const rows = stockFor(user, propertyId, cleanEntries(user, {}));
  // Counted items (lemons, bottles) are whole: a part of one cannot be issued.
  return new Map(rows.filter((r) => r.store === null).map((r) => [r.ingredientId, Math.max(0, ingredientById[r.ingredientId].unit === "each" ? Math.floor(r.estimated + 1e-9) : Math.round(r.estimated * 1000) / 1000)]));
}
export const unitCostOf = (propertyId = "lis") => {
  const table = priceTable(loadStore(), propertyId);
  return (g: string) => table.find((p) => p.ingredientId === g)?.effective ?? round2(ingredientCostIn(g, propertyId, DEMO_TODAY));
};

// ---- Reading a slip ------------------------------------------------------------------------------------------------

export interface SlipLineOut {
  key: string;
  text: string;
  written: { qty: number | null; unit: string };
  qtyConfidence: number;
  ingredientId: string | null;
  matchConfidence: number;
  /** In the item's stock unit, after the written rule. Null until a person enters it. */
  qty: number | null;
  unit: string;
  rule?: string;
  available: number | null;
  unitCost: number | null;
  /** Fields to look at before confirming: the quantity, the item, or a conversion that needs a person. */
  highlight: ("qty" | "item" | "conversion")[];
}

export interface SlipReview {
  scan: { sampleId: string; image: string; quality: "ok" | "blurred"; looksLike: string; matchedToSample: boolean; partial: { lines: number; why: string } | null };
  outlet: { text: string; outletId: string | null; confidence: number; highlight: boolean };
  date: { value: string | null; confidence: number };
  writtenBy: { value: string | null; confidence: number };
  lines: SlipLineOut[];
  /** This slip is already a requisition. */
  duplicate: { id: string; status: string } | null;
  mayIssue: boolean;
  mayRequest: boolean;
  /** Outlets this person may raise a requisition for. */
  outlets: string[];
}

function reviewLines(user: User, data: { lines: { text: string; qty: { value: number | null; confidence: number }; unit: string }[] }, propertyId: string): SlipLineOut[] {
  const stock = mayIssue(user) || seesAll(user) ? mainStock(user, propertyId) : null;
  const cost = unitCostOf(propertyId);
  return data.lines.map((l, i) => {
    const m = matchItem(l.text);
    const written = { qty: l.qty.value, unit: l.unit };
    const base = { key: `l${i}`, text: l.text, written, qtyConfidence: l.qty.confidence, matchConfidence: m?.confidence ?? 0 };
    if (!m) return { ...base, ingredientId: null, qty: null, unit: "", available: null, unitCost: null, highlight: ["item"] as SlipLineOut["highlight"] };
    const c = convert(m.ingredientId, l.qty.value, normUnit(l.unit) === "x" ? "each" : l.unit);
    const highlight: SlipLineOut["highlight"] = [];
    if (l.qty.confidence < CHECK_BELOW) highlight.push("qty");
    if (m.confidence < CHECK_BELOW) highlight.push("item");
    if (c.confirm) highlight.push("conversion");
    return { ...base, ingredientId: m.ingredientId, qty: c.qty, unit: c.unit, ...(c.rule ? { rule: c.rule } : {}), available: stock?.get(m.ingredientId) ?? null, unitCost: cost(m.ingredientId), highlight };
  });
}

/** What Tyll reads from a slip photo, matched to an outlet and stock items, with what the main store holds. Saves nothing. */
export async function readSlip(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Promise<Result<{ review: SlipReview } | { wrongDocument: { looksLike: string; open: string } }>> {
  if (!(mayRequest(user) || mayIssue(user)) || !allowedProperties(user).includes(propertyId)) return fail(403, "Outlet teams and the storekeeper read requisition slips.");
  if (body.sampleId === WRONG_DOCUMENT.id) return { ok: true, wrongDocument: { looksLike: "delivery_note", open: "/deliveries#notes" } };
  const uploaded = body.uploaded === true;
  const sampleId = String(uploaded ? body.fallbackSampleId ?? "slip-azulejo-note" : body.sampleId ?? "");
  const sample = sampleById(sampleId);
  if (!sample || sample.kind !== "requisition") return fail(404, "Choose a sample requisition slip.");
  const res = await scanProvider().read("requisition", uploaded ? { uploaded: true, fallbackSampleId: sampleId } : { sampleId });
  if (res.looksLike !== "requisition") return { ok: true, wrongDocument: { looksLike: res.looksLike, open: res.looksLike === "delivery_note" ? "/deliveries#notes" : "/" } };
  const scan = { sampleId: res.sampleId, image: res.image, quality: res.quality, looksLike: res.looksLike, matchedToSample: res.matchedToSample, partial: sample.partial ?? null };
  const outlets = requestOutlets(user, propertyId);
  if (res.quality !== "ok" || !res.data) {
    return { ok: true, review: { scan, outlet: { text: "", outletId: null, confidence: 0, highlight: true }, date: { value: null, confidence: 0 }, writtenBy: { value: null, confidence: 0 }, lines: [], duplicate: null, mayIssue: mayIssue(user), mayRequest: mayRequest(user), outlets } };
  }
  const d = res.data;
  const outletId = matchOutlet(d.outlet.value);
  const dup = (loadStore().requisitions ?? []).find((r) => r.propertyId === propertyId && r.slip?.sampleId === res.sampleId && r.requested.at.slice(0, 10) === DEMO_TODAY);
  return {
    ok: true,
    review: {
      scan, outlet: { text: d.outlet.text ?? d.outlet.value, outletId, confidence: outletId ? d.outlet.confidence : 0, highlight: !outletId || d.outlet.confidence < CHECK_BELOW },
      date: d.date, writtenBy: d.writtenBy, lines: reviewLines(user, d, propertyId),
      duplicate: dup ? { id: dup.id, status: STATUS_LABEL[statusOf(dup)] } : null, mayIssue: mayIssue(user), mayRequest: mayRequest(user), outlets,
    },
  };
}

/** Outlets a person may ask stock for: their own; the storekeeper records slips from any outlet of the hotel. */
const requestOutlets = (user: User, propertyId: string) => (mayIssue(user) ? outletsOfProperty(propertyId).map((o) => o.id) : allowedOutlets(user).filter((o) => outletById[o]?.propertyId === propertyId));

// ---- Confirming ----------------------------------------------------------------------------------------------------

interface LineIn { key: string; ingredientId: string | null; qty: number; issue?: number; create?: { name: string } }

function cleanLines(raw: unknown): LineIn[] | string {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]).slice(0, 30) : [];
  const out: LineIn[] = [];
  for (const l of list) {
    const key = String(l.key ?? "").slice(0, 20);
    const create = l.create && typeof (l.create as Record<string, unknown>).name === "string" ? { name: String((l.create as Record<string, unknown>).name).trim().slice(0, 60) } : undefined;
    const g = typeof l.ingredientId === "string" && ingredientById[l.ingredientId] ? l.ingredientId : null;
    const qty = Number(l.qty);
    if (!create && !g) return "Choose the stock item for every line, or create a new item.";
    if (!create && (!Number.isFinite(qty) || qty <= 0 || qty > 10000)) return `Enter the quantity for ${ingredientById[g!].name}.`;
    const issue = l.issue === undefined || l.issue === null ? undefined : Number(l.issue);
    if (issue !== undefined && (!Number.isFinite(issue) || issue < 0 || issue > 10000)) return "Enter what is issued, or 0.";
    out.push({ key, ingredientId: g, qty: Math.round(qty * 1000) / 1000, ...(issue !== undefined ? { issue: Math.round(issue * 1000) / 1000 } : {}), ...(create ? { create } : {}) });
  }
  const ids = out.filter((l) => l.ingredientId).map((l) => l.ingredientId);
  if (new Set(ids).size !== ids.length) return "An item appears twice. Put it on one line.";
  return out;
}

/**
 * "Confirm": the person's authorisation. A slip becomes a requisition from its outlet; the storekeeper can issue it in the
 * same step. Every highlighted field must have been looked at (`checked`), which the server checks against its own reading.
 */
export async function confirmSlip(user: User, body: Record<string, unknown>, propertyId = homeHotel(user), opts: { at?: string; story?: string; planted?: boolean } = {}): Promise<Result<{ requisition: Requisition }>> {
  const read = await readSlip(user, body, propertyId);
  if (!read.ok) return read;
  if ("wrongDocument" in read) return fail(400, "This photo is not a requisition slip.");
  const rv = read.review;
  if (rv.scan.quality !== "ok") return fail(400, "Tyll cannot read this photo. Take it again, or enter the requisition by hand.");
  if (rv.duplicate) return fail(409, `This slip is already recorded as ${rv.duplicate.id}.`);
  const outletId = String(body.outletId ?? rv.outlet.outletId ?? "");
  if (!rv.outlets.includes(outletId)) return fail(403, "You cannot raise a requisition for this outlet.");
  const lines = cleanLines(body.lines);
  if (typeof lines === "string") return fail(400, lines);
  if (!lines.some((l) => l.ingredientId)) return fail(400, "Add at least one stock item.");
  const checked = new Set(Array.isArray(body.checked) ? (body.checked as unknown[]).map(String) : []);
  const needed = [...(rv.outlet.highlight && !body.outletId ? ["outlet"] : []), ...rv.lines.flatMap((l) => l.highlight.map((h) => `${l.key}:${h}`))];
  const missed = needed.filter((k) => !checked.has(k));
  if (missed.length) return fail(400, `Check the highlighted ${missed.length === 1 ? "field" : "fields"} first.`);
  const issueNow = body.issueNow === true && mayIssue(user);
  if (body.issueNow === true && !mayIssue(user)) return fail(403, "The storekeeper or purchasing issues stock.");
  return createRequisitionSync(user, {
    propertyId, to: outletId, via: "slip", at: opts.at, story: opts.story, planted: opts.planted,
    lines: lines.filter((l) => l.ingredientId).map((l) => {
      const read = rv.lines.find((x) => x.key === l.key);
      return { ingredientId: l.ingredientId!, requested: l.qty, issue: l.issue, ...(read ? { written: { text: read.text, qty: read.written.qty, unit: read.written.unit, ...(read.rule && read.ingredientId === l.ingredientId ? { rule: read.rule } : {}) } } : {}) };
    }),
    created: lines.filter((l) => l.create).map((l) => l.create!.name),
    slip: { sampleId: rv.scan.sampleId, image: rv.scan.image, uploaded: rv.scan.matchedToSample, scannedBy: user.id, scannedAt: opts.at ?? nowLocal(), writtenBy: rv.writtenBy.value },
    issueNow,
  });
}

/** A requisition raised in Tyll, on a phone: the outlet's own items and quantities, in stock units. */
export function requestInApp(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Result<{ requisition: Requisition }> {
  if (!mayRequest(user)) return fail(403, "Outlet teams raise requisitions.");
  const to = String(body.to ?? "");
  if (!requestOutlets(user, propertyId).includes(to)) return fail(403, "You cannot raise a requisition for this outlet.");
  const from = body.from && body.from !== "main" ? String(body.from) : "main";
  if (from !== "main" && (!outletById[from] || from === to || outletById[from].propertyId !== propertyId)) return fail(400, "Choose the outlet to transfer from.");
  const lines = cleanLines(body.lines);
  if (typeof lines === "string") return fail(400, lines);
  if (!lines.length || lines.some((l) => !l.ingredientId)) return fail(400, "Add at least one stock item.");
  const r = createRequisitionSync(user, { propertyId, to, from, via: "app", note: typeof body.note === "string" ? body.note.slice(0, 200) : undefined, lines: lines.map((l) => ({ ingredientId: l.ingredientId!, requested: l.qty })), created: [], issueNow: false });
  return r;
}

interface CreateIn {
  propertyId: string; to: string; from?: string; via: "app" | "slip"; note?: string; at?: string; story?: string; planted?: boolean;
  lines: (ReqLine & { issue?: number })[]; created: string[];
  slip?: Requisition["slip"]; issueNow: boolean;
}

function createRequisitionSync(user: User, c: CreateIn): Result<{ requisition: Requisition }> {
  const at = c.at ?? nowLocal();
  if (c.issueNow) {
    const stock = mainStock(user, c.propertyId);
    for (const l of c.lines) if ((l.issue ?? 0) > (stock.get(l.ingredientId) ?? 0) + 1e-9) return fail(409, `The main store has ${stock.get(l.ingredientId) ?? 0} ${ingredientById[l.ingredientId].unit === "each" ? "" : ingredientById[l.ingredientId].unit} ${ingredientById[l.ingredientId].name.toLowerCase()}. Issue what is there.`.replace(/\s+/g, " "));
  }
  const cost = unitCostOf(c.propertyId);
  const out = mutateStore((x) => {
    const n = nextNumber(x, `RQ-${c.propertyId.toUpperCase()}`);
    const id = `RQ-${c.propertyId.toUpperCase()}-${String(n).padStart(4, "0")}`;
    const r: Requisition = {
      id, propertyId: c.propertyId, kind: c.from && c.from !== "main" ? "transfer" : "requisition", from: c.from ?? "main", to: c.to,
      lines: c.lines.map(({ issue: _i, ...l }) => { void _i; return l; }), issues: [],
      requested: { at, by: user.id, role: user.role, via: c.via, ...(c.note ? { note: c.note } : {}) },
      ...(c.slip ? { slip: c.slip } : {}), ...(c.story ? { story: c.story } : {}), ...(c.planted ? { planted: true } : {}),
    };
    if (c.created.length) r.requested.note = `${r.requested.note ? `${r.requested.note} ` : ""}New stock item asked for: ${c.created.join(", ")}.`;
    if (c.issueNow) {
      const lines = c.lines.filter((l) => (l.issue ?? 0) > 0).map((l) => ({ ingredientId: l.ingredientId, qty: l.issue!, unitCost: cost(l.ingredientId) }));
      if (lines.length) r.issues.push({ id: `${id}-1`, at, by: user.id, role: user.role, lines });
    }
    x.requisitions = [...(x.requisitions ?? []), r];
    if (!c.planted) {
      if (!r.issues.length) notify(x, { to: peopleWith("stock.issue", c.propertyId), type: "requisition-waiting", ref: id, propertyId: c.propertyId, from: user.id, title: `Requisition from ${placeName(c.to)}`, body: `${itemsText(r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: l.requested })))}. ${c.via === "slip" ? "From a paper slip." : ""}`.trim(), href: `/stock?tab=requisitions&open=${id}` });
      else notifyIssued(x, r, user.id);
      if (c.created.length) notify(x, { to: peopleWith("purchase.review", c.propertyId), type: "new-item-asked", ref: id, propertyId: c.propertyId, from: user.id, title: `New stock item asked for: ${c.created.join(", ")}`, body: `On requisition ${id} from ${placeName(c.to)}. Add it to the catalogue to issue it.`, href: `/stock?tab=requisitions&open=${id}` });
    }
    return r;
  });
  return { ok: true, requisition: out };
}

function notifyIssued(x: Parameters<Parameters<typeof mutateStore>[0]>[0], r: Requisition, by: string) {
  const left = stillToCome(r);
  const last = r.issues.at(-1)!;
  notify(x, {
    to: peopleWith("stock.requisition", r.propertyId, (u) => allowedOutlets(u).includes(r.to) && u.role !== "owner" && u.role !== "gm"), type: "requisition-issued", ref: r.id, propertyId: r.propertyId, from: by,
    title: `${left.length ? "Partly issued" : "Issued"}: ${r.id} to ${placeName(r.to)}`,
    body: `${itemsText(last.lines)}, €${round2(last.lines.reduce((t, l) => t + l.qty * l.unitCost, 0)).toFixed(2)} charged to ${placeName(r.to)}.${left.length ? ` ${itemsText(left)} still to come.` : ""} Confirm when it arrives.`,
    href: `/stock?tab=requisitions&open=${r.id}`,
  });
}

/** The storekeeper issues what the store has, in full or in part. Stock moves now, and the cost goes to the outlet. */
export function issueRequisition(user: User, body: Record<string, unknown>): Result<{ requisition: Requisition }> {
  if (!mayIssue(user)) return fail(403, "The storekeeper or purchasing issues stock.");
  const r0 = (loadStore().requisitions ?? []).find((r) => r.id === body.id);
  if (!r0 || !allowedProperties(user).includes(r0.propertyId)) return fail(404, "This requisition is not available.");
  if (r0.from !== "main") return fail(409, "A transfer is issued by the outlet that sends it.");
  const raw = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]) : [];
  const lines = raw.map((l) => ({ ingredientId: String(l.ingredientId), qty: Math.round(Number(l.qty) * 1000) / 1000 })).filter((l) => ingredientById[l.ingredientId] && Number.isFinite(l.qty) && l.qty > 0);
  if (!lines.length) return fail(400, "Enter what you issue.");
  const stock = mainStock(user, r0.propertyId);
  for (const l of lines) if (l.qty > (stock.get(l.ingredientId) ?? 0) + 1e-9) return fail(409, `The main store has ${stock.get(l.ingredientId) ?? 0} of ${ingredientById[l.ingredientId].name}. Issue what is there.`);
  const cost = unitCostOf(r0.propertyId);
  const at = nowLocal();
  const out = mutateStore((x) => {
    const r = x.requisitions!.find((z) => z.id === r0.id)!;
    r.issues.push({ id: `${r.id}-${r.issues.length + 1}`, at, by: user.id, role: user.role, lines: lines.map((l) => ({ ...l, unitCost: cost(l.ingredientId) })) });
    resolve(x, "requisition-waiting", r.id);
    notifyIssued(x, r, user.id);
    return r;
  });
  return { ok: true, requisition: out };
}

/** The outlet confirms what arrived. Anything still to come stays on the requisition. */
export function receiveRequisition(user: User, body: Record<string, unknown>): Result<{ requisition: Requisition }> {
  const r0 = (loadStore().requisitions ?? []).find((r) => r.id === body.id);
  if (!r0 || !allowedProperties(user).includes(r0.propertyId)) return fail(404, "This requisition is not available.");
  if (!mayRequest(user) || !allowedOutlets(user).includes(r0.to)) return fail(403, `${placeName(r0.to)} confirms what arrived.`);
  if (!r0.issues.some((i) => !i.received)) return fail(409, "Nothing is waiting to be received.");
  const at = nowLocal();
  const out = mutateStore((x) => {
    const r = x.requisitions!.find((z) => z.id === r0.id)!;
    for (const i of r.issues) if (!i.received) i.received = { at, by: user.id, role: user.role };
    resolve(x, "requisition-issued", r.id);
    return r;
  });
  return { ok: true, requisition: out };
}

// ---- The list ------------------------------------------------------------------------------------------------------

export interface RequisitionView extends Requisition { status: string; statusLabel: string; value: number; stillToCome: { ingredientId: string; qty: number }[]; mayReceive: boolean }
export interface RequisitionsOut {
  requisitions: RequisitionView[];
  /** This week's charge to each outlet from requisitions, and the leakage checks on what was issued. */
  charged: { outletId: string; value: number }[];
  leaks: Leak[];
  mayIssue: boolean;
  mayRequest: boolean;
  outlets: string[];
  stock: Record<string, number> | null;
  /** Today's weighted average cost of the items on these requisitions, to value an issue before it is confirmed. */
  costs: Record<string, number>;
}

export function requisitionsFor(user: User, propertyId = homeHotel(user)): Result<RequisitionsOut> {
  if (!(mayRequest(user) || mayIssue(user) || seesAll(user)) || !allowedProperties(user).includes(propertyId)) return fail(403, "Your role cannot see requisitions.");
  const mine = new Set(allowedOutlets(user));
  const all = (loadStore().requisitions ?? []).filter((r) => r.propertyId === propertyId);
  const visible = seesAll(user) ? all : all.filter((r) => mine.has(r.to) || mine.has(r.from));
  const order: Record<string, number> = { requested: 0, partly_issued: 1, issued: 2, received: 3 };
  const list = visible.map((r): RequisitionView => ({ ...r, status: statusOf(r), statusLabel: STATUS_LABEL[statusOf(r)], value: round2(r.issues.reduce((t, i) => t + i.lines.reduce((u, l) => u + l.qty * l.unitCost, 0), 0)), stillToCome: stillToCome(r), mayReceive: mayRequest(user) && mine.has(r.to) && r.issues.some((i) => !i.received) }))
    .sort((a, b) => order[a.status] - order[b.status] || b.requested.at.localeCompare(a.requested.at));
  const from = addDays(DEMO_TODAY, -6);
  const charged = Object.entries(chargedByOutlet(visible, from)).map(([outletId, value]) => ({ outletId, value })).filter((c) => seesAll(user) || mine.has(c.outletId)).sort((a, b) => b.value - a.value);
  // Stock the dataset moved to an outlet with no requisition and no event behind it, in the last week.
  const outside = seesAll(user) ? getDataset().transfers.filter((t) => t.propertyId === propertyId && t.direction === "out" && t.outletId && t.date >= from && !/\bfor\b/i.test(t.counterparty))
    .map((t) => ({ id: t.id, to: t.outletId!, ingredientId: t.ingredientId, qty: t.qty, date: t.date, why: `${t.qty} ${ingredientById[t.ingredientId].unit === "l" ? "L" : ingredientById[t.ingredientId].unit} ${ingredientById[t.ingredientId].name.toLowerCase()} to ${placeName(t.outletId!)}, with no requisition` })) : [];
  return {
    ok: true, requisitions: list, charged, leaks: seesAll(user) ? leaks(visible.filter((r) => r.issues.length), unitCostOf(propertyId), outside) : [],
    mayIssue: mayIssue(user), mayRequest: mayRequest(user), outlets: requestOutlets(user, propertyId), stock: mayIssue(user) || seesAll(user) ? Object.fromEntries(mainStock(user, propertyId)) : null,
    costs: Object.fromEntries([...new Set(visible.flatMap((r) => r.lines.map((l) => l.ingredientId)))].map((g) => [g, unitCostOf(propertyId)(g)])),
  };
}

export const requisitionById = (id: string) => (loadStore().requisitions ?? []).find((r) => r.id === id);
export const whoName = (id: string) => userById[id]?.name ?? id;
export { issuedOf };
