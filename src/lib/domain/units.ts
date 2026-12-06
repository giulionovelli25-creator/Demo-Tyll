// Written conversion rules from the units people write (on a requisition slip, a recipe card) to the unit an item is
// stocked in. Every rule is a fixed number written here, shown on screen beside the converted quantity. Nothing is
// guessed: an amount with no rule, or a vague one ("a handful", "to taste"), is highlighted for a person to confirm.
import { MENU_ITEMS, ingredientById } from "../data/catalog";
import { orderPack } from "./inventory";

/** How a written unit converts, for one stock item or for any item stocked in a given unit. */
export interface UnitRule {
  /** The written unit, lower case, singular: "kg", "g", "tbsp", "bunch", "bottle", "handful"... */
  from: string;
  /** The stock item it applies to, or every item stocked in `toUnit`. */
  ingredientId?: string;
  toUnit: "kg" | "l" | "each";
  /** Stock units in one written unit. */
  factor: number;
  /** In words, for the screen: "1 kg of lemons is about 8 lemons". */
  text: string;
  /** A rule of thumb rather than a measure: the converted amount must be confirmed by a person. */
  vague?: boolean;
}

/** Words people write for each unit, in English, Portuguese and Arabic, mapped to the unit used in the rules. */
export const UNIT_WORDS: Record<string, string> = {
  kg: "kg", kilo: "kg", kilos: "kg", kgs: "kg", quilo: "kg", quilos: "kg", "كغ": "kg", "كيلو": "kg",
  g: "g", gr: "g", grams: "g", gramas: "g", "غ": "g", "غرام": "g",
  l: "l", lt: "l", litre: "l", litres: "l", liter: "l", litro: "l", litros: "l", "لتر": "l",
  ml: "ml", "مل": "ml",
  cl: "cl",
  tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", "colher de sopa": "tbsp", "colheres de sopa": "tbsp", "ملعقة كبيرة": "tbsp",
  tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp", "colher de chá": "tsp", "ملعقة صغيرة": "tsp",
  cup: "cup", cups: "cup", "chávena": "cup", "كوب": "cup",
  bunch: "bunch", bunches: "bunch", "molho": "bunch", "ربطة": "bunch",
  handful: "handful", "punhado": "handful", "حفنة": "handful",
  pinch: "pinch", "pitada": "pinch", "رشة": "pinch",
  bottle: "bottle", bottles: "bottle", btl: "bottle", btls: "bottle", "garrafa": "bottle", "garrafas": "bottle", "زجاجة": "bottle",
  piece: "each", pieces: "each", pc: "each", pcs: "each", x: "each", each: "each", unit: "each", units: "each", "unidade": "each", "unidades": "each", "حبة": "each",
  whole: "whole", "inteiro": "whole", "inteira": "whole",
  "to taste": "to taste", "q.b.": "to taste", "qb": "to taste", "حسب الرغبة": "to taste",
};

export const normUnit = (written: string) => UNIT_WORDS[written.trim().toLowerCase()] ?? written.trim().toLowerCase();

/** The hotel's written rules. Generic metric rules first, then item rules (an item rule wins). */
export const UNIT_RULES: UnitRule[] = [
  { from: "g", toUnit: "kg", factor: 0.001, text: "1,000 g is 1 kg" },
  { from: "ml", toUnit: "l", factor: 0.001, text: "1,000 ml is 1 L" },
  { from: "cl", toUnit: "l", factor: 0.01, text: "100 cl is 1 L" },
  { from: "tbsp", toUnit: "l", factor: 0.015, text: "1 tablespoon is 15 ml" },
  { from: "tsp", toUnit: "l", factor: 0.005, text: "1 teaspoon is 5 ml" },
  { from: "cup", toUnit: "l", factor: 0.24, text: "1 cup is 240 ml" },
  { from: "tbsp", toUnit: "kg", factor: 0.015, text: "1 tablespoon is about 15 g" },
  { from: "tsp", toUnit: "kg", factor: 0.005, text: "1 teaspoon is about 5 g" },
  // Item rules: weights of a written measure of one item, and bottles.
  { from: "tbsp", ingredientId: "butter", toUnit: "kg", factor: 0.014, text: "1 tablespoon of butter is 14 g" },
  { from: "cup", ingredientId: "flour", toUnit: "kg", factor: 0.125, text: "1 cup of flour is 125 g" },
  { from: "cup", ingredientId: "sugar", toUnit: "kg", factor: 0.2, text: "1 cup of sugar is 200 g" },
  { from: "bunch", ingredientId: "herbs", toUnit: "kg", factor: 0.05, text: "1 bunch of herbs is about 50 g" },
  { from: "handful", ingredientId: "herbs", toUnit: "kg", factor: 0.01, text: "A handful of herbs is about 10 g", vague: true },
  { from: "pinch", toUnit: "kg", factor: 0.0005, text: "A pinch is about 0.5 g", vague: true },
  { from: "kg", ingredientId: "lemon", toUnit: "each", factor: 8, text: "1 kg of lemons is about 8 lemons" },
  { from: "kg", ingredientId: "lime", toUnit: "each", factor: 12, text: "1 kg of limes is about 12 limes" },
  { from: "bottle", ingredientId: "gin", toUnit: "l", factor: 0.7, text: "1 bottle of house gin is 70 cl" },
  { from: "bottle", ingredientId: "wine", toUnit: "l", factor: 0.75, text: "1 bottle of house wine is 75 cl" },
  { from: "bottle", ingredientId: "rum", toUnit: "l", factor: 1, text: "1 bottle of white rum is 1 L" },
  { from: "bottle", ingredientId: "vodka", toUnit: "l", factor: 1, text: "1 bottle of vodka is 1 L" },
  { from: "bottle", ingredientId: "tonic", toUnit: "each", factor: 1, text: "Tonic is stocked by the bottle" },
  { from: "bottle", ingredientId: "oliveoil", toUnit: "l", factor: 0.75, text: "1 bottle of olive oil is 75 cl" },
];

export interface Converted {
  /** In the item's stock unit, rounded to what can be counted. Null when no rule applies or the amount is "to taste". */
  qty: number | null;
  unit: "kg" | "l" | "each";
  /** The rule used, in words. Absent when the written unit is already the stock unit. */
  rule?: string;
  /** Must be confirmed by a person: a rule of thumb, "to taste", or no rule at all. */
  confirm: boolean;
  why?: "vague" | "to_taste" | "no_rule";
}

const round = (n: number, unit: string) => (unit === "each" ? Math.round(n * 100) / 100 : Math.round(n * 10000) / 10000);

/** Converts a written amount of one stock item to its stock unit. */
export function convert(ingredientId: string, qty: number | null, written: string, rules: readonly UnitRule[] = UNIT_RULES): Converted {
  const unit = ingredientById[ingredientId].unit;
  const from = normUnit(written);
  if (from === "to taste") return { qty: null, unit, confirm: true, why: "to_taste" };
  if (qty === null || !Number.isFinite(qty)) {
    // "A handful of parsley" is written with no number: one of the unit.
    if (from === "handful" || from === "pinch" || from === "bunch") return convert(ingredientId, 1, written, rules);
    return { qty: null, unit, confirm: true, why: "no_rule" };
  }
  if (from === unit) return { qty: round(qty, unit), unit, confirm: false };
  const rule = rules.find((r) => r.from === from && r.ingredientId === ingredientId) ?? rules.find((r) => r.from === from && !r.ingredientId && r.toUnit === unit);
  if (!rule) return { qty: null, unit, confirm: true, why: "no_rule" };
  return { qty: round(qty * rule.factor, unit), unit, rule: rule.text, confirm: !!rule.vague, ...(rule.vague ? { why: "vague" as const } : {}) };
}

/** Usable part of a bought item after trimming, for recipes written with the whole product (whole fish to fillet). */
export interface YieldRule { ingredientId: string; written: string; share: number; text: string }
export const YIELD_RULES: YieldRule[] = [
  { ingredientId: "hammour", written: "whole", share: 0.45, text: "A whole sea bass gives about 45% fillet" },
  { ingredientId: "salmon", written: "whole", share: 0.55, text: "A whole salmon gives about 55% fillet" },
];
export const yieldFor = (ingredientId: string) => YIELD_RULES.find((y) => y.ingredientId === ingredientId);

// ---- From the supplier's pack to the recipe -----------------------------------------------------------------------

const LIQUID_PACKS: Record<string, { size: number; label: string }> = {
  wine: { size: 9, label: "Case of 12 × 75 cl" }, rum: { size: 6, label: "Case of 6 × 1 L" }, vodka: { size: 6, label: "Case of 6 × 1 L" }, liqueur: { size: 6, label: "Case of 6 × 1 L" },
  cream: { size: 6, label: "Case of 6 × 1 L" }, milk: { size: 12, label: "Case of 12 × 1 L" }, soda: { size: 6, label: "Case of 24 × 25 cl" }, beerkeg: { size: 30, label: "Keg of 30 L" },
  stock: { size: 5, label: "Case of 5 × 1 L" }, oil: { size: 10, label: "Drum of 10 L" }, oliveoil: { size: 5, label: "Tin of 5 L" }, chem: { size: 5, label: "Can of 5 L" },
};

/** The pack an item is bought in: its size in stock units and the label printed on the catalogue. */
export function packOf(ingredientId: string): { size: number; label: string } {
  const g = ingredientById[ingredientId];
  if (LIQUID_PACKS[g.id]) return LIQUID_PACKS[g.id];
  if (g.unit === "each") return { size: g.packSize, label: `Case of ${g.packSize}` };
  const n = orderPack(g);
  return { size: n, label: n === 1 ? "Per kg" : n < 1 ? `Pack of ${Math.round(n * 1000)} g` : `Pack of ${n} kg` };
}

export interface UnitChain {
  /** How it is bought, and what one pack holds in stock units: "1 case = 12 × 75 cl = 9 L". */
  bought: string;
  /** The unit stock is counted and valued in. */
  stock: string;
  /** The unit recipes use, with the conversion from the stock unit. */
  recipe: string;
  /** One dish that uses it, in recipe units, when there is one. */
  example: string | null;
  /** The hotel's written rules for this item, such as "1 bottle of house wine is 75 cl". */
  written: string[];
}

const STOCK_WORD = { kg: "kilograms (kg)", l: "litres (L)", each: "units" } as const;
const SHORT = { kg: "kg", l: "L", each: "units" } as const;
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

/** The chain from the supplier's pack to the recipe, for one item. */
export function unitChain(ingredientId: string, pack = packOf(ingredientId)): UnitChain {
  const g = ingredientById[ingredientId];
  const noun = pack.label.split(" ")[0].toLowerCase();
  const inner = /(\d+)\s*×\s*(\d+(?:\.\d+)?\s*(?:cl|ml|L))/.exec(pack.label);
  const bought = pack.label === "Per kg"
    ? "By the kilogram"
    : g.unit === "each"
      ? `1 ${noun} = ${num(pack.size)} units`
      : inner
        ? `1 ${noun} = ${inner[1]} × ${inner[2]} = ${num(pack.size)} ${SHORT[g.unit]}`
        : pack.label;
  const recipe = g.unit === "kg" ? "grams, 1 kg = 1,000 g" : g.unit === "l" ? "millilitres, 1 L = 1,000 ml" : "units, as counted";
  const dish = MENU_ITEMS.find((m) => m.recipe?.some((l) => l.ingredientId === ingredientId));
  const line = dish?.recipe?.find((l) => l.ingredientId === ingredientId);
  const example = dish && line ? `${dish.name}: ${g.unit === "each" ? num(line.qty) : `${num(line.qty * 1000)} ${g.unit === "kg" ? "g" : "ml"}`} a portion` : null;
  // The hotel's own written rules for this item (bottles, cups, bunches), as used on requisition slips and recipe cards.
  const written = UNIT_RULES.filter((r) => r.ingredientId === ingredientId).map((r) => r.text);
  return { bought, stock: STOCK_WORD[g.unit], recipe, example, written };
}
