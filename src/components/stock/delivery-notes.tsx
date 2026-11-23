"use client";
// Delivery note capture and credit requests, on Deliveries and invoices. The storekeeper (or purchasing) photographs the
// supplier's note, or uses a sample in the demo; Tyll reads it (simulated: the demo reads samples only, and says so), finds
// each difference with its value, and "Confirm delivery" records the receipt and sends the credit requests, which are then
// chased on a schedule anyone can see and stop.
import { useCallback, useEffect, useRef, useState } from "react";
import { PhotoPane } from "@/components/scan/capture";
import { Camera, FileImage } from "lucide-react";
import { Section } from "@/components/disclosure";
import { FirstHint } from "@/components/first-hint";
import { Badge, Button, Drawer, Field, Note, Panel, TableWrap, Td, Th, cn, rowClass, textLink, toast } from "@/components/ui";
import { ingredientById } from "@/lib/data/catalog";
import { personName } from "@/lib/hooks";
import { useMutate, usePlanDrafts } from "@/lib/plan-hooks";
import { api } from "@/lib/api";
import type { NoteRead, DeliveryNoteRecord, CreditsOut, CreditView } from "@/lib/server/delivery-notes";
import { fmtDate } from "@/lib/util";
import { LinePhotos, photosBody, photosLeft, type LinePhotoState } from "./receiving-photos";

export interface NotesPayload {
  notes: DeliveryNoteRecord[];
  waiting: { id: string; po: string; supplier: string; date: string; lines: number }[];
  samples: { id: string; title: string; image: string; poRef: string | null }[];
  mayConfirm: boolean;
  credits: CreditsOut | null;
}

const eur = (n: number) => `€${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const eur0 = (n: number) => `€${Math.round(n).toLocaleString("en-GB")}`;
const STATUS: Record<string, { label: string; tone: "warn" | "pos" | "neutral" | "accent" }> = {
  requested: { label: "Requested", tone: "accent" },
  reminder_sent: { label: "Reminder sent", tone: "warn" },
  credited: { label: "Credited", tone: "pos" },
  written_off: { label: "Written off", tone: "neutral" },
};
const CHANNEL: Record<string, string> = { whatsapp: "on WhatsApp", email: "by email", portal: "on the supplier portal", manual: "by phone" };

type Part = { found: number; recovered: number; notRequested: number };
export interface CreditTotals extends Part { chasing: number; writtenOff: number; ds: Part; notes: CreditsOut["totals"] }

// ---- Credit requests -------------------------------------------------------------------------------------------------

export function CreditRequests({ c, totals: t, refresh }: { c: CreditsOut; totals: CreditTotals; refresh: () => void }) {
  const [all, setAll] = useState(false);
  const [evidence, setEvidence] = useState<CreditView | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (window.location.hash === "#credits") document.getElementById("credits")?.scrollIntoView({ block: "start" }); }, []);
  const act = async (k: CreditView, action: "stop" | "resume" | "credited" | "written_off", ok: string, note?: string) => {
    setBusy(true);
    try {
      await api("/api/credits", { method: "POST", body: { requestId: k.requestId, creditId: k.id, action, note } });
      toast.done(ok);
      setWriting(null);
      setWhy("");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const shown = all ? c.credits : c.credits.slice(0, 4);
  const isOpen = (k: CreditView) => k.status === "requested" || k.status === "reminder_sent";
  const who = (k: CreditView) => <><span className="block text-ink">{k.supplier}</span><span className="text-xs text-steel">{k.po}, sent {CHANNEL[k.channel ?? "email"]} {fmtDate((k.sentAt ?? k.at).slice(0, 10))}</span></>;
  const what = (k: CreditView) => <>{k.lines.map((l) => <span key={l.text} className="block text-[13px] text-graphite">{l.text}</span>)}{k.evidence && <button type="button" className={textLink} onClick={() => setEvidence(k)}><Camera size={13} aria-hidden /> Photo attached</button>}</>;
  const state = (k: CreditView) => (
    <>
      <Badge tone={STATUS[k.status]?.tone ?? "neutral"}>{STATUS[k.status]?.label ?? k.status}</Badge>
      {(k.reminders?.length ?? 0) > 0 && <span className="mt-1 block text-xs text-steel">{k.reminders!.length} {k.reminders!.length === 1 ? "reminder" : "reminders"} sent</span>}
      {k.closed && <span className="mt-1 block text-xs text-steel">{personName(k.closed.by)}, {fmtDate(k.closed.at.slice(0, 10))}{k.closed.note ? `: ${k.closed.note}` : ""}</span>}
    </>
  );
  const next = (k: CreditView) => (
    <>
      {!isOpen(k) ? <span className="text-steel">No reminder</span> : k.stopped ? <span className="text-steel">Chasing stopped by {personName(k.stopped.by)}</span> : k.nextReminder ? <><span className="md:hidden">Next reminder </span>{fmtDate(k.nextReminder, true)}<span className="block text-xs text-steel">after {k.schedule!.join(", ")} days</span></> : <span className="text-steel">Schedule finished</span>}
      {isOpen(k) && c.mayChase && (
        <span className="mt-1.5 flex flex-wrap gap-x-4">
          {k.stopped
            ? <button type="button" disabled={busy} className={textLink} onClick={() => void act(k, "resume", "Chasing restarted.")}>Restart chasing</button>
            : <button type="button" disabled={busy} className={textLink} onClick={() => void act(k, "stop", "Chasing stopped. No more reminders.")}>Stop chasing</button>}
          <button type="button" disabled={busy} className={textLink} onClick={() => void act(k, "credited", `Marked credited: ${eur(k.amount)}.`)}>Mark credited</button>
          <button type="button" disabled={busy} className={textLink} onClick={() => setWriting(writing === k.id ? null : k.id)}>Write off</button>
        </span>
      )}
      {writing === k.id && (
        <span className="mt-2 flex flex-wrap items-end gap-2">
          <Field label="Why is it written off?" value={why} onChange={(e) => setWhy(e.target.value)} className="min-w-[180px]" />
          <Button size="sm" disabled={busy || why.trim().length < 3} onClick={() => void act(k, "written_off", "Written off.", why)}>Write off</Button>
        </span>
      )}
    </>
  );
  return (
    <div id="credits" className="scroll-mt-24">
      <Panel title="Credit requests" description="Money suppliers owe back, from the three way check and from delivery notes.">
        <div className="space-y-4">
          <p className="num text-[22px] leading-tight tracking-[-0.02em] text-ink">
            <span className="font-medium">{eur0(t.found)}</span> found, <span className="font-medium text-pos">{eur0(t.recovered)}</span> recovered, <span className="font-medium">{eur0(t.chasing)}</span> being chased
          </p>
          <p className="text-[13px] text-graphite">
            {eur0(t.notRequested)} not asked for yet{t.writtenOff > 0 ? `, ${eur0(t.writtenOff)} written off` : ""}.
          </p>
          {c.credits.length === 0 ? <p className="text-sm text-steel">No credit requests from delivery notes yet.</p> : (
            <>
              {/* Phone: one card per request, the actions within thumb reach. */}
              <ul className="space-y-3 md:hidden">
                {shown.map((k) => (
                  <li key={k.id} className="rounded-[var(--radius-control)] border border-line p-4">
                    <div className="flex items-start justify-between gap-3"><div className="min-w-0">{who(k)}</div><span className="num shrink-0 font-medium text-ink">{eur(k.closed?.credited || k.amount)}</span></div>
                    <div className="mt-2">{what(k)}</div>
                    <div className="mt-2">{state(k)}</div>
                    <div className="mt-2 text-sm">{next(k)}</div>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <TableWrap>
                  <table className="w-full min-w-[640px] text-sm">
                    <thead><tr><Th>Supplier</Th><Th>What for</Th><Th>Status</Th><Th>Next reminder</Th><Th align="right">Amount</Th></tr></thead>
                    <tbody>
                      {shown.map((k) => (
                        <tr key={k.id} className={rowClass}>
                          <Td>{who(k)}</Td>
                          <Td className="max-w-[260px]">{what(k)}</Td>
                          <Td>{state(k)}</Td>
                          <Td>{next(k)}</Td>
                          <Td align="right" className="font-medium text-ink">{eur(k.closed?.credited || k.amount)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              </div>
            </>
          )}
          {!all && c.credits.length > 4 && <button type="button" className={textLink} onClick={() => setAll(true)}>Show all {c.credits.length} credit requests</button>}
          <Section id="credits.how" title="Where these figures come from" summary={`${eur0(t.found)} = ${eur0(t.recovered)} recovered + ${eur0(t.chasing)} being chased + ${eur0(t.notRequested)} not asked for${t.writtenOff ? ` + ${eur0(t.writtenOff)} written off` : ""}.`}>
            <table className="w-full max-w-lg text-sm">
              <thead><tr className="text-xs text-steel"><th className="py-1.5 text-start font-medium" /><th className="py-1.5 text-end font-medium">Found</th><th className="py-1.5 text-end font-medium">Recovered</th><th className="py-1.5 text-end font-medium">Being chased</th><th className="py-1.5 text-end font-medium">Not asked for</th></tr></thead>
              <tbody className="num">
                <tr className="border-t border-hair"><td className="py-1.5 text-graphite">Deliveries below, three way check</td><td className="text-end">{eur0(t.ds.found)}</td><td className="text-end">{eur0(t.ds.recovered)}</td><td className="text-end">€0</td><td className="text-end">{eur0(t.ds.notRequested)}</td></tr>
                <tr className="border-t border-hair"><td className="py-1.5 text-graphite">Delivery notes and credit requests</td><td className="text-end">{eur0(t.notes.found)}</td><td className="text-end">{eur0(t.notes.recovered)}</td><td className="text-end">{eur0(t.notes.chasing)}</td><td className="text-end">{eur0(t.notes.notRequested)}</td></tr>
              </tbody>
            </table>
            <ul className="list-disc space-y-1 ps-5 text-sm text-graphite">
              <li><strong className="font-medium text-ink">Found:</strong> what suppliers invoiced beyond what arrived or above the agreed price, plus each difference on a confirmed delivery note.</li>
              <li><strong className="font-medium text-ink">Recovered:</strong> credit notes received.</li>
              <li><strong className="font-medium text-ink">Being chased:</strong> credit requests still open, with reminders after 1, 3 and 7 days until credited, written off or stopped.</li>
              <li><strong className="font-medium text-ink">Not asked for:</strong> found, with no credit and no request yet. For deliveries this is the Overview&rsquo;s &ldquo;to query&rdquo;.</li>
            </ul>
          </Section>
          <Note>Credit requests and reminders are simulated: nothing is sent to the supplier in this demo.</Note>
        </div>
      </Panel>
      <Drawer open={!!evidence} onClose={() => setEvidence(null)} title={evidence ? `Evidence for ${evidence.id}` : ""} description={evidence?.evidence?.what}>
        {evidence?.evidence && <PhotoPane src={evidence.evidence.image} alt={evidence.evidence.what} caption="Sent with the credit request (simulated)." />}
      </Drawer>
    </div>
  );
}

// ---- Delivery notes --------------------------------------------------------------------------------------------------

export function DeliveryNotes({ data, refresh, priced }: { data: NotesPayload; refresh: () => void; priced: boolean }) {
  // ?scan=note (the Scan action) opens the capture on the first delivery waiting for its note. This panel renders in the browser only.
  const [drawer, setDrawer] = useState<{ requestId: string | null } | null>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("scan") === "note" && data.mayConfirm ? { requestId: data.waiting[0]?.id ?? null } : null));
  const [viewing, setViewing] = useState<DeliveryNoteRecord | null>(null);
  const [all, setAll] = useState(false);
  const notes = all ? data.notes : data.notes.slice(0, 3);
  // A link to #notes (the alert, the tour) lands on this panel once it has loaded; ?scan=note (the Scan action) opens the capture.
  useEffect(() => { if (window.location.hash === "#notes") document.getElementById("notes")?.scrollIntoView({ block: "start" }); }, []);
  return (
    <div id="notes" className="scroll-mt-24">
      <Panel title="Delivery notes" description="Photograph the supplier's note when goods arrive. Tyll reads it, finds any difference and drafts the credit request." action={data.mayConfirm ? <Button variant="primary" size="sm" onClick={() => setDrawer({ requestId: data.waiting[0]?.id ?? null })}><FileImage size={15} aria-hidden /><span className="hidden md:inline">Use a sample delivery note</span><span className="md:hidden">Photograph delivery note</span></Button> : undefined}>
        <div className="space-y-4">
          <FirstHint id="delivery-notes">Photograph the delivery note at the door: Tyll checks it against the order and the invoice; add a scale, damage or label photo on any line, and you confirm.</FirstHint>
          {data.mayConfirm && data.waiting.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-graphite">Waiting for a delivery note</h3>
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">
                {data.waiting.slice(0, 5).map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0"><span className="block text-sm text-ink">{w.supplier}</span><span className="text-xs text-steel">{w.po}, due {fmtDate(w.date, true)}, {w.lines} {w.lines === 1 ? "item" : "items"}</span></span>
                    <button type="button" className={textLink} onClick={() => setDrawer({ requestId: w.id })}>Check delivery note</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.notes.length > 0 && (
            <div>
              <h3 className="text-[13px] font-medium text-graphite">Confirmed</h3>
              <ul className="mt-2 divide-y divide-line rounded-[var(--radius-control)] border border-line">
                {notes.map((n) => {
                  const value = n.differences.reduce((t, d) => t + d.value, 0);
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => setViewing(n)} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-start hover:bg-cloud focus-visible:bg-cloud">
                        <span className="min-w-0"><span className="block text-sm text-ink">{n.docNo}, {supplierName(n.supplierId)}</span><span className="text-xs text-steel">Confirmed by {personName(n.confirmed.by)}, {fmtDate(n.confirmed.at.slice(0, 10))} {n.confirmed.at.slice(11, 16)}</span></span>
                        <span className="text-[13px] text-graphite">{n.differences.length === 0 ? "No difference" : `${n.differences.length} ${n.differences.length === 1 ? "difference" : "differences"}${priced ? `, ${eur(value)}` : ""}`}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!all && data.notes.length > 3 && <button type="button" className={cn(textLink, "mt-2")} onClick={() => setAll(true)}>Show all {data.notes.length} delivery notes</button>}
            </div>
          )}
          {!data.mayConfirm && <p className="text-[13px] text-steel">The storekeeper or purchasing confirms delivery notes.</p>}
        </div>
      </Panel>
      {drawer && <CaptureDrawer start={drawer.requestId} data={data} priced={priced} onClose={() => setDrawer(null)} onDone={() => { setDrawer(null); refresh(); }} />}
      <Drawer open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `Delivery note ${viewing.docNo}` : ""} description={viewing ? `${supplierName(viewing.supplierId)}, confirmed by ${personName(viewing.confirmed.by)}` : undefined} wide>
        {viewing && (
          <div className="grid gap-5 md:grid-cols-2">
            <NoteImage src={viewing.image} alt={`Delivery note ${viewing.docNo}`} />
            <div className="space-y-3">
              <ReadLines lines={viewing.lines} priced={priced} />
              {viewing.photos && Object.entries(viewing.photos).map(([g, p]) => (
                <div key={g} className="rounded-[var(--radius-control)] border border-line p-3">
                  <p className="text-[13px] font-medium text-ink">{ingredientById[g]?.name}: photos at the door</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {p.scale && <figure><PhotoPane src={p.scale.image} alt="Scale photo" /><figcaption className="mt-1 text-xs text-steel">Scale: {p.scale.weight.toFixed(2)} kg</figcaption></figure>}
                    {p.damage && <figure><PhotoPane src={p.damage.image} alt="Damaged goods" /><figcaption className="mt-1 text-xs text-steel">Damaged: {p.damage.qty}, {p.damage.outcome === "reject" ? "rejected" : p.damage.outcome === "credit" ? "kept with a credit" : "accepted"}</figcaption></figure>}
                    {p.label && <figure><PhotoPane src={p.label.image} alt="Product label" /><figcaption className="mt-1 text-xs text-steel">Use by {p.label.useBy ? fmtDate(p.label.useBy) : "unknown"}, batch <span translate="no">{p.label.batch}</span>{p.label.allergens.length ? `, ${p.label.allergens.join(", ")}` : ""}</figcaption></figure>}
                  </div>
                </div>
              ))}
              {viewing.differences.map((d) => <p key={d.type + d.text} className="text-sm text-graphite"><Badge tone="warn">{DIFF_LABEL[d.type]}</Badge> <span className="ms-1"><DiffText d={d} /></span>{priced && d.value > 0 && <span className="ms-1 font-medium text-ink">{eur(d.value)}</span>}</p>)}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

/** "Salmon fillet: invoiced 10, delivered 9". Words printed on the note stay as printed. */
function DiffText({ d }: { d: { type: string; ingredientId: string | null; text: string; noteText?: string } }) {
  const name = d.ingredientId ? ingredientById[d.ingredientId].name : null;
  if (d.type === "substitution") return <><span>{name}, delivered instead:</span> <span translate="no">&ldquo;{d.noteText}&rdquo;</span></>;
  if (d.type === "extra_item") return <><span>Not ordered:</span> <span translate="no">&ldquo;{d.noteText}&rdquo;</span></>;
  return <><span>{name ?? d.text}:</span> <span>{d.text}</span></>;
}

const DIFF_LABEL: Record<string, string> = { short_delivery: "Short delivery", missing_item: "Missing item", substitution: "Substitution", extra_item: "Extra item", price_above_agreed: "Price above agreed" };
const SUPPLIERS: Record<string, string> = { sea: "Peixaria Atlântico", produce: "Hortas do Tejo", "sea-alt": "Mar Azul" };
const supplierName = (id: string) => SUPPLIERS[id] ?? id;

function NoteImage({ src, alt, thumb }: { src: string; alt: string; thumb?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={cn("w-full bg-cloud", thumb ? "h-36 object-cover object-top" : "max-h-[45vh] rounded-[var(--radius-control)] border border-line object-contain md:max-h-none")} />;
}

function ReadLines({ lines, priced, edit, onEdit, extra }: { lines: NoteRead["sample"]["lines"]; priced: boolean; edit?: boolean; onEdit?: (g: string, f: "qty" | "price", v: number) => void; extra?: (g: string, qty: number, unit: string) => React.ReactNode }) {
  return (
    <ul className="space-y-2" aria-label="What Tyll read">
      {lines.map((l) => {
        const low = l.confidence < 0.8;
        return (
          <li key={l.text} data-ingredient={l.ingredientId ?? undefined} className={cn("rounded-[var(--radius-control)] border px-3 py-2.5", low ? "border-warn/50 bg-warn-soft/40" : "border-line")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-ink">{l.ingredientId ? ingredientById[l.ingredientId].name : l.text}<span className="block text-xs text-steel"><span>On the note:</span> <span translate="no">&ldquo;{l.text}&rdquo;</span></span></span>
              {l.confidence >= 1 ? <Badge tone="pos">Checked by a person</Badge> : low ? <Badge tone="warn">Low confidence, check</Badge> : <Badge>Read clearly</Badge>}
            </div>
            {edit && l.ingredientId ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label={`Quantity (${l.unit})`} type="number" inputMode="decimal" min={0} step="any" defaultValue={l.qty} onBlur={(e) => onEdit?.(l.ingredientId!, "qty", Number(e.target.value))} />
                {priced && <Field label="Price per unit" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={l.price ?? ""} onBlur={(e) => onEdit?.(l.ingredientId!, "price", Number(e.target.value))} />}
              </div>
            ) : (
              <p className="mt-1 text-[13px] text-graphite">{l.qty} {l.unit}{priced && l.price !== null ? ` at ${eur(l.price)}` : ""}{l.substituteFor ? `, instead of ${ingredientById[l.substituteFor]?.name ?? l.substituteFor}` : ""}</p>
            )}
            {extra && l.ingredientId && !l.substituteFor && extra(l.ingredientId, l.qty, l.unit)}
          </li>
        );
      })}
    </ul>
  );
}

function CaptureDrawer({ start, data, priced, onClose, onDone }: { start: string | null; data: NotesPayload; priced: boolean; onClose: () => void; onDone: () => void }) {
  const [requestId, setRequestId] = useState<string | null>(start);
  const [photo, setPhoto] = useState<string | null>(null);
  const [read, setRead] = useState<NoteRead | null>(null);
  const [fixes, setFixes] = useState<Record<string, { qty?: number; price?: number }>>({});
  const [credits, setCredits] = useState<Record<string, { include: boolean; amount?: number }>>({});
  const [photos, setPhotos] = useState<Record<string, LinePhotoState>>({});
  const [busy, setBusy] = useState(false);
  const mutate = useMutate();
  const fileRef = useRef<HTMLInputElement>(null);
  const forPo = data.waiting.find((w) => w.id === start)?.po ?? null;
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const lines = Object.entries(fixes).map(([ingredientId, f]) => ({ ingredientId, ...f }));
  const doRead = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await api<{ read: NoteRead }>("/api/delivery-notes", { method: "POST", body: { action: "read", ...body } });
      setRead(r.read);
      if (r.read.request) setRequestId(r.read.request.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }, []);
  const pickSample = (id: string) => { setPhoto(null); setFixes({}); setCredits({}); setPhotos({}); void doRead({ sampleId: id }); };
  const pickPhoto = (f: File | undefined) => {
    if (!f) return;
    setPhoto(URL.createObjectURL(f));
    setFixes({}); setCredits({});
    void doRead({ uploaded: true, requestId });
  };
  const edit = (g: string, field: "qty" | "price", v: number) => {
    if (!Number.isFinite(v) || v < 0) return;
    const next = { ...fixes, [g]: { ...fixes[g], [field]: v } };
    setFixes(next);
    void doRead({ sampleId: read?.sample.id, uploaded: !!photo, requestId, lines: Object.entries(next).map(([ingredientId, f]) => ({ ingredientId, ...f })), photos: photosBody(photos) });
  };
  const setLinePhotos = (g: string, v: LinePhotoState) => {
    const next = { ...photos, [g]: v };
    setPhotos(next);
    void doRead({ sampleId: read?.sample.id, uploaded: !!photo, requestId, lines, photos: photosBody(next) });
  };
  const chooseOrder = (id: string) => { setRequestId(id); void doRead({ sampleId: read?.sample.id, uploaded: !!photo, requestId: id, lines, photos: photosBody(photos) }); };
  const confirm = async () => {
    if (!read?.request) return;
    setBusy(true);
    const res = await mutate<{ credits: { id: string; amount: number }[] }>("/api/delivery-notes", { action: "confirm", sampleId: read.sample.id, requestId: read.request.id, uploaded: !!photo, lines, photos: photosBody(photos), credits: read.differences.map((d) => ({ key: d.key, include: credits[d.key]?.include ?? true, amount: credits[d.key]?.amount })) });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    const n = res.data.credits.length;
    toast.done(`Delivery confirmed. Stock, the goods receipt and the average cost are updated${n ? `; ${n} credit ${n === 1 ? "request" : "requests"} sent (simulated)` : ""}.`);
    onDone();
  };

  const differences = read?.differences ?? [];
  const asking = differences.filter((d) => d.value > 0 && (credits[d.key]?.include ?? true));
  const channel = differences[0]?.channel;
  return (
    <Drawer open onClose={onClose} title={read ? (read.request ? `Delivery note for ${read.request.po}` : "Delivery note") : "Check a delivery note"} description="Simulated reading: the demo reads its sample notes only." wide>
      {!read ? (
        <div className="space-y-5">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-dashed border-line-strong px-4 py-6 text-sm font-medium text-ink hover:bg-cloud focus-within:ring-2 focus-within:ring-accent md:hidden">
            <Camera size={18} aria-hidden /> Photograph delivery note
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
          <div>
            <h3 className="text-[13px] font-medium text-graphite">Use a sample delivery note</h3>
            <ul className="mt-2 grid grid-cols-2 gap-3">
              {[...data.samples].sort((a, b) => Number(b.poRef === forPo) - Number(a.poRef === forPo)).map((s) => (
                <li key={s.id}>
                  <button type="button" data-sample={s.id} disabled={busy} onClick={() => pickSample(s.id)} className={cn("block w-full overflow-hidden rounded-[var(--radius-control)] border text-start hover:border-accent focus-visible:ring-2 focus-visible:ring-accent", s.poRef === forPo ? "border-accent" : "border-line")}>
                    <NoteImage src={s.image} alt="" thumb />
                    <span className="block px-3 py-2 text-[13px] text-ink">{s.title}{s.poRef === forPo && <span className="block text-xs text-accent-ink">The note for {forPo}</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <label className="hidden cursor-pointer items-center gap-2 text-[13px] text-graphite md:flex">
            <Camera size={15} aria-hidden /> <span className="underline-offset-4 hover:underline">Or upload a photo</span>
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
        </div>
      ) : (
        <div className="space-y-5">
          {read.uploaded && <Note>This demo does not read photos. Tyll matched your photo to the sample note {read.sample.docNo}{read.request ? ` for ${read.request.po}` : ""} and shows what it reads from that sample.</Note>}
          <div className="grid gap-5 md:grid-cols-2">
            <NoteImage src={photo ?? read.sample.image} alt={read.uploaded ? "Your photo of the delivery note" : `Sample delivery note ${read.sample.docNo}`} />
            <div className="space-y-3">
              {read.match === "unreadable" ? (
                <div role="alert" className="rounded-[var(--radius-control)] border border-warn/50 bg-warn-soft/40 p-4 text-sm">
                  <p className="font-medium text-ink">Tyll cannot read this photo</p>
                  <p className="mt-1 text-graphite">It is blurred. Take it again in good light, flat and filling the frame, or record the delivery by hand on the order.</p>
                </div>
              ) : (
                <>
                  <MatchLine read={read} onChoose={chooseOrder} />
                  {read.lowConfidence > 0 && <p className="text-[13px] text-warn">{read.lowConfidence === 1 ? "One line was" : `${read.lowConfidence} lines were`} hard to read. Check {read.lowConfidence === 1 ? "it" : "them"} against the paper and correct if needed.</p>}
                  <ReadLines lines={read.sample.lines} priced={priced} edit={!!read.request} onEdit={edit} extra={read.request && data.mayConfirm ? (g, qty, unit) => <LinePhotos g={g} noteQty={qty} unit={unit} value={photos[g] ?? {}} onChange={(v) => setLinePhotos(g, v)} /> : undefined} />
                </>
              )}
            </div>
          </div>
          {read.request && (
            <div className="space-y-3">
              <h3 className="text-base text-ink">{differences.length === 0 ? "No difference" : `${differences.length} ${differences.length === 1 ? "difference" : "differences"}`}</h3>
              {differences.length === 0 && <p className="text-sm text-graphite">What arrived matches the order and the invoice.</p>}
              {differences.map((d) => {
                const c = credits[d.key] ?? { include: true };
                return (
                  <div key={d.key} className="rounded-[var(--radius-control)] border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="warn">{d.label}</Badge>
                      {priced && <span className="num font-medium text-ink">{d.value > 0 ? eur(d.value) : "No charge"}</span>}
                    </div>
                    <p className="mt-2 text-sm text-ink"><DiffText d={d} /></p>
                    {priced && d.value > 0 && <p className="text-xs text-steel">{d.type === "price_above_agreed" ? `(${eur(d.price)} charged − ${eur(d.agreed)} agreed) × ${d.delivered}` : `(${d.invoiced} invoiced − ${d.delivered} delivered) × ${eur(d.price)}`}</p>}
                    {d.value > 0 && (
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={c.include} onChange={(e) => setCredits({ ...credits, [d.key]: { ...c, include: e.target.checked } })} /> Ask for a credit {CHANNEL[d.channel]}</label>
                        {c.include && priced && <Field label="Amount" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={d.value} onChange={(e) => setCredits({ ...credits, [d.key]: { ...c, amount: Number(e.target.value) } })} className="w-32" />}
                      </div>
                    )}
                    {!c.include && d.type === "price_above_agreed" && <p className="mt-2 text-[13px] text-graphite">Not disputed: {eur(d.price)} becomes the price from now on, and the recipes that use it are worked out again.</p>}
                  </div>
                );
              })}
              {asking.length > 0 && <p className="text-[13px] text-graphite">Reminders go {channel ? CHANNEL[channel] : ""} after 1, 3 and 7 days until the supplier credits it. Purchasing can stop them at any time.</p>}
              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <Button variant="primary" data-action="confirm-delivery" disabled={busy || photosLeft(photos) > 0} onClick={() => void confirm()}>Confirm delivery</Button>
                {photosLeft(photos) > 0 && <p className="text-[13px] font-medium text-warn">Check highlighted fields ({photosLeft(photos)} left)</p>}
                <p className="text-xs text-steel">Updates stock, the goods receipt, the invoice record and the average cost{asking.length ? `, and sends ${asking.length} credit ${asking.length === 1 ? "request" : "requests"}` : ""}. Recorded with your name and the time.</p>
              </div>
            </div>
          )}
          <button type="button" className={textLink} onClick={() => { setRead(null); setPhoto(null); }}>Choose another note</button>
        </div>
      )}
    </Drawer>
  );
}

function MatchLine({ read, onChoose }: { read: NoteRead; onChoose: (id: string) => void }) {
  if (read.match === "none") {
    return (
      <div role="alert" className="rounded-[var(--radius-control)] border border-warn/50 bg-warn-soft/40 p-4 text-sm">
        <p className="font-medium text-ink">No matching order</p>
        <p className="mt-1 text-graphite">The order number on this note is not an order waiting for delivery.{read.candidates.length ? " Choose the order it belongs to:" : " Record it by hand, or ask purchasing."}</p>
        {read.candidates.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{read.candidates.map((c) => <Button key={c.id} size="sm" onClick={() => onChoose(c.id)}>{c.po}, {c.supplier}</Button>)}</div>}
      </div>
    );
  }
  return (
    <div className="text-sm">
      <p className="text-ink">{read.match === "partial" ? <Badge tone="warn">Partial match</Badge> : <Badge tone="pos">Matched</Badge>} <span className="ms-1">to {read.request!.po}, {read.request!.supplier}</span></p>
      {read.match === "partial" && <p className="mt-1 text-[13px] text-graphite">{read.unmatched.length > 0 && <><span>Not on the order:</span> <span translate="no">{read.unmatched.join(", ")}</span>. </>}<span>Some ordered items are not on the note.</span></p>}
    </div>
  );
}

/** The Deliveries page's one request: notes, waiting deliveries, samples and credit requests. */
export function useDeliveryNotes() {
  const version = usePlanDrafts((s) => s.version);
  const bump = usePlanDrafts((s) => s.bump);
  const [data, setData] = useState<NotesPayload | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api<NotesPayload>(`/api/delivery-notes`).then((d) => live && setData(d)).catch(() => live && setData(null));
    return () => { live = false; };
  }, [version]);
  return { data, refresh: bump };
}
