"use client";
// Purchasing settings for a hotel: how stock is valued (the controller's or general manager's choice), VAT, currency,
// approval limits and the statuses a purchase order goes through.
import { useState, type ChangeEvent } from "react";
import { Badge, Button, Field, Note, Panel, Segmented, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { can } from "@/lib/domain/access";
import { DEFAULT_THRESHOLD } from "@/lib/domain/margin-alerts";
import { useUser } from "@/lib/hooks";
import { toast } from "@/components/ui";
import { propertyById } from "@/lib/data/catalog";
import { usePurchasingSettings, useProcAction } from "@/lib/procurement-hooks";
import { fmtDate, fmtMoney, fmtPct } from "@/lib/util";

const METHODS = [
  { value: "wac", label: "Weighted average cost", text: "Every unit at the average price paid for the item's recent purchases. The usual choice for food and beverage." },
  { value: "fifo", label: "FIFO", text: "First in, first out: what is left is the newest stock, valued at the newest purchase prices." },
  { value: "last", label: "Last purchase price", text: "Every unit at the most recent invoiced price." },
] as const;

type Settings = NonNullable<ReturnType<typeof usePurchasingSettings>["data"]>;

/** Approval limits, net of VAT. The financial controller or the general manager change them; they apply from each order's next step. */
function ApprovalLimits({ propertyId, data, money }: { propertyId: string; data: Settings; money: (n: number) => string }) {
  const act = useProcAction();
  const l = data.limits;
  const [draft, setDraft] = useState<{ accountingAbove: string; fnbAbove: string; managerAbove: string } | null>(null);
  const shown = draft ?? { accountingAbove: String(l.accountingAbove), fnbAbove: String(l.fnbAbove), managerAbove: String(l.managerAbove) };
  const set = (k: keyof typeof shown) => (e: ChangeEvent<HTMLInputElement>) => setDraft({ ...shown, [k]: e.target.value });
  const changed = !!draft && (Number(draft.accountingAbove) !== l.accountingAbove || Number(draft.fnbAbove) !== l.fnbAbove || Number(draft.managerAbove) !== l.managerAbove);
  const save = async () => {
    try {
      await act("/api/procurement", { action: "save_settings", propertyId, limits: { accountingAbove: Number(shown.accountingAbove), fnbAbove: Number(shown.fnbAbove), managerAbove: Number(shown.managerAbove) } });
      toast.done("Approval limits saved. Each order follows them from its next approval step.");
      setDraft(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "The limits could not be saved."); }
  };
  return (
    <section>
      <h3 className="text-[13px] font-medium text-ink">Approval limits, before VAT</h3>
      <ul className="mt-1 space-y-1 text-graphite">
        <li>Purchasing reviews every order.</li>
        <li>Accounting approves {l.accountingAbove > 0 ? `orders over ${money(l.accountingAbove)}` : "every order"}.</li>
        <li>The {l.fnbLabel} approves orders over {money(l.fnbAbove)}.</li>
        <li>The {l.managerLabel.toLowerCase()} also approves orders over {money(l.managerAbove)}.</li>
        <li>Nobody approves an order they raised. The storekeeper receives; purchasing or the author sends.</li>
      </ul>
      {data.mayChange ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Accounting, over (0 is every order)" type="number" inputMode="numeric" min={0} step={100} value={shown.accountingAbove} onChange={set("accountingAbove")} className="w-56" />
          <Field label={`${l.fnbLabel}, over`} type="number" inputMode="numeric" min={0} step={100} value={shown.fnbAbove} onChange={set("fnbAbove")} className="w-44" />
          <Field label={`${l.managerLabel}, over`} type="number" inputMode="numeric" min={0} step={100} value={shown.managerAbove} onChange={set("managerAbove")} className="w-44" />
          {changed && <Button variant="primary" onClick={save}>Save limits</Button>}
        </div>
      ) : <Note className="mt-2">The financial controller or the general manager sets the limits.</Note>}
      {data.limitsSet && <p className="mt-2 text-xs text-steel">Set by {data.limitsSet.by} on {fmtDate(data.limitsSet.at.slice(0, 10))} at {data.limitsSet.at.slice(11, 16)}.</p>}
    </section>
  );
}

/** Step 4: a new contract price above today's by more than this opens a price alert for purchasing. Default 5%. */
function PriceRiseSetting({ propertyId, data }: { propertyId: string; data: Settings }) {
  const act = useProcAction();
  const pct = Math.round((data.settings.priceRiseAlert ?? 0.05) * 1000) / 10;
  const [v, setV] = useState<string | null>(null);
  const save = async () => {
    try {
      await act("/api/procurement", { action: "price_threshold", propertyId, threshold: Number(v) / 100 });
      toast.done(`Price alerts now open above ${Number(v)}%. Applies to the next price list.`);
      setV(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "The alert could not be saved."); }
  };
  return (
    <section>
      <h3 className="text-[13px] font-medium text-ink">Price rise alert</h3>
      <p className="mt-1 text-graphite">When a supplier&rsquo;s new contract price is more than {pct}% above today&rsquo;s, purchasing and the regional manager get a price alert before it applies.</p>
      {data.mayChange ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Alert above (%)" type="number" inputMode="decimal" min={1} max={50} step={0.5} value={v ?? String(pct)} onChange={(e) => setV(e.target.value)} className="w-40" />
          {v !== null && Number(v) !== pct && <Button variant="primary" onClick={save}>Save alert</Button>}
        </div>
      ) : <Note className="mt-2">The financial controller or the general manager sets the alert.</Note>}
    </section>
  );
}

export function PurchasingSettings({ propertyId }: { propertyId: string }) {
  const { data } = usePurchasingSettings(propertyId);
  const act = useProcAction();
  const user = useUser();
  const [method, setMethod] = useState<string | null>(null);
  const [threshold, setThreshold] = useState<string | null>(null);
  const [savedPts, setSavedPts] = useState<number | null>(null);
  const [tol, setTol] = useState<string | null>(null);
  const [savedTol, setSavedTol] = useState<number | null>(null);
  if (!data) return <Panel title="Purchasing"><Skeleton className="h-32 w-full" /></Panel>;
  const money = (n: number) => fmtMoney(n, data.currency as "EUR");
  const chosen = method ?? data.settings.valuation;
  const save = async () => {
    try { await act("/api/procurement", { action: "save_settings", propertyId, valuation: chosen }); toast.done(`Stock is now valued at ${METHODS.find((m) => m.value === chosen)!.label.toLowerCase()}. Every stock value says so.`); setMethod(null); }
    catch (e) { toast.error(e instanceof Error ? e.message : "The setting could not be saved."); }
  };
  const pts = savedPts ?? data.settings.marginAlertPts ?? DEFAULT_THRESHOLD;
  const saveThreshold = async () => {
    try {
      const r = await api<{ threshold: number }>("/api/margin-alerts", { method: "POST", body: { action: "threshold", propertyId, threshold: Number(threshold) } });
      setSavedPts(r.threshold);
      setThreshold(null);
      toast.done(`Margin alerts now open at ${r.threshold} points. Applies to the next confirmed price change.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "The threshold could not be saved."); }
  };
  const tolPct = Math.round((savedTol ?? data.settings.shortWeightPct ?? 0.02) * 1000) / 10;
  const saveTol = async () => {
    try {
      const r = await api<{ tolerance: number }>("/api/delivery-notes", { method: "POST", body: { action: "tolerance", propertyId, pct: Number(tol) } });
      setSavedTol(r.tolerance); setTol(null);
      toast.done(`Short weight now starts above ${Math.round(r.tolerance * 1000) / 10}%. Applies to the next delivery note.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "The tolerance could not be saved."); }
  };
  return (
    <Panel title="Purchasing" description={`${propertyById[propertyId].name}. Each hotel sets its own.`}>
      <div className="space-y-6 text-sm">
        <section>
          <h3 className="text-[13px] font-medium text-ink">Stock valuation</h3>
          <div className="mt-2">{data.mayChange ? <Segmented label="Valuation method" value={chosen} onChange={(v) => setMethod(v)} options={METHODS.map((m) => ({ value: m.value, label: m.label }))} /> : <Badge tone="ink">{METHODS.find((m) => m.value === chosen)!.label}</Badge>}</div>
          <p className="mt-2 text-graphite">{METHODS.find((m) => m.value === chosen)!.text}</p>
          {data.mayChange ? (method && method !== data.settings.valuation && <Button className="mt-3" variant="primary" onClick={save}>Use this method</Button>) : <Note className="mt-2">The financial controller or the general manager chooses the method.</Note>}
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          <div><h3 className="text-[13px] font-medium text-ink">Currency</h3><p className="mt-1 text-graphite">{data.currency}. Each hotel works in its own currency, set in Settings, Hotel. Two currencies are never added as they stand: a view across hotels converts each at the rates finance set.</p></div>
          <div><h3 className="text-[13px] font-medium text-ink">VAT</h3><p className="mt-1 text-graphite">{data.vat.label}: {data.vat.rates.map((r) => `${r.area.toLowerCase()} ${fmtPct(r.rate, r.rate * 100 % 1 ? 1 : 0)}`).join(", ")}. Shown on every purchase order and invoice.</p></div>
        </section>
        <ApprovalLimits propertyId={propertyId} data={data} money={money} />
        <section>
          <h3 className="text-[13px] font-medium text-ink">Sending approved orders</h3>
          <p className="mt-1 text-graphite">{data.autoSend ? "On: once an order has every approval it needs, it goes to the supplier on its own, by the supplier's channel (email or WhatsApp with the PDF, or the supplier's ordering system). Suppliers who take orders by phone wait for purchasing to call." : "Off: purchasing sends each approved order from the order itself."} Simulated in this demo: no supplier is contacted.</p>
          {data.maySending && <Button className="mt-3" onClick={async () => { try { await act("/api/procurement", { action: "save_settings", propertyId, autoSend: !data.autoSend }); toast.done(data.autoSend ? "Approved orders now wait for purchasing to send them." : "Approved orders now go to the supplier on their own."); } catch (e) { toast.error(e instanceof Error ? e.message : "The setting could not be saved."); } }}>{data.autoSend ? "Turn automatic sending off" : "Turn automatic sending on"}</Button>}
        </section>
        <section>
          <h3 className="text-[13px] font-medium text-ink">Margin alerts</h3>
          <p className="mt-1 text-graphite">When a confirmed price rise takes a dish&rsquo;s margin down by {pts} points or more, the F&amp;B director and the head chef get a margin alert with four options. Rises within 7 days of each other count as one.</p>
          {user && can(user, "purchase.approveFnb") ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Field label="Alert when the margin falls by (points)" type="number" inputMode="decimal" min={1} max={15} step={0.5} value={threshold ?? String(pts)} onChange={(e) => setThreshold(e.target.value)} className="w-56" />
              {threshold !== null && Number(threshold) !== pts && <Button variant="primary" onClick={saveThreshold}>Save threshold</Button>}
            </div>
          ) : <Note className="mt-2">The F&amp;B director sets the threshold.</Note>}
        </section>
        {/* Only for the people who set the alert or receive it; a chef or bar manager sees the settings as before. */}
        {(data.mayChange || user?.role === "purchasing" || user?.role === "regional_manager") && <PriceRiseSetting propertyId={propertyId} data={data} />}
        <section>
          <h3 className="text-[13px] font-medium text-ink">Short weight</h3>
          <p className="mt-1 text-graphite">When the receiving scale shows less than the delivery note by more than {tolPct}%, the line is a &ldquo;Short weight&rdquo; difference with a credit request. Smaller gaps are ordinary variation.</p>
          {user && (can(user, "purchase.review") || can(user, "purchase.approveFnb")) ? (
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Field label="Tolerance (%)" type="number" inputMode="decimal" min={0} max={10} step={0.5} value={tol ?? String(tolPct)} onChange={(e) => setTol(e.target.value)} className="w-40" />
              {tol !== null && Number(tol) !== tolPct && <Button variant="primary" onClick={saveTol}>Save tolerance</Button>}
            </div>
          ) : <Note className="mt-2">Purchasing or the F&amp;B director sets the tolerance.</Note>}
        </section>
        <section>
          <h3 className="text-[13px] font-medium text-ink">Purchase order statuses</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">{data.statuses.filter((s) => !["rejected", "changes"].includes(s.id)).map((s) => <Badge key={s.id}>{s.label}</Badge>)}</div>
        </section>
      </div>
    </Panel>
  );
}
