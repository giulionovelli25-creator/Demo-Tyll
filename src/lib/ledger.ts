"use client";
// Money lost and saved in the last 30 days, by kind of loss, and what Tyll is worth in a year. One calculation for
// Overview (one hotel, or every hotel in view added up) and for Hotels (each hotel of the group side by side), so the
// two pages always show the same figures.
import { useMemo } from "react";
import { outletById, propertyById } from "./data/catalog";
import { allowedOutlets, canOpen } from "./domain/access";
import { inBillsLedger, isEstimateFlag } from "./domain/detect";
import { exceptionInSel } from "./domain/metrics";
import { hourlyIn, lostAndSaved, paceSaving, tyllValue, wasteInCurrency, type LeakRow } from "./domain/trends";
import { periodVariance } from "./domain/variance";
import { useApi, useCtx, useInvestigations, useVariancePeriods, useView } from "./hooks";
import { useDeliveryChecks } from "./strip-data";
import type { PourOut } from "./server/pour";
import type { Currency, Investigation } from "./types";
import { DEMO_TODAY, addDays, diffDays, fxRate, sum } from "./util";

export type Ledger = ReturnType<typeof lostAndSaved> & { from: string; before: string };

/** The last 30 days and the 30 before them. Full days only for the pace, so today's half day is never a saving. */
export function ledgerDays() {
  const from = addDays(DEMO_TODAY, -29);
  return { from, before: addDays(from, -30) };
}

/**
 * The six kinds of loss, each with what was saved on it. Amounts are in `currency`; cases, waste and pour are converted
 * from their hotel's currency, delivery checks and missing stock are already in it. Bills and counts are split by
 * `period`, so no money is counted twice.
 */
export function buildLedger({ wasteRows, cases, pour, pourRate, checks, unexplained, currency }: {
  wasteRows: { w: { date: string }; cost: number; broken: boolean }[];
  cases: Investigation[];
  pour: PourOut | undefined;
  pourRate: number;
  checks: { value: number; credited: number };
  unexplained: number;
  currency: Currency;
}): Ledger {
  const { from, before } = ledgerDays();
  const beforeDays = diffDays(from, before);
  const nowDays = diffDays(DEMO_TODAY, from);
  const fullDay = (d: string) => d >= from && d < DEMO_TODAY;
  const lastMonth = (d: string) => d >= before && d < from;
  const wasteOf = (broken: boolean, when: (d: string) => boolean) => sum(wasteRows.filter((e) => e.broken === broken && when(e.w.date)), (e) => e.cost);
  const rate = (i: Investigation) => fxRate(propertyById[i.propertyId].currency, currency);
  const flagValue = (i: Investigation) => i.exposure * rate(i);
  const monthCases = cases.filter((i) => i.date >= from);
  const recoveredOf = (list: Investigation[]) => sum(list.filter((i) => i.status === "closed"), (i) => i.recovered * rate(i));
  // Count cases are the stock missing at counts, so bills and counts never count the same money twice. Bought against
  // used gaps are estimates a count confirms, and the stock a count finds missing is already in its own row, so they
  // are not added as money lost. Items rung twice were charged to the guest in error: a refund, never a loss or a
  // recovery (inBillsLedger).
  const bills = monthCases.filter(inBillsLedger);
  const counts = monthCases.filter((i) => i.period);
  const drinksBefore = pour ? (pour.wine.lastMonth.gapValue + pour.spirits.lastMonth.gapValue) * pourRate : 0;
  const rows: LeakRow[] = [
    { id: "waste", label: "Food and drinks thrown away", lost: wasteOf(false, (d) => d >= from), saved: paceSaving(wasteOf(false, lastMonth), beforeDays, wasteOf(false, fullDay), nowDays), how: "pace", href: "/waste" },
    { id: "broken", label: "Glass and china broken", lost: wasteOf(true, (d) => d >= from), saved: paceSaving(wasteOf(true, lastMonth), beforeDays, wasteOf(true, fullDay), nowDays), how: "pace", href: "/waste" },
    { id: "drinks", label: "Drinks poured, not billed", lost: pour ? (pour.wine.totals.month.gapValue + pour.spirits.totals.month.gapValue) * pourRate : 0, saved: paceSaving(drinksBefore, beforeDays, pour ? (pour.wine.recentFull.gapValue + pour.spirits.recentFull.gapValue) * pourRate : 0, nowDays), how: "pace", href: "/drinks" },
    // Open cases valued at an estimate (a seated table with no bill, a cheaper item rung up) count at that value until they close, and the row says how much.
    { id: "bills", label: "Flagged bills", lost: sum(bills, flagValue), saved: recoveredOf(bills), how: "recovered", href: "/money?tab=flags", estimate: sum(bills.filter((i) => i.status !== "closed" && isEstimateFlag(i)), flagValue) },
    { id: "invoices", label: "Supplier invoice differences", lost: checks.value, saved: checks.credited, how: "credit", href: "/deliveries" },
    { id: "counts", label: "Stock missing at counts", lost: unexplained, saved: recoveredOf(counts), how: "recovered", href: "/stock?tab=where" },
  ];
  return { from, before, ...lostAndSaved(rows.map((r) => ({ ...r, lost: Math.round(r.lost), saved: Math.round(r.saved), ...(r.estimate ? { estimate: Math.round(r.estimate) } : {}) }))) };
}

/** Purchases delivered in the last 30 days at the hotels given, in each hotel's own currency added after converting to `currency`. */
export function purchasesOf(deliveries: { propertyId: string; status: string; date: string; lines: { invoiced: number; invoicePrice: number }[] }[], hotels: string[], currency: Currency) {
  const { from } = ledgerDays();
  const set = new Set(hotels);
  return sum(deliveries.filter((d) => set.has(d.propertyId) && d.status === "delivered" && d.date >= from), (d) => sum(d.lines, (l) => l.invoiced * l.invoicePrice) * fxRate(propertyById[d.propertyId].currency, currency));
}

export interface HotelLedger { propertyId: string; currency: Currency; ledger: Ledger; purchases30: number; value: ReturnType<typeof tyllValue>; ready: boolean }

/**
 * One hotel's ledger in its own currency, from the same records as its Overview: its waste, cases, Over pouring,
 * delivery checks and missing stock, limited to the outlets this person may see. Used for every hotel side by side.
 */
export function useHotelLedger(propertyId: string): HotelLedger {
  const { user } = useView();
  const ctx = useCtx();
  const currency = propertyById[propertyId].currency;
  const outletIds = useMemo(() => allowedOutlets(user).filter((o) => outletById[o].propertyId === propertyId), [user, propertyId]);
  const pourRes = useApi<{ pour: PourOut }>(canOpen(user, "money") && outletIds.length ? `/api/pour?propertyId=${propertyId}&outlets=${outletIds.join(",")}` : null);
  const variance = useVariancePeriods(canOpen(user, "investigations") ? propertyId : null);
  const checks = useDeliveryChecks(propertyId);
  const investigations = useInvestigations();
  const ready = (!canOpen(user, "money") || pourRes.data !== undefined || !!pourRes.error) && (!canOpen(user, "investigations") || variance.data !== undefined || !!variance.error);
  return useMemo(() => {
    const outlets = new Set(outletIds);
    const unexplained = sum((variance.data?.periods ?? []).filter((p) => outlets.has(p.outletId)).map((p) => periodVariance(p, ctx.adjust)).filter((v) => v.significant && v.unexplained > 0), (v) => v.value);
    const ledger = buildLedger({
      wasteRows: wasteInCurrency(ctx, outletIds, currency),
      cases: investigations.filter((i) => exceptionInSel(i, { outletIds, wholeProperties: [propertyId] })),
      pour: pourRes.data?.pour, pourRate: 1, checks, unexplained, currency,
    });
    const purchases30 = purchasesOf(ctx.data.deliveries, [propertyId], currency);
    return { propertyId, currency, ledger, purchases30, value: tyllValue(ledger.saved, purchases30, { hourly: hourlyIn(currency) }), ready };
  }, [ctx, outletIds, currency, investigations, pourRes.data, checks, variance.data, propertyId, ready]);
}

/** Several hotels' ledgers added up in one currency, row by row, at the rates finance set. */
export function mergeLedgers(parts: HotelLedger[], currency: Currency): { ledger: Ledger; purchases30: number; value: ReturnType<typeof tyllValue> } {
  const { from, before } = ledgerDays();
  const byId = new Map<string, LeakRow>();
  for (const p of parts) {
    const r = fxRate(p.currency, currency);
    for (const row of p.ledger.rows) {
      const was = byId.get(row.id);
      const est = Math.round((row.estimate ?? 0) * r) + (was?.estimate ?? 0);
      byId.set(row.id, { ...row, lost: Math.round(row.lost * r) + (was?.lost ?? 0), saved: Math.round(row.saved * r) + (was?.saved ?? 0), ...(est ? { estimate: est } : {}) });
    }
  }
  const ledger = { from, before, ...lostAndSaved([...byId.values()]) };
  const purchases30 = sum(parts, (p) => p.purchases30 * fxRate(p.currency, currency));
  return { ledger, purchases30, value: tyllValue(ledger.saved, purchases30, { hotels: parts.length, hourly: hourlyIn(currency) }) };
}
