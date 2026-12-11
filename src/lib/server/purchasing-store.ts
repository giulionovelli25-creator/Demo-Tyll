// Shared purchasing and preparation records, kept on the server in one JSON file so every user and device sees the
// same request. A demo store: a live system would use a database with transactions.
import fs from "node:fs";
import { dataFile } from "./data-file";
import path from "node:path";
import { ingredientById } from "../data/catalog";
import type { Assignment, Delivery, EventRecord, PrepPlan, PurchaseRequest, SupportRequest } from "../types";
import { seedOps } from "./ops-seed";
import { seedRequests } from "./orders-seed";
import { DEMO_GROUP } from "../data/demo-group";
import { seedDemoGroupAudit, seedDemoGroupAuto, seedDemoGroupProcurement, seedDemoGroupRequests } from "./demo-group-seed";
import { seedGuest, type GuestShape } from "./guest-seed";
import { emptyNotify, type NotifyShape } from "./notify";
import { seedStage6, type FinanceShape, type SalesShape, type StockLogShape } from "./stage6-seed";
import { DEMO_TODAY, addDays, diffDays } from "../util";
import { defaultAuto, type AutoShape } from "../domain/auto-order";
import { seedProcurement, type ProcurementShape } from "./procurement-seed";
import type { BoughtUsedCheck, CashUp, Role, StockTake, WaiterCoaching } from "../types";
import type { EmptyScan } from "../domain/empties";
import { emptyRecords, type AlertMark, type Records } from "../domain/records";
import { workspaceFile, workspaceId } from "./workspace";
import { TenantError, currentOrg, orgPath, orgRel } from "./tenant";
import { DEFAULT_ORG } from "../domain/orgs";
import { OUTLETS, PROPERTIES } from "../data/catalog";

/** Decisions and corrections saved on the server (overnight feature 8): the full set, with each person's closed notices
 * and each person's resolved and snoozed alerts. */
export interface RecordsShape extends Omit<Records, "dismissedAlerts" | "alertStates"> {
  dismissed: Record<string, string[]>;
  /** By person, then by alert. Optional: a store saved before this was added has none. */
  alertStatesBy?: Record<string, Record<string, AlertMark>>;
  /** Keys of changes already applied, so a change sent again after a dropped connection is saved once. */
  applied: string[];
}

export const emptyRecordsShape = (): RecordsShape => {
  const { dismissedAlerts: _unused, alertStates: _states, ...rest } = emptyRecords();
  void _unused;
  void _states;
  return { ...rest, dismissed: {}, alertStatesBy: {}, applied: [] };
};

export interface Shape {
  version: 1;
  /** The hotel group these records belong to. Checked on every read: a file is never served to another group. Absent in
   * files saved before groups existed, which all belong to the demo's own group. */
  orgId?: string;
  seq: number;
  requests: PurchaseRequest[];
  plans: PrepPlan[];
  /** Events, staff support requests and assignments (Stage 4). Seeded on first use. */
  events: EventRecord[];
  support: SupportRequest[];
  assignments: Assignment[];
  counters: Record<string, number>;
  /** Rooms, arrivals, bell tasks, guest requests, Guest Connect and the service log (Stage 5). */
  guest: GuestShape;
  /** Supplier invoices recorded in Tyll and reviews of the dataset's invoices (Stage 6). */
  finance: FinanceShape;
  /** Opportunities and proposals (Stage 6). */
  sales: SalesShape;
  /** Waste, corrections and stock counts saved on the server, shared by every device (Stage 6). */
  stockLog: StockLogShape;
  /** Notifications and the email log (Stage 7). */
  notify: NotifyShape;
  /** The walking order for stock counts, per hotel. Absent until a manager sets one. */
  countRoutes?: Record<string, string[]>;
  /** Automatic ordering: the rules per hotel and each morning's run. Added on first use. */
  autoOrder?: AutoShape;
  /** Suppliers, catalogues, par levels, purchasing settings and the supplier email log. Added on first use. */
  procurement?: ProcurementShape;
  /** The day each hotel's expiry summary was last worked out, so the bell notice is sent once a day. */
  expiryChecks?: Record<string, string>;
  /** Stock takes, kept for month-end accounting whatever their outcome. */
  stockTakes?: StockTake[];
  /** Cash counted at the end of shifts, entered in Tyll. */
  cashUps?: CashUp[];
  /** Bought against used: items a manager marked checked, with what they found. */
  boughtUsedChecks?: BoughtUsedCheck[];
  /** Drinks per guest by waiter: coaching notes managers recorded, the latest per waiter shown. */
  waiterCoaching?: WaiterCoaching[];
  /** Empty wine and spirit bottles scanned by staff before binning, with who and which role. Over pouring counts them. */
  emptyScans?: EmptyScan[];
  /** Late delivery prediction: arrivals recorded at goods in, what people did about deliveries at risk, warnings sent. */
  lateDelivery?: import("./late-delivery").LateShape;
  /** Confirmed price changes (applied WhatsApp changes, delivery notes) and the margin alerts they raised. */
  priceChanges?: import("./margin").PriceChange[];
  marginAlerts?: import("./margin").MarginAlert[];
  /** Delivery notes photographed and confirmed. */
  deliveryNotes?: import("./delivery-notes").DeliveryNoteRecord[];
  /** The business day the WhatsApp, delivery note and margin story was planted. */
  heroStoryDay?: string;
  /** Requisitions and transfers: outlets asking the main store for stock, what was issued and received (photo capture). */
  requisitions?: import("../domain/requisitions").Requisition[];
  /** Menus photographed and the changes a manager applied from them. */
  menuPhotos?: import("./menu-photo").MenuPhotoRecord[];
  /** Recipes read from a photo and accepted by the chef, and the house sub-recipes (sauces, doughs). */
  recipePhotos?: import("./recipe-photo").RecipePhotoRecord[];
  subRecipes?: import("../domain/recipe-photo").SubRecipe[];
  /** Crates of empty bottles photographed, one per outlet and shift, with the counts confirmed. */
  crates?: import("./empties-photo").CrateRecord[];
  /** The business day each photo story was planted, by story. */
  photoStoryDays?: Record<string, string>;
  /** The business day the demo's stock take waiting for approval was planted. */
  stockTakeStoryDay?: string;
  /** What people decided for batches about to expire: a special, a move or waste. */
  expiryDecisions?: import("./expiry").ExpiryDecision[];
  /** The morning menu sync from Simphony (demo connection) and the recipes confirmed for new dishes. */
  menuSync?: import("./menu-sync").MenuSyncShape;
  /** Investigation decisions, stock cases, recounts, standards, delivery differences, prices, approvals, order status. */
  records?: RecordsShape;
  /** The business date the records were last moved to, and the shape of the demo data they were built for. */
  businessDate?: string;
  dataVersion?: number;
}

/** 2: Grand Hotel Lumière, Lisbon, in euros. A store built for an older demo hotel is rebuilt from the seeds. */
const DATA_VERSION = 7;

/** Moves every date in the stored records forward by the days since they were saved, so the demo story stays current. */
function moveToToday(data: Shape): Shape {
  const days = data.businessDate ? diffDays(DEMO_TODAY, data.businessDate) : 0;
  if (days === 0) return { ...data, businessDate: DEMO_TODAY };
  const text = JSON.stringify(data).replace(/\d{4}-\d{2}-\d{2}/g, (d) => addDays(d, days));
  return { ...(JSON.parse(text) as Shape), businessDate: DEMO_TODAY };
}

const seeded = (): Shape => ({ version: 1, seq: 7, requests: seedRequests(), plans: [], ...seedOps(), guest: seedGuest(), ...seedStage6(), notify: emptyNotify(), autoOrder: defaultAuto(), procurement: seedProcurement(), stockTakes: [], cashUps: [], boughtUsedChecks: [], waiterCoaching: [], emptyScans: [], records: emptyRecordsShape(), businessDate: DEMO_TODAY, dataVersion: DATA_VERSION });

/**
 * The same structure with nothing in it, for a group other than the demo's own: no request, event, invoice or setting
 * of the demo hotel is copied into another group's records. Keys named after the demo hotel and its outlets are dropped.
 */
function blankOf<T>(x: T): T {
  const demoIds = new Set([...PROPERTIES.filter((p) => !p.orgId).map((p) => p.id), ...OUTLETS.filter((o) => !PROPERTIES.find((p) => p.id === o.propertyId)?.orgId).map((o) => o.id)]);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return [];
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !demoIds.has(k)).map(([k, w]) => [k, walk(w)]));
    return v;
  };
  return walk(x) as T;
}

/** A new store for the request's group: the seeded demo records for the demo's own group, empty records for any other. */
export const freshStore = (): Shape => empty();
const empty = (): Shape => {
  const org = currentOrg();
  if (org === DEFAULT_ORG) return { ...seeded(), orgId: org };
  const blank: Shape = { ...blankOf(seeded()), seq: 0, orgId: org, businessDate: DEMO_TODAY, dataVersion: DATA_VERSION };
  // The separate demo group starts with its own purchasing records, orders and audit entries (`demo-group-seed.ts`).
  if (org === DEMO_GROUP) {
    const procurement = seedDemoGroupProcurement();
    return { ...blank, seq: 4, procurement, requests: seedDemoGroupRequests(procurement), autoOrder: seedDemoGroupAuto(), records: { ...emptyRecordsShape(), audit: seedDemoGroupAudit(procurement) } };
  }
  return blank;
};

const sharedFile = () => process.env.TYLL_PURCHASING_STORE ?? dataFile("purchasing.json");
/** The group's shared store, or in the public demo the visitor's own workspace copy (see `workspace.ts`). Each group has
 * its own file (`tenant.ts`), so one group's records are never read for another. */
const file = () => workspaceFile(orgRel("purchasing.json"), () => orgPath(sharedFile()));
/** Recently read stores, one per file, so visitors in different workspaces do not keep re-reading each other's. */
const caches = new Map<string, { mtime: number; data: Shape }>();
let cache: { path: string; mtime: number; data: Shape } | null = null;
const touched = new Map<string, number>();

export function loadStore(): Shape {
  const f = file();
  if (!fs.existsSync(f)) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    writeStore(empty());
  }
  // A workspace in use is marked as used at most every ten minutes, so it is not swept away while someone works in it.
  if (workspaceId() && Date.now() - (touched.get(f) ?? 0) > 10 * 60 * 1000) {
    const t = new Date();
    fs.utimesSync(f, t, t);
    touched.set(f, Date.now());
  }
  const mtime = fs.statSync(f).mtimeMs;
  const hit = caches.get(f);
  if (hit && hit.mtime === mtime) cache = { path: f, ...hit };
  else cache = { path: f, mtime, data: JSON.parse(fs.readFileSync(f, "utf8")) as Shape };
  caches.set(f, { mtime: cache.mtime, data: cache.data });
  if (caches.size > 60) caches.delete(caches.keys().next().value!);
  // The separation check: a file of another group is never served, whatever path led here.
  if ((cache.data.orgId ?? DEFAULT_ORG) !== currentOrg()) throw new TenantError("These records belong to another hotel group.");
  if (cache.data.dataVersion !== DATA_VERSION) writeStore(empty());
  else if (cache.data.businessDate !== DEMO_TODAY) writeStore(moveToToday(cache.data));
  // A store from before Stage 4 gets its events and staffing records added once.
  if (!cache.data.events) {
    writeStore({ ...cache.data, ...seedOps() });
  }
  if (!cache.data.guest) {
    writeStore({ ...cache.data, guest: seedGuest() });
  }
  if (!cache.data.notify) writeStore({ ...cache.data, notify: emptyNotify() });
  if (!cache.data.autoOrder) writeStore({ ...cache.data, autoOrder: defaultAuto() });
  if (!cache.data.procurement || !cache.data.stockTakes || !cache.data.cashUps) writeStore({ ...cache.data, procurement: cache.data.procurement ?? seedProcurement(), stockTakes: cache.data.stockTakes ?? [], cashUps: cache.data.cashUps ?? [] });
  if (!cache.data.records) writeStore({ ...cache.data, records: emptyRecordsShape() });
  if (!cache.data.finance || !cache.data.sales || !cache.data.stockLog) {
    const add = seedStage6();
    writeStore({ ...cache.data, finance: cache.data.finance ?? add.finance, sales: cache.data.sales ?? add.sales, stockLog: cache.data.stockLog ?? add.stockLog });
  }
  return cache.data;
}

function writeStore(data: Shape) {
  const f = file();
  data.orgId = currentOrg();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, f);
  cache = { path: f, mtime: fs.statSync(f).mtimeMs, data };
  caches.set(f, { mtime: cache.mtime, data });
}

/** Runs a change against the store and saves it. Node runs one request handler at a time, so changes do not interleave. */
export function mutateStore<T>(run: (s: Shape) => T): T {
  const s = structuredClone(loadStore());
  const out = run(s);
  writeStore(s);
  return out;
}

/** Adds a line to the trail of saved changes, with the person and the role, inside a store change. */
export function recordAudit(x: Shape, user: { id: string; role: Role }, action: string, detail: string, ref?: string) {
  const r = x.records ?? (x.records = emptyRecordsShape());
  r.audit = [{ at: new Date().toISOString(), userId: user.id, role: user.role, action, detail, ...(ref ? { ref } : {}) }, ...r.audit].slice(0, 400);
}

export function resetPurchasingStore() {
  writeStore(empty());
}

/** Takes the next number in a sequence, such as events or support requests at one hotel. */
export const nextNumber = (s: Shape, key: string) => (s.counters[key] = (s.counters[key] ?? 0) + 1);

/** Deliveries recorded against orders, as stock movements. This is the only way a request raises stock. */
export function receivedDeliveries(propertyId?: string, opts: { withStory?: boolean } = {}): Delivery[] {
  const out: Delivery[] = [];
  for (const r of loadStore().requests) {
    // The story's orders stand in for the dataset's regular deliveries: in stock, but not twice in a 30 day history.
    if (r.story && opts.withStory === false) continue;
    // Orders for events are issued to the event on receipt, not added to the storeroom.
    // Orders that arrived as a delivery in the dataset are already counted there.
    if (r.eventId || r.deliveryId || (propertyId && r.propertyId !== propertyId)) continue;
    if (r.receipts?.length) {
      for (const rc of r.receipts) {
        if (rc.planted) continue;
        const lines = rc.lines.filter((l) => l.accepted > 0).map((l) => {
          const o = r.lines.find((x) => x.ingredientId === l.ingredientId);
          return { ingredientId: l.ingredientId, ordered: o?.qty ?? l.delivered, delivered: l.accepted, invoiced: l.accepted, poPrice: o?.unitPrice ?? 0, invoicePrice: o?.unitPrice ?? 0 };
        });
        if (lines.length) out.push({ id: `${r.poNumber ?? r.id}-${rc.id}`, propertyId: r.propertyId, supplierId: r.supplierId ?? ingredientById[r.lines[0]?.ingredientId]?.supplierId ?? "dry", date: rc.at.slice(0, 10), status: "delivered", lines });
      }
      continue;
    }
    if (r.status !== "received") continue;
    out.push({
      id: r.poNumber ?? r.id, propertyId: r.propertyId, supplierId: ingredientById[r.lines[0]?.ingredientId]?.supplierId ?? "dry",
      // Received on the demo day, whatever the real clock says.
      date: DEMO_TODAY, status: "delivered" as const,
      lines: r.lines.filter((l) => (l.received ?? 0) > 0).map((l) => ({ ingredientId: l.ingredientId, ordered: l.qty, delivered: l.received ?? 0, invoiced: l.received ?? 0, poPrice: l.unitPrice, invoicePrice: l.unitPrice })),
    });
  }
  return out;
}
