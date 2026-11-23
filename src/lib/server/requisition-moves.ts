// Stock moved by requisitions, as the transfer records the stock position reads. Kept apart from requisitions.ts so the
// stock position can read it without a circular import. Planted history is left out: it stands in for moves the dataset
// already holds.
import { outletById } from "../data/catalog";
import type { Requisition } from "../domain/requisitions";
import type { Transfer } from "../types";
import { loadStore } from "./purchasing-store";

export function requisitionTransfers(): Transfer[] {
  const list: Requisition[] = loadStore().requisitions ?? [];
  return list.filter((r) => !r.planted && r.from === "main").flatMap((r) => r.issues.flatMap((i) => i.lines.filter((l) => l.qty > 0).map((l): Transfer => ({
    id: `${i.id}-${l.ingredientId}`, propertyId: r.propertyId, ingredientId: l.ingredientId, date: i.at.slice(0, 10), qty: l.qty, direction: "out",
    counterparty: `${outletById[r.to]?.name ?? r.to}, requisition ${r.id}`, outletId: r.to,
  }))));
}
