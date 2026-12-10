"use client";
// Forecast, purchasing and prep: server data, and each user's unfinished work kept in this browser so going back loses nothing.
import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api, forgetReads, readShared } from "./api";
import type { Assumptions, Meal, PeriodKind } from "./domain/planning";
import { usePost, useSessionEntries } from "./hooks";
import type { BuyPlanOut, MonthPlanOut, OutlookOut, PlanAlert, PrepOut } from "./server/purchasing";
import type { PrepPlan, PurchaseRequest } from "./types";

export interface PlanScope {
  propertyId: string;
  outletIds: string[];
  period: PeriodKind;
  from?: string;
  to?: string;
}

export interface BuyDraft extends PlanScope {
  step: 1 | 2 | 3;
  assumptions: Partial<Assumptions>;
  /** Quantities and suppliers the user changed, by ingredient. */
  picks: Record<string, { selected: boolean; qty?: number; supplierId?: string }>;
  prepPlanId?: string;
  comment: string;
}

export interface PrepDraft {
  outletId: string;
  period: PeriodKind;
  meal: Meal;
  step: 1 | 2 | 3;
  assumptions: Partial<Assumptions>;
  portions: Record<string, number>;
}

interface Drafts {
  buy: Record<string, BuyDraft>;
  prep: Record<string, PrepDraft>;
  /** Bumped after every change on the server, so lists reload. */
  version: number;
  setBuy(userId: string, d: BuyDraft | null): void;
  setPrep(userId: string, d: PrepDraft | null): void;
  bump(): void;
}

export const usePlanDrafts = create<Drafts>()(
  persist(
    (set) => ({
      buy: {},
      prep: {},
      version: 0,
      setBuy: (u, d) => set((s) => { const buy = { ...s.buy }; if (d) buy[u] = d; else delete buy[u]; return { buy }; }),
      setPrep: (u, d) => set((s) => { const prep = { ...s.prep }; if (d) prep[u] = d; else delete prep[u]; return { prep }; }),
      bump: () => { forgetReads(); set((s) => ({ version: s.version + 1 })); },
    }),
    { name: "tyll-plan-drafts", partialize: (s) => ({ buy: s.buy, prep: s.prep }) as unknown as Drafts },
  ),
);

export function useBuyPlan(draft: BuyDraft | null) {
  const entries = useSessionEntries();
  const body = draft && draft.step >= 2 ? { propertyId: draft.propertyId, outletIds: draft.outletIds, period: draft.period, from: draft.from, to: draft.to, assumptions: draft.assumptions, prepPlanId: draft.prepPlanId, ...entries } : null;
  return usePost<{ plan: BuyPlanOut }>("/api/plan/buy", body, 250);
}

export function usePrepSuggest(draft: PrepDraft | null) {
  const entries = useSessionEntries();
  const version = usePlanDrafts((s) => s.version);
  const body = draft && draft.step >= 2 ? { action: "suggest", outletId: draft.outletId, period: draft.period, meal: draft.meal, assumptions: draft.assumptions, version, ...entries } : null;
  return usePost<{ prep: PrepOut; assignees: { id: string; name: string }[] }>("/api/plan/prep", body, 250);
}

export function usePlanAlerts(enabled = true) {
  const entries = useSessionEntries();
  const version = usePlanDrafts((s) => s.version);
  return usePost<{ alerts: PlanAlert[] }>("/api/plan/alerts", enabled ? { ...entries, version } : null);
}

/** A GET that reloads whenever something changes on the server. */
function useLive<T>(url: string | null) {
  const version = usePlanDrafts((s) => s.version);
  const [state, setState] = useState<{ key: string; data?: T; error?: string } | null>(null);
  const key = url ? `${url}#${version}` : null;
  useEffect(() => {
    if (!url || !key) return;
    let live = true;
    readShared<T>(url).then((data) => live && setState({ key, data })).catch((e: unknown) => live && setState({ key, error: e instanceof Error ? e.message : "Could not load." }));
    return () => { live = false; };
  }, [url, key]);
  return { data: state?.data, error: state?.error, loading: !!key && state?.key !== key };
}

export const useRequests = () => useLive<{ requests: PurchaseRequest[] }>("/api/purchasing");
export const useRequest = (id: string | null) => useLive<RequestDetail>(id ? `/api/purchasing/${encodeURIComponent(id)}` : null);
export const usePrepPlans = () => useLive<{ plans: PrepPlan[]; assignees: Record<string, { id: string; name: string }[]> }>("/api/plan/prep");

export interface RequestDetail {
  request: PurchaseRequest;
  total: number;
  steps: ("purchasing" | "accounting" | "fnb" | "manager")[];
  policy: { accountingAbove: number; fnbAbove: number; fnbLabel: string; managerAbove: number; managerLabel: string };
  /** Null for a hotel with no budget set. */
  budget: { month: string; label: string; budget: number; spentBefore: number; committed: number; available: number } | null;
  quotes: Record<string, { supplierId: string; name: string; unitPrice: number; leadDays: number; usual: boolean }[]>;
  poStatus: import("./domain/procurement").PoStatus;
  totals: import("./domain/procurement").Totals;
  currency: import("./types").Currency;
  supplier: import("./types").SupplierAccount | null;
  costCentres: string[];
  /** Public demo: an order waiting for someone else can be approved as that person, to show the chain in one screen. */
  demoShortcut?: boolean;
  /** Whether fully approved orders go to the supplier on their own (Settings, Purchasing). */
  autoSend: boolean;
  match: (import("./domain/procurement").ThreeWay & { invoices: { id: string; supplierRef: string; status: string; date: string }[] }) | null;
}

/** Sends a change to the server and reloads every list that depends on it. */
export function useMutate() {
  const bump = usePlanDrafts((s) => s.bump);
  return useCallback(async <T,>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> => {
    try {
      const data = await api<T>(url, { method: "POST", body });
      bump();
      return { ok: true, data };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
    }
  }, [bump]);
}

/** Expected guests, prep list and order list. Read only. */
export function useOutlook(propertyId: string | null, outletIds: readonly string[], period: "tomorrow" | "7") {
  const entries = useSessionEntries();
  const version = usePlanDrafts((s) => s.version);
  return usePost<{ outlook: OutlookOut }>("/api/plan/outlook", propertyId && outletIds.length ? { propertyId, outletIds, period, version, ...entries } : null);
}

/** The Stock page's plan to month end, for one hotel. */
export function useMonthPlan(propertyId: string | null) {
  const entries = useSessionEntries();
  const version = usePlanDrafts((s) => s.version);
  return usePost<{ plan: MonthPlanOut }>("/api/plan/month", propertyId ? { propertyId, version, ...entries } : null);
}

/** Automatic ordering for one hotel: this morning's run, its orders and the rules. */
export function useAutoOrder(propertyId: string | null) {
  const entries = useSessionEntries();
  const version = usePlanDrafts((s) => s.version);
  return usePost<{ auto: import("./server/auto-order").AutoOut }>("/api/auto-order", propertyId ? { propertyId, version, ...entries } : null);
}
