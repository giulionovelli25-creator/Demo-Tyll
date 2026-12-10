// What to buy, what to prep, and the approval workflow. Forecasts run on complete data so a shared storeroom counts every
// outlet's use; each user receives only their own outlets' dish detail and the requests they are entitled to see.
import { INGREDIENTS, STAFF, USERS, ingredientById, itemById, outletById, outletsOfProperty, storeOwner, userById, propertyById } from "../data/catalog";
import { getDataset } from "../data/generate";
import { APPROVAL_POLICY, quotesFor } from "../data/purchasing-rules";
import { stepAfter } from "./approval-policy";
import { budgetForRequest, deptOfRequest } from "./finance";
import { allowedOutlets, allowedProperties, can, hasWholeProperty } from "../domain/access";
import {
  baselineFor, buyLines, confidenceOf, demandFor, ingredientsFor, mealShares, needByDay, periodOf, weekdaySwing,
  type Assumptions, type Baseline, type BuyLine, type ConfidenceLevel, type Meal, type Period, type PeriodKind, type Source,
} from "../domain/planning";
import { eventPortions, eventStoreNeed, isCommitted } from "../domain/events";
import type { EventRecord, PrepPlan, PrepTask, PurchaseRequest, RequestLine, RequestStatus, User } from "../types";
import { DEMO_NOW_MIN, DEMO_TODAY, addDays, diffDays, eachDay, sum, timeIn } from "../util";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";
import { notify, peopleWith, resolve } from "./notify";
import { deptById } from "../data/workforce";
import { CATEGORIES, categoryOf, type CategoryId } from "../data/locations";
import { orderPack } from "../domain/inventory";
import { stockFor, type SessionEntries } from "./stock";
import { applyReceipt, ceilToPack, fullyReceived, outstanding, receiptLine } from "../domain/procurement";
import { catalogueFor, createPurchaseOrders, openDraftFor, supplierAccount } from "./procurement";
import { leadBufferFor as bufferFor } from "../data/delivery-history";
import { deliveryRiskFor, emptyLate, type RiskOut } from "./late-delivery";
import type { ReceiptLine } from "../types";
import { approvalFor } from "../domain/contracts";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };
const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const now = () => new Date().toISOString();

// ---- Scope ---------------------------------------------------------------------------------------------------------

/** The outlets a plan covers: those asked for that the user may see, or all of the user's outlets at the hotel. */
function scopeOutlets(user: User, propertyId: string, asked?: unknown): string[] | null {
  if (!allowedProperties(user).includes(propertyId)) return null;
  const mine = allowedOutlets(user).filter((o) => outletById[o].propertyId === propertyId);
  const want = Array.isArray(asked) ? asked.filter((x): x is string => typeof x === "string") : [];
  const picked = want.length ? want.filter((o) => mine.includes(o)) : mine;
  if (want.length && picked.length !== want.length) return null;
  return picked.length ? picked : null;
}

export function readPeriod(body: { period?: unknown; from?: unknown; to?: unknown }): Period {
  const kind = (["tomorrow", "3", "7", "custom"] as const).find((k) => k === body.period) ?? "tomorrow";
  const custom = typeof body.from === "string" && typeof body.to === "string" && ISO.test(body.from) && ISO.test(body.to) ? { from: body.from, to: body.to } : undefined;
  return periodOf(kind as PeriodKind, custom);
}

/** Manager's figures replace Tyll's where given and valid; each is marked with where it came from. */
function readAssumptions(raw: unknown, base: Baseline): { values: Assumptions; sources: Record<keyof Assumptions, Source> } {
  const r = (raw ?? {}) as Partial<Record<keyof Assumptions, unknown>>;
  const values = { ...base.values };
  const sources = { ...base.sources };
  const take = (k: keyof Assumptions, lo: number, hi: number) => {
    if (num(r[k], lo, hi) && Math.abs((r[k] as number) - base.values[k]) > 1e-9) {
      values[k] = k === "occupancy" || k === "safetyDays" ? (r[k] as number) : Math.round(r[k] as number);
      sources[k] = "manual";
    }
  };
  take("reservations", 0, 20000);
  take("walkIns", 0, 50000);
  take("occupancy", 0, 1);
  take("eventGuests", 0, 20000);
  take("safetyDays", 0, 3);
  return { values, sources };
}

// ---- What to buy ---------------------------------------------------------------------------------------------------

export interface BuyPlanOut {
  propertyId: string;
  outletIds: string[];
  period: Period;
  baseline: Baseline;
  assumptions: Assumptions;
  sources: Record<keyof Assumptions, Source>;
  guests: { reservations: number; walkIns: number; eventGuests: number };
  lines: BuyLine[];
  /** Set when the plan carries a kitchen prep plan's portions. */
  prepPlanId?: string;
  /** Set when the plan buys for one event. */
  eventId?: string;
  sharedNote?: string;
}

/** Stock still to arrive: supplier deliveries already booked, and approved requests not yet received. */
function arrivalsFor(propertyId: string, period: Period) {
  const out = new Map<string, Map<string, number>>();
  const add = (g: string, date: string, q: number) => {
    let m = out.get(g);
    if (!m) out.set(g, (m = new Map()));
    m.set(date, (m.get(date) ?? 0) + q);
  };
  for (const d of getDataset().deliveries) {
    if (d.propertyId !== propertyId || d.status !== "expected" || d.date > period.to) continue;
    for (const l of d.lines) add(l.ingredientId, d.date < period.from ? period.from : d.date, l.ordered);
  }
  for (const r of loadStore().requests) {
    if (r.propertyId !== propertyId || r.status !== "approved") continue;
    // An event's order is counted for that event as already on order, not as storeroom stock. The WhatsApp and delivery
    // note story's open orders stand in for the dataset's expected deliveries, so they are not counted again.
    if (r.eventId || r.story) continue;
    for (const l of r.lines) {
      const arrive = r.deliveryDate ?? addDays(DEMO_TODAY, ingredientById[l.ingredientId].leadDays);
      const left = outstanding(l);
      if (left > 0 && arrive <= period.to) add(l.ingredientId, arrive < period.from ? period.from : arrive, left);
    }
  }
  return out;
}

/** Quantities on requests still going through approval, so the same need is not requested twice. */
function openRequested(propertyId: string, outletIds: string[], exceptId?: string, eventId?: string) {
  const out = new Map<string, number>();
  for (const r of loadStore().requests) {
    // For an event, approved orders not yet received are also on order for it.
    const open = eventId ? ["purchasing", "accounting", "fnb", "manager", "approved"] : ["purchasing", "accounting", "fnb", "manager"];
    if (r.id === exceptId || r.propertyId !== propertyId || !open.includes(r.status)) continue;
    // An event's requests count only for that event; an outlet's only for its outlets.
    if (eventId ? r.eventId !== eventId : r.eventId || !r.outletIds.some((o) => outletIds.includes(o))) continue;
    for (const l of r.lines) out.set(l.ingredientId, (out.get(l.ingredientId) ?? 0) + l.qty);
  }
  return out;
}

export function buyPlan(user: User, body: Record<string, unknown>, entries: SessionEntries): Result<{ plan: BuyPlanOut }> {
  if (!can(user, "purchase.create")) return fail(403, "Your role cannot plan purchases.");
  return computeBuyPlan(user, body, entries);
}

/** The calculation behind What to buy, also used by What to prep for stock availability. Access is checked by outlet. */
function computeBuyPlan(user: User, body: Record<string, unknown>, entries: SessionEntries): Result<{ plan: BuyPlanOut }> {
  const propertyId = String(body.propertyId ?? "");
  // Event mode: buying for one event, after the outlets' own forecast use.
  const eventId = typeof body.eventId === "string" ? body.eventId : undefined;
  const event = eventId ? loadStore().events.find((e) => e.id === eventId) : undefined;
  if (eventId && (!event || event.propertyId !== propertyId || !allowedProperties(user).includes(propertyId) || !(can(user, "events.plan") || can(user, "purchase.create")))) return fail(404, "This event is not available.");
  const outletIds = event ? [] : scopeOutlets(user, propertyId, body.outletIds);
  if (!outletIds) return fail(403, "This outlet is outside your access.");
  const period = event ? { from: event.date, to: event.date } : readPeriod(body);
  const data = planningData();
  const allOutlets = outletsOfProperty(propertyId).map((o) => o.id);
  const baseline = baselineFor(data, outletIds.length ? outletIds : allOutlets, period);
  const { values, sources } = readAssumptions(body.assumptions, baseline);
  const demand = demandFor(data, outletIds.length ? outletIds : allOutlets, period, values, baseline);
  const mine = event ? eventNeedByDay([event], period, entries) : needByDay(demand, outletIds, entries.recipes);

  // A saved prep plan replaces the forecast for its dishes, outlet and days.
  let prepPlanId: string | undefined;
  if (!event && typeof body.prepPlanId === "string") {
    const plan = loadStore().plans.find((p) => p.id === body.prepPlanId);
    if (plan && outletIds.includes(plan.outletId)) {
      prepPlanId = plan.id;
      const delta = prepDelta(plan, entries);
      for (const [g, byDate] of delta) {
        const row = mine.get(g) ?? demand.days.map(() => 0);
        for (const [date, q] of byDate) {
          const i = demand.days.indexOf(date);
          if (i >= 0) row[i] = Math.max(0, row[i] + q);
        }
        mine.set(g, row);
      }
    }
  }

  // Other outlets drawing on the same storeroom, at Tyll's own figures, and every other committed event. Only totals are used.
  const others = allOutlets.filter((o) => !outletIds.includes(o));
  const othersNeed = others.length ? needByDay(demandFor(data, others, period, baselineFor(data, others, period).values, baselineFor(data, others, period)), others, entries.recipes) : new Map<string, number[]>();
  const otherEvents = loadStore().events.filter((e) => isCommitted(e) && e.propertyId === propertyId && e.id !== event?.id);
  for (const [g, row] of eventNeedByDay(otherEvents, period, entries)) {
    const cur = othersNeed.get(g) ?? row.map(() => 0);
    othersNeed.set(g, cur.map((v, i) => v + row[i]));
  }

  const lines = buyLines({
    propertyId, period, mine, others: othersNeed,
    stock: stockFor(user, propertyId, entries),
    arrivals: arrivalsFor(propertyId, period),
    requested: openRequested(propertyId, outletIds, undefined, event?.id),
    safetyDays: event ? 0 : values.safetyDays,
    mineOutlets: outletIds,
  });
  const reservedFor = [others.length && `${others.length} outlet${others.length === 1 ? "" : "s"}`, otherEvents.some((e) => e.date >= period.from && e.date <= period.to) && "confirmed events"].filter(Boolean).join(" and ");
  return {
    ok: true,
    plan: {
      propertyId, outletIds, period, baseline, assumptions: values, sources, guests: demand.guests, lines, prepPlanId, eventId: event?.id,
      sharedNote: reservedFor ? `Shared stock is first reserved for the forecast use of ${reservedFor} at this hotel. Their sales are not shown.` : undefined,
    },
  };
}

// ---- Outlook ---------------------------------------------------------------------------------------------------------


export interface OutletOutlook { outletId: string; reservations: number; walkIns: number; eventGuests: number; guests: number; usual: number }

export interface OutlookOut {
  propertyId: string;
  period: Period;
  guests: { total: number; reservations: number; walkIns: number; eventGuests: number; usual: number };
  occupancy: number;
  events: { name: string; date: string; attendance: number }[];
  outlets: OutletOutlook[];
  /** Portions of food to prepare, largest first, summed across the outlets. */
  prep: { itemId: string; portions: number }[];
  /** Everything worth ordering, with the same figures as What to buy. */
  lines: BuyLine[];
  confidence: { level: ConfidenceLevel; bookedShare: number; swing: number };
}

/**
 * Read only: expected guests, the prep list and the order list for a period, built from the same calculations as
 * What to buy and What to prep. Confidence comes from confidenceOf.
 */
export function outlookFor(user: User, body: Record<string, unknown>, entries: SessionEntries): Result<{ outlook: OutlookOut }> {
  const buy = computeBuyPlan(user, body, entries);
  if (!buy.ok) return buy;
  const { plan } = buy;
  const data = planningData();
  const outlets = plan.outletIds.map((outletId) => {
    const base = baselineFor(data, [outletId], plan.period);
    const g = demandFor(data, [outletId], plan.period, base.values, base).guests;
    return { outletId, reservations: Math.round(g.reservations), walkIns: Math.round(g.walkIns), eventGuests: Math.round(g.eventGuests), guests: Math.round(g.reservations + g.walkIns + g.eventGuests), usual: base.historyGuests };
  });
  const prepTotals = new Map<string, number>();
  for (const id of plan.outletIds) for (const [itemId, units] of Object.entries(prepForecast(id, plan.period, "all").totals)) prepTotals.set(itemId, (prepTotals.get(itemId) ?? 0) + units);
  const total = sum(outlets, (o) => o.guests);
  const booked = sum(outlets, (o) => o.reservations + o.eventGuests);
  const bookedShare = total > 0 ? booked / total : 0;
  const swing = weekdaySwing(data, plan.outletIds, plan.period);
  return {
    ok: true,
    outlook: {
      propertyId: plan.propertyId,
      period: plan.period,
      guests: { total, reservations: sum(outlets, (o) => o.reservations), walkIns: sum(outlets, (o) => o.walkIns), eventGuests: sum(outlets, (o) => o.eventGuests), usual: sum(outlets, (o) => o.usual) },
      occupancy: plan.baseline.values.occupancy,
      events: plan.baseline.events,
      outlets,
      prep: [...prepTotals].map(([itemId, u]) => ({ itemId, portions: Math.ceil(u - 1e-6) })).sort((a, b) => b.portions - a.portions),
      lines: plan.lines,
      confidence: { level: confidenceOf(bookedShare, swing), bookedShare, swing },
    },
  };
}

// ---- Month plan: what to order to reach month end with a safe buffer --------------------------------------------------

export type StockHealth = "fine" | "low" | "critical";

/** Days of average use kept back at month end, so the month does not finish on an empty shelf. */
export const MONTH_BUFFER_DAYS = 2;

export interface PlanItem {
  ingredientId: string;
  unit: string;
  onHand: number;
  par: number;
  health: StockHealth;
  /** Whole days until it runs out on the prediction. Null when it lasts past month end or is not used. */
  daysUntilOut: number | null;
  runOutDate: string | null;
  /** Predicted use from tomorrow to month end, from forecast covers and events. */
  predicted: number;
  lastFourWeeks: number;
  incoming: number;
  buffer: number;
  /** Total to order to finish the month with the buffer, in whole packs. */
  orderQty: number;
  cost: number;
  /** Fresh items keep only a few days: this is the next delivery, and how many it takes to reach month end. */
  nextQty: number;
  nextCost: number;
  deliveries: number;
  orderBy: string | null;
  supplierId: string;
  unitPrice: number;
  leadDays: number;
  shelfLifeDays: number;
  category: CategoryId | null;
  /** Predicted use on each of the next three days, from tomorrow: what the late delivery check splits by service. */
  needByDay: number[];
  /** An unreliable supplier: the order goes a day early, and why (lib/domain/late-delivery.ts). */
  leadBuffer: { days: number; why: string } | null;
}

export interface PlanCategory {
  id: CategoryId;
  name: string;
  reorderDate: string | null;
  /** One point a day, both in money so they share one axis: stock plus confirmed deliveries, and predicted use so far. Where use passes stock, the shelf is empty. */
  points: { date: string; stock: number; used: number }[];
}

export interface MonthPlanOut {
  propertyId: string;
  period: Period;
  items: PlanItem[];
  categories: PlanCategory[];
  inputs: {
    covers: number;
    usualCovers: number;
    bookings: number;
    walkIns: number;
    eventGuests: number;
    events: { name: string; date: string; attendance: number }[];
    lastFourWeeksValue: number;
    predictedValue: number;
    /** In-house guests per night for the next 7 nights, from the PMS (simulated). Breakfast and in-room dining follow it. */
    occupancy: { nights: number; minGuests: number; maxGuests: number; minRate: number; maxRate: number };
    bookedShare: number;
    swing: number;
    confidence: ConfidenceLevel;
  };
  /** Coming deliveries, what each supplier's record predicts and whether lateness would leave a service short. */
  risk: RiskOut | null;
}

const monthEnd = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

export function monthPlanFor(user: User, propertyId: string, entries: SessionEntries): Result<{ plan: MonthPlanOut }> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  const data = planningData();
  const period: Period = { from: addDays(DEMO_TODAY, 1), to: monthEnd(DEMO_TODAY) };
  const days = eachDay(period);
  // The storeroom serves the whole hotel, so its plan covers every outlet whoever is looking. Only totals are shown.
  const outlets = outletsOfProperty(propertyId).map((o) => o.id);
  const base = baselineFor(data, outlets, period);
  const demand = demandFor(data, outlets, period, base.values, base, { usualBookingsWhenUnknown: true });
  const need = needByDay(demand, outlets, entries.recipes);
  for (const [g, row] of eventNeedByDay(loadStore().events.filter((e) => isCommitted(e) && e.propertyId === propertyId), period, entries)) {
    const cur = need.get(g) ?? days.map(() => 0);
    need.set(g, cur.map((v, i) => v + row[i]));
  }
  const arrivals = arrivalsFor(propertyId, period);
  const requested = openRequested(propertyId, outlets);
  const stock = stockFor(user, propertyId, entries).filter((r) => ingredientById[r.ingredientId].dept !== "supplies");

  // What sales actually used over the last four weeks, by ingredient.
  const from = addDays(DEMO_TODAY, -28);
  const hotel = new Set(outlets);
  const past = new Map<string, number>();
  for (const r of getDataset().dayItems) {
    if (r.date < from || r.date >= DEMO_TODAY || !hotel.has(r.outletId)) continue;
    for (const l of itemById[r.itemId].recipe ?? []) past.set(l.ingredientId, (past.get(l.ingredientId) ?? 0) + l.qty * r.units);
  }

  const items = stock.map((row): PlanItem => {
    const g = ingredientById[row.ingredientId];
    const use = need.get(g.id) ?? days.map(() => 0);
    const predicted = sum(use, (x) => x);
    const coming = arrivals.get(g.id);
    const onHand = Math.max(0, row.estimated);
    let level = onHand + (requested.get(g.id) ?? 0);
    let runOutDate: string | null = null;
    for (let i = 0; i < days.length; i++) {
      level += (coming?.get(days[i]) ?? 0) - use[i];
      if (level < -1e-9 && !runOutDate) runOutDate = days[i];
    }
    const incoming = sum(days, (d) => coming?.get(d) ?? 0) + (requested.get(g.id) ?? 0);
    const daily = predicted / days.length;
    const buffer = daily * MONTH_BUFFER_DAYS;
    const pack = orderPack(g);
    const raw = predicted + buffer - onHand - incoming;
    const orderQty = g.dept !== "glassware" && raw > 1e-9 ? Math.round(Math.ceil(raw / pack - 1e-9) * pack * 1000) / 1000 : 0;
    // Fresh food cannot all come at once: the next delivery covers what will keep.
    const keeps = Math.max(1, Math.min(days.length, g.shelfLifeDays));
    const window = sum(use.slice(0, keeps), (x) => x) + daily * Math.min(MONTH_BUFFER_DAYS, keeps);
    const windowIncoming = sum(days.slice(0, keeps), (d) => coming?.get(d) ?? 0) + (requested.get(g.id) ?? 0);
    const rawNext = keeps < days.length ? window - onHand - windowIncoming : raw;
    const nextQty = orderQty > 0 ? Math.min(orderQty, rawNext > 1e-9 ? Math.round(Math.ceil(rawNext / pack - 1e-9) * pack * 1000) / 1000 : 0) : 0;
    const deliveries = orderQty > 0 ? Math.max(1, Math.ceil(days.length / keeps)) : 0;
    const quote = quotesFor(g.id, propertyId, DEMO_TODAY)[0];
    const lead = g.leadDays;
    const plain = runOutDate ? addDays(runOutDate, -lead) : addDays(period.to, -lead);
    // A supplier often late on the day this order would arrive gets it a day earlier, so lateness does not empty the shelf.
    const arrival = addDays(plain < DEMO_TODAY ? DEMO_TODAY : plain, lead);
    const leadBuffer = orderQty > 0 && runOutDate ? bufferFor(quote.supplierId, arrival) : null;
    const latest = leadBuffer ? addDays(plain, -leadBuffer.days) : plain;
    const orderBy = orderQty > 0 ? (latest < DEMO_TODAY ? DEMO_TODAY : latest) : null;
    const daysUntilOut = runOutDate ? Math.max(0, diffDays(runOutDate, DEMO_TODAY)) : null;
    const usedAtAll = predicted > 1e-9 || row.avgDaily > 0;
    // Critical: an order placed today would arrive too late. Low: the order has to go by tomorrow, or under half of par is left.
    const soon = runOutDate !== null && runOutDate <= addDays(DEMO_TODAY, lead);
    const nearly = runOutDate !== null && runOutDate <= addDays(DEMO_TODAY, lead + 1);
    const health: StockHealth = usedAtAll && (onHand <= 0 || soon) ? "critical" : usedAtAll && (nearly || onHand < row.par * 0.5) ? "low" : "fine";
    return {
      ingredientId: g.id, unit: g.unit, onHand, par: row.par, health, daysUntilOut, runOutDate, predicted,
      lastFourWeeks: past.get(g.id) ?? 0, incoming, buffer, orderQty, cost: Math.round(orderQty * quote.unitPrice * 100) / 100,
      nextQty, nextCost: Math.round(nextQty * quote.unitPrice * 100) / 100, deliveries, orderBy, supplierId: quote.supplierId, unitPrice: quote.unitPrice,
      leadDays: lead, shelfLifeDays: g.shelfLifeDays, category: categoryOf(g.id),
      needByDay: use.slice(0, 3), leadBuffer,
    };
  });

  const categories: PlanCategory[] = CATEGORIES.map((c) => {
    const mine = items.filter((i) => i.category === c.id);
    const dates = [DEMO_TODAY, ...days];
    let used = 0;
    let stockValue = sum(mine, (m) => (m.onHand + (requested.get(m.ingredientId) ?? 0)) * m.unitPrice);
    const points = dates.map((date, i) => {
      if (i > 0) {
        used += sum(mine, (m) => (need.get(m.ingredientId)?.[i - 1] ?? 0) * m.unitPrice);
        stockValue += sum(mine, (m) => (arrivals.get(m.ingredientId)?.get(date) ?? 0) * m.unitPrice);
      }
      return { date, stock: Math.round(stockValue), used: Math.round(used) };
    });
    const due = mine.map((m) => m.orderBy).filter((d): d is string => !!d).sort();
    return { id: c.id, name: c.name, reorderDate: due[0] ?? null, points };
  });

  const covers = Math.round(demand.guests.reservations + demand.guests.walkIns + demand.guests.eventGuests);
  // Only bookings actually in the book count as booked. The usual bookings assumed for later days do not.
  const bookedShare = covers > 0 ? (base.values.reservations + demand.guests.eventGuests) / covers : 0;
  const swing = weekdaySwing(data, outlets, period);
  return {
    ok: true,
    plan: {
      propertyId, period, items, categories,
      inputs: {
        covers, usualCovers: base.historyGuests, bookings: Math.round(demand.guests.reservations), walkIns: Math.round(demand.guests.walkIns), eventGuests: Math.round(demand.guests.eventGuests),
        events: base.events,
        lastFourWeeksValue: Math.round(sum(items, (i) => i.lastFourWeeks * i.unitPrice)),
        predictedValue: Math.round(sum(items, (i) => i.predicted * i.unitPrice)),
        occupancy: occupancyAhead(data.occupancy, propertyId),
        bookedShare, swing, confidence: confidenceOf(bookedShare, swing),
      },
      risk: can(user, "deliveries.view") ? deliveryRiskFor(user, propertyId, items) : null,
    },
  };
}

const BUILT_NOTE = "Built from Predictions: the next delivery of each item, to reach month end with a safe buffer.";

/** Build order: draft purchase orders from the recommended order, one per supplier, at the catalogue's agreed prices. Building again updates the same drafts. */
export function buildMonthOrder(user: User, propertyId: string, entries: SessionEntries, quantities: Record<string, number> = {}): Result<{ request: PurchaseRequest; requests: PurchaseRequest[]; warnings: string[]; lines: number; total: number }> {
  if (!can(user, "purchase.create")) return fail(403, "Your role cannot create purchase requests.");
  const res = monthPlanFor(user, propertyId, entries);
  if (!res.ok) return res;
  // A quantity changed by hand replaces the suggestion; the suggestion is kept on the line beside it.
  const qtyOf = (i: PlanItem) => (i.ingredientId in quantities ? quantities[i.ingredientId] : i.nextQty);
  const picked = res.plan.items.filter((i) => i.nextQty > 0 && qtyOf(i) > 0);
  if (!picked.length) return fail(409, "Nothing needs ordering right now.");
  const made = createPurchaseOrders(user, propertyId, picked.map((i) => ({ ingredientId: i.ingredientId, qty: qtyOf(i), suggested: i.nextQty, requirement: i.predicted, available: i.onHand, incoming: i.incoming })), { source: "prediction", notes: BUILT_NOTE });
  if (!made.ok) return made;
  const lines = sum(made.orders, (r) => r.lines.length);
  return { ok: true, request: made.orders[0], requests: made.orders, warnings: made.warnings, lines, total: Math.round(sum(made.orders, (r) => sum(r.lines, (l) => l.qty * l.unitPrice)) * 100) / 100 };
}

export interface OrderNowOut {
  ingredientId: string;
  qty: number;
  unit: string;
  supplierId: string;
  supplierName: string;
  value: number;
  health: PlanItem["health"];
  /** The author's open draft for this supplier that the item joins, with how many other items it holds. */
  draft: { id: string; otherItems: number } | null;
  request?: PurchaseRequest;
}

/**
 * Order now, from Stock levels, Alerts or the Overview: one critical or low item at the plan's suggested quantity, from its
 * usual supplier (the catalogue's preferred one). It joins the person's open draft for that supplier, or starts one, and
 * goes to purchasing for approval. With preview, nothing is saved. A second press finds the item already on order.
 */
export function orderNow(user: User, propertyId: string, ingredientId: string, entries: SessionEntries, opts: { preview?: boolean } = {}): Result<OrderNowOut> {
  if (!can(user, "purchase.create")) return fail(403, "Your role cannot create purchase orders.");
  const res = monthPlanFor(user, propertyId, entries);
  if (!res.ok) return res;
  const item = res.plan.items.find((i) => i.ingredientId === ingredientId);
  if (!item) return fail(404, "That item is not stocked at this hotel.");
  const g = ingredientById[ingredientId];
  if (item.health === "fine") return fail(409, `${g.name} is not low, so there is nothing to order now.`);
  const qty = item.nextQty > 0 ? item.nextQty : 0;
  if (qty <= 0) return fail(409, `${g.name} is already on order. The open orders cover it until the next delivery.`);
  const line = catalogueFor(propertyId, ingredientId)[0];
  if (!line) return fail(409, `${g.name} is not in any supplier's catalogue at this hotel.`);
  const location = storeOwner(propertyId, ingredientId) ?? "main";
  const open = openDraftFor(loadStore(), user, propertyId, line.supplierId, location);
  const out: OrderNowOut = {
    ingredientId, qty, unit: g.unit, supplierId: line.supplierId, supplierName: supplierAccount(propertyId, line.supplierId)?.name ?? line.supplierId,
    value: Math.round(qty * line.agreedPrice * 100) / 100, health: item.health,
    draft: open ? { id: open.id, otherItems: open.lines.filter((l) => l.ingredientId !== ingredientId).length } : null,
  };
  if (opts.preview) return { ok: true, ...out };
  const made = createPurchaseOrders(user, propertyId, [{ ingredientId, qty, suggested: item.nextQty, requirement: item.predicted, available: item.onHand, incoming: item.incoming }], { source: "now" });
  if (!made.ok) return made;
  const sent = actOnRequest(user, made.orders[0].id, { action: "submit" });
  if (!sent.ok) return sent;
  return { ok: true, ...out, request: sent.request };
}

/** Lines to buy for one event. Empty when the user cannot see the event's purchasing. */
export function buyPlanForEvent(user: User, e: EventRecord, entries: SessionEntries): BuyLine[] {
  const r = computeBuyPlan(user, { propertyId: e.propertyId, eventId: e.id }, entries);
  return r.ok ? r.plan.lines : [];
}

/** What events still need from the storeroom, by ingredient and day. Stock already issued to an event is not counted again. */
function eventNeedByDay(events: readonly EventRecord[], period: Period, entries: SessionEntries): Map<string, number[]> {
  const days = eachDay(period);
  const out = new Map<string, number[]>();
  for (const e of events) {
    const i = days.indexOf(e.date);
    if (i < 0) continue;
    for (const [g, q] of eventStoreNeed(e, entries.recipes)) {
      const row = out.get(g) ?? days.map(() => 0);
      row[i] += q;
      out.set(g, row);
    }
  }
  return out;
}

/** The dataset with events as they stand now: committed events only, at their current guest numbers. Drafts count for nothing. */
let planningCache: { key: string; data: ReturnType<typeof getDataset> } | null = null;
function planningData() {
  const d = getDataset();
  const events = loadStore().events.filter(isCommitted).map((e) => ({ id: e.id, propertyId: e.propertyId, date: e.date, name: e.name, attendance: e.guests }));
  const key = JSON.stringify(events);
  if (!planningCache || planningCache.key !== key) planningCache = { key, data: { ...d, events } };
  return planningCache.data;
}

/** How much a prep plan changes ingredient use against the forecast for the same dishes and days. */
function prepDelta(plan: PrepPlan, entries: SessionEntries): Map<string, Map<string, number>> {
  const forecast = prepForecast(plan.outletId, plan.period, plan.meal);
  const out = new Map<string, Map<string, number>>();
  for (const itemId of new Set([...Object.keys(plan.portions), ...Object.keys(forecast.totals)])) {
    const planned = plan.portions[itemId] ?? 0;
    const expected = forecast.totals[itemId] ?? 0;
    const diff = planned - expected;
    if (Math.abs(diff) < 1e-9) continue;
    const days = eachDay(plan.period);
    const weights = days.map((d) => forecast.byDay[itemId]?.[d] ?? 0);
    const total = sum(weights, (w) => w);
    days.forEach((date, i) => {
      const share = total > 0 ? weights[i] / total : 1 / days.length;
      for (const [g, q] of ingredientsFor([{ itemId, date, units: diff * share }], entries.recipes)) {
        let m = out.get(g);
        if (!m) out.set(g, (m = new Map()));
        m.set(date, (m.get(date) ?? 0) + q);
      }
    });
  }
  return out;
}

// ---- What to prep --------------------------------------------------------------------------------------------------

/** Expected portions by dish for one outlet, period and meal, at Tyll's own figures. */
function prepForecast(outletId: string, period: Period, meal: Meal, assumptions?: Assumptions) {
  const data = planningData();
  const base = baselineFor(data, [outletId], period);
  const demand = demandFor(data, [outletId], period, assumptions ?? base.values, base);
  const shares = meal === "all" ? null : mealShares(data.orders, outletId);
  const totals: Record<string, number> = {};
  const byDay: Record<string, Record<string, number>> = {};
  for (const [k, units] of demand.units) {
    const [, date, itemId] = k.split("|");
    if (itemById[itemId].dept !== "food") continue;
    const u = shares ? units * (shares.get(itemId)?.[meal as Exclude<Meal, "all">] ?? 0) : units;
    if (u <= 0) continue;
    totals[itemId] = (totals[itemId] ?? 0) + u;
    (byDay[itemId] ??= {})[date] = u;
  }
  return { totals, byDay, base, demand };
}

export interface PrepOut {
  outletId: string;
  period: Period;
  meal: Meal;
  baseline: Baseline;
  assumptions: Assumptions;
  sources: Record<keyof Assumptions, Source>;
  /** Suggested portions, rounded up, by dish. */
  suggested: Record<string, number>;
  /** Stock this outlet can use for the period, after other outlets' reservations, plus confirmed arrivals. */
  available: Record<string, number>;
  /** Portions of other meals and drinks over the same period also draw on stock. */
  otherUse: Record<string, number>;
  plan: PrepPlan | null;
  meals: Meal[];
  /** Committed events this kitchen prepares in the period. Their ingredients are reserved separately, not in "available". */
  events: { id: string; name: string; date: string; guests: number; dishes: { itemId: string; portions: number; calculated: number }[] }[];
}

export function prepPlanFor(user: User, body: Record<string, unknown>, entries: SessionEntries): Result<{ prep: PrepOut }> {
  if (!can(user, "prep.plan") && !can(user, "prep.complete")) return fail(403, "Your role cannot open preparation plans.");
  const outletId = String(body.outletId ?? "");
  if (!outletById[outletId] || !allowedOutlets(user).includes(outletId)) return fail(403, "This outlet is outside your access.");
  const period = readPeriod(body);
  const meal = (["all", "breakfast", "lunch", "dinner"] as const).find((m) => m === body.meal) ?? "all";
  const data = planningData();
  const base = baselineFor(data, [outletId], period);
  const { values, sources } = readAssumptions(body.assumptions, base);
  const f = prepForecast(outletId, period, meal, values);
  const suggested = Object.fromEntries(Object.entries(f.totals).map(([k, v]) => [k, Math.ceil(v - 1e-6)]));

  // Availability comes from the same purchasing calculation, so prep and buy agree on what is in stock.
  const propertyId = outletById[outletId].propertyId;
  const buy = computeBuyPlan(user, { propertyId, outletIds: [outletId], period: "custom", from: period.from, to: period.to }, entries);
  const available: Record<string, number> = {};
  if (buy.ok) for (const l of buy.plan.lines) available[l.ingredientId] = Math.max(0, l.available + l.incoming + l.requested);
  // Stock rows for items this outlet uses but has no forecast line for still count as available.
  for (const s of stockFor(user, propertyId, entries)) if (!(s.ingredientId in available)) available[s.ingredientId] = Math.max(0, s.estimated);
  // Everything else this outlet will serve in the period (other meals, drinks) also uses stock.
  const all = needByDay(demandFor(data, [outletId], period, values, base), [outletId], entries.recipes);
  const planned = ingredientsFor(Object.entries(f.totals).flatMap(([itemId, u]) => [{ itemId, date: period.from, units: u }]), entries.recipes);
  const otherUse: Record<string, number> = {};
  for (const [g, row] of all) otherUse[g] = Math.max(0, sum(row, (x) => x) - (planned.get(g) ?? 0));

  const plan = loadStore().plans.find((p) => p.outletId === outletId && p.period.from === period.from && p.period.to === period.to && p.meal === meal) ?? null;
  const shares = mealShares(data.orders, outletId);
  const meals = (["breakfast", "lunch", "dinner"] as const).filter((m) => [...shares.values()].some((s) => s[m] > 0.05));
  const events = kitchenEvents(outletId, period).map((e) => ({
    id: e.id, name: e.name, date: e.date, guests: e.guests,
    dishes: eventPortions(e).filter((p) => itemById[p.itemId].dept === "food").map((p) => ({ itemId: p.itemId, portions: p.portions, calculated: p.calculated })),
  }));
  return { ok: true, prep: { outletId, period, meal, baseline: base, assumptions: values, sources, suggested, available, otherUse, plan, meals: ["all", ...meals], events } };
}

/** Committed events a kitchen prepares within a period. */
const kitchenEvents = (outletId: string, period: Period) => loadStore().events.filter((e) => isCommitted(e) && e.kitchenOutletId === outletId && e.date >= period.from && e.date <= period.to);

const planId = (outletId: string, period: Period, meal: Meal) => `PP-${outletById[outletId].code}-${period.from.slice(5).replace("-", "")}-${eachDay(period).length}D-${meal.toUpperCase()}`;

export function savePrepPlan(user: User, body: Record<string, unknown>): Result<{ plan: PrepPlan }> {
  if (!can(user, "prep.plan")) return fail(403, "Your role cannot change preparation plans.");
  const outletId = String(body.outletId ?? "");
  if (!outletById[outletId] || !allowedOutlets(user).includes(outletId)) return fail(403, "This outlet is outside your access.");
  const period = readPeriod(body);
  const meal = (["all", "breakfast", "lunch", "dinner"] as const).find((m) => m === body.meal) ?? "all";
  const raw = (body.portions ?? {}) as Record<string, unknown>;
  const menu = new Set(outletById[outletId].menu.map((m) => m.itemId));
  const portions: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!menu.has(k) || itemById[k].dept !== "food") continue;
    if (!num(v, 0, 5000)) return fail(400, `Enter a number of portions for ${itemById[k].name}.`);
    portions[k] = Math.round(v);
  }
  const sug = (body.suggested ?? {}) as Record<string, unknown>;
  const suggested = Object.fromEntries(Object.entries(sug).filter(([k, v]) => menu.has(k) && num(v, 0, 5000))) as Record<string, number>;
  const id = planId(outletId, period, meal);
  const plan = mutateStore((s) => {
    const old = s.plans.find((p) => p.id === id);
    // A task keeps its assignee and completion if its portions did not change.
    const tasks: PrepTask[] = Object.entries(portions).filter(([, n]) => n > 0).map(([itemId, n]) => {
      const was = old?.tasks.find((t) => t.itemId === itemId);
      return was && was.portions === n ? was : { id: `${id}-${itemId}`, itemId, portions: n, assigneeId: was?.assigneeId, done: false };
    });
    // Each event this kitchen prepares adds its own tasks, at the event's current portions.
    for (const e of kitchenEvents(outletId, period)) {
      for (const p of eventPortions(e).filter((x) => itemById[x.itemId].dept === "food" && x.portions > 0)) {
        const tid = `${id}-ev-${e.id}-${p.itemId}`;
        const was = old?.tasks.find((t) => t.id === tid);
        tasks.push(was && was.portions === p.portions ? was : { id: tid, itemId: p.itemId, portions: p.portions, eventId: e.id, assigneeId: was?.assigneeId, done: false });
      }
    }
    const next: PrepPlan = { id, propertyId: outletById[outletId].propertyId, outletId, period, meal, portions, suggested, tasks, createdBy: old?.createdBy ?? user.id, updatedAt: now(), updatedBy: user.id };
    s.plans = [...s.plans.filter((p) => p.id !== id), next];
    return next;
  });
  return { ok: true, plan };
}

/** People a prep task can be given to: kitchen staff of the outlet and accounts with access to it. */
export const prepAssignees = (outletId: string) => [
  ...USERS.filter((u) => (u.role === "employee" || u.role === "chef") && allowedOutlets(u).includes(outletId)).map((u) => ({ id: u.id, name: u.name })),
  ...STAFF.filter((s) => s.outletId === outletId && s.role === "chef").map((s) => ({ id: s.id, name: s.name })),
];

export function updatePrepTask(user: User, body: Record<string, unknown>): Result<{ plan: PrepPlan }> {
  const plan = loadStore().plans.find((p) => p.id === body.planId);
  if (!plan || !allowedOutlets(user).includes(plan.outletId)) return fail(404, "This plan is not available.");
  const task = plan.tasks.find((t) => t.id === body.taskId);
  if (!task) return fail(404, "This task is not on the plan.");
  if (body.op === "assign") {
    if (!can(user, "prep.plan")) return fail(403, "Your role cannot assign preparation tasks.");
    const who = String(body.assigneeId ?? "");
    if (who && !prepAssignees(plan.outletId).some((p) => p.id === who)) return fail(400, "Choose someone from this kitchen.");
  } else if (body.op === "complete" || body.op === "start" || body.op === "report") {
    if (!can(user, "prep.complete")) return fail(403, "Your role cannot work on preparation tasks.");
    // Staff work only on tasks given to them; the chef assigns the rest.
    if (user.role === "employee" && task.assigneeId !== user.id) return fail(403, task.assigneeId ? "This task is assigned to someone else." : "Ask the chef to assign this task to you first.");
    if (body.op === "start" && (task.done || task.startedAt)) return fail(409, task.done ? "This task is already complete." : "Already started.");
    if (body.op === "report" && (typeof body.note !== "string" || body.note.trim().length < 3)) return fail(400, "Say what is missing or wrong.");
  } else return fail(400, "Unknown action.");
  const saved = mutateStore((s) => {
    const p = s.plans.find((x) => x.id === plan.id)!;
    const t = p.tasks.find((x) => x.id === task.id)!;
    if (body.op === "assign") {
      t.assigneeId = String(body.assigneeId ?? "") || undefined;
      if (t.assigneeId) notify(s, { to: [t.assigneeId], type: "prep-task", ref: t.id, propertyId: p.propertyId, from: user.id, title: `New prep task: ${t.portions} ${itemById[t.itemId].name.toLowerCase()}`, body: `${user.name} assigned you a preparation task.`, href: "/staff?do=prep" });
    }
    if (body.op === "start") t.startedAt = now();
    else if (body.op === "report") {
      t.issue = { note: String(body.note).trim().slice(0, 300), by: user.id, at: now() };
      notify(s, { to: peopleWith("prep.plan", p.propertyId, (u) => allowedOutlets(u).includes(p.outletId) && u.outletIds !== "all"), type: "prep-issue", ref: t.id, propertyId: p.propertyId, from: user.id, title: `Problem on prep task: ${itemById[t.itemId].name}`, body: `${user.name}: ${t.issue.note}`, href: "/forecast?tab=prep" });
    } else if (body.op === "complete") {
      t.done = body.done !== false;
      t.doneBy = t.done ? user.id : undefined;
      t.doneAt = t.done ? now() : undefined;
      if (t.done) resolve(s, "prep-task", t.id);
    }
    p.updatedAt = now();
    p.updatedBy = user.id;
    return p;
  });
  return { ok: true, plan: saved };
}

export function plansFor(user: User): PrepPlan[] {
  const mine = new Set(allowedOutlets(user));
  if (!can(user, "prep.plan") && !can(user, "prep.complete")) return [];
  return loadStore().plans.filter((p) => mine.has(p.outletId));
}

// ---- Requests and approvals ----------------------------------------------------------------------------------------

export const requestTotal = (r: Pick<PurchaseRequest, "lines">) => Math.round(sum(r.lines, (l) => l.qty * l.unitPrice) * 100) / 100;

/** Who may see a request. Drafts are private to their author. */
export function canSee(user: User, r: PurchaseRequest): boolean {
  if (!allowedProperties(user).includes(r.propertyId)) return false;
  if (r.status === "draft") return r.createdBy === user.id;
  if (r.createdBy === user.id) return true;
  if (can(user, "purchase.review") || can(user, "purchase.approveFinance") || can(user, "purchase.approveManager")) return true;
  // Receiving staff see orders once approved, to record what arrives.
  if (can(user, "purchase.receive") && ["approved", "received"].includes(r.status)) return true;
  if (hasWholeProperty(user, r.propertyId) && can(user, "purchase.create")) return true;
  if (r.eventId && can(user, "events.plan")) return true;
  if (r.deptId && user.deptId === r.deptId) return true;
  if (!can(user, "purchase.create")) return false;
  const mine = allowedOutlets(user);
  return r.outletIds.some((o) => mine.includes(o));
}

export function requestsFor(user: User): PurchaseRequest[] {
  const s = loadStore();
  const approvals = s.procurement?.approvals ?? [];
  // Only a hotel that keeps an approved supplier list gets the warning; a hotel without one sees its orders as before.
  const keepsList = (pid: string) => approvals.some((a) => a.level === "group" || a.propertyId === pid);
  const flag = (r: PurchaseRequest): PurchaseRequest => (r.supplierId && keepsList(r.propertyId) && !approvalFor(approvals, r.supplierId, r.propertyId) ? { ...r, unapproved: true } : r);
  return s.requests.filter((r) => canSee(user, r)).map(flag).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/** The request's department budget, from the same records Finance uses. */
export function budgetFor(r: Pick<PurchaseRequest, "id" | "propertyId" | "deptId" | "eventId">) {
  return budgetForRequest(r.propertyId, deptOfRequest(r), r.id);
}

function readLines(user: User, propertyId: string, raw: unknown, forEvent = false): Result<{ lines: RequestLine[] }> {
  if (!Array.isArray(raw) || raw.length === 0) return fail(400, "Add at least one item.");
  if (raw.length > 80) return fail(400, "That is too many lines for one request.");
  const lines: RequestLine[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const g = ingredientById[String(x.ingredientId)];
    if (!g) return fail(400, "Unknown item on the request.");
    // An outlet's own store is bought for by that outlet. An event buys for itself; its delivery goes to the event.
    if (!forEvent && storeOwner(propertyId, g.id) && !allowedOutlets(user).includes(storeOwner(propertyId, g.id)!)) return fail(403, `${g.name} is held in another outlet's own store.`);
    if (!num(x.qty, 0, 100000)) return fail(400, `Enter a quantity for ${g.name}.`);
    const quotes = quotesFor(g.id, propertyId, DEMO_TODAY);
    const quote = quotes.find((q) => q.supplierId === x.supplierId) ?? quotes[0];
    const n = (v: unknown) => (num(v, -1e6, 1e6) ? Math.round(v * 1000) / 1000 : 0);
    lines.push({ ingredientId: g.id, qty: Math.round((x.qty as number) * 1000) / 1000, suggested: n(x.suggested), requirement: n(x.requirement), available: n(x.available), incoming: n(x.incoming), safety: n(x.safety), supplierId: quote.supplierId, unitPrice: quote.unitPrice });
  }
  if (new Set(lines.map((l) => l.ingredientId)).size !== lines.length) return fail(400, "Each item can appear once.");
  return { ok: true, lines };
}

/** Create a draft, or update one the author is still working on. */
export function saveRequest(user: User, body: Record<string, unknown>): Result<{ request: PurchaseRequest }> {
  if (!can(user, "purchase.create")) return fail(403, "Your role cannot create purchase requests.");
  const existing = typeof body.id === "string" ? loadStore().requests.find((r) => r.id === body.id) : undefined;
  if (body.id && !existing) return fail(404, "This request does not exist.");
  if (existing && (existing.createdBy !== user.id || !["draft", "changes"].includes(existing.status))) return fail(403, "Only the author can change a request, and only before it is submitted or when changes are requested.");
  const propertyId = existing?.propertyId ?? String(body.propertyId ?? "");
  // A request for an event buys for the event, not for an outlet.
  const eventId = existing?.eventId ?? (typeof body.eventId === "string" ? body.eventId : undefined);
  // A department such as Housekeeping buys supplies for itself, through the same workflow.
  const deptId = existing?.deptId ?? (typeof body.deptId === "string" ? body.deptId : undefined);
  if (deptId && (user.deptId !== deptId || !propertyId.length || !deptId.startsWith(`${propertyId}-`))) return fail(403, "You can only request supplies for your own department.");
  const event = eventId ? loadStore().events.find((e) => e.id === eventId && e.propertyId === propertyId) : undefined;
  if (eventId && (!event || !can(user, "events.plan") || !allowedProperties(user).includes(propertyId))) return fail(403, "This event is outside your access.");
  const outletIds = existing?.outletIds ?? (event || deptId ? [] : scopeOutlets(user, propertyId, body.outletIds));
  if (!outletIds) return fail(403, "This outlet is outside your access.");
  const read = readLines(user, propertyId, body.lines, !!eventId);
  if (!read.ok) return read;
  // A purchase order keeps its supplier's catalogue lines: agreed price, pack and VAT. Only the quantity changes,
  // in whole packs, and no item from another supplier is added to it.
  if (existing?.supplierId) {
    const kept: RequestLine[] = [];
    for (const l of read.lines) {
      const old = existing.lines.find((x) => x.ingredientId === l.ingredientId);
      if (!old) return fail(400, `${ingredientById[l.ingredientId].name} is not on this purchase order. Raise it on an order to its own supplier.`);
      kept.push({ ...old, qty: ceilToPack(l.qty, old.packSize ?? 0) });
    }
    read.lines = kept;
  }
  // One open request per shortage: the same department asking again for an item already on its way is sent to that request.
  if (deptId && !existing) {
    const open = loadStore().requests.find((r) => r.deptId === deptId && !["received", "rejected"].includes(r.status) && r.lines.some((l) => read.lines.some((n) => n.ingredientId === l.ingredientId)));
    if (open) return fail(409, `${open.id} already asks for this item (${open.status}). Open it instead of starting another.`);
  }
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 600) : existing?.comment;
  const period = existing?.period ?? (event ? { from: event.date, to: event.date } : readPeriod(body));
  const prepPlanId = typeof body.prepPlanId === "string" ? body.prepPlanId : existing?.prepPlanId;
  const request = mutateStore((s) => {
    if (existing) {
      const r = s.requests.find((x) => x.id === existing.id)!;
      r.lines = read.lines;
      r.comment = comment;
      r.updatedAt = now();
      r.history.push({ at: r.updatedAt, by: user.id, action: "Draft updated", status: r.status });
      return r;
    }
    s.seq += 1;
    const id = `PR-${propertyId.toUpperCase()}-${String(s.seq).padStart(4, "0")}`;
    const r: PurchaseRequest = { id, propertyId, outletIds, period, createdBy: user.id, createdAt: now(), updatedAt: now(), status: "draft", lines: read.lines, comment, prepPlanId, eventId, deptId, history: [{ at: now(), by: user.id, action: "Draft created", status: "draft" }] };
    s.requests.push(r);
    return r;
  });
  return { ok: true, request };
}

/** Who is told about a request at each step: the next reviewer, then the person who asked. */
export function handoff(s: Shape, r: PurchaseRequest, user: User) {
  const ref = r.id, propertyId = r.propertyId, from = user.id;
  const href = `/forecast?tab=approvals&request=${r.id}`;
  const where = r.deptId ? deptById[r.deptId]?.name ?? "A department" : r.eventId ? "Events" : outletLabelFor(r);
  resolve(s, ["pr-review", "pr-result"], ref);
  const stage: Record<string, { perm: Parameters<typeof peopleWith>[0]; who: string }> = {
    purchasing: { perm: "purchase.review", who: "purchasing review" }, accounting: { perm: "purchase.approveFinance", who: "accounting approval" }, fnb: { perm: "purchase.approveFnb", who: "the F&B director's approval" }, manager: { perm: "purchase.approveManager", who: "the general manager's approval" },
  };
  const next = stage[r.status];
  if (next) {
    notify(s, { to: peopleWith(next.perm, propertyId, (u) => u.id !== r.createdBy), type: "pr-review", ref, propertyId, from, title: `${r.id} needs ${next.who}`, body: `${where} sent a purchase request for ${r.lines.length} item${r.lines.length === 1 ? "" : "s"}. Open it to review and decide.`, href: r.status === "accounting" ? `/finance?tab=approvals&request=${r.id}` : href, email: true });
  } else if (["approved", "rejected", "changes"].includes(r.status)) {
    const word = r.status === "approved" ? `approved as ${r.poNumber}` : r.status === "rejected" ? "rejected" : "sent back with changes requested";
    notify(s, { to: [r.createdBy], type: "pr-result", ref, propertyId, from, title: `${r.id} was ${word}`, body: `Your purchase request was ${word}. Open it to see the comments.`, href, email: true });
    if (r.status === "approved") notify(s, { to: peopleWith("purchase.receive", propertyId, (u) => u.role === "storekeeper"), type: "pr-deliver", ref, propertyId, from, title: `Delivery expected: ${r.poNumber}`, body: "An approved order is due. Record what arrives when it is delivered.", href: `/staff?do=receive&order=${r.id}` });
  } else if (r.status === "received") {
    resolve(s, "pr-deliver", ref);
  }
}

// The next step follows the hotel's limits as they are now (lib/server/approval-policy.ts), and never goes back a step.
const nextAfter = (r: PurchaseRequest, stage: "purchasing" | "accounting" | "fnb" | "manager"): RequestStatus => stepAfter(r.propertyId, requestTotal(r), stage) as RequestStatus;

type Decision = "approve" | "changes" | "reject";

/** Whether this person raised the order. An automatic order was raised by the ordering rule, not by the person whose
 * name keeps the rule, so they may approve it like anyone else; they still sign one step only. */
const raisedBy = (r: PurchaseRequest, user: User) => r.createdBy === user.id && !r.auto;

/** The person a demo shortcut approves as, for each step: the public demo's purchasing manager, financial controller,
 * F&B director and general manager. */
const DEMO_SIGNERS: Record<string, string[]> = { purchasing: ["u-buy"], accounting: ["u-fc"], fnb: ["u-fnb", "u-gm"], manager: ["u-gm"] };

/**
 * Public demo only: approve the step an order waits at as the person who holds that step, so the whole chain can be shown
 * without switching person. The step's own rules still run for that person (their permission, nobody approves their own
 * order, one step per person), and the history says it was the demo shortcut and who pressed it.
 */
export function demoApproveNext(user: User, id: string, enabled: boolean): Result<{ request: PurchaseRequest; as: string }> {
  if (!enabled) return fail(403, "The demo shortcut is only in the public demo.");
  const r = loadStore().requests.find((x) => x.id === id);
  if (!r || !canSee(user, r)) return fail(404, "This request is not available.");
  const step = r.status;
  const candidates = DEMO_SIGNERS[step];
  if (!candidates) return fail(409, "This order is not waiting for an approval.");
  let last: Result<{ request: PurchaseRequest }> = fail(409, "Nobody in the demo can sign this step.");
  for (const signerId of candidates) {
    const signer = userById[signerId];
    if (!signer || signer.id === user.id) continue;
    last = actOnRequest(signer, id, { action: step, decision: "approve", comment: `Demo shortcut, pressed by ${user.name}.` });
    if (last.ok) return { ok: true, request: last.request, as: signer.id };
  }
  return last.ok ? fail(409, "Nobody in the demo can sign this step.") : last;
}

/** Every step of the workflow. Each checks the role, the stage and the user's access to the hotel. */
export function actOnRequest(user: User, id: string, body: Record<string, unknown>): Result<{ request: PurchaseRequest }> {
  const r = loadStore().requests.find((x) => x.id === id);
  if (!r || !canSee(user, r)) return fail(404, "This request is not available.");
  const action = String(body.action ?? "");
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 600) : "";
  const decision = (["approve", "changes", "reject"] as const).find((d) => d === body.decision) as Decision | undefined;

  const apply = (change: (x: PurchaseRequest, store: Parameters<Parameters<typeof mutateStore>[0]>[0]) => void, label: string, extra: Partial<PurchaseRequest["history"][number]> = {}) => {
    const request = mutateStore((s) => {
      const x = s.requests.find((y) => y.id === id)!;
      change(x, s);
      x.updatedAt = now();
      if (x.status === "approved" && !x.poNumber) x.poNumber = `PO-${x.id.slice(3)}`;
      // A purchase order to one supplier is sent from the order, by email with its PDF. An older request that mixes
      // suppliers counts as sent at once, arriving on the supplier's next delivery morning.
      if (x.status === "approved" && !x.sentAt && !x.supplierId) {
        x.sentAt = `${DEMO_TODAY}T${String(Math.floor(DEMO_NOW_MIN / 60)).padStart(2, "0")}:${String(DEMO_NOW_MIN % 60).padStart(2, "0")}`;
        x.expectedAt = `${addDays(DEMO_TODAY, Math.max(1, ...x.lines.map((l) => ingredientById[l.ingredientId]?.leadDays ?? 1)))}T07:30`;
      }
      x.history.push({ at: x.updatedAt, by: user.id, action: label, status: x.status, comment: comment || undefined, ...extra });
      handoff(s, x, user);
      return x;
    });
    return { ok: true as const, request };
  };
  const decide = (stage: "purchasing" | "accounting" | "fnb" | "manager", label: string) => {
    if (!decision) return fail(400, "Choose approve, request changes or reject.");
    // One person signs one step of an approval round, so two different people always see an order above a limit.
    const lastSubmit = r.history.map((h) => h.action).findLastIndex((a) => /^(Submitted|Resubmitted) to purchasing/.test(a));
    if (decision === "approve" && stage !== "purchasing" && r.history.slice(Math.max(0, lastSubmit)).some((h) => h.by === user.id && / approved$/.test(h.action) && !/^Purchasing/.test(h.action))) return fail(403, "You have already approved this order at another step. Someone else signs this one.");
    if (decision !== "approve" && comment.length < 3) return fail(400, "Say what needs to change, or why it is rejected.");
    return apply((x) => { x.status = decision === "approve" ? nextAfter(x, stage) : decision === "changes" ? "changes" : "rejected"; },
      decision === "approve" ? `${label} approved` : decision === "changes" ? `${label}: changes requested` : `${label}: rejected`);
  };

  switch (action) {
    case "submit": {
      if (r.createdBy !== user.id || !can(user, "purchase.create")) return fail(403, "Only the author can submit this request.");
      if (!["draft", "changes"].includes(r.status)) return fail(409, "This request has already been submitted.");
      if (!r.lines.some((l) => l.qty > 0)) return fail(400, "Add a quantity to at least one item.");
      return apply((x) => { x.status = "purchasing"; }, r.status === "changes" ? "Resubmitted to purchasing" : "Submitted to purchasing");
    }
    case "purchasing": {
      if (!can(user, "purchase.review")) return fail(403, "Only purchasing can review this step.");
      if (r.status !== "purchasing") return fail(409, "This request is not waiting for purchasing.");
      // Purchasing may change quantities and suppliers, each with a reason.
      const raw = Array.isArray(body.changes) ? (body.changes as Record<string, unknown>[]) : [];
      const changes: { ingredientId: string; from: number; to: number; reason: string }[] = [];
      const lines = r.lines.map((l) => ({ ...l }));
      for (const c of raw) {
        const line = lines.find((l) => l.ingredientId === c.ingredientId);
        if (!line) return fail(400, "That item is not on the request.");
        const reason = typeof c.reason === "string" ? c.reason.trim() : "";
        if (num(c.qty, 0, 100000) && Math.abs(c.qty - line.qty) > 1e-9) {
          if (reason.length < 3) return fail(400, `Give a reason for changing ${ingredientById[line.ingredientId].name}.`);
          changes.push({ ingredientId: line.ingredientId, from: line.qty, to: c.qty, reason });
          line.qty = Math.round(c.qty * 1000) / 1000;
        }
        if (typeof c.supplierId === "string" && c.supplierId !== line.supplierId && r.supplierId) return fail(400, "A purchase order goes to one supplier. Raise a separate order for another supplier.");
        if (typeof c.supplierId === "string" && c.supplierId !== line.supplierId) {
          const q = quotesFor(line.ingredientId, r.propertyId, DEMO_TODAY).find((x) => x.supplierId === c.supplierId);
          if (!q) return fail(400, "That supplier does not quote for this item.");
          if (reason.length < 3) return fail(400, `Give a reason for changing the supplier of ${ingredientById[line.ingredientId].name}.`);
          line.supplierId = q.supplierId;
          line.unitPrice = q.unitPrice;
          changes.push({ ingredientId: line.ingredientId, from: line.qty, to: line.qty, reason: `Supplier changed to ${q.name}. ${reason}` });
        }
      }
      if (decision === "approve" && !lines.some((l) => l.qty > 0)) return fail(400, "Nothing left to order.");
      if (!decision) return fail(400, "Choose approve, request changes or reject.");
      if (decision !== "approve" && comment.length < 3) return fail(400, "Say what needs to change, or why it is rejected.");
      return apply((x) => {
        x.lines = lines;
        x.status = decision === "approve" ? nextAfter(x, "purchasing") : decision === "changes" ? "changes" : "rejected";
      }, decision === "approve" ? "Purchasing review approved" : decision === "changes" ? "Purchasing: changes requested" : "Purchasing: rejected", { changes: changes.length ? changes : undefined });
    }
    case "accounting": {
      if (!can(user, "purchase.approveFinance")) return fail(403, "Only accounting can approve the spend.");
      if (r.status !== "accounting") return fail(409, "This request is not waiting for accounting.");
      if (raisedBy(r, user)) return fail(403, "You cannot approve your own request.");
      return decide("accounting", "Accounting review");
    }
    case "fnb": {
      // The general manager may sign in the F&B director's place, for instance when the director raised the order.
      if (!can(user, "purchase.approveFnb") && !can(user, "purchase.approveManager")) return fail(403, `Only the ${APPROVAL_POLICY[r.propertyId].fnbLabel} or the general manager can give this approval.`);
      if (r.status !== "fnb") return fail(409, `This request is not waiting for the ${APPROVAL_POLICY[r.propertyId].fnbLabel}.`);
      if (raisedBy(r, user)) return fail(403, "You cannot approve your own request.");
      return decide("fnb", APPROVAL_POLICY[r.propertyId].fnbLabel);
    }
    case "manager": {
      if (!can(user, "purchase.approveManager")) return fail(403, `Only a ${APPROVAL_POLICY[r.propertyId].managerLabel.toLowerCase()} can give this approval.`);
      if (r.status !== "manager") return fail(409, "This request is not waiting for a manager's approval.");
      if (raisedBy(r, user)) return fail(403, "You cannot approve your own request.");
      return decide("manager", APPROVAL_POLICY[r.propertyId].managerLabel);
    }
    case "receive": {
      const mayReceive = can(user, "purchase.receive") || (can(user, "stock.count") && r.outletIds.some((o) => allowedOutlets(user).includes(o)));
      if (!mayReceive) return fail(403, "Your role cannot record deliveries.");
      if (r.status !== "approved") return fail(409, "Only an approved order can be received.");
      // A delivery: what arrived per line, damaged goods refused, batch and expiry. An order can arrive in several deliveries.
      // The older form (received quantities, everything else as ordered) records one final delivery.
      const legacy = !Array.isArray(body.lines);
      const lines: ReceiptLine[] = [];
      if (legacy) {
        const raw = Array.isArray(body.received) ? (body.received as Record<string, unknown>[]) : [];
        const qty = new Map(raw.filter((x) => num(x.qty, 0, 100000)).map((x) => [String(x.ingredientId), x.qty as number]));
        const notes = new Map(raw.filter((x) => typeof x.note === "string" && x.note.trim()).map((x) => [String(x.ingredientId), String(x.note).trim().slice(0, 200)]));
        for (const l of r.lines) lines.push(receiptLine(l.ingredientId, qty.has(l.ingredientId) ? qty.get(l.ingredientId)! : outstanding(l), 0, { note: notes.get(l.ingredientId) }));
      } else {
        for (const x of body.lines as Record<string, unknown>[]) {
          const l = r.lines.find((y) => y.ingredientId === x.ingredientId);
          if (!l) return fail(400, "That item is not on this order.");
          if (!num(x.delivered, 0, 100000)) return fail(400, `Enter what arrived of ${ingredientById[l.ingredientId].name}.`);
          const damaged = x.damaged === undefined || x.damaged === "" ? 0 : Number(x.damaged);
          if (!num(damaged, 0, x.delivered as number)) return fail(400, `Damaged ${ingredientById[l.ingredientId].name} cannot be more than what arrived.`);
          const expiry = typeof x.expiry === "string" && x.expiry ? x.expiry : undefined;
          if (expiry && !ISO.test(expiry)) return fail(400, `Enter the expiry date of ${ingredientById[l.ingredientId].name} as a date.`);
          if (lines.some((y) => y.ingredientId === l.ingredientId)) return fail(400, "Each item can appear once.");
          const allergens = Array.isArray(x.allergens) ? (x.allergens as unknown[]).filter((a): a is string => typeof a === "string").map((a) => a.trim().slice(0, 30)).filter(Boolean).slice(0, 14) : undefined;
          lines.push(receiptLine(l.ingredientId, x.delivered as number, damaged, { batch: typeof x.batch === "string" ? x.batch.trim().slice(0, 40) || undefined : undefined, expiry, note: typeof x.note === "string" ? x.note.trim().slice(0, 200) || undefined : undefined, ...(allergens?.length ? { allergens } : {}) }));
        }
      }
      const final = legacy || body.final === true;
      if (!final && !lines.some((l) => l.delivered > 0)) return fail(400, "Enter what arrived, or close the order as delivered short.");
      return apply((x, store) => {
        const receipt = { id: `GR-${(x.poNumber ?? x.id).replace(/^P[OR]-/, "")}-${(x.receipts?.length ?? 0) + 1}`, at: `${DEMO_TODAY}T${timeIn(propertyById[x.propertyId].timeZone)}`, by: user.id, final, lines };
        x.receipts = [...(x.receipts ?? []), receipt];
        // The one delivery record: the first goods receipt is also the order's arrival at goods in, with its time, so
        // Orders (Delivered), goods in (Received) and supplier reliability read the same record.
        store.lateDelivery ??= emptyLate();
        if (!store.lateDelivery.arrivals.some((a) => a.key === `PR:${x.id}`)) {
          store.lateDelivery.arrivals.push({ key: `PR:${x.id}`, supplierId: x.supplierId ?? x.lines[0]?.supplierId ?? "", date: DEMO_TODAY, at: receipt.at, complete: final || fullyReceived(applyReceipt(r.lines, lines)), by: user.id, role: user.role, recordedAt: new Date().toISOString() });
        }
        x.lines = applyReceipt(x.lines, lines).map((l) => ({ ...l, receiveNote: lines.find((y) => y.ingredientId === l.ingredientId)?.note ?? l.receiveNote }));
        if (final || fullyReceived(x.lines)) x.status = "received";
        // Bought for an event: the delivery is issued straight to it, so it is not also counted as storeroom stock.
        const ev = x.eventId ? store.events.find((e) => e.id === x.eventId) : undefined;
        if (ev) for (const l of lines) if (l.accepted > 0) ev.issued.push({ ingredientId: l.ingredientId, qty: l.accepted, ref: `${x.poNumber ?? x.id}, received` });
      }, final || fullyReceived(applyReceipt(r.lines, lines)) ? "Delivery received" : "Part of the delivery received", {
        changes: lines.filter((l) => { const o = r.lines.find((y) => y.ingredientId === l.ingredientId)!; return Math.abs(l.delivered - outstanding(o)) > 1e-9 || l.damaged > 0; })
          .map((l) => { const o = r.lines.find((y) => y.ingredientId === l.ingredientId)!; return { ingredientId: l.ingredientId, from: outstanding(o), to: l.accepted, reason: l.damaged > 0 ? `${l.damaged} damaged and refused` : l.delivered < outstanding(o) ? "Delivered short" : "Received quantity" }; }),
      });
    }
    case "comment": {
      if (comment.length < 2) return fail(400, "Write a comment first.");
      return apply(() => undefined, "Comment");
    }
    default:
      return fail(400, "Unknown action.");
  }
}

// ---- Alerts --------------------------------------------------------------------------------------------------------

export interface PlanAlert {
  id: string;
  text: string;
  href: string;
  action: string;
}

/** The most useful thing for this user to look at, at most two. */
export function alertsFor(user: User, entries: SessionEntries): PlanAlert[] {
  const out: PlanAlert[] = [];
  const visible = requestsFor(user);
  const waiting = (status: RequestStatus) => visible.filter((r) => r.status === status);
  if (can(user, "purchase.approveFinance") && waiting("accounting").length) {
    const n = waiting("accounting").length;
    out.push({ id: `acc-${waiting("accounting").map((r) => r.id).join(",")}`, text: `${n === 1 ? "One purchasing request is" : `${n} purchasing requests are`} awaiting your approval.`, href: n === 1 ? `/forecast?tab=approvals&request=${waiting("accounting")[0].id}` : "/forecast?tab=approvals&queue=accounting", action: "Review" });
  }
  if (can(user, "purchase.review") && waiting("purchasing").length) {
    const n = waiting("purchasing").length;
    out.push({ id: `buy-${waiting("purchasing").map((r) => r.id).join(",")}`, text: `${n === 1 ? "One request is" : `${n} requests are`} waiting for purchasing review.`, href: n === 1 ? `/forecast?tab=approvals&request=${waiting("purchasing")[0].id}` : "/forecast?tab=approvals&queue=purchasing", action: "Review" });
  }
  if (can(user, "purchase.approveManager") && waiting("manager").length) {
    out.push({ id: `mgr-${waiting("manager").map((r) => r.id).join(",")}`, text: `${waiting("manager").length === 1 ? "One purchase request needs" : `${waiting("manager").length} purchase requests need`} your approval.`, href: "/forecast?tab=approvals&queue=manager", action: "Review" });
  }
  if (can(user, "purchase.approveFnb") && waiting("fnb").length) {
    const n = waiting("fnb").length;
    out.push({ id: `fnb-${waiting("fnb").map((r) => r.id).join(",")}`, text: `${n === 1 ? "One purchase request needs" : `${n} purchase requests need`} your approval.`, href: n === 1 ? `/forecast?tab=approvals&request=${waiting("fnb")[0].id}` : "/forecast?tab=approvals&queue=fnb", action: "Review" });
  }
  // A request over the remaining demo budget.
  for (const r of visible.filter((x) => ["accounting", "fnb", "manager"].includes(x.status))) {
    const b = budgetFor(r);
    if (b && requestTotal(r) > b.available && (can(user, "purchase.approveFinance") || can(user, "purchase.approveFnb") || can(user, "purchase.approveManager"))) {
      out.push({ id: `budget-${r.id}`, text: `${r.id} would take ${outletLabelFor(r)} over this month's demo purchasing budget.`, href: `/forecast?tab=approvals&request=${r.id}`, action: "Review" });
      break;
    }
  }
  // The author hears back when a request moves on.
  for (const r of visible.filter((x) => x.createdBy === user.id && ["approved", "rejected", "changes"].includes(x.status))) {
    const word = { approved: "was approved", rejected: "was rejected", changes: "needs changes" }[r.status as "approved" | "rejected" | "changes"];
    out.push({ id: `mine-${r.id}-${r.status}`, text: `Your purchase request ${r.id} ${word}.`, href: `/forecast?tab=approvals&request=${r.id}`, action: "Open" });
  }
  // Tomorrow's biggest shortage for a manager's outlets.
  if (can(user, "purchase.create") && user.role !== "chef") {
    const propertyId = allowedProperties(user)[0];
    const plan = buyPlan(user, { propertyId, period: "tomorrow" }, entries);
    const top = plan.ok ? plan.plan.lines.find((l) => l.risk === "high") : undefined;
    if (plan.ok && top) {
      const where = plan.plan.outletIds.length === 1 ? outletById[plan.plan.outletIds[0]].name : "your outlets";
      const qty = top.unit === "units" ? `${Math.ceil(top.suggested)} more units` : `an additional ${Math.round(top.suggested * 10) / 10} ${top.unit}`;
      out.push({ id: `short-${top.ingredientId}-${DEMO_TODAY}`, text: `Tomorrow's expected demand at ${where} requires ${qty} of ${ingredientById[top.ingredientId].name.toLowerCase()}. Review the suggested purchase.`, href: `/forecast?tab=buy&focus=${top.ingredientId}`, action: "Review purchase" });
    }
  }
  if (can(user, "prep.plan") && (user.role === "chef" || user.role === "restaurant_manager")) {
    const outletId = allowedOutlets(user)[0];
    const from = addDays(DEMO_TODAY, 1);
    const plan = loadStore().plans.find((p) => p.outletId === outletId && p.period.from === from);
    out.push(plan
      ? { id: `prep-${plan.id}-${plan.tasks.filter((t) => !t.done).length}`, text: `${plan.tasks.filter((t) => !t.done).length} preparation tasks for tomorrow are still open.`, href: "/forecast?tab=prep", action: "Open the plan" }
      : { id: `prep-new-${from}`, text: "Tomorrow's preparation plan is ready for review.", href: "/forecast?tab=prep", action: "Review the plan" });
  }
  return out;
}

function outletLabelFor(r: PurchaseRequest) {
  return r.outletIds.length === 1 ? outletById[r.outletIds[0]].name : "The hotel";
}
export const userName = (id: string) => userById[id]?.name ?? id;
export const ingredientIds = () => INGREDIENTS.map((g) => g.id);

/** About 1.6 guests stay in each occupied room. */
const GUESTS_PER_ROOM = 1.6;
function occupancyAhead(days: readonly { propertyId: string; date: string; occupancy: number }[], propertyId: string) {
  const rooms = propertyById[propertyId]?.rooms ?? 0;
  const next = days.filter((d) => d.propertyId === propertyId && d.date >= DEMO_TODAY && d.date <= addDays(DEMO_TODAY, 6)).map((d) => d.occupancy);
  if (!next.length) return { nights: 0, minGuests: 0, maxGuests: 0, minRate: 0, maxRate: 0 };
  const lo = Math.min(...next), hi = Math.max(...next);
  return { nights: next.length, minGuests: Math.round(rooms * lo * GUESTS_PER_ROOM), maxGuests: Math.round(rooms * hi * GUESTS_PER_ROOM), minRate: lo, maxRate: hi };
}
