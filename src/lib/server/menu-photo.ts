// "Update menu from photo": a manager photographs the printed menu, Tyll reads it (ScanProvider) and shows only what
// differs from the menu it costs: new dishes, price changes, dishes gone, and renamed dishes as a suggestion. Where the
// till (Simphony) has another price, the manager chooses. "Apply changes" goes through the same records as the morning
// sync: prices and margins, archived dishes, and new dishes waiting for a recipe with the chef told. Nothing changes the till.
import { MENU_ITEMS, itemById } from "../data/catalog";
import { allowedProperties, can, homeHotel } from "../domain/access";
import { diffMenuPhoto, photoPosId, type MenuDiff, type MenuNow } from "../domain/menu-photo";
import { standardCost, suggestRecipe } from "../domain/menu-sync";
import { ingredientCostAt } from "../domain/pricing";
import type { Role, User } from "../types";
import { DEMO_TODAY } from "../util";
import { MENU_OUTLET, ensureMenuSync, known, type NewDish } from "./menu-sync";
import { notify, peopleWith } from "./notify";
import { loadStore, mutateStore, nextNumber } from "./purchasing-store";
import { scanProvider } from "./scan/demo-provider";
import { sampleById } from "./scan/samples";
import { unitCostOf } from "./requisitions";
import { SIMPHONY_CONFIG } from "./integrations/simphony-sample";
import menuFixture from "./integrations/fixtures/simphony-menu.json";

type Fail = { ok: false; status: number; error: string };
type Result<T> = ({ ok: true } & T) | Fail;
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });
export const CHECK_BELOW = 0.8;

export interface MenuPhotoRecord {
  id: string;
  propertyId: string;
  outletId: string;
  sampleId: string;
  image: string;
  uploaded: boolean;
  at: string;
  by: string;
  role: Role;
  title: string;
  /** What the manager applied, and the till prices they kept. */
  applied: { prices: { itemId: string; name: string; from: number; to: number }[]; added: string[]; removed: string[]; renamed: { itemId: string; from: string; to: string }[] };
  kept: { itemId: string; name: string; till: number; menu: number }[];
  checked: number;
  story?: string;
}

/** The till's price for each dish today, from the recorded Simphony menu. */
function tillPrices(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of (menuFixture as { menuItems: { miNum: number; prices: { price: string }[] }[] }).menuItems) {
    const id = (SIMPHONY_CONFIG.items as Record<number, string>)[m.miNum];
    if (id) out[id] = Number(m.prices[0]?.price);
  }
  return out;
}

/** The menu Tyll costs at Mercado now: its dishes at today's prices, plus new dishes not yet archived. */
async function menuNow(): Promise<MenuNow[]> {
  const s = await ensureMenuSync();
  const base = known(s).map((k) => ({ itemId: k.itemId, name: s?.names?.[k.itemId] ?? k.name, price: k.price, section: itemById[k.itemId].category }));
  const fresh = (s?.newDishes ?? []).filter((d) => !s?.archived[d.posId]).map((d) => ({ itemId: d.posId, name: d.name, price: s?.prices[d.posId] ?? d.price, section: d.category }));
  return [...base, ...fresh];
}

export interface MenuReview {
  scan: { sampleId: string; image: string; quality: "ok" | "blurred"; looksLike: string; matchedToSample: boolean };
  outlet: { text: string; outletId: string | null };
  title: string;
  sections: string[];
  diff: MenuDiff | null;
  /** The till's price for dishes whose price changed, where it is not the menu's. */
  till: Record<string, number>;
  /** Keys of fields to look at before applying: prices read with low confidence, and renames to accept or refuse. */
  highlight: string[];
  /** Recipe cost and margin before and after each price change, at today's ingredient prices. */
  margins: Record<string, { cost: number; before: number; after: number }>;
  mayApply: boolean;
  /** This menu photo was already applied today. */
  applied: { id: string; at: string; by: string } | null;
}

const mayView = (u: User) => can(u, "menu.update") || can(u, "prep.plan") || can(u, "stock.editPrices");

export async function readMenu(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Promise<Result<{ review: MenuReview } | { wrongDocument: { looksLike: string } }>> {
  if (!mayView(user) || !allowedProperties(user).includes(propertyId)) return fail(403, "Managers who set menu prices read menus.");
  const uploaded = body.uploaded === true;
  const sampleId = String(uploaded ? body.fallbackSampleId ?? "menu-mercado-winter" : body.sampleId ?? "");
  if (sampleId === "wrong-delivery-note") return { ok: true, wrongDocument: { looksLike: "delivery_note" } };
  const sample = sampleById(sampleId);
  if (!sample || sample.kind !== "menu") return fail(404, "Choose a sample menu.");
  const res = await scanProvider().read("menu", uploaded ? { uploaded: true, fallbackSampleId: sampleId } : { sampleId });
  const scan = { sampleId: res.sampleId, image: res.image, quality: res.quality, looksLike: res.looksLike, matchedToSample: res.matchedToSample };
  const done = (loadStore().menuPhotos ?? []).find((m) => m.propertyId === propertyId && m.sampleId === res.sampleId);
  const base = { scan, mayApply: can(user, "menu.update"), applied: done ? { id: done.id, at: done.at, by: done.by } : null };
  if (res.quality !== "ok" || !res.data) return { ok: true, review: { ...base, outlet: { text: "", outletId: null }, title: "", sections: [], diff: null, till: {}, highlight: [], margins: {} } };
  const d = res.data;
  const outletId = /mercado/i.test(d.outlet.value) ? MENU_OUTLET : null;
  const diff = diffMenuPhoto({ sections: d.sections, items: d.items.map((i) => ({ text: i.text, section: i.section, price: i.price.value, confidence: i.price.confidence })) }, await menuNow());
  const tills = tillPrices();
  const till: Record<string, number> = {};
  for (const p of diff.priceChanged) if (tills[p.itemId] !== undefined && Math.abs(tills[p.itemId] - p.to) >= 0.005) till[p.itemId] = tills[p.itemId];
  const highlight = [...diff.priceChanged.filter((p) => p.confidence < CHECK_BELOW).map((p) => p.key), ...diff.added.filter((a) => a.confidence < CHECK_BELOW || a.price === null).map((a) => a.key), ...diff.renamed.map((r) => r.key)];
  const unit = unitCostOf(propertyId);
  const margins: MenuReview["margins"] = {};
  for (const p of diff.priceChanged) {
    const recipe = itemById[p.itemId]?.recipe;
    if (!recipe) continue;
    const cost = Math.round(recipe.reduce((t, l) => t + l.qty * unit(l.ingredientId), 0) * 100) / 100;
    margins[p.itemId] = { cost, before: (p.from - cost) / p.from, after: (p.to - cost) / p.to };
  }
  return { ok: true, review: { ...base, outlet: { text: d.outlet.value, outletId }, title: d.title, sections: d.sections, diff, till, highlight, margins } };
}

/**
 * "Apply changes": the manager's authorisation. `choices` picks the menu's price or the till's for each price change, and
 * may skip any change; `renames` says whether a suggested rename is the same dish. Highlighted fields must be `checked`.
 */
export async function applyMenu(user: User, body: Record<string, unknown>, propertyId = homeHotel(user), opts: { at?: string; story?: string } = {}): Promise<Result<{ record: MenuPhotoRecord; newDishes: number }>> {
  if (!can(user, "menu.update")) return fail(403, "The F&B director or a restaurant manager applies menu changes.");
  const read = await readMenu(user, body, propertyId);
  if (!read.ok) return read;
  if ("wrongDocument" in read) return fail(400, "This photo is not a menu.");
  const rv = read.review;
  if (!rv.diff) return fail(400, "Tyll cannot read this photo. Take it again in good light.");
  if (rv.applied) return fail(409, `This menu was already applied (${rv.applied.id}).`);
  if (!rv.outlet.outletId) return fail(400, "Tyll costs Mercado's menu only in this demo.");
  const choices = (body.choices && typeof body.choices === "object" ? body.choices : {}) as Record<string, string>;
  const renames = (body.renames && typeof body.renames === "object" ? body.renames : {}) as Record<string, string>;
  const checked = new Set(Array.isArray(body.checked) ? (body.checked as unknown[]).map(String) : []);
  const missed = rv.highlight.filter((k) => !checked.has(k));
  if (missed.length) return fail(400, `Check the highlighted ${missed.length === 1 ? "field" : "fields"} first.`);
  const diff = rv.diff;
  const at = opts.at ?? new Date().toISOString();
  const unit = (g: string) => ingredientCostAt(g, DEMO_TODAY);
  const out = mutateStore((x) => {
    const s = x.menuSync!;
    const rec: MenuPhotoRecord = { id: `MP-${propertyId.toUpperCase()}-${String(nextNumber(x, `MP-${propertyId.toUpperCase()}`)).padStart(3, "0")}`, propertyId, outletId: rv.outlet.outletId!, sampleId: rv.scan.sampleId, image: rv.scan.image, uploaded: rv.scan.matchedToSample, at, by: user.id, role: user.role, title: rv.title, applied: { prices: [], added: [], removed: [], renamed: [] }, kept: [], checked: rv.highlight.length, ...(opts.story ? { story: opts.story } : {}) };
    for (const p of diff.priceChanged) {
      const c = choices[p.key] ?? "photo";
      if (c === "skip") continue;
      if (c === "till") { rec.kept.push({ itemId: p.itemId, name: p.name, till: rv.till[p.itemId] ?? p.from, menu: p.to }); continue; }
      s.prices[p.itemId] = p.to;
      if (rv.till[p.itemId] !== undefined) s.fromPhoto = { ...(s.fromPhoto ?? {}), [p.itemId]: { at, price: p.to, till: rv.till[p.itemId] } };
      rec.applied.prices.push({ itemId: p.itemId, name: p.name, from: p.from, to: p.to });
    }
    for (const r of diff.removed) {
      if (choices[r.key] === "skip") continue;
      s.archived[r.itemId] = { at: at.slice(0, 16), name: r.name };
      rec.applied.removed.push(r.name);
    }
    const added = [...diff.added];
    for (const r of diff.renamed) {
      if (renames[r.key] === "new") { added.push({ key: `new-${r.itemId}`, name: r.to, section: itemById[r.itemId]?.category ?? "Mains", price: r.price, confidence: r.confidence }); s.archived[r.itemId] = { at: at.slice(0, 16), name: r.from }; rec.applied.removed.push(r.from); continue; }
      if (renames[r.key] === "skip") continue;
      s.names = { ...(s.names ?? {}), [r.itemId]: r.to };
      rec.applied.renamed.push({ itemId: r.itemId, from: r.from, to: r.to });
    }
    const fresh: NewDish[] = [];
    for (const a of added) {
      if (choices[a.key] === "skip" || a.price === null) continue;
      const posId = photoPosId(a.name);
      if (s.newDishes.some((d) => d.posId === posId)) continue;
      const dept = "food" as const;
      const d: NewDish = { posId, name: a.name, dept, category: a.section, price: a.price, standardCost: standardCost(a.price, dept), suggestion: suggestRecipe(a.name, a.section, MENU_ITEMS, unit), status: "needs_recipe", source: "photo" };
      s.newDishes.push(d);
      fresh.push(d);
      rec.applied.added.push(a.name);
    }
    x.menuPhotos = [...(x.menuPhotos ?? []), rec];
    if (fresh.length) {
      notify(x, { to: peopleWith("prep.plan", propertyId, (u) => u.role === "chef" || u.role === "fnb_director"), type: "menu-new-dish", ref: `menu-photo-${rec.id}`, propertyId, from: user.id, title: `${fresh.length} new ${fresh.length === 1 ? "dish needs a recipe" : "dishes need a recipe"}`, body: `${fresh.map((d) => d.name).join(", ")}, from the new menu photographed by ${user.name}. Until the recipe is confirmed, ${fresh.length === 1 ? "it is" : "they are"} costed at a standard cost. Photograph the recipe card to add it.`, href: "/stock?tab=recipes&view=new" });
    }
    return { record: rec, newDishes: fresh.length };
  });
  return { ok: true, ...out };
}

export function menuPhotosFor(user: User, propertyId = homeHotel(user)) {
  if (!mayView(user)) return [];
  return (loadStore().menuPhotos ?? []).filter((m) => m.propertyId === propertyId).sort((a, b) => b.at.localeCompare(a.at));
}
