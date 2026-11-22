// "Margin alert": when a confirmed price change raises an ingredient's cost, every recipe using it is worked out again
// at the new price. A dish whose margin falls by more than the threshold gets one alert, with four options and what each
// does to the margin. Pure rules; the decision is always a person's.
import type { RecipeLine } from "../types";
import { round2 } from "../util";

export const DEFAULT_THRESHOLD = 3;
/** Rises on the same dish within this many days are one alert. */
export const GROUP_DAYS = 7;

export type MarginOption = "raise_price" | "switch_supplier" | "adjust_portion" | "accept";
export const OPTION_LABEL: Record<MarginOption, string> = { raise_price: "Raise selling price", switch_supplier: "Switch supplier", adjust_portion: "Adjust portion", accept: "Accept" };

export const costOf = (recipe: RecipeLine[], unit: (g: string) => number) => recipe.reduce((t, l) => t + l.qty * unit(l.ingredientId), 0);
/** Gross margin as a share of the selling price. */
export const marginOf = (price: number, cost: number) => (price > 0 ? (price - cost) / price : 0);
export const points = (a: number, b: number) => Math.round((a - b) * 1000) / 10;

export interface DishEffect { itemId: string; price: number; costBefore: number; costAfter: number; marginBefore: number; marginAfter: number; drop: number; unitsPerMonth: number; monthlyImpact: number }

/** What one ingredient's new price does to a dish. */
export function dishEffect(itemId: string, price: number, recipe: RecipeLine[], unitBefore: (g: string) => number, unitAfter: (g: string) => number, unitsPerMonth: number): DishEffect {
  const costBefore = costOf(recipe, unitBefore), costAfter = costOf(recipe, unitAfter);
  const marginBefore = marginOf(price, costBefore), marginAfter = marginOf(price, costAfter);
  return { itemId, price, costBefore: round2(costBefore), costAfter: round2(costAfter), marginBefore, marginAfter, drop: points(marginBefore, marginAfter), unitsPerMonth, monthlyImpact: round2((costAfter - costBefore) * unitsPerMonth) };
}

export const alerts = (e: DishEffect, threshold = DEFAULT_THRESHOLD) => e.drop >= threshold - 1e-9;

export interface OptionEffect { option: MarginOption; margin: number; detail: string; value?: number }

/**
 * The four options with the margin each leaves:
 * - raise selling price: the price that brings the margin back, rounded up to the next 50 cents;
 * - switch supplier: the catalogue's other supplier for the ingredient, at its agreed price;
 * - adjust portion: the portion of the ingredient that brings the cost back, rounded to 5 g;
 * - accept: the new margin.
 */
export function optionEffects(e: DishEffect, recipe: RecipeLine[], ingredientId: string, unitAfter: (g: string) => number, alternative: { supplier: string; price: number; terms: string } | null): OptionEffect[] {
  const target = e.marginBefore;
  const newPrice = Math.ceil((e.costAfter / (1 - target)) * 2) / 2;
  const line = recipe.find((l) => l.ingredientId === ingredientId);
  const out: OptionEffect[] = [{ option: "raise_price", margin: marginOf(newPrice, e.costAfter), value: newPrice, detail: `€${e.price.toFixed(2)} to €${newPrice.toFixed(2)}` }];
  if (alternative) {
    const cost = costOf(recipe, (g) => (g === ingredientId ? alternative.price : unitAfter(g)));
    out.push({ option: "switch_supplier", margin: marginOf(e.price, cost), value: alternative.price, detail: `${alternative.supplier} at €${alternative.price.toFixed(2)}, ${alternative.terms}` });
  }
  if (line) {
    const other = e.costAfter - line.qty * unitAfter(ingredientId);
    const allowed = Math.max(0, e.costBefore - other) / unitAfter(ingredientId);
    const portion = Math.floor(allowed * 200 + 1e-9) / 200;
    out.push({ option: "adjust_portion", margin: marginOf(e.price, other + portion * unitAfter(ingredientId)), value: portion, detail: `${Math.round(line.qty * 1000)} g to ${Math.round(portion * 1000)} g` });
  }
  out.push({ option: "accept", margin: e.marginAfter, detail: `Keep the price and the recipe` });
  return out;
}

/** Whether a new rise joins an open alert on the same dish: within the grouping window. */
export const groupsWith = (openedOn: string, on: string) => Math.abs(Date.parse(on) - Date.parse(openedOn)) <= GROUP_DAYS * 86400000;
