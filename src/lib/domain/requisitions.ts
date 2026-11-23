// Requisitions and transfers: an outlet asks the main store (or another outlet) for stock, the storekeeper issues it, in
// full or in part, and the outlet confirms it arrived. Stock moves only when it is issued, and its cost is charged to the
// outlet that receives it. Pure rules, tested in photo-capture.test.ts. Words on a slip are matched to stock items by
// written vocabulary (English, Portuguese, Arabic), never guessed: anything unmatched is left for a person to choose.
import { INGREDIENTS, OUTLETS, ingredientById, outletById } from "../data/catalog";
import type { Role } from "../types";

export type ReqStatus = "requested" | "partly_issued" | "issued" | "received";
export const STATUS_LABEL: Record<ReqStatus, string> = { requested: "Requested", partly_issued: "Partly issued", issued: "Issued", received: "Received" };

export interface ReqLine {
  ingredientId: string;
  /** In the item's stock unit. */
  requested: number;
  /** As written on a paper slip, with the rule that converted it to the stock unit. */
  written?: { text: string; qty: number | null; unit: string; rule?: string };
}

export interface ReqIssue {
  id: string;
  at: string;
  by: string;
  role: Role;
  /** Quantities in stock units, valued at the weighted average cost on the day. */
  lines: { ingredientId: string; qty: number; unitCost: number }[];
  received?: { at: string; by: string; role: Role };
}

export interface Requisition {
  id: string;
  propertyId: string;
  kind: "requisition" | "transfer";
  /** "main" for the main store, or the outlet sending stock in a transfer. */
  from: string;
  to: string;
  lines: ReqLine[];
  issues: ReqIssue[];
  requested: { at: string; by: string; role: Role; via: "app" | "slip"; note?: string };
  /** The paper slip, when the request came from one: the photo kept with the record. */
  slip?: { sampleId: string; image: string; uploaded: boolean; scannedBy: string; scannedAt: string; writtenBy?: string | null };
  /** Planted history: stands in for moves the dataset already holds, so it never moves stock again. */
  planted?: boolean;
  /** Part of a photo story, so "Reset this story" can find it. */
  story?: string;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;

export const issuedOf = (r: Requisition, ingredientId: string) => r3(r.issues.reduce((t, i) => t + i.lines.filter((l) => l.ingredientId === ingredientId).reduce((u, l) => u + l.qty, 0), 0));

export function statusOf(r: Requisition): ReqStatus {
  if (!r.issues.length) return "requested";
  if (r.issues.every((i) => i.received)) return "received";
  return r.lines.every((l) => issuedOf(r, l.ingredientId) >= l.requested - 1e-9) ? "issued" : "partly_issued";
}

/** What was asked for and has not been issued yet: "6 tonic still to come". */
export const stillToCome = (r: Requisition) => r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: r3(Math.max(0, l.requested - issuedOf(r, l.ingredientId))) })).filter((x) => x.qty > 0);

/** Value of everything issued on this requisition, charged to the outlet that receives it. */
export const issuedValue = (r: Requisition) => r2(r.issues.reduce((t, i) => t + i.lines.reduce((u, l) => u + l.qty * l.unitCost, 0), 0));

/** Each outlet's charge from requisitions and transfers issued on or after `from`. A transfer moves cost out of the sender. */
export function chargedByOutlet(list: readonly Requisition[], from: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of list) {
    for (const i of r.issues) {
      if (i.at.slice(0, 10) < from) continue;
      const v = i.lines.reduce((t, l) => t + l.qty * l.unitCost, 0);
      out[r.to] = r2((out[r.to] ?? 0) + v);
      if (r.from !== "main") out[r.from] = r2((out[r.from] ?? 0) - v);
    }
  }
  return out;
}

export interface Leak {
  kind: "no_request" | "above_request";
  requisitionId: string | null;
  to: string;
  ingredientId: string;
  /** Quantity issued without a request, or above it. */
  qty: number;
  value: number;
  date: string;
  text: string;
}

/** Leakage checks on what was issued: items issued with no request behind them, and quantities above the request. */
export function leaks(list: readonly Requisition[], unitCost: (g: string) => number, outside: readonly { id: string; to: string; ingredientId: string; qty: number; date: string; why: string }[] = []): Leak[] {
  const out: Leak[] = [];
  for (const r of list) {
    const asked = new Map(r.lines.map((l) => [l.ingredientId, l.requested]));
    for (const g of new Set(r.issues.flatMap((i) => i.lines.map((l) => l.ingredientId)))) {
      const issued = issuedOf(r, g);
      const cost = r.issues.flatMap((i) => i.lines).find((l) => l.ingredientId === g)?.unitCost ?? unitCost(g);
      const date = r.issues[0].at.slice(0, 10);
      if (!asked.has(g)) out.push({ kind: "no_request", requisitionId: r.id, to: r.to, ingredientId: g, qty: issued, value: r2(issued * cost), date, text: `${ingredientById[g].name} issued with ${r.id}, not on the request` });
      else if (issued > asked.get(g)! + 1e-9) out.push({ kind: "above_request", requisitionId: r.id, to: r.to, ingredientId: g, qty: r3(issued - asked.get(g)!), value: r2((issued - asked.get(g)!) * cost), date, text: `${ingredientById[g].name}: ${asked.get(g)} asked for, ${issued} issued` });
    }
  }
  for (const m of outside) out.push({ kind: "no_request", requisitionId: null, to: m.to, ingredientId: m.ingredientId, qty: m.qty, value: r2(m.qty * unitCost(m.ingredientId)), date: m.date, text: m.why });
  return out.sort((a, b) => b.value - a.value);
}

// ---- Reading slips: words to stock items and outlets --------------------------------------------------------------

/** Words people write for stock items that are not the item's own name: short forms, Portuguese and plurals. */
const ITEM_WORDS: Record<string, string[]> = {
  lemon: ["lemons", "lemon", "limões", "limoes", "limão", "limao", "casca de limão"], lime: ["limes", "lime", "lima", "limas"], tonic: ["tonic", "tonics", "tónica", "tonica", "água tónica"],
  gin: ["gin", "house gin", "gin da casa"], potato: ["potatoes", "potato", "batata", "batatas"], butter: ["butter", "manteiga"], cream: ["cream", "cooking cream", "natas"],
  milk: ["milk", "leite"], sugar: ["sugar", "açúcar", "acucar"], flour: ["flour", "farinha"], eggs: ["eggs", "egg", "ovos", "ovo", "gemas", "gema", "yolks"],
  herbs: ["herbs", "fresh herbs", "parsley", "salsa", "coentros", "chives"], oliveoil: ["olive oil", "azeite"], asparagus: ["asparagus", "espargos"],
  hammour: ["sea bass", "seabass", "robalo", "sea bass fillet"], salmon: ["salmon", "salmão", "salmao"], lobster: ["lobster", "lagosta"],
  soda: ["soda", "soda water"], wine: ["house wine", "wine", "vinho"], rum: ["rum", "white rum"], vodka: ["vodka"], coke: ["coke", "coca-cola", "coca cola"],
};

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/[.,:;()]/g, " ").replace(/\s+/g, " ").trim();

/** The stock item a written word names, or null. Exact words first, then the item's own name in English or Arabic. */
export function matchItem(text: string): { ingredientId: string; confidence: number } | null {
  const t = norm(text);
  let best: { ingredientId: string; confidence: number; len: number } | null = null;
  const consider = (g: string, word: string, confidence: number) => {
    const w = norm(word);
    if (!w) return;
    const hit = t === w || t.startsWith(`${w} `) || t.endsWith(` ${w}`) || t.includes(` ${w} `);
    if (hit && (!best || w.length > best.len)) best = { ingredientId: g, confidence, len: w.length };
  };
  for (const [g, words] of Object.entries(ITEM_WORDS)) for (const w of words) consider(g, w, 0.95);
  for (const g of INGREDIENTS) { consider(g.id, g.name, 0.95); consider(g.id, g.nameAr, 0.92); }
  const b = best as { ingredientId: string; confidence: number } | null;
  return b ? { ingredientId: b.ingredientId, confidence: b.confidence } : null;
}

const OUTLET_WORDS: Record<string, string[]> = { "lis-lobby": ["bar azulejo", "azulejo", "lobby bar"], "lis-terrace": ["mercado"], "lis-banquets": ["banquets", "banqueting", "events"], "lis-ird": ["in-room dining", "room service", "ird"] };
export function matchOutlet(text: string): string | null {
  const t = norm(text);
  for (const [id, words] of Object.entries(OUTLET_WORDS)) if (words.some((w) => t.includes(w))) return id;
  return OUTLETS.find((o) => t.includes(norm(o.name)))?.id ?? null;
}

/** "24 lemons, 18 tonic and 1.4 L house gin" */
export function itemsText(lines: readonly { ingredientId: string; qty: number }[]) {
  const parts = lines.filter((l) => l.qty > 0).map((l) => qtyName(l.ingredientId, l.qty));
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
/** Short names for counting things: "18 tonic", "24 lemons". */
const SHORT: Record<string, string> = { tonic: "tonic", coke: "Coca-Cola cans", water: "bottles of still water", sparklingwater: "bottles of sparkling water", brioche: "brioche buns", bread: "slices of bread", pita: "pita breads" };
export function qtyName(ingredientId: string, qty: number) {
  const g = ingredientById[ingredientId];
  const n = Math.round(qty * 1000) / 1000;
  const name = SHORT[ingredientId] ?? g.name.toLowerCase();
  if (g.unit === "each") return `${n} ${name}`;
  return `${n} ${g.unit === "l" ? "L" : g.unit} ${name}`;
}
export const placeName = (id: string) => (id === "main" ? "Main store" : outletById[id]?.name ?? id);
