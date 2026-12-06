// Cost of sales, food and beverage, over the same 30 days as Bought against used: what the till sold, what it should have
// cost by the recipes, what was bought from suppliers and what was logged as waste, each as a share of sales. The actual
// cost of sales (opening stock, plus purchases, less closing stock) needs an approved full stock take at both ends of a
// month, so the page says so instead of guessing the stock at the start.
import { itemById, outletsOfProperty, propertyById } from "../data/catalog";
import { getDataset } from "../data/generate";
import { stockAreaOf } from "../data/locations";
import { allowedProperties, hasWholeProperty } from "../domain/access";
import { boughtUsedPeriod } from "../domain/bought-used";
import { qtyPerUnit } from "../domain/inventory";
import { ingredientCostAt } from "../domain/pricing";
import type { Dept, User } from "../types";
import { round2 } from "../util";
import { checkRows } from "./bought-used";
import type { Result } from "./purchasing";

export interface CostLine { dept: Dept; label: string; sales: number; recipeCost: number; bought: number; waste: number }
export interface CostOfSalesOut {
  from: string;
  to: string;
  currency: string;
  lines: CostLine[];
  total: Omit<CostLine, "dept" | "label">;
}

const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const LABEL: Record<Dept, string> = { food: "Food", beverage: "Beverage" };

export function costOfSales(user: User, propertyId: string): Result<CostOfSalesOut> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  if (!hasWholeProperty(user, propertyId)) return fail(403, "Cost of sales covers the whole hotel, so it needs access to every outlet.");
  const d = getDataset();
  const { from, to } = boughtUsedPeriod();
  const factor = propertyById[propertyId].costFactor;
  const rows = checkRows(propertyId);
  const cost = new Map(rows.map((r) => [r.ingredientId, r.unitCost]));
  const unitCost = (id: string) => cost.get(id) ?? ingredientCostAt(id, to) * factor;
  const outlets = new Set(outletsOfProperty(propertyId).map((o) => o.id));
  const blank = (): Omit<CostLine, "dept" | "label"> => ({ sales: 0, recipeCost: 0, bought: 0, waste: 0 });
  const by: Record<Dept, Omit<CostLine, "dept" | "label">> = { food: blank(), beverage: blank() };
  for (const r of d.dayItems) {
    if (!outlets.has(r.outletId) || r.date < from || r.date > to) continue;
    const item = itemById[r.itemId];
    if (!item) continue;
    const line = by[item.dept];
    line.sales += r.gross - r.comps - r.discounts - r.refunds;
    // Complimentary items use stock too, so they are costed with the rest.
    line.recipeCost += item.recipe
      ? item.recipe.reduce((s, l) => s + qtyPerUnit(l.qty, r.itemId, l.ingredientId, r.date) * r.units * unitCost(l.ingredientId), 0)
      : (item.standardCost ?? 0) * factor * r.units;
  }
  for (const r of rows) {
    const area = stockAreaOf(r.ingredientId);
    if (area === "inventory") continue;
    const dept: Dept = area === "drinks" ? "beverage" : "food";
    by[dept].bought += r.boughtValue;
    by[dept].waste += r.waste * r.unitCost;
  }
  const lines = (Object.keys(by) as Dept[]).map((dept) => ({ dept, label: LABEL[dept], sales: round2(by[dept].sales), recipeCost: round2(by[dept].recipeCost), bought: round2(by[dept].bought), waste: round2(by[dept].waste) }));
  const total = { sales: round2(lines.reduce((s, l) => s + l.sales, 0)), recipeCost: round2(lines.reduce((s, l) => s + l.recipeCost, 0)), bought: round2(lines.reduce((s, l) => s + l.bought, 0)), waste: round2(lines.reduce((s, l) => s + l.waste, 0)) };
  return { ok: true, from, to, currency: propertyById[propertyId].currency, lines, total };
}
