"use client";
// Overview: money lost and saved this month with its trend, the three things that need you today, and one row of small doors into each area. Nothing else.
import { orderStage } from "@/lib/domain/order-stage";
import { awaitingDelivery } from "@/lib/domain/procurement";
import { useAutoOrder, useRequests } from "@/lib/plan-hooks";
import { featureOn } from "@/lib/features";
import Link from "next/link";
import { OrderNowButton, orderable } from "@/components/stock/order-now";
import { ChevronRight, Clock3, Sunrise } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { MODULE_ICON, MODULE_TONE } from "@/components/theme";
import { Drawer, EmptyState, Field, Note, OutletDot, PageHeader, Skeleton, WidgetError, cn, linkButton, textLink } from "@/components/ui";
import { useSearchParams } from "next/navigation";
import type { Currency } from "@/lib/types";
import { StripTrend } from "@/components/charts";
import { ribbon } from "@/lib/wave";
import { HOURLY_RATE, OVER_ORDERING_SHARE, ROLE_HOURS, timeGivenBack, valueForHotel, byDay, hourlyIn, tyllValue, versus, wasteInCurrency, weekSums, type LeakRow } from "@/lib/domain/trends";
import { buildLedger, mergeLedgers, purchasesOf, useHotelLedger, type HotelLedger } from "@/lib/ledger";
import { useDailyTotals, useDeliveryChecks, useUnexplained } from "@/lib/strip-data";
import { useAlertFeed } from "@/lib/alert-feed";
import { outletById, propertyById } from "@/lib/data/catalog";
import { compare, computeTotals, exceptionInSel } from "@/lib/domain/metrics";
import { topAlerts } from "@/lib/domain/top-alerts";
import { can, type ModuleId } from "@/lib/domain/access";
import { useCtx, useInvestigations, useView } from "@/lib/hooks";
import { DEMO_NOW_MIN, DEMO_TODAY, addDays, fmtDate, fmtMoney, fmtPct, fxRate, pctChange, presetRange, sum } from "@/lib/util";


type Tone = "neg" | "warn" | "pos" | "money" | undefined;
const TONE: Record<string, string> = { neg: "text-neg", warn: "text-warn", pos: "text-pos", money: "text-money" };

function Card({ module, title, number, tone, line, cta, href, loading, action }: { module: ModuleId; title: string; number: ReactNode; tone?: Tone; line: ReactNode; cta: string; href: string; loading?: boolean; action?: ReactNode }) {
  const Icon = MODULE_ICON[module];
  return (
    <section aria-label={title} data-mod={MODULE_TONE[module]} className="relative flex min-w-0 items-center gap-3 rounded-panel border border-line border-t-[3px] border-t-accent-ink bg-paper p-3 shadow-panel transition-shadow duration-200 ease-tyll hover:shadow-lift sm:flex-col sm:items-stretch sm:gap-0 sm:p-3.5">
      <div className="min-w-0 flex-1">
        <h2 className="flex items-center gap-2 text-[15px] font-medium text-ink xl:text-[14px] 2xl:text-[15px]"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-ink text-paper"><Icon size={15} aria-hidden /></span>{title}</h2>
        {loading ? (
          <div className="space-y-2 pt-2" aria-hidden><Skeleton className="h-8 w-2/3" /><Skeleton className="h-4 w-full" /></div>
        ) : (
          <>
            <p className={cn("num mt-0.5 whitespace-nowrap text-[24px] font-medium leading-tight tracking-[-0.02em] sm:mt-1 sm:text-[26px] xl:text-[21px] 2xl:text-[25px]", tone ? TONE[tone] : "text-ink")}>{number}</p>
            <p className="text-[13px] leading-snug text-graphite sm:mt-1 sm:min-h-[2.6em]">{line}</p>
          </>
        )}
      </div>
      {/* The whole card opens the page, and the button says where it goes. A card with an action of its own (Order now)
          shows that action in the button's place, so every card has one button at the same height. */}
      {action ? (
        <>
          <Link href={href} aria-label={`${title}: ${cta}`} className="absolute inset-0 rounded-panel focus-visible:outline-2" />
          <div className="relative z-10 shrink-0 sm:mt-2.5 [&>button]:w-full [&>button]:sm:h-9">{action}</div>
        </>
      ) : (
        <Link href={href} className={cn(linkButton("secondary"), "shrink-0 px-3 text-center text-[13px] leading-tight after:absolute after:inset-0 after:rounded-panel after:content-[''] sm:mt-2.5 sm:h-auto sm:min-h-9 sm:w-full sm:whitespace-normal sm:px-4 sm:py-1.5 sm:text-sm")}>{cta}</Link>
      )}
    </section>
  );
}


/** Tyll's value for the visitor's own hotel, from three figures they type in. Nothing is saved or sent; every part is an estimate. */
function YourHotel({ savedShare, hoursWeek, currency }: { savedShare: number; hoursWeek: number; currency: Currency }) {
  const [purchases, setPurchases] = useState("");
  const [hours, setHours] = useState(String(hoursWeek));
  const [rate, setRate] = useState(String(HOURLY_RATE));
  const v = valueForHotel({ purchasesMonth: Number(purchases), savedShare, hoursWeek: Number(hours), rate: Number(rate) });
  const money = (n: number) => fmtMoney(n, currency);
  return (
    <section aria-labelledby="your-hotel" className="rounded-panel border border-line border-t-[3px] border-t-accent-ink px-4 py-4">
      <h3 id="your-hotel" className="font-medium text-ink">For your hotel</h3>
      <p className="mt-1 text-xs text-graphite">Type your own figures to see the same estimate for your hotel. Nothing is saved or sent.</p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Food and beverage purchases a month" type="number" inputMode="decimal" min={0} step={1000} placeholder="e.g. 120000" value={purchases} onChange={(e) => setPurchases(e.target.value)} suffix={currency} />
        <Field label="Team hours a week on these tasks" type="number" inputMode="numeric" min={0} step={1} value={hours} onChange={(e) => setHours(e.target.value)} suffix="h" />
        <Field label="Cost of an hour" type="number" inputMode="decimal" min={0} step={1} value={rate} onChange={(e) => setRate(e.target.value)} suffix={currency} />
      </div>
      {Number(purchases) > 0 ? (
        <>
          <div className="mt-4 rounded-[var(--radius-control)] bg-accent-soft px-4 py-3"><p className="text-xs text-steel">Your hotel, a year. Estimate.</p><p className="num mt-0.5 text-[24px] font-medium text-accent-ink">{money(v.total)}</p></div>
          <ul className="mt-2 divide-y divide-hair text-[13px]">
            <li className="flex items-baseline justify-between gap-3 py-2"><span><span className="block text-ink">Losses stopped</span><span className="text-xs text-steel">At this demo hotel&apos;s rate: {fmtPct(savedShare, 1)} of purchases.</span></span><span className="num font-medium text-ink">{money(v.stopped)}</span></li>
            <li className="flex items-baseline justify-between gap-3 py-2"><span><span className="block text-ink">Less over-ordering</span><span className="text-xs text-steel">{fmtPct(OVER_ORDERING_SHARE, 1)} of purchases.</span></span><span className="num font-medium text-ink">{money(v.ordering)}</span></li>
            <li className="flex items-baseline justify-between gap-3 py-2"><span><span className="block text-ink">Hours saved</span><span className="text-xs text-steel">{Number(hours) || 0} hours a week, 52 weeks.</span></span><span className="num font-medium text-ink">{money(v.hours)}</span></li>
          </ul>
        </>
      ) : <p className="mt-3 text-xs text-steel">Enter your monthly purchases to see the estimate.</p>}
    </section>
  );
}

/** What one row saved, in words. Pace savings are estimates and say so; a row above last month's pace says that plainly. */
function savedLine(r: LeakRow, money: (n: number, o?: { compact?: boolean }) => string, before: string) {
  if (r.how === "credit") return r.saved > 0 ? `${money(r.saved, { compact: true })} credited by suppliers` : "No credit recorded yet";
  if (r.how === "recovered") return r.saved > 0 ? `${money(r.saved, { compact: true })} recovered` : "Nothing recovered yet";
  void before;
  if (r.saved > 0) return `${money(r.saved, { compact: true })} less than the 30 days before, estimate`;
  if (r.saved < 0) return `${money(-r.saved, { compact: true })} more than the 30 days before`;
  return "Same as the 30 days before";
}

/** Lost and saved for each kind of loss as two bars on one scale, so the rows compare at a glance. Each row opens its records. */
function LedgerBars({ rows, lost, saved, money, before }: { rows: LeakRow[]; lost: number; saved: number; money: (n: number, o?: { compact?: boolean }) => string; before: string }) {
  const top = Math.max(...rows.map((r) => Math.max(r.lost, r.saved)), 1);
  const width = (n: number) => `${Math.max((Math.max(n, 0) / top) * 100, n > 0 ? 1.5 : 0)}%`;
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-control)] bg-cloud px-4 py-3">
        <div><p className="text-xs text-steel">Lost</p><p className="num mt-0.5 text-[20px] font-medium text-ink">{money(lost)}</p></div>
        <div><p className="text-xs text-steel">Saved</p><p className="num mt-0.5 text-[20px] font-medium text-pos">{money(saved)}</p></div>
      </div>
      <p className="flex items-center gap-4 text-xs text-graphite" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-steel/60" />Lost</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-pos" />Saved</span>
      </p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={r.href} prefetch={false} className="block rounded-[var(--radius-control)] px-2 py-2 transition-colors duration-150 hover:bg-cloud">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[13px] font-medium text-ink">{r.label}</span>
                <span className="num shrink-0 text-[13px] font-medium text-ink">{money(r.lost, { compact: true })}</span>
              </span>
              <span className="mt-1.5 block space-y-1" aria-hidden>
                <span className="block h-2 rounded-full bg-steel/60" style={{ width: width(r.lost) }} />
                {r.saved > 0 && <span className="block h-2 rounded-full bg-pos" style={{ width: width(r.saved) }} />}
              </span>
              <span className={cn("mt-1 block text-xs", r.saved > 0 ? "text-pos" : "text-graphite")}>{savedLine(r, money, before)}</span>
              {!!r.estimate && <span className="mt-0.5 block text-xs text-graphite">{money(r.estimate, { compact: true })} of it estimates on open cases</span>}
            </Link>
          </li>
        ))}
      </ul>
      <Note>Saved: money recovered, supplier credits, and losses below the pace of the month before (an estimate).</Note>
    </div>
  );
}

type Money = (n: number, o?: { compact?: boolean }) => string;

/** A section of the brief: a quiet label over a hairline, like a printed report. */
function BriefSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="border-b border-hair pb-2 text-[13px] font-medium text-steel">{title}</h3>
      <div className="pt-3">{children}</div>
    </section>
  );
}

/**
 * The morning brief as a manager would receive it: a dark masthead with the silver wave, yesterday in three figures, where
 * yesterday's loss went, the three things to do today (each opens its page) and the last 30 days. Same figures as before.
 */
function MorningBrief({ date, hotel, reader, waste, breakage, drinks, revenue, covers, flags, flagsValue, todo, lost30, saved30, share, money }: {
  date: string; hotel: string; reader: string; waste: number; breakage: number; drinks: number; revenue: number; covers: number;
  flags: number; flagsValue: number; todo: { id: string; next: { href: string }; what: string; where: string; amount: number | null; amountWord?: string }[]; lost30: number; saved30: number; share: number; money: Money;
}) {
  const lost = waste + breakage + drinks;
  const parts = [
    { id: "waste", label: "Waste", value: waste, swatch: "bg-graphite" },
    { id: "breakage", label: "Breakage", value: breakage, swatch: "bg-[var(--color-silver-mid)]" },
    { id: "drinks", label: "Drinks not billed", value: drinks, swatch: "bg-money" },
  ];
  const pct = (n: number) => `${lost > 0 ? Math.max((n / lost) * 100, n > 0 ? 2 : 0) : 0}%`;
  return (
    <div className="space-y-6 text-sm">
      {/* Masthead: fixed dark colours in light and dark mode, so it reads like the email it previews. */}
      <div className="relative overflow-hidden rounded-panel bg-[var(--color-brief-ink)] px-5 pb-5 pt-4 text-[var(--color-brief-paper)] shadow-panel">
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" aria-hidden>
          <g fill="none" stroke="var(--color-silver)" strokeWidth="1">{ribbon(0.3).map((l, i) => <path key={i} d={l.d} opacity={l.opacity * 0.5} vectorEffect="non-scaling-stroke" />)}</g>
        </svg>
        <div className="relative">
          <p className="flex items-center gap-2 text-[12px] font-medium text-[var(--color-brief-quiet)]"><Sunrise size={14} aria-hidden />Morning brief</p>
          <p className="mt-2 text-[26px] font-medium leading-tight tracking-[-0.02em]">{date}</p>
          <p className="mt-1 text-[13px] text-[var(--color-silver)]">{hotel}</p>
          <p className="mt-4 text-[12px] text-[var(--color-brief-quiet)]">{`For ${reader}. Arrives at 7 AM.`}</p>
        </div>
      </div>

      <BriefSection title="Yesterday">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "Lost", value: money(lost), note: "Waste, breakage, drinks", tone: "text-ink" },
            { label: "Revenue", value: money(revenue, { compact: true }), note: `${covers} guests`, tone: "text-ink" },
            { label: "Flagged bills open", value: String(flags), note: `${money(flagsValue)} until checked`, tone: flags ? "text-warn" : "text-ink" },
          ].map((t) => (
            <div key={t.label} className="min-w-0 rounded-[var(--radius-control)] border border-line bg-cloud px-3 py-2.5">
              <p className="text-xs text-steel">{t.label}</p>
              <p className={cn("num mt-1 truncate text-[22px] font-medium leading-none tracking-[-0.02em]", t.tone)}>{t.value}</p>
              <p className="mt-1.5 truncate text-xs text-graphite">{t.note}</p>
            </div>
          ))}
        </div>
        {lost > 0 && (
          <div className="mt-4">
            <p className="text-xs text-steel">Where yesterday&apos;s loss went</p>
            <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-hair" aria-hidden>
              {parts.filter((p) => p.value > 0).map((p) => <span key={p.id} className={cn("h-full", p.swatch)} style={{ width: pct(p.value) }} />)}
            </div>
            <ul className="mt-2.5 grid grid-cols-3 gap-2 text-[13px]">
              {parts.map((p) => (
                <li key={p.id} className="min-w-0">
                  <span className="flex items-center gap-1.5 text-graphite"><span className={cn("h-2 w-2 shrink-0 rounded-full", p.swatch)} aria-hidden />{p.label}</span>
                  <span className="num mt-0.5 block font-medium text-ink">{money(p.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </BriefSection>

      <BriefSection title="Three things to do today">
        {todo.length === 0 ? <p className="text-graphite">Nothing needs you today.</p> : (
          <ol className="divide-y divide-hair overflow-hidden rounded-[var(--radius-control)] border border-line">
            {todo.map((a, i) => (
              <li key={a.id}>
                <Link href={a.next.href} prefetch={false} className="group flex items-start gap-3 px-3.5 py-3 transition-colors duration-150 hover:bg-cloud">
                  <span className="num mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brief-ink)] text-[12px] font-medium text-[var(--color-brief-paper)]" aria-hidden>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-ink">{a.what}</span>
                    <span className="mt-0.5 block text-xs text-steel">{a.where}</span>
                  </span>
                  {a.amount !== null && <span className="shrink-0 text-end text-xs text-steel"><span className="num block text-[14px] font-medium text-ink">{money(a.amount, { compact: true })}</span>{a.amountWord}</span>}
                  <ChevronRight size={16} className="mt-1 shrink-0 text-fog transition-transform duration-150 ease-tyll group-hover:translate-x-0.5 rtl:rotate-180" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </BriefSection>

      <BriefSection title="Last 30 days">
        <div className="grid grid-cols-2 gap-4">
          <div><p className="text-xs text-steel">Lost</p><p className="num mt-1 text-[22px] font-medium leading-none text-ink">{money(lost30)}</p></div>
          <div><p className="text-xs text-steel">Saved</p><p className="num mt-1 text-[22px] font-medium leading-none text-pos">{money(saved30)}</p></div>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-hair" aria-hidden><div className="h-full rounded-full bg-pos" style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%` }} /></div>
        <p className="mt-2 text-[13px] text-graphite">{money(lost30)} lost and {money(saved30)} saved, {fmtPct(share, 0)} of the loss.</p>
      </BriefSection>

      <Note>Sent by email at 7 AM to the managers who choose it in Settings. Figures are simulated in this demo.</Note>
    </div>
  );
}

const signed = (change: number | null) => (change === null ? "" : `${change >= 0 ? "up" : "down"} ${fmtPct(Math.abs(change), 0)}`);

/** One hotel's ledger, worked out on its own and handed up, for a view of several hotels. Draws nothing. */
function HotelLedgerProbe({ propertyId, onLedger }: { propertyId: string; onLedger: (l: HotelLedger) => void }) {
  const l = useHotelLedger(propertyId);
  useEffect(() => { onLedger(l); }, [l, onLedger]);
  return null;
}

export function Home() {
  const { user, sel, money, propertyId } = useView();
  const ctx = useCtx();
  // The feed's hotel is the one in view, or the person's first own hotel: never another group's.
  const { plan, open, pour, error, loading, propertyId: feedPid } = useAlertFeed();
  const hotel = plan?.propertyId ?? propertyId ?? feedPid ?? "lis";
  // What automatic ordering placed this morning, for the Predictions card. Only for roles that order.
  const autoOrder = useAutoOrder(can(user, "purchase.create") && plan ? plan.propertyId : null).data?.auto;
  const investigations = useInvestigations();
  const checks = useDeliveryChecks(hotel);
  // What automatic ordering placed this morning, for the Predictions card. Only for roles that order.
  const wasteRows = useMemo(() => wasteInCurrency(ctx, sel.outletIds, sel.currency), [ctx, sel.outletIds, sel.currency]);
  const pourRate = pour ? fxRate(propertyById[pour.propertyId].currency, sel.currency) : 1;
  const pourDaily = useMemo(() => (pour?.wine.daily ?? []).map((d, i) => ({ date: d.date, value: (d.gapValue + (pour?.spirits.daily[i]?.gapValue ?? 0)) * pourRate })), [pour, pourRate]);
  const lostDaily = useMemo(() => {
    const w = byDay(wasteRows, (e) => e.w.date, (e) => e.cost);
    const p = new Map(pourDaily.map((d) => [d.date, d.value]));
    return w.map((d) => ({ date: d.date, value: Math.round(d.value + (p.get(d.date) ?? 0)) }));
  }, [wasteRows, pourDaily]);
  // The week's totals come from the same figures as Waste and breakage and Over pouring, so the parts add up to the total.
  const lostWeek = useMemo(() => {
    const w = weekSums(wasteRows.filter((e) => !e.broken), (e) => e.w.date, (e) => e.cost);
    const b = weekSums(wasteRows.filter((e) => e.broken), (e) => e.w.date, (e) => e.cost);
    const drinksNow = pour ? (pour.wine.totals.week.gapValue + pour.spirits.totals.week.gapValue) * pourRate : 0;
    const drinksBefore = pour ? (pour.wine.lastWeek.gapValue + pour.spirits.lastWeek.gapValue) * pourRate : 0;
    const [waste, broken, drinks] = [Math.round(w.now), Math.round(b.now), Math.round(drinksNow)];
    return { now: waste + broken + drinks, before: w.before + b.before + drinksBefore, waste, broken, drinks, drinksBefore };
  }, [wasteRows, pour, pourRate]);
  const daily = useDailyTotals();
  const dailyRevenue = daily.map(({ date, t }) => ({ date, value: Math.round(t.net) }));
  const openFlags = useMemo(() => investigations.filter((i) => i.status !== "closed" && exceptionInSel(i, sel)), [investigations, sel]);
  const flagValue = (i: (typeof openFlags)[number]) => i.exposure * fxRate(propertyById[i.propertyId].currency, sel.currency);
  const unexplained = useUnexplained(hotel);
  const [brief, setBrief] = useState(false);
  // ?open=value opens Tyll's value straight away (the last stop of the full story tour).
  const opened = useSearchParams()?.get("open");
  const [breakdown, setBreakdown] = useState<"lost" | "saved" | "value" | "time" | null>(opened === "value" ? "value" : null);
  // This month: every kind of loss Tyll measures, and what was saved on each. Each part links to its records. One hotel
  // in view is worked out from the figures above. With several, each hotel is worked out on its own, as on Hotels, and
  // added up in the view's currency, so drinks, invoices and counts of every hotel count, and hours are saved in each.
  const hotelsInView = useMemo(() => [...new Set(sel.outletIds.map((o) => outletById[o].propertyId))], [sel.outletIds]);
  const many = hotelsInView.length > 1;
  const one = useMemo(
    () => buildLedger({ wasteRows, cases: investigations.filter((i) => exceptionInSel(i, sel)), pour, pourRate, checks, unexplained: unexplained?.value ?? 0, currency: sel.currency }),
    [wasteRows, investigations, sel, pour, pourRate, checks, unexplained],
  );
  const [parts, setParts] = useState<Record<string, HotelLedger>>({});
  const merged = useMemo(() => (many && hotelsInView.every((id) => parts[id]?.ready) ? mergeLedgers(hotelsInView.map((id) => parts[id]), sel.currency) : null), [many, hotelsInView, parts, sel.currency]);
  const ledger = merged?.ledger ?? one;
  // Purchases of the hotels in view only, each converted from its own currency.
  // Work the team did not have to do this week, counted from the hotel's own records. The minutes each are assumptions.
  const timeBack = useMemo(() => timeGivenBack(ctx.data, hotelsInView), [ctx.data, hotelsInView]);
  const purchases30 = useMemo(() => merged?.purchases30 ?? purchasesOf(ctx.data.deliveries, hotelsInView, sel.currency), [merged, ctx.data.deliveries, hotelsInView, sel.currency]);
  const value = merged?.value ?? tyllValue(ledger.saved, purchases30, { hourly: hourlyIn(sel.currency) });
  const settlingGroup = many && !merged;
  const takePart = useCallback((l: HotelLedger) => setParts((p) => (p[l.propertyId] === l ? p : { ...p, [l.propertyId]: l })), []);
  const week = useMemo(() => compare(ctx, { ...sel, range: presetRange("week") }), [ctx, sel]);
  const today = useMemo(() => computeTotals(ctx, { ...sel, range: { from: DEMO_TODAY, to: DEMO_TODAY } }), [ctx, sel]);

  // Orders: what waits for this person's approval step, what is on the way and what is late (the same queues as Orders).
  const orders = useRequests().data?.requests;

  if (sel.outletIds.length === 0) return <EmptyState title="Choose an outlet to begin">Your figures appear here once you pick an outlet in the top bar.</EmptyState>;

  const myQueue = can(user, "purchase.review") ? "purchasing" : can(user, "purchase.approveFinance") ? "accounting" : user.role === "fnb_director" ? "fnb" : user.role === "gm" || user.role === "owner" || user.role === "regional_manager" ? "manager" : null;
  const approves = myQueue !== null;
  const ordersWaiting = (orders ?? []).filter((r) => ["purchasing", "accounting", "fnb", "manager"].includes(r.status));
  const ordersMine = ordersWaiting.filter((r) => r.status === myQueue);
  const ordersOnWay = (orders ?? []).filter(awaitingDelivery);
  const ordersLate = ordersOnWay.filter((r) => orderStage(r) === "late");
  const items = plan?.items ?? [];
  // Predictions: what Tyll's model says to buy to month end, and when each part is due (the Predictions card).
  const toOrder = items.filter((i) => i.orderQty > 0);
  const nextDate = toOrder.map((i) => i.orderBy ?? "").filter(Boolean).sort()[0];
  const held = autoOrder?.run ? autoOrder.orders.filter((r) => r.auto?.decision === "held").length : 0;
  const local = (n: number) => fmtMoney(n, propertyById[hotel].currency, { compact: true });
  const critical = items.filter((i) => i.health === "critical");
  const low = items.filter((i) => i.health === "low");
  const net = week.now.net;
  // Hotels in more than one currency are added up in the view's currency at the group's rates, and the header says so.
  const mixed = new Set(sel.outletIds.map((o) => propertyById[outletById[o].propertyId].currency)).size > 1;
  const place = sel.outletIds.length === 1 ? outletById[sel.outletIds[0]].name : propertyId ? propertyById[propertyId].name : mixed ? `All hotels, in ${sel.currency} at the group's exchange rates` : "All hotels";
  const top = topAlerts(open);
  const greeting = DEMO_NOW_MIN < 720 ? "Good morning" : DEMO_NOW_MIN < 1020 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-4">
      <PageHeader compact title={`${greeting}, ${user.name.split(" ")[0]}`} purpose={many ? "The group today: money lost and saved, what needs you, and each area in one card." : undefined} lead={`${place}. Simulated data.`}>
        <button type="button" onClick={() => setBrief(true)} className={cn(linkButton("secondary"), "max-sm:hidden")}><Sunrise size={16} aria-hidden /> Morning brief</button>
      </PageHeader>


      {error && <WidgetError>The stock prediction could not load. The other figures are still current.</WidgetError>}
      {many && hotelsInView.map((id) => <HotelLedgerProbe key={id} propertyId={id} onLedger={takePart} />)}

      {/* Two blocks side by side: the money story on the left, what needs doing today on the right. Then one row of small doors into each area. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-label="Money lost and saved, last 30 days" className="min-w-0 rounded-panel border border-line bg-paper shadow-panel">
          <div className="grid grid-cols-2 gap-2 px-3 pb-2 pt-3 sm:gap-4 sm:px-4 sm:pt-4">
            {([
              { id: "lost" as const, label: "Money lost, last 30 days", value: money(ledger.lost), tone: "text-ink", note: "Includes estimates" },
              { id: "saved" as const, label: "Money saved, last 30 days", value: money(ledger.saved), tone: "text-pos", note: `${fmtPct(ledger.share, 0)} of the loss` },
            ]).map((b, i) => (
              <button key={b.id} type="button" onClick={() => setBreakdown(b.id)} aria-haspopup="dialog"
                className={cn("group min-w-0 rounded-[var(--radius-control)] px-2 py-2 text-start transition-colors duration-150 hover:bg-cloud sm:px-3", i === 1 && "relative before:absolute before:-start-1 before:top-2 before:bottom-2 before:border-s before:border-hair sm:before:-start-2")}>
                <span className="flex items-center gap-1 text-[13px] text-steel">{b.label}<ChevronRight size={13} className="shrink-0 text-fog transition-transform duration-150 ease-tyll group-hover:translate-x-0.5 rtl:rotate-180" aria-hidden /></span>
                {settlingGroup ? <Skeleton className="mt-1 h-8 w-32" /> : <span className={cn("num mt-1 block whitespace-nowrap text-[26px] font-medium leading-none tracking-[-0.02em] sm:text-[32px]", b.tone)}>{b.value}</span>}
                <span className="mt-1.5 block text-xs text-graphite">{b.note}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setBreakdown("time")} aria-haspopup="dialog" className="group mx-3 mb-2 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5 text-start text-[13px] text-graphite transition-colors duration-150 hover:bg-cloud sm:mx-4 sm:w-[calc(100%-2rem)] sm:px-3">
            <Clock3 size={14} className="shrink-0 text-steel" aria-hidden />
            <span className="min-w-0 flex-1">{`And about ${timeBack.hours} hours of work given back to the team this week. Estimate.`}</span>
            <ChevronRight size={13} className="shrink-0 text-fog transition-transform duration-150 ease-tyll group-hover:translate-x-0.5 rtl:rotate-180" aria-hidden />
          </button>
          <div className="border-t border-hair px-5 pb-2 pt-2.5 sm:px-7">
            <StripTrend height={60} goodWhen="down" title="Money lost per day, last 30 days" points={lostDaily} format={(n) => money(n)}
              explain="Everything the hotel lost each day: waste, breakage and drinks not billed. Switch on revenue to see whether losses rise with how busy it is."
              series={[
                { id: "waste", label: "Waste", axis: "main", format: (n) => money(n), points: byDay(wasteRows.filter((e) => !e.broken), (e) => e.w.date, (e) => e.cost), goodWhen: "down" as const, explain: "Food and drinks thrown away." },
                { id: "drinks", label: "Drinks not billed", axis: "main", format: (n) => money(n), points: pourDaily.map((d) => ({ date: d.date, value: Math.round(d.value) })), goodWhen: "down" as const, explain: "Poured but not rung up." },
                { id: "revenue", label: "Revenue", axis: "revenue", format: (n) => money(n, { compact: true }), points: dailyRevenue, goodWhen: "up" as const, explain: "Net sales. If losses rise when revenue rises, busy service is the likely cause." },
              ]} summary={`Waste, breakage and drinks poured but not billed, per day. This week ${money(lostWeek.now)}, ${versus(lostWeek.now, lostWeek.before, "down").text.toLowerCase()}.`} note="waste, breakage, not billed" />
          </div>
        </section>

        <section aria-labelledby="today-title" className="order-first flex min-w-0 flex-col rounded-panel lg:order-none border border-line bg-paper shadow-panel">
          <div className="flex items-baseline justify-between gap-3 px-5 pb-2 pt-4">
            <h2 id="today-title" className="text-[17px] font-medium text-ink">Needs you today</h2>
            <Link href="/alerts" prefetch={false} className={textLink}>All alerts</Link>
          </div>
          {loading ? <div className="space-y-2 px-5 pb-5"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div> : top.length === 0 ? <p className="px-5 pb-5 text-sm text-steel">Nothing needs you right now.</p> : (
            <ol className="flex-1">
              {top.map((a, i) => (
                <li key={a.id} className="border-t border-hair">
                  <Link href={a.next.href} prefetch={false} className="flex gap-3 px-5 py-2.5 transition-colors duration-150 hover:bg-cloud">
                    <span className="num mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-medium text-accent-ink" aria-hidden>{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium leading-snug text-ink">{a.what}</span>
                      <span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-steel">
                        <span className="min-w-0"><OutletDot id={a.outletId} />{a.where}</span>
                        {a.amount !== null && <span className="shrink-0"><span className="num font-medium text-ink">{money(a.amount, { compact: true })}</span> {a.amountWord}</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Four cards, each one thing to act on, in plain words. Revenue reporting stays on Revenue and Reports. */}
      <div data-tour="kpis" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <Card
          module="stock" title="Stock levels" number={critical.length ? `${critical.length} critical` : "Nothing urgent"} tone={critical.length ? "neg" : "pos"} loading={!plan && loading}
          line={critical.length ? `${critical.every((i) => i.nextQty === 0 && i.incoming > 0) ? "Already on order. " : ""}${low.length} more running low` : `${low.length} running low`}
          cta="Check stock" href="/stock"
          action={plan && can(user, "purchase.create") && orderable([...critical, ...low]).length ? <OrderNowButton items={[...critical, ...low]} propertyId={plan.propertyId} variant="primary" size="md" /> : undefined}
        />
        <Card
          module="drinks" title="Drinks not billed" number={money(lostWeek.drinks, { compact: true })}
          line={`Last 7 days${signed(pctChange(lostWeek.drinks, lostWeek.drinksBefore)) ? `, ${signed(pctChange(lostWeek.drinks, lostWeek.drinksBefore))}` : ""}. Estimate.`}
          cta="See over pouring" href="/drinks"
        />
        <Card
          // Held automatic orders are the thing to act on, so they lead; the month's total to buy stays on Predictions.
          module="forecast" title="Predictions" number={held ? `${held} to approve` : local(sum(toOrder, (i) => i.cost))} tone={held ? "warn" : undefined} loading={!plan && loading}
          line={held ? `Automatic ${held === 1 ? "order" : "orders"} from this morning, held for a check` : [`To buy by ${plan ? fmtDate(plan.period.to) : "month end"}`, nextDate ? `Next order ${nextDate === DEMO_TODAY ? "today" : fmtDate(nextDate, true)}` : ""].filter(Boolean).join(". ")}
          cta={held ? "See automatic orders" : "See what to order"} href={held ? "/forecast?tab=auto" : "/forecast"}
        />
        <Card
          module="forecast" title="Orders"
          number={ordersMine.length ? `${ordersMine.length} to approve` : `${ordersWaiting.length} waiting`} tone={ordersMine.length ? "warn" : undefined} loading={!orders}
          line={`${ordersOnWay.length} on the way${ordersLate.length ? `, ${ordersLate.length} late` : ""}`}
          cta={approves && ordersMine.length ? "Review orders" : "See orders"} href={`/forecast?tab=approvals${approves && myQueue ? `&queue=${myQueue}` : ""}`}
        />
        {featureOn("overviewRevenue") ? (
        <Card
          module="money" title="Revenue" number={money(net, { compact: true })}
          line={`Last 7 days, ${signed(pctChange(net, week.before.net))}`}
          cta="See revenue" href="/money"
        />
        ) : (
        <Card
          module="forecast" title="Supplier invoices" number={`${money(checks.toQuery, { compact: true })} to query`} tone={checks.toQuery > 0 ? "warn" : "pos"}
          line={checks.toQueryCount ? `Overcharged on ${checks.toQueryCount} ${checks.toQueryCount === 1 ? "delivery" : "deliveries"}` : "Every invoice matches what arrived."}
          cta="Check deliveries" href="/deliveries"
        />
        )}
      </div>

      <Drawer open={breakdown === "lost" || breakdown === "saved"} onClose={() => setBreakdown(null)} title={breakdown === "saved" ? "Money saved, last 30 days" : "Money lost, last 30 days"} description={`By kind of loss, since ${fmtDate(ledger.from)}.`}>
        <LedgerBars rows={breakdown === "saved" ? [...ledger.rows].sort((a, b) => b.saved - a.saved) : ledger.rows} lost={ledger.lost} saved={ledger.saved} money={money} before={ledger.before} />
        <button type="button" onClick={() => setBreakdown("value")} className="mt-4 flex w-full items-baseline justify-between gap-3 rounded-[var(--radius-control)] border border-line px-4 py-3 text-start text-sm transition-colors duration-150 hover:bg-cloud">
          <span><span className="block font-medium text-ink">Tyll value this year</span><span className="text-xs text-graphite">Losses stopped, less over-ordering and {value.hoursWeek} hours a week saved. Estimate.</span></span>
          <span className="num shrink-0 font-medium text-ink">{money(value.total)}</span>
        </button>
      </Drawer>

      <Drawer open={breakdown === "time"} onClose={() => setBreakdown(null)} title="Time given back, last 7 days" description={`Work the team did not have to do since ${fmtDate(timeBack.from)}, counted from ${many ? "each hotel's" : "this hotel's"} records. Simulated data.`}>
        <div className="space-y-5 text-sm">
          <div className="rounded-[var(--radius-control)] bg-cloud px-4 py-3"><p className="text-xs text-steel">Hours given back this week</p><p className="num mt-0.5 text-[24px] font-medium text-ink">{timeBack.hours} h</p></div>
          <ul className="divide-y divide-hair">
            {timeBack.rows.map((r) => (
              <li key={r.key} className="flex items-baseline justify-between gap-3 py-2.5">
                <span><span className="block font-medium text-ink">{r.team}</span><span className="block text-xs text-graphite">{`${r.what}.`}</span><span className="num block text-xs text-steel">{`${r.count} this week, about ${r.minutes} minutes each`}</span></span>
                <span className="num shrink-0 font-medium text-ink">{r.hours} h</span>
              </li>
            ))}
          </ul>
          <Note>The counts are this week&apos;s records. The minutes each task takes by hand are assumptions from typical hotel routines, so the hours are an estimate. Nobody is timed.</Note>
        </div>
      </Drawer>

      <Drawer open={breakdown === "value"} onClose={() => setBreakdown(null)} title="Tyll value this year" description="At the rate of the last 30 days. Every part is an estimate, and the assumptions are listed. Simulated data.">
        <div className="space-y-5 text-sm">
          <div className="rounded-[var(--radius-control)] bg-cloud px-4 py-3"><p className="text-xs text-steel">Total, a year</p><p className="num mt-0.5 text-[24px] font-medium text-ink">{money(value.total)}</p></div>
          {/* The visitor's own hotel comes right under this hotel's total, so it is in view when the panel opens. */}
          <YourHotel savedShare={purchases30 > 0 ? ledger.saved / purchases30 : 0} hoursWeek={value.hoursWeek} currency={propertyById[hotel].currency} />
          <ul className="divide-y divide-hair">
            <li className="py-2.5"><Link href="#" onClick={(e) => { e.preventDefault(); setBreakdown("saved"); }} className="flex items-baseline justify-between gap-3 hover:text-accent-ink"><span><span className="block font-medium text-ink">Losses stopped</span><span className="text-xs text-graphite">Money saved in the last 30 days, {money(ledger.saved)}, for 12 months.</span></span><span className="num shrink-0 font-medium text-pos">{money(value.stopped)}</span></Link></li>
            <li className="py-2.5"><Link href="/forecast" prefetch={false} className="flex items-baseline justify-between gap-3 hover:text-accent-ink"><span><span className="block font-medium text-ink">Less over-ordering</span><span className="text-xs text-graphite">Orders sized to the forecast instead of to par: {fmtPct(OVER_ORDERING_SHARE, 1)} of {money(purchases30)} purchases in 30 days.</span></span><span className="num shrink-0 font-medium text-ink">{money(value.ordering)}</span></Link></li>
            <li className="py-2.5"><span className="flex items-baseline justify-between gap-3"><span><span className="block font-medium text-ink">Hours saved</span><span className="text-xs text-graphite">{value.hoursWeek} hours a week across the team{value.hotels > 1 ? ` in each of ${value.hotels} hotels` : ""}, at {money(value.hourly, { decimals: value.hourly % 1 !== 0 })} an hour.</span></span><span className="num shrink-0 font-medium text-ink">{money(value.hours)}</span></span></li>
          </ul>
          <section>
            <h3 className="font-medium text-ink">Hours saved a week, by role</h3>
            <table className="mt-2 w-full text-[13px]">
              <tbody>{ROLE_HOURS.map((r) => <tr key={r.role} className="border-t border-hair"><td className="py-2 pe-3"><span className="block text-ink">{r.role}</span><span className="text-xs text-steel">{r.what}</span></td><td className="num py-2 text-end font-medium text-ink">{r.hours} h</td></tr>)}</tbody>
            </table>
          </section>
          <Note>Hours are estimates from typical hotel routines, not measured in this demo. Over-ordering assumes {fmtPct(OVER_ORDERING_SHARE, 1)} of purchases. Losses stopped are the saved figures above.</Note>
        </div>
      </Drawer>

      <Drawer open={brief} onClose={() => setBrief(false)} title={`Morning brief, ${fmtDate(addDays(DEMO_TODAY, 1), true)}`} description="What a manager reads at 7 AM. In this demo it is a preview: nothing is sent.">
        <MorningBrief
          date={fmtDate(addDays(DEMO_TODAY, 1), true)} hotel={propertyById[hotel].name} reader={`${user.name}, ${user.title.split(",")[0]}`}
          waste={today.waste} breakage={today.breakage} drinks={pourDaily[pourDaily.length - 1]?.value ?? 0}
          revenue={today.net} covers={today.covers} flags={openFlags.length} flagsValue={sum(openFlags, flagValue)}
          todo={top.slice(0, 3)} lost30={ledger.lost} saved30={ledger.saved} share={ledger.share} money={money}
        />
      </Drawer>

    </div>
  );
}
