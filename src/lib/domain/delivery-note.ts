// What a delivery note shows against the purchase order and the supplier's invoice: each "Difference" with its type and
// its value in euros. Pure rules, tested in three-features.test.ts.
import { round2 } from "../util";

export type DifferenceType = "short_delivery" | "missing_item" | "substitution" | "extra_item" | "price_above_agreed" | "short_weight" | "damaged";
export const DIFFERENCE_LABEL: Record<DifferenceType, string> = {
  short_delivery: "Short delivery", missing_item: "Missing item", substitution: "Substitution", extra_item: "Extra item", price_above_agreed: "Price above agreed",
  short_weight: "Short weight", damaged: "Damaged",
};

/** A shortfall on the scale under this share of the weight on the note is ordinary variation, not a difference. */
export const SHORT_WEIGHT_TOLERANCE = 0.02;

/** What the receiving photos showed on one line: the weight on the scale, damaged goods and what was done with them. */
export interface LineChecks { scale?: { weight: number }; damage?: { qty: number; outcome: "accept" | "reject" | "credit" } }

/**
 * Differences from the receiving photos. A weight under the note's by more than the tolerance is "Short weight", valued at
 * the price charged; damaged goods rejected, or accepted with a credit, are "Damaged", valued the same way.
 */
export function photoDifferences(note: NoteLine[], checks: Record<string, LineChecks>, price: (g: string) => number, tolerance = SHORT_WEIGHT_TOLERANCE): Difference[] {
  const out: Difference[] = [];
  for (const [g, c] of Object.entries(checks)) {
    const line = note.find((n) => n.ingredientId === g);
    if (!line) continue;
    const p = price(g);
    if (c.scale && line.qty > 0) {
      const short = line.qty - c.scale.weight;
      if (short / line.qty > tolerance + 1e-9) out.push({ type: "short_weight", ingredientId: g, text: `${c.scale.weight.toFixed(2)} kg on the scale, ${line.qty} kg on the note`, ordered: line.qty, delivered: c.scale.weight, invoiced: line.qty, price: p, agreed: p, value: round2(short * p) });
    }
    if (c.damage && c.damage.outcome !== "accept" && c.damage.qty > 0) {
      out.push({ type: "damaged", ingredientId: g, text: `${c.damage.qty} ${line.unit} damaged, ${c.damage.outcome === "reject" ? "rejected" : "kept with a credit"}`, ordered: line.qty, delivered: round2(line.qty - c.damage.qty), invoiced: line.qty, price: p, agreed: p, value: round2(c.damage.qty * p) });
    }
  }
  return out;
}

/** One line as read from the note, with how sure the reading is (0 to 1). */
export interface NoteLine { ingredientId: string | null; text: string; qty: number; unit: string; price: number | null; confidence: number; substituteFor?: string }
export interface OrderLineIn { ingredientId: string; qty: number; agreed: number }
export interface InvoiceLineIn { ingredientId: string; qty: number; unitPrice: number }

export interface Difference {
  type: DifferenceType;
  ingredientId: string | null;
  text: string;
  ordered: number;
  delivered: number;
  invoiced: number;
  price: number;
  agreed: number;
  /** For a substitution or an extra item: the words on the note, as printed (shown untranslated). */
  noteText?: string;
  /** Money owed back: what was charged for goods that did not arrive, or above the agreed price. 0 when nothing was charged. */
  value: number;
}

/** Values Tyll is not sure of: shown highlighted, for a person to check. */
export const LOW_CONFIDENCE = 0.8;

export function findDifferences(note: NoteLine[], order: OrderLineIn[], invoice: InvoiceLineIn[]): Difference[] {
  const out: Difference[] = [];
  const inv = (g: string) => invoice.find((l) => l.ingredientId === g);
  for (const o of order) {
    const lines = note.filter((n) => n.ingredientId === o.ingredientId);
    const sub = note.find((n) => n.substituteFor === o.ingredientId);
    const delivered = lines.reduce((t, n) => t + n.qty, 0);
    const charged = inv(o.ingredientId);
    const invoiced = charged?.qty ?? 0;
    const price = charged?.unitPrice ?? lines.find((n) => n.price !== null)?.price ?? o.agreed;
    if (!lines.length && sub) {
      // Something else came instead: owed back only where the substitute was charged above the agreed price.
      out.push({ type: "substitution", ingredientId: o.ingredientId, text: `${sub.text} instead`, noteText: sub.text, ordered: o.qty, delivered: 0, invoiced, price: sub.price ?? price, agreed: o.agreed, value: round2(Math.max(0, ((sub.price ?? o.agreed) - o.agreed) * sub.qty)) });
      continue;
    }
    if (!lines.length) {
      out.push({ type: "missing_item", ingredientId: o.ingredientId, text: "Not on the delivery note", ordered: o.qty, delivered: 0, invoiced, price, agreed: o.agreed, value: round2(invoiced * price) });
      continue;
    }
    const paidFor = Math.max(invoiced, 0);
    if (delivered + 1e-9 < Math.max(o.qty, paidFor)) {
      const short = Math.max(0, paidFor - delivered);
      out.push({ type: "short_delivery", ingredientId: o.ingredientId, text: paidFor > delivered ? `invoiced ${paidFor}, delivered ${delivered}` : `ordered ${o.qty}, delivered ${delivered}`, ordered: o.qty, delivered, invoiced, price, agreed: o.agreed, value: round2(short * price) });
    }
    const charge = charged?.unitPrice ?? lines.find((n) => n.price !== null)?.price ?? null;
    if (charge !== null && charge > o.agreed + 0.004) {
      const qty = Math.min(delivered, paidFor || delivered);
      out.push({ type: "price_above_agreed", ingredientId: o.ingredientId, text: `€${charge.toFixed(2)} against €${o.agreed.toFixed(2)} agreed`, ordered: o.qty, delivered, invoiced, price: charge, agreed: o.agreed, value: round2((charge - o.agreed) * qty) });
    }
  }
  for (const n of note) {
    if (n.substituteFor || (n.ingredientId && order.some((o) => o.ingredientId === n.ingredientId))) continue;
    const charged = n.ingredientId ? inv(n.ingredientId) : undefined;
    out.push({ type: "extra_item", ingredientId: n.ingredientId, text: `${n.text}, not ordered`, noteText: n.text, ordered: 0, delivered: n.qty, invoiced: charged?.qty ?? 0, price: charged?.unitPrice ?? n.price ?? 0, agreed: 0, value: round2((charged?.qty ?? 0) * (charged?.unitPrice ?? 0)) });
  }
  return out;
}

/** The line Tyll shows on Deliveries and invoices: money found with suppliers, recovered, still being chased. */
export function chaseLine(found: number, recovered: number, chasing: number, notRequested: number) {
  return { found: round2(found), recovered: round2(recovered), chasing: round2(chasing), notRequested: round2(notRequested) };
}
