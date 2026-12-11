"use client";
// Hotels: every hotel of the group side by side, for the regional manager. How far each hotel's rollout is (checked
// against its records), how many of its people use Tyll by team (simulated), what it saved in 30 days and what Tyll is
// worth to it in a year (the same figures as its Overview). One row per hotel; the detail opens in a drawer.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { Badge, Drawer, EmptyState, Note, PageHeader, Skeleton, SummaryBar, WidgetError, cn, linkButton } from "@/components/ui";
import { propertyById } from "@/lib/data/catalog";
import { allowedProperties, can, scopeCurrency } from "@/lib/domain/access";
import { orgById, orgOfUser } from "@/lib/domain/orgs";
import { OVER_ORDERING_SHARE } from "@/lib/domain/trends";
import { useApi, useView } from "@/lib/hooks";
import { mergeLedgers, useHotelLedger, type HotelLedger } from "@/lib/ledger";
import type { HotelRollout, RolloutStep } from "@/lib/server/group";
import { useDemo } from "@/lib/store";
import type { Currency } from "@/lib/types";
import { fmtDate, fmtMoney, fmtPct, sum } from "@/lib/util";

const pct = (a: number, b: number) => (b > 0 ? a / b : 0);
/** Shares are compared as shares: "up from 50% four weeks ago", never "32% more". */
const shareCompare = (now: number, before: number) => {
  const [a, b] = [Math.round(now * 100), Math.round(before * 100)];
  return a === b ? { text: "Same as four weeks ago", good: null } : { text: `${a > b ? "Up" : "Down"} from ${b}% four weeks ago`, good: a > b };
};

/** One hotel's figures, worked out like its Overview, handed up for the totals. */
function useReport(propertyId: string, onLedger: (l: HotelLedger) => void) {
  const l = useHotelLedger(propertyId);
  useEffect(() => { if (l.ready) onLedger(l); }, [l, onLedger]);
  return l;
}

function HotelRow({ r, onLedger, onOpen }: { r: HotelRollout; onLedger: (l: HotelLedger) => void; onOpen: () => void }) {
  const l = useReport(r.propertyId, onLedger);
  const hotel = propertyById[r.propertyId];
  const done = r.steps.filter((s) => s.done).length;
  const week = r.weeks[r.weeks.length - 1];
  const before = r.weeks[r.weeks.length - 5];
  const money = (n: number) => fmtMoney(n, hotel.currency);
  return (
    <li>
      <button type="button" onClick={onOpen} aria-haspopup="dialog"
        className="group grid w-full grid-cols-2 items-center gap-x-4 gap-y-2 px-4 py-3.5 text-start transition-colors duration-150 hover:bg-cloud sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem]">
        <span className="col-span-2 min-w-0 lg:col-span-1">
          <span className="block truncate font-medium text-ink">{hotel.name}</span>
          <span className="block text-xs text-steel">{hotel.city}, {hotel.currency}</span>
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-steel lg:hidden">Rollout</span>
          <span className="num block text-sm font-medium text-ink">{done} of {r.steps.length} steps</span>
          <span className="mt-1 block h-1.5 w-full max-w-[120px] overflow-hidden rounded-full bg-mist" aria-hidden><span className="block h-full rounded-full bg-accent-ink" style={{ width: `${(done / r.steps.length) * 100}%` }} /></span>
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-steel lg:hidden">Using Tyll this week</span>
          <span className="num block text-sm font-medium text-ink">{week ? `${week.active} of ${week.accounts}, ${fmtPct(pct(week.active, week.accounts), 0)}` : "None"}</span>
          {week && before && <span className="block text-xs text-graphite">{fmtPct(pct(before.active, before.accounts), 0)} four weeks ago</span>}
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-steel lg:hidden">Saved, last 30 days</span>
          {l.ready ? <span className="num block text-sm font-medium text-pos">{money(l.ledger.saved)}</span> : <Skeleton className="h-4 w-20" />}
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-steel lg:hidden">Tyll value this year</span>
          {l.ready ? <span className="num block text-sm font-medium text-ink">{money(l.value.total)}</span> : <Skeleton className="h-4 w-20" />}
          <span className="block text-xs text-graphite">Estimate</span>
        </span>
        <span className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1 lg:justify-end">
          <Badge tone={r.status.ok ? "pos" : "warn"}>{r.status.reason}</Badge>
          <ChevronRight size={16} className="shrink-0 text-fog transition-transform duration-150 ease-tyll group-hover:translate-x-0.5 rtl:rotate-180" aria-hidden />
        </span>
      </button>
    </li>
  );
}

function Step({ s, go }: { s: RolloutStep; go: (href: string) => void }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      {s.done ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-pos" aria-label="Done" /> : <Circle size={18} className="mt-0.5 shrink-0 text-warn" aria-label="To do" />}
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{s.label}</span>
        <span className="block text-xs text-graphite">{s.detail}{s.at ? `. Since ${fmtDate(s.at)}` : ""}</span>
      </span>
      {!s.done && s.id !== "team" && <button type="button" onClick={() => go(s.href)} className={cn(linkButton("secondary"), "shrink-0")}>Open the page</button>}
    </li>
  );
}

function HotelDetail({ r, l, go }: { r: HotelRollout; l: HotelLedger | undefined; go: (href: string) => void }) {
  const hotel = propertyById[r.propertyId];
  const money = (n: number, decimals = false) => fmtMoney(n, hotel.currency, { decimals });
  return (
    <div className="space-y-6 text-sm">
      <section>
        <h3 className="font-medium text-ink">Rollout</h3>
        <ul className="mt-1 divide-y divide-hair">{r.steps.map((s) => <Step key={s.id} s={s} go={go} />)}</ul>
      </section>
      <section>
        <h3 className="font-medium text-ink">Using Tyll this week, by team</h3>
        <table className="mt-2 w-full text-[13px]">
          <thead><tr className="text-xs text-steel"><th className="py-1.5 pe-3 text-start font-normal">Team</th><th className="py-1.5 pe-3 text-end font-normal">This week</th><th className="py-1.5 text-end font-normal">Four weeks ago</th></tr></thead>
          <tbody>
            {r.teams.map((t) => {
              const low = pct(t.active, t.accounts) < 0.6;
              return (
                <tr key={t.team} className="border-t border-hair">
                  <td className="py-2 pe-3 text-ink">{t.team}</td>
                  <td className="num py-2 pe-3 text-end font-medium text-ink">{t.active} of {t.accounts}{low && <Badge tone="warn" className="ms-2">Below 60%</Badge>}</td>
                  <td className="num py-2 text-end text-graphite">{t.activeBefore} of {t.accounts}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Note className="mt-2">Simulated in this demo: a live hotel&apos;s comes from its sign-in record. Counted by team, never by person.</Note>
      </section>
      <section>
        <h3 className="font-medium text-ink">Tyll value this year</h3>
        {l ? (
          <ul className="mt-1 divide-y divide-hair">
            <li className="flex items-baseline justify-between gap-3 py-2.5"><span><span className="block text-ink">Losses stopped</span><span className="text-xs text-graphite">Saved in the last 30 days, {money(l.ledger.saved)}, for 12 months.</span></span><span className="num shrink-0 font-medium text-pos">{money(l.value.stopped)}</span></li>
            <li className="flex items-baseline justify-between gap-3 py-2.5"><span><span className="block text-ink">Less over-ordering</span><span className="text-xs text-graphite">{fmtPct(OVER_ORDERING_SHARE, 1)} of {money(l.purchases30)} purchases in 30 days.</span></span><span className="num shrink-0 font-medium text-ink">{money(l.value.ordering)}</span></li>
            <li className="flex items-baseline justify-between gap-3 py-2.5"><span><span className="block text-ink">Hours saved</span><span className="text-xs text-graphite">{l.value.hoursWeek} hours a week, at {money(l.value.hourly, l.value.hourly % 1 !== 0)} an hour.</span></span><span className="num shrink-0 font-medium text-ink">{money(l.value.hours)}</span></li>
            <li className="flex items-baseline justify-between gap-3 py-2.5"><span className="font-medium text-ink">Total, a year</span><span className="num shrink-0 font-medium text-ink">{money(l.value.total)}</span></li>
          </ul>
        ) : <Skeleton className="mt-2 h-24 w-full" />}
        <Note className="mt-2">Every part is an estimate, worked out as on the hotel&apos;s Overview. The hourly cost is €30 at the rates finance set.</Note>
        <button type="button" onClick={() => go("/")} className={cn(linkButton("secondary"), "mt-3")}>Open this hotel&apos;s Overview</button>
      </section>
    </div>
  );
}

export default function GroupPage() {
  const { user } = useView();
  const router = useRouter();
  const setScope = useDemo((s) => s.setScope);
  const scoped = useDemo((s) => s.scope.propertyId !== "all" || s.scope.outletId !== "all");
  const allowed = can(user, "group.view");
  // Hotels is always the whole group: coming back from one hotel's page, the top bar returns to All hotels so it never disagrees with this page.
  useEffect(() => {
    if (allowed && scoped) setScope({ propertyId: "all", outletId: "all", dept: "all" });
  }, [allowed, scoped, setScope]);
  const res = useApi<{ hotels: HotelRollout[] }>(allowed ? "/api/group" : null);
  const hotels = res.data?.hotels;
  const [parts, setParts] = useState<Record<string, HotelLedger>>({});
  const take = useCallback((l: HotelLedger) => setParts((p) => (p[l.propertyId] === l ? p : { ...p, [l.propertyId]: l })), []);
  const [open, setOpen] = useState<string | null>(null);
  // The group's own currency, as Overview uses for all hotels together.
  const currency: Currency = scopeCurrency(user, { propertyId: "all", outletId: "all", dept: "all" });
  const group = orgById(orgOfUser(user))?.name ?? "The group";

  const totals = useMemo(() => {
    if (!hotels) return null;
    const ready = hotels.every((h) => parts[h.propertyId]);
    // Added up exactly as Overview adds up all hotels, so the two pages always show the same total.
    const group = ready ? mergeLedgers(hotels.map((h) => parts[h.propertyId]), currency) : null;
    const steps = sum(hotels, (h) => h.steps.length);
    const done = sum(hotels, (h) => h.steps.filter((s) => s.done).length);
    const now = { active: sum(hotels, (h) => h.weeks.at(-1)?.active ?? 0), accounts: sum(hotels, (h) => h.weeks.at(-1)?.accounts ?? 0) };
    const before = { active: sum(hotels, (h) => h.weeks.at(-5)?.active ?? 0), accounts: sum(hotels, (h) => h.weeks.at(-5)?.accounts ?? 0) };
    return { ready, saved: group?.ledger.saved ?? 0, value: group?.value.total ?? 0, steps, done, live: hotels.filter((h) => h.status.ok).length, now, before };
  }, [hotels, parts, currency]);

  // Opens a step's page for that hotel: the top bar switches to it first, as choosing it there would.
  const go = (propertyId: string) => (href: string) => {
    setScope({ propertyId, outletId: "all" });
    setOpen(null);
    router.push(href);
  };

  if (!allowed) return <EmptyState title="Hotels is for the regional manager">It shows every hotel of the group side by side.</EmptyState>;
  const g = (n: number) => fmtMoney(n, currency);
  const shown = open ? hotels?.find((h) => h.propertyId === open) : undefined;

  return (
    <div className="space-y-4">
      <PageHeader title="Hotels" lead={`${group}, ${allowedProperties(user).length} hotels. Simulated data.`} />
      {res.error && <WidgetError>The hotels could not load. Try again in a moment.</WidgetError>}
      {totals ? (
        <SummaryBar items={[
          { label: "Rollout complete", value: `${totals.live} of ${hotels!.length} hotels`, note: `${totals.done} of ${totals.steps} steps done` },
          { label: "Using Tyll this week", value: fmtPct(pct(totals.now.active, totals.now.accounts), 0), note: `${totals.now.active} of ${totals.now.accounts} people`, compare: shareCompare(pct(totals.now.active, totals.now.accounts), pct(totals.before.active, totals.before.accounts)) },
          { label: "Saved, last 30 days", value: totals.ready ? g(totals.saved) : "…", tone: "pos", note: `In ${currency} at the group's rates` },
          { label: "Tyll value this year", value: totals.ready ? g(totals.value) : "…", note: "Estimate, every hotel" },
        ]} />
      ) : <Skeleton className="h-28 w-full" />}

      <section aria-label="Each hotel" className="overflow-hidden rounded-panel border border-line bg-paper shadow-panel">
        <div className="hidden gap-x-4 border-b border-hair px-5 py-2 text-xs text-steel lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem]">
          <span>Hotel</span><span>Rollout</span><span>Using Tyll this week</span><span>Saved, last 30 days</span><span>Tyll value this year</span><span className="text-end">Status</span>
        </div>
        {hotels ? (
          <ul className="divide-y divide-hair">{hotels.map((h) => <HotelRow key={h.propertyId} r={h} onLedger={take} onOpen={() => setOpen(h.propertyId)} />)}</ul>
        ) : <div className="space-y-2 p-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}
      </section>
      <Note>Rollout steps are checked against each hotel&apos;s records, so a step done anywhere in Tyll shows here at once. Use by team is simulated. Saved and value are each hotel&apos;s Overview figures, in its own currency.</Note>

      <Drawer open={!!shown} onClose={() => setOpen(null)} title={shown ? propertyById[shown.propertyId].name : ""} description={shown ? `${shown.status.reason}. Simulated data.` : undefined}>
        {shown && <HotelDetail r={shown} l={parts[shown.propertyId]} go={go(shown.propertyId)} />}
      </Drawer>
    </div>
  );
}
