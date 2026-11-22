// WhatsApp ordering, simulated: the conversation on an order, the supplier's replies read by fixed rules into "Proposed
// change" cards, and a person's "Apply change" or "Keep order as it is". Nothing changes on the order without that tap,
// and each decision is kept with who and when. No WhatsApp message leaves the demo.
import { ingredientById, userById } from "../data/catalog";
import { can } from "../domain/access";
import { readReply } from "../domain/reply-reader";
import type { ChatMessage, PurchaseRequest, ReplyProposal, User } from "../types";
import { DEMO_TODAY } from "../util";
import { onPriceChange } from "./margin";
import { notify, peopleWith, resolve } from "./notify";
import { canSee, type Result } from "./purchasing";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";

const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const unitWord = (g: string) => (ingredientById[g].unit === "each" ? "units" : ingredientById[g].unit === "l" ? "L" : ingredientById[g].unit);

/** A supplier reply arrives on an order's thread: Tyll reads it and lists what it proposes. Used by the demo's seeds. */
export function receiveReply(x: Shape, r: PurchaseRequest, text: string, at: string): ChatMessage {
  const read = readReply(text, r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: l.qty, unitPrice: l.unitPrice })), r.deliveryDate, at.slice(0, 10));
  const msg: ChatMessage = { id: `M-${r.id}-${(r.thread?.length ?? 0) + 1}`, at, from: "supplier", text, kind: "reply", read: { lang: read.lang, needsPerson: read.needsPerson, reason: read.reason, confirms: read.confirms } };
  r.thread = [...(r.thread ?? []), msg];
  const start = r.proposals?.length ?? 0;
  r.proposals = [...(r.proposals ?? []), ...read.proposals.map((p, i): ReplyProposal => ({ id: `${msg.id}-P${start + i + 1}`, messageId: msg.id, kind: p.kind, ingredientId: p.ingredientId, from: p.from, to: p.to, evidence: p.evidence, status: "proposed" }))];
  if (read.proposals.length || read.needsPerson) {
    notify(x, { to: peopleWith("purchase.review", r.propertyId), type: "supplier-reply", ref: r.id, propertyId: r.propertyId, title: read.needsPerson && !read.proposals.length ? `Supplier reply needs a person: ${r.poNumber ?? r.id}` : `Supplier reply: ${read.proposals.length} proposed ${read.proposals.length === 1 ? "change" : "changes"} on ${r.poNumber ?? r.id}`, body: text.slice(0, 140), href: `/forecast?tab=approvals&request=${r.id}` });
  }
  return msg;
}

/** "Apply change" or "Keep order as it is" on one proposed change. Purchasing decides; the order changes only on Apply. */
export function decideProposal(user: User, id: string, body: Record<string, unknown>): Result<{ request: PurchaseRequest }> {
  if (!can(user, "purchase.review")) return fail(403, "Purchasing applies or keeps a supplier's proposed change.");
  const r = loadStore().requests.find((z) => z.id === id);
  if (!r || !canSee(user, r)) return fail(404, "This order is not available.");
  const pid = String(body.proposalId ?? "");
  const apply = body.decision === "apply";
  if (!apply && body.decision !== "keep") return fail(400, "Apply the change, or keep the order as it is.");
  const p0 = r.proposals?.find((p) => p.id === pid);
  if (!p0) return fail(404, "This proposed change is not on the order.");
  if (p0.status !== "proposed") return fail(409, "This change was already decided.");
  if (r.status === "received" || r.closed) return fail(409, "The order has been delivered; changes no longer apply.");
  const at = new Date().toISOString();
  const out = mutateStore((x) => {
    const y = x.requests.find((z) => z.id === id)!;
    const p = y.proposals!.find((q) => q.id === pid)!;
    if (p.status !== "proposed") return null;
    p.status = apply ? "applied" : "kept";
    p.decided = { at, by: user.id };
    const what = describe(p);
    if (apply) {
      const line = p.ingredientId ? y.lines.find((l) => l.ingredientId === p.ingredientId) : undefined;
      if (p.kind === "qty" && line) line.qty = Number(p.to);
      if (p.kind === "price" && line) {
        const old = line.unitPrice;
        line.unitPrice = Number(p.to);
        onPriceChange(x, { ingredientId: line.ingredientId, from: old, to: line.unitPrice, at, source: "WhatsApp reply", ref: y.poNumber ?? y.id, by: user.id });
      }
      if (p.kind === "date") { y.deliveryDate = p.to; if (y.expectedAt) y.expectedAt = `${p.to}T${y.expectedAt.slice(11, 16)}`; }
    }
    y.updatedAt = at;
    y.history.push({ at, by: user.id, action: apply ? "Supplier change applied" : "Kept order as it is", status: y.status, comment: `${what}. From the supplier's WhatsApp reply.` });
    if (!y.proposals!.some((q) => q.status === "proposed")) resolve(x, "supplier-reply", y.id);
    return y;
  });
  if (!out) return fail(409, "This change was already decided.");
  return { ok: true, request: out };
}

/** A reply typed by a person, for a message Tyll could not read (simulated: logged on the thread, not sent). */
export function replyAsPerson(user: User, id: string, body: Record<string, unknown>): Result<{ request: PurchaseRequest }> {
  if (!can(user, "purchase.review")) return fail(403, "Purchasing replies to suppliers.");
  const r = loadStore().requests.find((z) => z.id === id);
  if (!r || !canSee(user, r)) return fail(404, "This order is not available.");
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 500) : "";
  if (text.length < 2) return fail(400, "Write the reply first.");
  const at = new Date().toISOString();
  const out = mutateStore((x) => {
    const y = x.requests.find((z) => z.id === id)!;
    y.thread = [...(y.thread ?? []), { id: `M-${y.id}-${(y.thread?.length ?? 0) + 1}`, at, from: "person", by: user.id, kind: "note", text }];
    // Answering a message that needed a person settles it.
    for (const m of y.thread) if (m.read?.needsPerson) m.read = { ...m.read, needsPerson: false, reason: `Answered by ${userById[user.id]?.name ?? "purchasing"}.` };
    if (!y.proposals?.some((q) => q.status === "proposed")) resolve(x, "supplier-reply", y.id);
    y.updatedAt = at;
    return y;
  });
  return { ok: true, request: out };
}

export function describe(p: Pick<ReplyProposal, "kind" | "ingredientId" | "from" | "to">): string {
  const name = p.ingredientId ? ingredientById[p.ingredientId].name : "";
  if (p.kind === "qty") return `${name}: ${p.from} to ${p.to} ${unitWord(p.ingredientId!)}`;
  if (p.kind === "price") return `${name}: €${Number(p.from).toFixed(2)} to €${Number(p.to).toFixed(2)} per ${ingredientById[p.ingredientId!].unit === "each" ? "unit" : unitWord(p.ingredientId!)}`;
  return `Delivery ${p.from} to ${p.to}`;
}

/** How much a proposed change moves the order's total, before VAT: the change times the line's other figure. */
export function effectOf(r: PurchaseRequest, p: ReplyProposal): number {
  const line = p.ingredientId ? r.lines.find((l) => l.ingredientId === p.ingredientId) : undefined;
  if (!line || p.kind === "date") return 0;
  const d = Number(p.to) - Number(p.from);
  return Math.round(d * (p.kind === "qty" ? line.unitPrice : line.qty) * 100) / 100;
}

export const replyDay = () => DEMO_TODAY;
