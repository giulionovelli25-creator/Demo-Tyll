// "Add recipe from photo": the chef photographs a recipe card; Tyll reads it (ScanProvider), matches each line to a stock
// item or a house sub-recipe, converts units, shows the cost per plate and the margin, and the chef accepts. A dish waiting
// for a recipe gets a normal recipe (the same record as confirming the suggested one); a card for a sauce or dough becomes
// a house sub-recipe. Every highlighted line must be looked at; the server checks it against its own reading.
import { ingredientById } from "../data/catalog";
import { can } from "../domain/access";
import { likeness } from "../domain/menu-photo";
import { costOf, expand, piecesOnPlate, readLines, type ReadLine, type SubRecipe } from "../domain/recipe-photo";
import type { Role, User } from "../types";
import { ensureMenuSync } from "./menu-sync";
import { resolve } from "./notify";
import { loadStore, mutateStore, nextNumber } from "./purchasing-store";
import { unitCostOf } from "./requisitions";
import { scanProvider } from "./scan/demo-provider";
import { sampleById } from "./scan/samples";

type Fail = { ok: false; status: number; error: string };
type Result<T> = ({ ok: true } & T) | Fail;
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });

export interface RecipePhotoRecord {
  id: string;
  sampleId: string;
  image: string;
  uploaded: boolean;
  at: string;
  by: string;
  role: Role;
  name: string;
  /** "dish:<posId>" or "sub:<id>". */
  target: string;
  lines: { text: string; ingredientId: string | null; subId: string | null; qty: number; leftOut: boolean }[];
  cost: number;
  checked: number;
  story?: string;
}

export interface Target { key: string; label: string; price: number | null; kind: "dish" | "sub"; pieces: number }
export interface RecipeReview {
  scan: { sampleId: string; image: string; quality: "ok" | "blurred"; looksLike: string; matchedToSample: boolean };
  name: { value: string; written?: string; confidence: number };
  language: string;
  portions: { value: number | null; written?: string };
  targets: Target[];
  target: string | null;
  /** Plates the card makes: its portions over the pieces on one plate. */
  plates: number;
  /** What a sub-recipe card makes, by weight, read from "Makes 1 kg". */
  yieldKg: number | null;
  lines: ReadLine[];
  subs: { id: string; name: string; costPerKg: number }[];
  unitCost: Record<string, number>;
  cost: number;
  price: number | null;
  margin: number | null;
  highlight: string[];
  mayAccept: boolean;
}

const mayRecipe = (u: User) => can(u, "prep.plan") || can(u, "stock.editPrices");
const subsOf = () => loadStore().subRecipes ?? [];

/** Dishes waiting for a recipe, and a new house sub-recipe. */
async function targets(): Promise<Target[]> {
  const s = await ensureMenuSync();
  const dishes = (s?.newDishes ?? []).filter((d) => d.status === "needs_recipe" && !s?.archived[d.posId]).map((d) => ({ key: `dish:${d.posId}`, label: d.name, price: s?.prices[d.posId] ?? d.price, kind: "dish" as const, pieces: piecesOnPlate(d.name) }));
  return [...dishes, { key: "sub:new", label: "A house sub-recipe (sauce, dough)", price: null, kind: "sub", pieces: 1 }];
}

export async function readRecipe(user: User, body: Record<string, unknown>): Promise<Result<{ review: RecipeReview } | { wrongDocument: { looksLike: string } }>> {
  if (!mayRecipe(user)) return fail(403, "The head chef adds recipes.");
  const uploaded = body.uploaded === true;
  const sampleId = String(uploaded ? body.fallbackSampleId ?? "recipe-seabass-notebook" : body.sampleId ?? "");
  if (sampleId === "wrong-delivery-note") return { ok: true, wrongDocument: { looksLike: "delivery_note" } };
  const sample = sampleById(sampleId);
  if (!sample || sample.kind !== "recipe") return fail(404, "Choose a sample recipe card.");
  const res = await scanProvider().read("recipe", uploaded ? { uploaded: true, fallbackSampleId: sampleId } : { sampleId });
  const scan = { sampleId: res.sampleId, image: res.image, quality: res.quality, looksLike: res.looksLike, matchedToSample: res.matchedToSample };
  const list = await targets();
  const unit = unitCostOf("lis");
  const subs = subsOf();
  const base = { scan, targets: list, subs: subs.map((x) => ({ id: x.id, name: x.name, costPerKg: Math.round((x.lines.reduce((t, l) => t + l.qty * unit(l.ingredientId), 0) / x.yieldQty) * 100) / 100 })), mayAccept: mayRecipe(user) };
  if (res.quality !== "ok" || !res.data) return { ok: true, review: { ...base, name: { value: "", confidence: 0 }, language: "en", portions: { value: null }, target: null, plates: 1, yieldKg: null, lines: [], unitCost: {}, cost: 0, price: null, margin: null, highlight: [] } };
  const d = res.data;
  // The dish it is for: asked for, or the waiting dish whose name it matches; a card that makes a batch is a sub-recipe.
  const asked = typeof body.target === "string" && list.some((t) => t.key === body.target) ? body.target : null;
  const named = list.filter((t) => t.kind === "dish").map((t) => ({ t, l: likeness(t.label, d.name.value) })).sort((a, b) => b.l - a.l)[0];
  const batch = /makes/i.test(d.portions.text ?? "");
  const target = asked ?? (named && named.l >= 0.5 ? named.t.key : batch ? "sub:new" : null);
  const t = list.find((x) => x.key === target);
  const plates = t?.kind === "dish" ? Math.max(1, (d.portions.value ?? 1) / t.pieces) : 1;
  const lines = readLines(d.lines, subs, plates);
  const ids = [...new Set(lines.map((l) => l.ingredientId).filter((g): g is string => !!g))];
  const unitCost = Object.fromEntries([...ids, ...subs.flatMap((x) => x.lines.map((l) => l.ingredientId))].map((g) => [g, unit(g)]));
  const cost = t?.kind === "dish" ? costOf(lines.filter((l) => !l.leftOut && l.qty !== null).map((l) => ({ ingredientId: l.ingredientId, subId: l.subId, qty: l.qty! })), subs, unit) : 0;
  const price = t?.price ?? null;
  const highlight = [...(!target ? ["target"] : []), ...(t && t.pieces > 1 ? ["plates"] : []), ...lines.filter((l) => l.flags.length).map((l) => l.key)];
  const made = (d.portions.text ?? "").match(/makes\s+([\d.,]+)\s*(kg|l)\b/i);
  const yieldKg = made ? Number(made[1].replace(",", ".")) : null;
  return { ok: true, review: { ...base, name: { value: d.name.value, written: d.name.text, confidence: d.name.confidence }, language: d.language, portions: { value: d.portions.value, written: d.portions.text }, target, plates, yieldKg, lines, unitCost, cost, price, margin: price ? (price - cost) / price : null, highlight } };
}

/** The chef accepts: a dish gets its recipe (sub-recipes expanded into ingredients), or a house sub-recipe is saved. */
export async function acceptRecipe(user: User, body: Record<string, unknown>, opts: { at?: string; story?: string } = {}): Promise<Result<{ record: RecipePhotoRecord }>> {
  const read = await readRecipe(user, body);
  if (!read.ok) return read;
  if ("wrongDocument" in read) return fail(400, "This photo is not a recipe card.");
  const rv = read.review;
  if (rv.scan.quality !== "ok") return fail(400, "Tyll cannot read this photo. Take it again, or enter the recipe by hand.");
  const target = rv.targets.find((t) => t.key === (body.target ?? rv.target));
  if (!target) return fail(400, "Choose the dish this recipe is for.");
  const checked = new Set(Array.isArray(body.checked) ? (body.checked as unknown[]).map(String) : []);
  const needed = rv.highlight.filter((k) => k !== "target" || !body.target);
  const missed = needed.filter((k) => !checked.has(k));
  if (missed.length) return fail(400, `Check the highlighted ${missed.length === 1 ? "line" : "lines"} first.`);
  const raw = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]).slice(0, 40) : [];
  const subs = subsOf();
  const lines: RecipePhotoRecord["lines"] = [];
  for (const l of raw) {
    const r = rv.lines.find((x) => x.key === l.key);
    const leftOut = l.leftOut === true;
    const g = typeof l.ingredientId === "string" && ingredientById[l.ingredientId] ? l.ingredientId : null;
    const sub = typeof l.subId === "string" && subs.some((x) => x.id === l.subId) ? l.subId : null;
    const qty = Number(l.qty);
    if (leftOut) { lines.push({ text: r?.text ?? "", ingredientId: g, subId: sub, qty: 0, leftOut: true }); continue; }
    if (!g && !sub) return fail(400, `Match "${r?.text ?? "a line"}" to a stock item, or leave it out of the cost.`);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 50) return fail(400, `Enter the quantity for ${g ? ingredientById[g].name : "the sub-recipe"}.`);
    lines.push({ text: r?.text ?? "", ingredientId: g, subId: sub, qty: Math.round(qty * 10000) / 10000, leftOut: false });
  }
  if (!lines.some((l) => !l.leftOut)) return fail(400, "A recipe needs at least one ingredient.");
  const unit = unitCostOf("lis");
  const counted = lines.filter((l) => !l.leftOut);
  const at = opts.at ?? new Date().toISOString();
  const out = mutateStore((x) => {
    const id = `RP-LIS-${String(nextNumber(x, "RP-LIS")).padStart(3, "0")}`;
    const rec: RecipePhotoRecord = { id, sampleId: rv.scan.sampleId, image: rv.scan.image, uploaded: rv.scan.matchedToSample, at, by: user.id, role: user.role, name: rv.name.value, target: target.key, lines, cost: 0, checked: needed.length, ...(opts.story ? { story: opts.story } : {}) };
    if (target.kind === "dish") {
      const d = x.menuSync?.newDishes.find((n) => `dish:${n.posId}` === target.key);
      if (!d || d.status !== "needs_recipe") return "gone" as const;
      const recipe = expand(counted, subs);
      d.status = "confirmed";
      d.confirmed = { at, by: user.id, role: user.role, recipe, fromPhoto: id, ...(counted.some((l) => l.subId) ? { subs: counted.filter((l) => l.subId).map((l) => ({ subId: l.subId!, qty: l.qty })) } : {}) };
      rec.cost = costOf(counted, subs, unit);
      if (!x.menuSync!.newDishes.some((n) => n.status === "needs_recipe")) { resolve(x, "menu-new-dish", `menu-${x.menuSync!.day}`); for (const m of x.menuPhotos ?? []) resolve(x, "menu-new-dish", `menu-photo-${m.id}`); }
    } else {
      // A batch: the card's lines as they are, and what it makes by weight (written on the card, or the sum of its lines).
      const recipe = expand(counted, subs);
      const yieldKg = Number(body.yieldKg) > 0 ? Number(body.yieldKg) : rv.yieldKg ?? Math.round(recipe.reduce((t, l) => t + (ingredientById[l.ingredientId].unit === "each" ? 0.1 : 1) * l.qty, 0) * 100) / 100;
      const sub: SubRecipe = { id: `SUB-${String(nextNumber(x, "SUB")).padStart(3, "0")}`, name: rv.name.value, yieldQty: yieldKg, yieldUnit: "kg", lines: recipe, by: user.id, at, fromPhoto: id, ...(opts.story ? { story: opts.story } : {}) };
      x.subRecipes = [...(x.subRecipes ?? []), sub];
      rec.target = `sub:${sub.id}`;
      rec.cost = Math.round(recipe.reduce((t, l) => t + l.qty * unit(l.ingredientId), 0) * 100) / 100;
    }
    x.recipePhotos = [...(x.recipePhotos ?? []), rec];
    return rec;
  });
  if (out === "gone") return fail(409, "This dish already has a recipe.");
  return { ok: true, record: out };
}
