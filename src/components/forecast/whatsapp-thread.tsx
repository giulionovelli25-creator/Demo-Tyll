"use client";
// An order's WhatsApp conversation with the supplier (simulated), with each "Proposed change" Tyll read from a reply.
// "Apply change" or "Keep order as it is" in one tap; nothing on the order changes without it.
import { useState } from "react";
import { Check, FileText, MessageCircle } from "lucide-react";
import { Section } from "@/components/disclosure";
import { FirstHint } from "@/components/first-hint";
import { Badge, Button, Note, Panel, TextArea, cn } from "@/components/ui";
import { ingredientById, supplierById } from "@/lib/data/catalog";
import { can } from "@/lib/domain/access";
import { personName } from "@/lib/hooks";
import type { ChatMessage, PurchaseRequest, ReplyProposal, User } from "@/lib/types";
import { fmtDate } from "@/lib/util";

const unit = (g: string) => (ingredientById[g].unit === "each" ? "units" : ingredientById[g].unit === "l" ? "L" : ingredientById[g].unit);
const eur = (n: number) => `€${n.toFixed(2)}`;
const when = (at: string) => `${fmtDate(at.slice(0, 10))} ${at.slice(11, 16)}`;

function changeText(p: ReplyProposal) {
  const name = p.ingredientId ? ingredientById[p.ingredientId].name : "";
  if (p.kind === "qty") return { label: `${name}, quantity`, from: `${p.from} ${unit(p.ingredientId!)}`, to: `${p.to} ${unit(p.ingredientId!)}` };
  if (p.kind === "price") return { label: `${name}, price per ${ingredientById[p.ingredientId!].unit === "each" ? "unit" : unit(p.ingredientId!)}`, from: eur(Number(p.from)), to: eur(Number(p.to)) };
  return { label: "Delivery day", from: fmtDate(p.from, true), to: fmtDate(p.to, true) };
}

/** How much the change moves the order's total, before VAT. */
function effect(r: PurchaseRequest, p: ReplyProposal) {
  const l = p.ingredientId ? r.lines.find((x) => x.ingredientId === p.ingredientId) : undefined;
  if (!l || p.kind === "date") return null;
  const d = Number(p.to) - Number(p.from);
  return d * (p.kind === "qty" ? l.unitPrice : l.qty);
}

export function WhatsAppThread({ r, user, run, busy }: { r: PurchaseRequest; user: User; run: (url: string, body: unknown, ok: string) => Promise<boolean>; busy: boolean }) {
  const [all, setAll] = useState(false);
  const [reply, setReply] = useState("");
  const thread = r.thread ?? [];
  if (!thread.length) return null;
  const buyer = can(user, "purchase.review");
  const pending = (r.proposals ?? []).filter((p) => p.status === "proposed");
  const needs = thread.filter((m) => m.read?.needsPerson);
  const shown = all ? thread : thread.slice(-5);
  const supplier = supplierById[r.supplierId ?? ""]?.name ?? "the supplier";
  const total = r.lines.reduce((t, l) => t + l.qty * l.unitPrice, 0);
  return (
    <Panel title={<span className="flex items-center gap-2"><MessageCircle size={17} className="text-pos" aria-hidden />WhatsApp with {supplier}</span>} description="Simulated: in this demo no WhatsApp message leaves Tyll." action={<Badge tone="accent">Order sent on WhatsApp</Badge>}>
      <div className="space-y-4">
        <FirstHint id="whatsapp">Tyll reads the supplier&rsquo;s reply and proposes each change; one tap applies it to the order.</FirstHint>
        {pending.map((p) => {
          const c = changeText(p);
          const e = effect(r, p);
          return (
            <div key={p.id} className="rounded-[var(--radius-control)] border border-warn/40 bg-warn-soft/40 p-4">
              <div className="flex flex-wrap items-center gap-2"><Badge tone="warn">Proposed change</Badge><span className="text-xs text-steel">From the supplier reply, {when(thread.find((m) => m.id === p.messageId)?.at ?? "")}</span></div>
              <p className="mt-2 text-[15px] text-ink">{c.label}: <span className="text-graphite line-through">{c.from}</span> to <span className="font-medium">{c.to}</span></p>
              {e !== null && <p className="text-[13px] text-graphite">Order total {eur(total)} to {eur(total + e)} before VAT ({e >= 0 ? "+" : "−"}{eur(Math.abs(e))})</p>}
              <p className="mt-1 text-xs text-steel"><span>Read from:</span> <span translate="no">&ldquo;{p.evidence}&rdquo;</span></p>
              {buyer ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => void run(`/api/purchasing/${r.id}`, { action: "reply-decide", proposalId: p.id, decision: "apply" }, `Change applied: ${c.label} is now ${c.to}.`)}>Apply change</Button>
                  <Button size="sm" disabled={busy} onClick={() => void run(`/api/purchasing/${r.id}`, { action: "reply-decide", proposalId: p.id, decision: "keep" }, "Order kept as it is.")}>Keep order as it is</Button>
                </div>
              ) : <p className="mt-2 text-[13px] text-steel">Purchasing applies or keeps it.</p>}
            </div>
          );
        })}
        {needs.map((m) => (
          <div key={m.id} className="rounded-[var(--radius-control)] border border-line p-4">
            <Badge tone="warn">Needs a person</Badge>
            <p className="mt-2 text-sm text-ink" translate="no" dir="auto">&ldquo;{m.text}&rdquo;</p>
            <p className="text-[13px] text-graphite">{m.read?.reason}</p>
            {buyer && (
              <div className="mt-3 space-y-2">
                <TextArea label="Reply on WhatsApp" value={reply} onChange={(e) => setReply(e.target.value)} rows={2} />
                <Button size="sm" variant="primary" disabled={busy || reply.trim().length < 2} onClick={async () => { if (await run(`/api/purchasing/${r.id}`, { action: "reply-send", text: reply }, "Reply logged on the thread (simulated, not sent).")) setReply(""); }}>Send reply</Button>
              </div>
            )}
          </div>
        ))}
        <ol className="space-y-2" aria-label="Messages">
          {!all && thread.length > 5 && <li><button type="button" onClick={() => setAll(true)} className="text-[13px] font-medium text-accent-ink underline-offset-4 hover:underline">Show all {thread.length} messages</button></li>}
          {shown.map((m) => <Bubble key={m.id} m={m} r={r} />)}
        </ol>
        <Section id="whatsapp.how" title="How Tyll reads replies" summary="Fixed rules, no AI: the item, a quantity with its unit, a price and a day, in English, Portuguese or Arabic.">
          <ul className="list-disc space-y-1 ps-5 text-sm text-graphite">
            <li>It looks for an item of this order by its name, or the name suppliers use (lagosta, سلمون).</li>
            <li>A number with kg, quilos or كغ is a quantity; a number with € or euros is a price; tomorrow, amanhã or غدًا is a day.</li>
            <li>Each value it finds is a proposed change. Nothing changes on the order until purchasing taps Apply change.</li>
            <li>When a number cannot be tied to one line of the order, or the reply says nothing it can read, the reply needs a person.</li>
          </ul>
        </Section>
        <Note>Replies and the reading are simulated in this demo. A real connection needs the WhatsApp Business API.</Note>
      </div>
    </Panel>
  );
}

function Bubble({ m, r }: { m: ChatMessage; r: PurchaseRequest }) {
  const ours = m.from !== "supplier";
  const props = (r.proposals ?? []).filter((p) => p.messageId === m.id);
  return (
    <li className={cn("flex", ours ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm", ours ? "rounded-ee-md bg-accent-soft text-ink" : "rounded-es-md border border-line bg-paper text-ink")}>
        {/* Messages stay as they were written and sent: never translated on screen. */}
        <p className="whitespace-pre-line" dir="auto" translate="no">{m.text}</p>
        {m.attachment && <p translate="no" className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-paper/70 px-2 py-0.5 text-xs text-graphite"><FileText size={13} aria-hidden />{m.attachment}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-steel">
          <span>{when(m.at)}</span>
          {m.from === "person" && m.by && <span>{personName(m.by)}</span>}
          {m.kind === "credit" && <span>Credit request</span>}
          {m.kind === "reminder" && <span>Reminder</span>}
          {m.read && (m.read.needsPerson ? <span className="text-warn">Needs a person</span> : m.read.confirms ? <span className="inline-flex items-center gap-0.5 text-pos"><Check size={12} aria-hidden />Confirms</span> : props.length > 0 && <span>Supplier reply: {decidedText(props)}</span>)}
        </p>
      </div>
    </li>
  );
}

/** "2 changes, both applied by Nadia Rahman at 11:52", or what is still open. */
function decidedText(props: ReplyProposal[]) {
  const n = props.length;
  const open = props.filter((p) => p.status === "proposed").length;
  const count = `${n} ${n === 1 ? "change" : "changes"}`;
  if (open) return `${count}, ${open} waiting for purchasing`;
  const applied = props.filter((p) => p.status === "applied").length;
  const last = props.map((p) => p.decided).filter(Boolean).sort((a, b) => a!.at.localeCompare(b!.at)).at(-1);
  const by = last ? ` by ${personName(last.by)} at ${last.at.slice(11, 16)}` : "";
  const what = applied === n ? (n === 1 ? "applied" : n === 2 ? "both applied" : "all applied") : applied === 0 ? (n === 1 ? "kept as ordered" : "order kept as it is") : `${applied} applied, ${n - applied} kept`;
  return `${count}, ${what}${by}`;
}
