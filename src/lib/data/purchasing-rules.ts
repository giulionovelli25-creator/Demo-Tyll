// Demo purchasing rules. Each hotel sets its own approval thresholds and budget; nothing here is sent to a supplier.
import { ingredientCostAt } from "../domain/pricing";
import { groupSupplierName, ingredientById, propertyById, supplierById } from "./catalog";
import { decimalsOf } from "../domain/money";
import { approvalStepsFor, type ApprovalStep } from "../domain/procurement";

export interface ApprovalPolicy {
  /** Requests above this total (hotel currency) need accounting approval. 0 means every request. */
  accountingAbove: number;
  /** Requests above this total need the F&B director's approval. */
  fnbAbove: number;
  fnbLabel: string;
  /** Requests above this total also need a senior manager's sign-off. */
  managerAbove: number;
  managerLabel: string;
}

/** Demo policy. Every request goes to accounting; above the limit the general manager approves too. */
export const APPROVAL_POLICY: Record<string, ApprovalPolicy> = {
  lis: { accountingAbove: 0, fnbAbove: 2000, fnbLabel: "F&B director", managerAbove: 5000, managerLabel: "General manager" },
  // The demo group's hotels, each in its own currency.
  "sol-ber": { accountingAbove: 0, fnbAbove: 2000, fnbLabel: "F&B director", managerAbove: 5000, managerLabel: "General manager" },
  "sol-mct": { accountingAbove: 0, fnbAbove: 850, fnbLabel: "F&B director", managerAbove: 2100, managerLabel: "General manager" },
  "sol-dxb": { accountingAbove: 0, fnbAbove: 8000, fnbLabel: "F&B director", managerAbove: 20000, managerLabel: "General manager" },
};


/** A second supplier quoting for each category, at a fixed difference from the usual price. */
const ALTERNATIVES: Record<string, { id: string; name: string; factor: number; extraLead: number }> = {
  meat: { id: "meat-alt", name: "Talho Central", factor: 1.06, extraLead: 1 },
  sea: { id: "sea-alt", name: "Mar Azul Pescados", factor: 0.97, extraLead: 1 },
  produce: { id: "produce-alt", name: "Quinta Verde Direct", factor: 1.04, extraLead: 0 },
  bakery: { id: "bakery-alt", name: "Artisan Bread House", factor: 1.05, extraLead: 0 },
  dry: { id: "dry-alt", name: "Oasis Foodservice", factor: 0.98, extraLead: 1 },
  bev: { id: "bev-alt", name: "Ibéria Drinks Distribution", factor: 1.03, extraLead: 1 },
};

export interface Quote {
  supplierId: string;
  name: string;
  unitPrice: number;
  leadDays: number;
  usual: boolean;
}

/** Prices each supplier quotes for an ingredient, in the hotel's currency. The usual supplier comes first. */
export function quotesFor(ingredientId: string, propertyId: string, date: string): Quote[] {
  const g = ingredientById[ingredientId];
  // Prices to the currency's smallest unit: the cent, or the baisa in Muscat.
  const unit = 10 ** decimalsOf(propertyById[propertyId].currency);
  const base = Math.round(ingredientCostAt(ingredientId, date) * propertyById[propertyId].costFactor * unit) / unit;
  const out: Quote[] = [{ supplierId: g.supplierId, name: supplierById[g.supplierId].name, unitPrice: base, leadDays: g.leadDays, usual: true }];
  const alt = ALTERNATIVES[g.supplierId];
  if (alt) out.push({ supplierId: alt.id, name: supplierName(alt.id), unitPrice: Math.round(base * alt.factor * unit) / unit, leadDays: g.leadDays + alt.extraLead, usual: false });
  return out;
}

export const supplierName = (id: string) => groupSupplierName(id) ?? supplierById[id]?.name ?? Object.values(ALTERNATIVES).find((a) => a.id === id)?.name ?? id;

/** The approval steps a request of this size (net of VAT) needs at this hotel, in order. */
export function approvalSteps(propertyId: string, total: number): ApprovalStep[] {
  return approvalStepsFor(total, APPROVAL_POLICY[propertyId]);
}
