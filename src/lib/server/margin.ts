// "Margin alert": a confirmed price rise (a WhatsApp change applied, a delivery note or an invoice confirmed) is worked
// through every recipe that uses the ingredient, at the new price. A dish whose margin falls by more than the threshold
// gets one alert for the F&B director and head chef, with four options and what each leaves. Rises on the same dish within
// a week are one alert. The decision is always a person's, recorded with who and when; a new selling price is a
// recommendation to change in the till, never changed by Tyll.
import { MENU_ITEMS, USERS, ingredientById, itemById, outletById, propertyById } from "../data/catalog";
import { getDataset } from "../data/generate";
import { allowedProperties, can, homeHotel } from "../domain/access";
import { DEFAULT_THRESHOLD, OPTION_LABEL, alerts, dishEffect, groupsWith, optionEffects, type DishEffect, type MarginOption, type OptionEffect } from "../domain/margin-alerts";
import { basePriceAt } from "../domain/pricing";
import type { User } from "../types";
import { DEMO_TODAY, addDays, round2 } from "../util";
import { priceTable } from "./ingredient-prices";
import { notify, resolve } from "./notify";
import { catalogueFor, settingsOf, supplierAccount } from "./procurement";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";
import type { Result } from "./purchasing";

const fail = (status: number, error: string) => ({ ok: false as const, status, error });

export interface PriceChange { ingredientId: string; from: number; to: number; at: string; source: string; ref: string; by: string }

export interface MarginAlert {
  id: string;
  propertyId: string;
  itemId: string;
  openedAt: string;
  causes: PriceChange[];
  effect: DishEffect;
  status: "open" | "decided";
  decision?: { option: MarginOption; at: string; by: string; detail: string; margin: number };
}

/** The threshold in margin points, set by the F&B director in Settings > Purchasing. */
export const thresholdOf = (propertyId: string, s?: Shape) => settingsOf(propertyId, s).marginAlertPts ?? DEFAULT_THRESHOLD;

/** Portions sold in the last 30 days at the hotel, the basis of the monthly impact. */
function soldPerMonth(propertyId: string): Map<string, number> {
  const from = addDays(DEMO_TODAY, -30);
  const out = new Map<string, number>();
  for (const d of getDataset().dayItems) if (d.date >= from && d.date < DEMO_TODAY && outletById[d.outletId]?.propertyId === propertyId) out.set(d.itemId, (out.get(d.itemId) ?? 0) + d.units);
  return out;
}

const dishPrice = (s: Shape, itemId: string) => s.menuSync?.prices[itemId] ?? basePriceAt(itemId, DEMO_TODAY);

/** The effect on a dish of the price changes listed (all of them, from their first "from" to their last "to"). */
function effectFor(s: Shape, propertyId: string, itemId: string, changes: PriceChange[]): DishEffect | null {
  const recipe = itemById[itemId]?.recipe;
  if (!recipe) return null;
  const table = new Map(priceTable(s, propertyId).map((p) => [p.ingredientId, p.effective]));
  const before = new Map<string, number>(), after = new Map<string, number>();
  for (const c of [...changes].sort((a, b) => a.at.localeCompare(b.at))) {
    if (!before.has(c.ingredientId)) before.set(c.ingredientId, c.from);
    after.set(c.ingredientId, c.to);
  }
  const unit = (m: Map<string, number>) => (g: string) => m.get(g) ?? table.get(g) ?? 0;
  return dishEffect(itemId, dishPrice(s, itemId), recipe, unit(before), unit(after), soldPerMonth(propertyId).get(itemId) ?? 0);
}

/** Called inside a store change when a person confirms a new price. Opens or updates margin alerts. */
export function onPriceChange(x: Shape, c: PriceChange, propertyId = "lis") {
  if (c.to <= c.from + 1e-9) {
    x.priceChanges = [...(x.priceChanges ?? []), c];
    return;
  }
  x.priceChanges = [...(x.priceChanges ?? []), c];
  x.marginAlerts ??= [];
  const threshold = thresholdOf(propertyId, x);
  const dishes = MENU_ITEMS.filter((m) => m.recipe?.some((l) => l.ingredientId === c.ingredientId) && !x.menuSync?.archived[m.id]);
  for (const m of dishes) {
    // The rises on this dish's ingredients within the grouping window, so two small ones become one alert.
    const recent = (x.priceChanges ?? []).filter((p) => p.to > p.from && m.recipe!.some((l) => l.ingredientId === p.ingredientId) && groupsWith(p.at.slice(0, 10), c.at.slice(0, 10)));
    const open = x.marginAlerts.find((a) => a.itemId === m.id && a.status === "open" && groupsWith(a.openedAt.slice(0, 10), c.at.slice(0, 10)));
    const effect = effectFor(x, propertyId, m.id, recent);
    if (!effect) continue;
    if (open) { open.causes = recent; open.effect = effect; continue; }
    if (!alerts(effect, threshold)) continue;
    const a: MarginAlert = { id: `MA-${m.id}-${c.at.slice(0, 10)}`, propertyId, itemId: m.id, openedAt: c.at, causes: recent, effect, status: "open" };
    x.marginAlerts.push(a);
    const to = USERS.filter((u) => (u.role === "fnb_director" || u.role === "chef") && allowedProperties(u).includes(propertyId));
    notify(x, { to, type: "margin-alert", ref: a.id, propertyId, from: c.by, title: `Margin alert: ${itemById[m.id].name} down ${effect.drop.toFixed(1)} points`, body: `${ingredientById[c.ingredientId].name} now €${c.to.toFixed(2)}, was €${c.from.toFixed(2)}. About €${Math.round(effect.monthlyImpact)} a month at current sales.`, href: `/alerts?margin=${a.id}` });
  }
}

export interface MarginAlertView extends MarginAlert { name: string; options: OptionEffect[]; mayDecide: boolean; threshold: number; currency: string }

function view(s: Shape, a: MarginAlert, user: User): MarginAlertView {
  const main = [...a.causes].sort((p, q) => (q.to - q.from) - (p.to - p.from))[0];
  const recipe = itemById[a.itemId].recipe ?? [];
  const alt = catalogueFor(a.propertyId, main.ingredientId, s).find((l) => !l.preferred);
  const acct = alt ? supplierAccount(a.propertyId, alt.supplierId, s) : undefined;
  const table = new Map(priceTable(s, a.propertyId).map((p) => [p.ingredientId, p.effective]));
  const after = (g: string) => a.causes.filter((c) => c.ingredientId === g).at(-1)?.to ?? table.get(g) ?? 0;
  const options = optionEffects(a.effect, recipe, main.ingredientId, after, alt && acct ? { supplier: acct.name, price: alt.agreedPrice, terms: `delivers ${acct.deliveryDays.length} days a week, ${acct.paymentTerms}` } : null);
  return { ...a, name: itemById[a.itemId].name, options, mayDecide: can(user, "purchase.approveFnb"), threshold: thresholdOf(a.propertyId, s), currency: propertyById[a.propertyId].currency };
}

const sees = (user: User) => can(user, "purchase.approveFnb") || can(user, "prep.plan") || can(user, "stock.editPrices");

export function marginAlertsFor(user: User, propertyId = homeHotel(user)): Result<{ alerts: MarginAlertView[]; threshold: number; mayDecide: boolean }> {
  if (!sees(user) || !allowedProperties(user).includes(propertyId)) return fail(403, "Margin alerts go to the F&B director and the head chef.");
  const s = loadStore();
  const list = (s.marginAlerts ?? []).filter((a) => a.propertyId === propertyId).sort((a, b) => Number(a.status === "decided") - Number(b.status === "decided") || b.effect.drop - a.effect.drop);
  return { ok: true, alerts: list.map((a) => view(s, a, user)), threshold: thresholdOf(propertyId, s), mayDecide: can(user, "purchase.approveFnb") };
}

/** The F&B director records the decision. A new selling price is a recommendation for the till; switching supplier makes
 * the catalogue's alternative the preferred supplier for the ingredient. */
export function decideMarginAlert(user: User, body: Record<string, unknown>): Result<{ alert: MarginAlertView }> {
  if (!can(user, "purchase.approveFnb")) return fail(403, "The F&B director records the decision.");
  const id = String(body.id ?? "");
  const option = (Object.keys(OPTION_LABEL) as MarginOption[]).find((o) => o === body.option);
  if (!option) return fail(400, "Choose an option.");
  const s0 = loadStore();
  const a0 = s0.marginAlerts?.find((a) => a.id === id);
  if (!a0 || !allowedProperties(user).includes(a0.propertyId)) return fail(404, "This margin alert is not available.");
  if (a0.status !== "open") return fail(409, "A decision is already recorded.");
  const v = view(s0, a0, user);
  const eff = v.options.find((o) => o.option === option);
  if (!eff) return fail(409, "This option is not available for the dish.");
  const at = new Date().toISOString();
  const main = [...a0.causes].sort((p, q) => (q.to - q.from) - (p.to - p.from))[0];
  const detail = option === "raise_price" ? `Recommended: change ${v.name} to €${eff.value!.toFixed(2)} in the till. Tyll does not change the till.`
    : option === "switch_supplier" ? `${eff.detail}. Next orders of ${ingredientById[main.ingredientId].name} go to this supplier.`
    : option === "adjust_portion" ? `${ingredientById[main.ingredientId].name} ${eff.detail}. Update the recipe card in the kitchen.`
    : `Margin accepted at ${(eff.margin * 100).toFixed(1)}%.`;
  const out = mutateStore((x) => {
    const a = x.marginAlerts!.find((z) => z.id === id)!;
    if (a.status !== "open") return null;
    a.status = "decided";
    a.decision = { option, at, by: user.id, detail, margin: round2(eff.margin * 1000) / 1000 };
    if (option === "switch_supplier" && x.procurement) {
      const alt = x.procurement.catalogue.find((c) => c.propertyId === a.propertyId && c.ingredientId === main.ingredientId && !c.preferred);
      if (alt) for (const c of x.procurement.catalogue) if (c.propertyId === a.propertyId && c.ingredientId === main.ingredientId) c.preferred = c.supplierId === alt.supplierId;
    }
    resolve(x, "margin-alert", a.id);
    return a;
  });
  if (!out) return fail(409, "A decision is already recorded.");
  return { ok: true, alert: view(loadStore(), out, user) };
}

/** The F&B director sets the threshold, in margin points, from 1 to 15. */
export function saveThreshold(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Result<{ threshold: number }> {
  if (!can(user, "purchase.approveFnb")) return fail(403, "The F&B director sets the margin alert threshold.");
  const v = Number(body.threshold);
  if (!Number.isFinite(v) || v < 1 || v > 15) return fail(400, "Enter a threshold from 1 to 15 points.");
  mutateStore((x) => {
    x.procurement!.settings[propertyId] = { ...settingsOf(propertyId, x), marginAlertPts: Math.round(v * 10) / 10 };
  });
  return { ok: true, threshold: Math.round(v * 10) / 10 };
}

