"use client";
// "Margin alert": what a confirmed price rise does to a dish, why, what it costs a month, and four options with the margin
// each leaves. The F&B director records the choice (who and when); the head chef sees the same. A new selling price is a
// recommendation for the till: Tyll never changes the till.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Section } from "@/components/disclosure";
import { FirstHint } from "@/components/first-hint";
import { Badge, Button, Drawer, Note, Skeleton, cn, textLink, toast } from "@/components/ui";
import { api } from "@/lib/api";
import { ingredientById } from "@/lib/data/catalog";
import { OPTION_LABEL, type MarginOption } from "@/lib/domain/margin-alerts";
import { personName } from "@/lib/hooks";
import { usePlanDrafts } from "@/lib/plan-hooks";
import type { MarginAlertView } from "@/lib/server/margin";
import { fmtDate } from "@/lib/util";

const eur = (n: number) => `€${n.toFixed(2)}`;
const eur0 = (n: number) => `€${Math.round(n).toLocaleString("en-GB")}`;
const pct = (m: number) => `${(m * 100).toFixed(1)}%`;

export function MarginAlertDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  return id ? <AlertDrawer key={id} id={id} onClose={onClose} /> : null;
}

function AlertDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<{ alerts: MarginAlertView[]; threshold: number; mayDecide: boolean } | null>(null);
  const [picked, setPicked] = useState<string | null>(id);
  const [choice, setChoice] = useState<MarginOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const bump = usePlanDrafts((s) => s.bump);
  useEffect(() => {
    let live = true;
    api<{ alerts: MarginAlertView[]; threshold: number; mayDecide: boolean }>("/api/margin-alerts").then((d) => live && setData(d)).catch((e: unknown) => { if (live) { toast.error(e instanceof Error ? e.message : "Could not load."); onClose(); } });
    return () => { live = false; };
  }, [id, onClose]);
  const a = data?.alerts.find((x) => x.id === picked) ?? data?.alerts[0];
  const others = (data?.alerts ?? []).filter((x) => x !== a);
  const decide = async () => {
    if (!a || !choice) return;
    setBusy(true);
    try {
      const r = await api<{ alert: MarginAlertView }>("/api/margin-alerts", { method: "POST", body: { action: "decide", id: a.id, option: choice } });
      setData((d) => d && { ...d, alerts: d.alerts.map((x) => (x.id === a.id ? r.alert : x)) });
      toast.done(`Decision recorded: ${OPTION_LABEL[choice]}.`);
      bump();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer open onClose={onClose} title={a ? `Margin alert: ${a.name}` : "Margin alert"} description={a ? `Down ${a.effect.drop.toFixed(1)} points, above the ${a.threshold} point threshold` : undefined} wide>
      {!a ? <div className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div> : (
        <div className="space-y-6">
          <FirstHint id="margin-alert">When a supplier raises a price, Tyll works it through every recipe and shows what to do about it. You choose.</FirstHint>
          <section>
            <h3 className="text-[13px] font-medium text-graphite">Why</h3>
            <ul className="mt-2 space-y-2">
              {a.causes.map((c) => (
                <li key={c.at + c.ingredientId} className="text-sm text-ink">
                  {ingredientById[c.ingredientId].name}: <span className="text-graphite line-through">{eur(c.from)}</span> to <span className="font-medium">{eur(c.to)}</span> per {ingredientById[c.ingredientId].unit === "l" ? "L" : ingredientById[c.ingredientId].unit}
                  <span className="block text-xs text-steel">{c.source}, {c.ref}. Confirmed by {personName(c.by)}, {fmtDate(c.at.slice(0, 10))}</span>
                </li>
              ))}
            </ul>
            {a.causes.length > 1 && <p className="mt-2 text-[13px] text-graphite">Rises within 7 days of each other are one alert, so a slow creep is not missed.</p>}
          </section>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-[var(--radius-control)] border border-line p-4 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-steel">Selling price</dt><dd className="num mt-0.5 text-ink">{eur(a.effect.price)}</dd></div>
            <div><dt className="text-xs text-steel">Cost per portion</dt><dd className="num mt-0.5 text-ink">{eur(a.effect.costBefore)} to {eur(a.effect.costAfter)}</dd></div>
            <div><dt className="text-xs text-steel">Margin</dt><dd className="num mt-0.5 text-ink">{pct(a.effect.marginBefore)} to <span className="font-medium">{pct(a.effect.marginAfter)}</span></dd></div>
            <div><dt className="text-xs text-steel">A month, at current sales</dt><dd className="num mt-0.5 font-medium text-ink">{eur0(a.effect.monthlyImpact)} less</dd></div>
          </dl>
          <Section id="margin.how" title="How this is worked out" summary={`(${eur(a.effect.costAfter)} − ${eur(a.effect.costBefore)}) × ${a.effect.unitsPerMonth} portions sold in the last 30 days.`}>
            <ul className="list-disc space-y-1 ps-5 text-sm text-graphite">
              <li>Cost per portion is the recipe at the new price. Margin is (price − cost) ÷ price, before VAT.</li>
              <li>Stock already on the shelf stays at its average cost and moves towards the new price as it is used.</li>
              <li>An alert opens when a dish loses {a.threshold} points or more. The F&amp;B director sets this in <Link href="/settings?tab=purchasing" prefetch={false} className={textLink}>Settings, Purchasing</Link>.</li>
            </ul>
          </Section>

          {a.status === "decided" && a.decision ? (
            <div className="rounded-[var(--radius-control)] border border-pos/40 bg-pos-soft/40 p-4">
              <Badge tone="pos">Decided: {OPTION_LABEL[a.decision.option]}</Badge>
              <p className="mt-2 text-sm text-ink">{a.decision.detail}</p>
              <p className="mt-1 text-xs text-steel">Recorded by {personName(a.decision.by)}, {fmtDate(a.decision.at.slice(0, 10))} {a.decision.at.slice(11, 16)}. Margin from now on: {pct(a.decision.margin)}.</p>
            </div>
          ) : (
            <section>
              <h3 className="text-[13px] font-medium text-graphite">What to do</h3>
              <div role="radiogroup" aria-label="What to do" className="mt-2 grid gap-2 sm:grid-cols-2">
                {a.options.map((o) => (
                  <button key={o.option} type="button" role="radio" aria-checked={choice === o.option} disabled={!data!.mayDecide} onClick={() => setChoice(o.option)}
                    className={cn("rounded-[var(--radius-control)] border p-4 text-start transition-colors duration-150", choice === o.option ? "border-accent bg-accent-soft" : "border-line hover:bg-cloud", !data!.mayDecide && "cursor-default hover:bg-transparent")}>
                    <span className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-ink">{OPTION_LABEL[o.option]}</span><span className="num text-sm text-ink">{pct(o.margin)}</span></span>
                    <span className="mt-1 block text-[13px] text-graphite">{o.detail}</span>
                    <span className="mt-1 block text-xs text-steel">New margin {pct(o.margin)}, was {pct(a.effect.marginBefore)}</span>
                  </button>
                ))}
              </div>
              {data!.mayDecide ? (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button variant="primary" disabled={!choice || busy} onClick={() => void decide()}>Record decision</Button>
                  <p className="text-xs text-steel">{choice === "raise_price" ? "A recommendation: change the price in the till yourself. Tyll does not change the till." : choice === "switch_supplier" ? "The next orders of this item go to the other supplier." : "Recorded with your name and the time."}</p>
                </div>
              ) : <p className="mt-3 text-[13px] text-steel">The F&amp;B director records the decision.</p>}
            </section>
          )}
          {others.length > 0 && (
            <section>
              <h3 className="text-[13px] font-medium text-graphite">Other margin alerts</h3>
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">
                {(all ? others : others.slice(0, 3)).map((x) => (
                  <li key={x.id}><button type="button" onClick={() => { setPicked(x.id); setChoice(null); }} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start text-sm hover:bg-cloud"><span className="text-ink">{x.name}</span><span className="text-graphite">{x.status === "decided" ? "Decided" : `Down ${x.effect.drop.toFixed(1)} points`}</span></button></li>
                ))}
              </ul>
              {!all && others.length > 3 && <button type="button" className={cn(textLink, "mt-2")} onClick={() => setAll(true)}>Show all {others.length}</button>}
            </section>
          )}
          <Note>Prices, recipes and sales are simulated. Tyll recommends; a person decides.</Note>
        </div>
      )}
    </Drawer>
  );
}
