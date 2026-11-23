// A recipe card read into a costed recipe. Pure rules, tested in photo-capture.test.ts: each line is matched to a stock
// item or a house sub-recipe by written words (English, Portuguese, Arabic), converted to the stock unit by a written rule,
// divided by the portions, with a yield where the card uses the whole product. Anything uncertain is highlighted for the
// chef: a hard to read quantity, no match, a vague amount ("a handful"), "to taste", a yield. Nothing is guessed silently.
import { ingredientById } from "../data/catalog";
import type { RecipeLine } from "../types";
import { convert, normUnit, yieldFor } from "./units";
import { matchItem } from "./requisitions";
import { likeness } from "./menu-photo";

/** A house sub-recipe (a sauce, a dough): its own lines for the batch it makes, used as one line in a dish. */
export interface SubRecipe { id: string; name: string; yieldQty: number; yieldUnit: "kg" | "l"; lines: RecipeLine[]; by: string; at: string; fromPhoto?: string; story?: string }

export type Flag = "qty" | "item" | "vague" | "to_taste" | "yield" | "conversion";
export interface CardLine { text: string; qty: { value: number | null; confidence: number }; unit: string }

export interface ReadLine {
  key: string;
  text: string;
  kind: "item" | "sub" | "none";
  ingredientId: string | null;
  subId: string | null;
  /** For the target: per plate for a dish, for the whole batch for a sub-recipe. In the item's stock unit (kg for a sub-recipe). */
  qty: number | null;
  unit: string;
  rule?: string;
  yield?: { share: number; text: string };
  flags: Flag[];
  /** Left out of the cost: "to taste", or an item the chef chose not to count. */
  leftOut: boolean;
}

/** Sauces are measured by volume on cards and costed by weight: one written rule. */
export const SAUCE_RULE = "1 ml of sauce is about 1 g";

/** Matches a sub-recipe by its name in the line ("60 ml lemon butter sauce"). */
export function matchSub(text: string, subs: readonly SubRecipe[]): SubRecipe | null {
  const t = text.toLowerCase();
  return subs.find((s) => t.includes(s.name.toLowerCase())) ?? subs.find((s) => likeness(s.name, text) >= 0.6) ?? null;
}

/** Reads each card line for a target that serves `divisor` plates from what the card makes (1 for a sub-recipe batch). */
export function readLines(lines: readonly CardLine[], subs: readonly SubRecipe[], divisor: number): ReadLine[] {
  return lines.map((l, i) => {
    const key = `r${i}`;
    const flags: Flag[] = [];
    if (l.qty.confidence < 0.8) flags.push("qty");
    const unit = normUnit(l.unit);
    const sub = matchSub(l.text, subs);
    if (sub) {
      // Written in ml or g, costed per kg of the batch.
      const kg = l.qty.value === null ? null : unit === "ml" || unit === "g" ? l.qty.value / 1000 : unit === "kg" || unit === "l" ? l.qty.value : null;
      if (kg === null) flags.push("conversion");
      return { key, text: l.text, kind: "sub", ingredientId: null, subId: sub.id, qty: kg === null ? null : round(kg / divisor), unit: "kg", ...(unit === "ml" ? { rule: SAUCE_RULE } : {}), flags, leftOut: false };
    }
    const m = matchItem(l.text);
    if (!m) {
      if (unit === "to taste") return { key, text: l.text, kind: "none", ingredientId: null, subId: null, qty: null, unit: "", flags: [...flags, "to_taste"], leftOut: true };
      return { key, text: l.text, kind: "none", ingredientId: null, subId: null, qty: null, unit: "", flags: [...flags, "item"], leftOut: false };
    }
    if (unit === "whole") {
      // "1 whole sea bass (about 600 g)": the weight bought, then the usable share of the stock item.
      const y = yieldFor(m.ingredientId);
      flags.push("yield");
      const usable = l.qty.value !== null && y ? l.qty.value * y.share : null;
      return { key, text: l.text, kind: "item", ingredientId: m.ingredientId, subId: null, qty: usable === null ? null : round(usable / divisor), unit: ingredientById[m.ingredientId].unit, ...(y ? { yield: { share: y.share, text: y.text } } : {}), flags, leftOut: false };
    }
    const c = convert(m.ingredientId, l.qty.value, unit === "q.b." ? "to taste" : l.unit);
    if (c.why === "vague") flags.push("vague");
    if (c.why === "to_taste") flags.push("to_taste");
    if (c.why === "no_rule") flags.push("conversion");
    return { key, text: l.text, kind: "item", ingredientId: m.ingredientId, subId: null, qty: c.qty === null ? null : round(c.qty / divisor), unit: c.unit, ...(c.rule ? { rule: c.rule } : {}), flags, leftOut: c.why === "to_taste" };
  });
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/** Cost of one kg of a sub-recipe at today's ingredient prices. */
export const subCostPerKg = (s: SubRecipe, unitCost: (g: string) => number) => s.lines.reduce((t, l) => t + l.qty * unitCost(l.ingredientId), 0) / s.yieldQty;

/**
 * The recipe saved for the dish: its own items, plus each sub-recipe expanded into its ingredients for the amount used,
 * so stock and every existing cost figure read it as an ordinary recipe. The same item from two lines is added together.
 */
export function expand(lines: readonly { ingredientId?: string | null; subId?: string | null; qty: number }[], subs: readonly SubRecipe[]): RecipeLine[] {
  const out = new Map<string, number>();
  const add = (g: string, q: number) => out.set(g, (out.get(g) ?? 0) + q);
  for (const l of lines) {
    if (l.ingredientId) add(l.ingredientId, l.qty);
    else if (l.subId) { const s = subs.find((x) => x.id === l.subId); if (s) for (const x of s.lines) add(x.ingredientId, (x.qty / s.yieldQty) * l.qty); }
  }
  return [...out].map(([ingredientId, qty]) => ({ ingredientId, qty: round(qty) })).filter((l) => l.qty > 0);
}

export function costOf(lines: readonly { ingredientId?: string | null; subId?: string | null; qty: number }[], subs: readonly SubRecipe[], unitCost: (g: string) => number) {
  return Math.round(expand(lines, subs).reduce((t, l) => t + l.qty * unitCost(l.ingredientId), 0) * 100) / 100;
}

/** Pieces on a plate, from the dish's name ("Pastel de nata, two pieces"). One when the name does not say. */
export function piecesOnPlate(name: string): number {
  const m = name.toLowerCase().match(/\b(two|three|four|2|3|4)\s+(pieces|pcs|un)/);
  if (!m) return 1;
  return ({ two: 2, three: 3, four: 4 } as Record<string, number>)[m[1]] ?? Number(m[1]);
}
