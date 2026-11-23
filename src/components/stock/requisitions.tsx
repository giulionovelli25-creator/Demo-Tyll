"use client";
// Requisitions and transfers, a tab of Stock levels. Outlets ask the main store for stock, on a phone or on paper; a slip
// is photographed and read through the shared capture pattern; the storekeeper issues what the store has; the outlet
// confirms it arrived. Stock moves, and its cost is charged to the outlet, only when it is issued.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Camera, Plus, Trash2 } from "lucide-react";
import { Section } from "@/components/disclosure";
import { FirstHint } from "@/components/first-hint";
import { Badge, Button, Drawer, EmptyState, Field, Panel, Select, Skeleton, TableWrap, Td, Th, WidgetError, cn, rowClass, textLink, toast } from "@/components/ui";
import { CaptureStart, ConfirmBar, ItemPicker, PhotoPane, ReadField, ReadProblem, SIMULATED, uploadedNote } from "@/components/scan/capture";
import { ingredientById, outletById } from "@/lib/data/catalog";
import { placeName, qtyName } from "@/lib/domain/requisitions";
import { personName } from "@/lib/hooks";
import { useMutate, usePlanDrafts } from "@/lib/plan-hooks";
import { api } from "@/lib/api";
import type { RequisitionView, RequisitionsOut, SlipReview } from "@/lib/server/requisitions";
import { fmtDate } from "@/lib/util";

const eur = (n: number) => `€${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TONE: Record<string, "accent" | "warn" | "pos" | "neutral"> = { requested: "accent", partly_issued: "warn", issued: "neutral", received: "pos" };
const unit = (g: string) => { const u = ingredientById[g]?.unit; return u === "each" ? "units" : u === "l" ? "L" : u; };
const when = (at: string) => `${fmtDate(at.slice(0, 10))} ${at.slice(11, 16)}`;

/** "24 lemons, 18 tonic and 1.4 L house gin", each item its own piece so each one translates. */
export function Items({ lines }: { lines: readonly { ingredientId: string; qty: number }[] }) {
  const shown = lines.filter((l) => l.qty > 0);
  return <>{shown.map((l, i) => <span key={l.ingredientId}>{i > 0 && <span>{i === shown.length - 1 ? " and " : ", "}</span>}<span>{qtyName(l.ingredientId, l.qty)}</span></span>)}</>;
}

export function useRequisitions() {
  const version = usePlanDrafts((s) => s.version);
  const [data, setData] = useState<RequisitionsOut | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api<RequisitionsOut>("/api/requisitions").then((d) => live && setData(d)).catch(() => live && setData(null));
    return () => { live = false; };
  }, [version]);
  return data;
}

export function Requisitions() {
  const data = useRequisitions();
  const params = useSearchParams();
  const [scan, setScan] = useState(params.get("scan") === "slip");
  const [asking, setAsking] = useState(false);
  const [issuing, setIssuing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(params.get("open"));
  const [all, setAll] = useState(false);
  if (data === undefined) return <div className="space-y-4" aria-busy><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>;
  if (data === null) return <WidgetError>Requisitions could not load.</WidgetError>;
  const waiting = data.requisitions.filter((r) => data.mayIssue && (r.status === "requested" || r.status === "partly_issued") && r.from === "main");
  const toReceive = data.requisitions.filter((r) => r.mayReceive);
  const rest = data.requisitions.filter((r) => !waiting.includes(r) && !toReceive.includes(r));
  const shown = all ? rest : rest.slice(0, 5);
  const leakValue = data.leaks.reduce((t, l) => t + l.value, 0);
  const chargedTotal = data.charged.reduce((t, c) => t + Math.max(0, c.value), 0);
  const find = (id: string | null) => data.requisitions.find((r) => r.id === id) ?? null;
  return (
    <div className="space-y-5">
      <Panel title="Requisitions and transfers" description="Outlets ask the main store for stock. Stock moves, and its cost is charged to the outlet, only when the store issues it."
        action={data.mayRequest || data.mayIssue ? <Button variant="primary" size="sm" data-action="scan-slip" onClick={() => setScan(true)}><Camera size={15} aria-hidden /> <span className="hidden sm:inline">Scan a requisition slip</span><span className="sm:hidden">Scan slip</span></Button> : undefined}>
        <div className="space-y-5">
          <FirstHint id="requisitions">Photograph a paper requisition slip: Tyll reads the outlet, the items and the quantities, and the storekeeper confirms what was issued.</FirstHint>
          {data.leaks.length > 0 && (
            <p className="text-sm text-graphite"><span className="font-medium text-ink">{data.leaks.length} {data.leaks.length === 1 ? "issue" : "issues"} to check this week</span>, {eur(leakValue)} at cost: stock issued without a request or above it. <a href="#req-leaks" className={textLink}>See which</a></p>
          )}
          {waiting.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-graphite">Waiting to be issued</h3>
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">{waiting.map((r) => <Row key={r.id} r={r} onOpen={() => setViewing(r.id)} action={<Button size="sm" variant="primary" onClick={() => setIssuing(r.id)}>Issue</Button>} />)}</ul>
            </div>
          )}
          {toReceive.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-graphite">On the way to you</h3>
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">{toReceive.map((r) => <Row key={r.id} r={r} onOpen={() => setViewing(r.id)} action={<ReceiveButton id={r.id} />} />)}</ul>
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-medium text-graphite">{waiting.length || toReceive.length ? "Earlier" : "Latest"}</h3>
              {data.mayRequest && <button type="button" className={textLink} onClick={() => setAsking(true)}><Plus size={14} aria-hidden /> New requisition</button>}
            </div>
            {rest.length === 0 ? <div className="mt-2"><EmptyState title="No requisitions yet">Photograph a slip, or raise one in Tyll.</EmptyState></div> : (
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">{shown.map((r) => <Row key={r.id} r={r} onOpen={() => setViewing(r.id)} />)}</ul>
            )}
            {!all && rest.length > 5 && <button type="button" className={cn(textLink, "mt-2")} onClick={() => setAll(true)}>Show all {rest.length} requisitions</button>}
          </div>
        </div>
      </Panel>
      {data.charged.length > 0 && (
        <Section id="req.charged" title="Charged to outlets this week" summary={`${eur(chargedTotal)} issued to ${data.charged.length} ${data.charged.length === 1 ? "outlet" : "outlets"} in the last 7 days, at weighted average cost.`}>
          <table className="w-full max-w-md text-sm">
            <thead><tr className="text-xs text-steel"><th className="py-1.5 text-start font-medium">Outlet</th><th className="py-1.5 text-end font-medium">Charged</th></tr></thead>
            <tbody className="num">{data.charged.map((c) => <tr key={c.outletId} className="border-t border-hair"><td className="py-1.5 text-graphite">{placeName(c.outletId)}</td><td className="text-end text-ink">{eur(c.value)}</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-[13px] text-graphite">Each issue is valued at the item&rsquo;s weighted average cost on the day it was issued and charged to the outlet that received it, so its food and beverage cost lands where the stock was used. A transfer moves the cost from the outlet that sent it to the one that received it.</p>
        </Section>
      )}
      {data.leaks.length > 0 && (
        <div id="req-leaks" className="scroll-mt-24">
          <Section id="req.leaks" title="Issued without a request or above it" summary={`${data.leaks.length} to check, ${eur(leakValue)} at cost. Not proof of a loss: a request can be missing for a good reason.`}>
            <ul className="space-y-2">
              {data.leaks.map((l) => (
                <li key={`${l.kind}-${l.requisitionId}-${l.ingredientId}-${l.date}`} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hair pb-2 text-sm">
                  <span className="min-w-0"><Badge tone="warn">{l.kind === "no_request" ? "No request" : "Above the request"}</Badge> <span className="ms-1 text-ink"><Items lines={[{ ingredientId: l.ingredientId, qty: l.qty }]} /> <span>{l.kind === "no_request" ? "issued with no request behind it" : "issued above what was asked"}</span></span><span className="block text-xs text-steel">{placeName(l.to)}, {fmtDate(l.date)}{l.requisitionId ? `, ${l.requisitionId}` : ""}</span></span>
                  <span className="num text-ink">{eur(l.value)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-graphite">Checked on every issue: an item the store gave out that the outlet did not ask for, a quantity above what was asked, and stock moved to an outlet with no requisition behind it.</p>
          </Section>
        </div>
      )}
      {scan && <SlipDrawer onClose={() => setScan(false)} onDone={(id) => { setScan(false); setViewing(id); }} />}
      {asking && <NewRequisition outlets={data.outlets} onClose={() => setAsking(false)} />}
      {issuing && find(issuing) && <IssueDrawer r={find(issuing)!} stock={data.stock ?? {}} costs={data.costs} onClose={() => setIssuing(null)} />}
      <Detail r={find(viewing)} onClose={() => setViewing(null)} />
    </div>
  );
}

function Row({ r, onOpen, action }: { r: RequisitionView; onOpen: () => void; action?: React.ReactNode }) {
  const asked = r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: l.requested }));
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start">
        <span className="flex flex-wrap items-center gap-2 text-sm text-ink">{placeName(r.to)}{r.kind === "transfer" && <span className="text-steel">from {placeName(r.from)}</span>} <Badge tone={TONE[r.status]}>{r.statusLabel}</Badge>{r.slip && <span className="inline-flex items-center gap-1 text-xs text-steel"><Camera size={12} aria-hidden /> Slip</span>}</span>
        <span className="mt-0.5 block text-[13px] text-graphite"><Items lines={r.issues.length ? r.issues.flatMap((i) => i.lines) : asked} /></span>
        {r.stillToCome.length > 0 && r.issues.length > 0 && <span className="mt-0.5 block text-[13px] font-medium text-warn"><Items lines={r.stillToCome} /> <span>still to come</span></span>}
        <span className="mt-0.5 block text-xs text-steel">{r.id}, {r.slip ? `paper slip photographed by ${personName(r.slip.scannedBy)}` : `asked by ${personName(r.requested.by)}`} {when(r.requested.at)}{r.value > 0 ? `, ${eur(r.value)} charged` : ""}</span>
      </button>
      {action}
    </li>
  );
}

function ReceiveButton({ id }: { id: string }) {
  const mutate = useMutate();
  const [busy, setBusy] = useState(false);
  return <Button size="sm" variant="primary" disabled={busy} onClick={async () => { setBusy(true); const r = await mutate("/api/requisitions", { action: "receive", id }); setBusy(false); if (r.ok) toast.done("Received. Recorded with your name and the time."); else toast.error(r.error); }}>Confirm received</Button>;
}

function Detail({ r, onClose }: { r: RequisitionView | null; onClose: () => void }) {
  return (
    <Drawer open={!!r} onClose={onClose} title={r ? `${r.id}, ${placeName(r.to)}` : ""} description={r ? `${r.statusLabel}. ${r.kind === "transfer" ? `Transfer from ${placeName(r.from)}.` : "From the main store."}` : undefined} wide>
      {r && (
        <div className="grid gap-5 md:grid-cols-2">
          {r.slip ? <PhotoPane src={r.slip.image} alt={`Requisition slip for ${r.id}`} caption={`Photographed by ${personName(r.slip.scannedBy)}, ${when(r.slip.scannedAt)}${r.slip.uploaded ? ". The demo kept the sample the photo was matched to." : ""}`} /> : <p className="text-sm text-steel">Raised in Tyll, no paper slip.</p>}
          <div className="space-y-4">
            <TableWrap>
              <table className="w-full text-sm">
                <thead><tr><Th>Item</Th><Th align="right">Asked</Th><Th align="right">Issued</Th></tr></thead>
                <tbody>
                  {r.lines.map((l) => {
                    const issued = r.issues.reduce((t, i) => t + i.lines.filter((x) => x.ingredientId === l.ingredientId).reduce((u, x) => u + x.qty, 0), 0);
                    return (
                      <tr key={l.ingredientId} className={rowClass}>
                        <Td>{ingredientById[l.ingredientId].name}{l.written && <span className="block text-xs text-steel"><span>Written:</span> <span translate="no">&ldquo;{l.written.text}&rdquo;</span>{l.written.rule ? <span>, {l.written.rule}</span> : null}</span>}</Td>
                        <Td align="right">{l.requested} {unit(l.ingredientId)}</Td>
                        <Td align="right" className={issued < l.requested && r.issues.length ? "font-medium text-warn" : "text-ink"}>{r.issues.length ? `${Math.round(issued * 1000) / 1000} ${unit(l.ingredientId)}` : "Not yet"}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
            {r.stillToCome.length > 0 && r.issues.length > 0 && <p className="text-sm font-medium text-warn"><Items lines={r.stillToCome} /> <span>still to come</span></p>}
            <ol className="space-y-1.5 text-[13px] text-graphite">
              <li>{r.requested.via === "slip" && r.slip ? <>Asked on a paper slip{r.slip.writtenBy ? <>, written by <span translate="no">{r.slip.writtenBy}</span></> : ""} at {placeName(r.to)}; photographed by {personName(r.slip.scannedBy)}, {when(r.slip.scannedAt)}.</> : <>Asked by {personName(r.requested.by)} in Tyll, {when(r.requested.at)}.</>}{r.requested.note ? ` ${r.requested.note}` : ""}</li>
              {r.issues.map((i) => (
                <li key={i.id}><span>Issued by {personName(i.by)}, {when(i.at)}:</span> <Items lines={i.lines} /><span>, {eur(i.lines.reduce((t, l) => t + l.qty * l.unitCost, 0))} charged to {placeName(r.to)}.</span> <span>{i.received ? `Received by ${personName(i.received.by)}, ${when(i.received.at)}.` : "Not yet received."}</span></li>
              ))}
            </ol>
            {r.planted && <p className="text-xs text-steel">Demo history: this requisition stands in for stock the demo&rsquo;s records already moved, so it does not move stock again.</p>}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function IssueDrawer({ r, stock, costs, onClose }: { r: RequisitionView; stock: Record<string, number>; costs: Record<string, number>; onClose: () => void }) {
  const mutate = useMutate();
  const [busy, setBusy] = useState(false);
  const left = (g: string) => r.lines.find((l) => l.ingredientId === g)!.requested - r.issues.reduce((t, i) => t + i.lines.filter((x) => x.ingredientId === g).reduce((u, x) => u + x.qty, 0), 0);
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(r.lines.map((l) => [l.ingredientId, Math.max(0, Math.min(left(l.ingredientId), stock[l.ingredientId] ?? 0))])));
  const lines = r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: qty[l.ingredientId] ?? 0 })).filter((l) => l.qty > 0);
  const over = r.lines.find((l) => (qty[l.ingredientId] ?? 0) > (stock[l.ingredientId] ?? 0) + 1e-9);
  const short = r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: Math.max(0, left(l.ingredientId) - (qty[l.ingredientId] ?? 0)) })).filter((l) => l.qty > 0);
  const go = async () => {
    setBusy(true);
    const res = await mutate("/api/requisitions", { action: "issue", id: r.id, lines });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.done(short.length ? `Partly issued to ${placeName(r.to)}. The rest stays on the requisition, still to come.` : `Issued to ${placeName(r.to)}.`);
    onClose();
  };
  return (
    <Drawer open onClose={onClose} title={`Issue ${r.id} to ${placeName(r.to)}`} description="Issue what the main store has. Anything short stays on the requisition, still to come.">
      <div className="space-y-3">
        {r.lines.map((l) => (
          <div key={l.ingredientId} className="rounded-[var(--radius-control)] border border-line px-3 py-2.5">
            <p className="text-sm text-ink">{ingredientById[l.ingredientId].name}</p>
            <p className="text-xs text-steel">Asked {left(l.ingredientId)} {unit(l.ingredientId)}, main store has {stock[l.ingredientId] ?? 0} {unit(l.ingredientId)}</p>
            <Field label={`Issue (${unit(l.ingredientId)})`} type="number" inputMode="decimal" min={0} step="any" value={qty[l.ingredientId] ?? 0} onChange={(e) => setQty({ ...qty, [l.ingredientId]: Number(e.target.value) })} className="mt-2 w-36" error={(qty[l.ingredientId] ?? 0) > (stock[l.ingredientId] ?? 0) + 1e-9 ? "More than the main store has" : undefined} />
          </div>
        ))}
        <ConfirmBar busy={busy} left={0} disabled={!lines.length || !!over} onConfirm={() => void go()} label="Confirm"
          summary={lines.length ? <><span>Moves</span> <Items lines={lines} /> <span>from Main store to {placeName(r.to)}, {eur(lines.reduce((t, l) => t + l.qty * (costs[l.ingredientId] ?? 0), 0))} charged to {placeName(r.to)}.</span>{short.length > 0 && <> <Items lines={short} /> <span>still to come.</span></>}</> : "Enter what you issue."}
          note="Stock and the outlet's cost change now. Recorded with your name and the time." />
      </div>
    </Drawer>
  );
}

interface LineState { key: string; ingredientId: string | null; qty: number | null; issue: number; checked: boolean; create?: string; hand?: boolean }

/** Photograph a requisition slip: capture, What Tyll read, Confirm. The storekeeper can issue in the same step. */
export function SlipDrawer({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const mutate = useMutate();
  const [review, setReview] = useState<SlipReview | null>(null);
  const [wrong, setWrong] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outlet, setOutlet] = useState<{ id: string; checked: boolean }>({ id: "", checked: false });
  const [lines, setLines] = useState<LineState[]>([]);
  const [issueNow, setIssueNow] = useState(true);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const read = async (body: Record<string, unknown>) => {
    setBusy(true); setWrong(false);
    try {
      const r = await api<{ review?: SlipReview; wrongDocument?: unknown }>("/api/requisitions", { method: "POST", body: { action: "read", ...body } });
      if (r.wrongDocument) { setWrong(true); setReview(null); return; }
      const rv = r.review!;
      setReview(rv);
      setOutlet({ id: rv.outlet.outletId ?? "", checked: false });
      setLines(rv.lines.map((l) => ({ key: l.key, ingredientId: l.ingredientId, qty: l.qty, issue: Math.max(0, Math.min(l.qty ?? 0, l.available ?? Infinity)), checked: false })));
      setIssueNow(rv.mayIssue);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };
  const restart = () => { setReview(null); setWrong(false); setPhoto(null); };
  const byHand = () => { setReview((rv) => rv ?? null); setLines([{ key: "h0", ingredientId: null, qty: null, issue: 0, checked: true, hand: true }]); };

  const rl = (key: string) => review?.lines.find((l) => l.key === key);
  const need = useMemo(() => {
    if (!review) return [] as string[];
    return [...(review.outlet.highlight && !outlet.checked ? ["outlet"] : []), ...lines.filter((l) => !l.hand && (rl(l.key)?.highlight.length ?? 0) > 0 && !l.checked).map((l) => l.key)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review, lines, outlet]);
  const ready = lines.filter((l) => l.ingredientId && (l.qty ?? 0) > 0);
  const created = lines.filter((l) => l.create);
  const issuing = issueNow && review?.mayIssue;
  const issued = ready.map((l) => ({ ingredientId: l.ingredientId!, qty: issuing ? l.issue : 0 })).filter((l) => l.qty > 0);
  const value = issued.reduce((t, l) => t + l.qty * (rl(lines.find((x) => x.ingredientId === l.ingredientId)!.key)?.unitCost ?? 0), 0);
  const short = ready.map((l) => ({ ingredientId: l.ingredientId!, qty: Math.max(0, (l.qty ?? 0) - (issuing ? l.issue : 0)) })).filter((l) => l.qty > 0);
  const to = placeName(outlet.id || "main");
  const overStock = issuing && ready.some((l) => l.issue > (rl(l.key)?.available ?? Infinity) + 1e-9);
  const confirm = async () => {
    if (!review) return;
    setBusy(true);
    const checked = [...(review.outlet.highlight ? ["outlet"] : []), ...lines.filter((l) => l.checked).flatMap((l) => (rl(l.key)?.highlight ?? []).map((h) => `${l.key}:${h}`))];
    const res = await mutate<{ requisition: { id: string } }>("/api/requisitions", { action: "confirm", sampleId: review.scan.sampleId, uploaded: review.scan.matchedToSample, fallbackSampleId: review.scan.sampleId, outletId: outlet.id, issueNow: !!issuing, checked,
      lines: lines.filter((l) => l.ingredientId || l.create).map((l) => ({ key: l.key, ingredientId: l.ingredientId, qty: l.qty ?? 0, issue: issuing ? l.issue : undefined, ...(l.create ? { create: { name: l.create } } : {}) })) });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.done(issuing ? (short.length ? `Partly issued to ${to}. Stock and its cost are updated; the rest stays on the requisition, still to come.` : `Issued to ${to}. Stock and its cost are updated.`) : `Requisition sent to the main store for ${to}.`);
    onDone(res.data.requisition.id);
  };
  const set = (key: string, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <Drawer open onClose={onClose} title={review ? "What Tyll read" : "Scan a requisition slip"} description={SIMULATED} wide>
      {!review && !wrong ? (
        <CaptureStart kind="requisition" what="requisition slips" busy={busy} suggested="slip-azulejo-note" suggestedNote="Bar Azulejo's slip, not yet issued"
          onSample={(id) => void read({ sampleId: id })} onPhoto={(f) => { setPhoto(URL.createObjectURL(f)); void read({ uploaded: true, fallbackSampleId: "slip-azulejo-note" }); }} />
      ) : wrong ? (
        <div className="space-y-4"><ReadProblem kind="wrong" open={{ label: "delivery", href: "/deliveries#notes" }} onRetake={restart} /></div>
      ) : review && (
        <div className="space-y-4">
          {review.scan.matchedToSample && <ReadProblem kind="uploaded" why={uploadedNote("slip")} />}
          <div className="grid gap-5 md:grid-cols-2">
            <PhotoPane src={photo ?? review.scan.image} alt={photo ? "Your photo of the slip" : "Sample requisition slip"} />
            <div className="space-y-3">
              {review.scan.quality === "blurred" ? <ReadProblem kind="blurred" onRetake={restart} onByHand={() => { setReview({ ...review, scan: { ...review.scan, quality: "ok" }, outlet: { ...review.outlet, highlight: false } }); byHand(); }} /> : (
                <>
                  {review.duplicate && <div role="alert" className="rounded-[var(--radius-control)] border border-warn/50 bg-warn-soft/40 p-3 text-sm text-ink">This slip is already recorded as {review.duplicate.id} ({review.duplicate.status}). It is not counted twice.</div>}
                  {review.scan.partial && <ReadProblem kind="partial" lines={review.scan.partial.lines} why={review.scan.partial.why} />}
                  <ReadField label="Outlet" written={review.outlet.text || undefined} highlight={review.outlet.highlight} checked={outlet.checked} onCheck={(v) => setOutlet({ ...outlet, checked: v })} why={review.outlet.outletId ? undefined : "Tyll could not tell which outlet. Choose it."}>
                    <Select label="Outlet" hideLabel value={outlet.id} onChange={(e) => setOutlet({ id: e.target.value, checked: true })}>
                      <option value="" disabled>Choose the outlet</option>
                      {review.outlets.map((o) => <option key={o} value={o}>{outletById[o]?.name ?? o}</option>)}
                    </Select>
                  </ReadField>
                  <p className="text-xs text-steel"><span>{review.date.value ? `Dated ${fmtDate(review.date.value)}.` : "No date on the slip: recorded today."}</span>{review.writtenBy.value && <> <span>Written by</span> <span translate="no">{review.writtenBy.value}</span></>}</p>
                  {lines.map((l) => {
                    const r = rl(l.key);
                    const hl = !l.hand && (r?.highlight.length ?? 0) > 0;
                    const why = r?.highlight.includes("item") ? "Tyll could not match this to a stock item." : r?.highlight.includes("qty") ? "The quantity was hard to read." : r?.highlight.includes("conversion") ? "This amount needs a person to convert." : undefined;
                    return (
                      <ReadField key={l.key} highlight={hl} checked={l.checked} onCheck={(v) => set(l.key, { checked: v })} why={why}
                        label={l.ingredientId ? ingredientById[l.ingredientId].name : l.create ? `New item: ${l.create}` : l.hand ? "Added by hand" : "Not matched"} written={r?.text}>
                        <div className="space-y-2">
                          {(!l.ingredientId || r?.highlight.includes("item") || l.hand) && <ItemPicker value={l.create ? "__new" : l.ingredientId} onChange={(v) => "create" in v ? set(l.key, { ingredientId: null, create: r?.text.replace(/[\d.,]+.*$/, "").trim() || "New item", checked: true }) : set(l.key, { ingredientId: v.ingredientId, create: undefined, checked: true })} />}
                          {l.create && <p className="text-xs text-graphite">Purchasing is asked to add it to the catalogue. It is left off this requisition until then.</p>}
                          {l.ingredientId && (
                            <div className="grid grid-cols-2 gap-2">
                              <Field label={`Asked (${unit(l.ingredientId)})`} type="number" inputMode="decimal" min={0} step="any" value={l.qty ?? ""} onChange={(e) => set(l.key, { qty: Number(e.target.value), checked: true })} />
                              {issuing && <Field label={`Issue (${unit(l.ingredientId)})`} type="number" inputMode="decimal" min={0} step="any" value={l.issue} onChange={(e) => set(l.key, { issue: Number(e.target.value) })} error={l.issue > (r?.available ?? Infinity) + 1e-9 ? "More than the store has" : undefined} />}
                            </div>
                          )}
                          {l.ingredientId && r?.rule && r.ingredientId === l.ingredientId && <p className="text-xs text-graphite"><span>Converted by a written rule:</span> <span>{r.rule}.</span></p>}
                          {l.ingredientId && issuing && r?.available !== null && r?.available !== undefined && <p className={cn("text-xs", (r.available ?? 0) < (l.qty ?? 0) ? "font-medium text-warn" : "text-steel")}>Main store has {r.available} {unit(l.ingredientId)}{(r.available ?? 0) < (l.qty ?? 0) ? `: ${Math.round(((l.qty ?? 0) - r.available) * 1000) / 1000} short` : ""}.</p>}
                        </div>
                      </ReadField>
                    );
                  })}
                  {(review.scan.partial || lines.some((l) => l.hand)) && <button type="button" className={textLink} onClick={() => setLines((ls) => [...ls, { key: `h${ls.length}`, ingredientId: null, qty: null, issue: 0, checked: true, hand: true }])}><Plus size={14} aria-hidden /> Add a line by hand</button>}
                  {review.mayIssue && <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={issueNow} onChange={(e) => setIssueNow(e.target.checked)} /> Issue it now, from the main store</label>}
                </>
              )}
            </div>
          </div>
          {review.scan.quality === "ok" && (
            <ConfirmBar busy={busy} left={need.length} disabled={!outlet.id || !ready.length || !!review.duplicate || !!overStock} onConfirm={() => void confirm()}
              summary={!outlet.id ? "Choose the outlet." : issuing ? <><span>Moves</span> <Items lines={issued} /> <span>from Main store to {to}, {eur(value)} charged to {to}.</span>{short.length > 0 && <> <Items lines={short} /> <span>still to come.</span></>}{created.length > 0 && <> <span translate="no">{created.map((c) => c.create).join(", ")}</span> <span>asked for as a new item.</span></>}</> : <><span>Sends a requisition to the main store, for {to}:</span> <Items lines={ready.map((l) => ({ ingredientId: l.ingredientId!, qty: l.qty ?? 0 }))} /></>}
              note="Recorded with your name, the time and the photo." />
          )}
          <button type="button" className={textLink} onClick={restart}>Choose another photo</button>
        </div>
      )}
    </Drawer>
  );
}

/** A requisition raised in Tyll, on a phone: outlet, items and quantities. A transfer asks another outlet instead. */
function NewRequisition({ outlets, onClose }: { outlets: string[]; onClose: () => void }) {
  const mutate = useMutate();
  const [to, setTo] = useState(outlets[0] ?? "");
  const [from, setFrom] = useState("main");
  const [lines, setLines] = useState<{ ingredientId: string | null; qty: number }[]>([{ ingredientId: null, qty: 0 }]);
  const [busy, setBusy] = useState(false);
  const ready = lines.filter((l) => l.ingredientId && l.qty > 0) as { ingredientId: string; qty: number }[];
  const send = async () => {
    setBusy(true);
    const r = await mutate("/api/requisitions", { action: "request", to, from, lines: ready });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.done(from === "main" ? "Requisition sent to the main store." : `Transfer asked from ${placeName(from)}.`);
    onClose();
  };
  return (
    <Drawer open onClose={onClose} title="New requisition" description="Ask the main store, or another outlet, for stock.">
      <div className="space-y-3">
        <Select label="For" value={to} onChange={(e) => setTo(e.target.value)}>{outlets.map((o) => <option key={o} value={o}>{outletById[o]?.name ?? o}</option>)}</Select>
        <Select label="From" value={from} onChange={(e) => setFrom(e.target.value)}><option value="main">Main store</option>{Object.values(outletById).filter((o) => o.propertyId === "lis" && o.id !== to).map((o) => <option key={o.id} value={o.id}>{o.name} (transfer)</option>)}</Select>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_110px_auto] items-end gap-2">
            <ItemPicker label="Item" value={l.ingredientId} allowCreate={false} onChange={(v) => "ingredientId" in v && setLines(lines.map((x, j) => (j === i ? { ...x, ingredientId: v.ingredientId } : x)))} />
            <Field label={l.ingredientId ? `Qty (${unit(l.ingredientId)})` : "Qty"} type="number" inputMode="decimal" min={0} step="any" value={l.qty || ""} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} />
            <button type="button" aria-label="Remove the line" className="mb-1 rounded-full p-2 text-steel hover:bg-mist hover:text-ink" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
          </div>
        ))}
        <button type="button" className={textLink} onClick={() => setLines([...lines, { ingredientId: null, qty: 0 }])}><Plus size={14} aria-hidden /> Add an item</button>
        <ConfirmBar busy={busy} left={0} disabled={!ready.length || !to} onConfirm={() => void send()} label="Send"
          summary={ready.length ? <><span>Asks {placeName(from)}, for {placeName(to)}:</span> <Items lines={ready} /></> : "Add the items you need."} note="Nothing moves until it is issued." />
      </div>
    </Drawer>
  );
}
