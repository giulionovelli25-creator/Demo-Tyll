// "Photograph delivery note": the storekeeper photographs the supplier's delivery note (or, on a desktop and in the demo,
// uses a sample); Tyll reads it, simulated, from the sample's prepared result, matches it to the purchase order and the
// invoice and lists each "Difference" with its value. "Confirm delivery" is the person's authorisation: the goods receipt
// and invoice records fill in, stock and the weighted average cost follow, and a "Credit request" goes for each
// difference worth money, on the supplier's channel, chased on a schedule until credited or written off.
import { ownsProperty } from "./tenant";
import { ingredientById, propertyById, supplierById, userById } from "../data/catalog";
import { allowedProperties, can, homeHotel } from "../domain/access";
import { DIFFERENCE_LABEL, LOW_CONFIDENCE, SHORT_WEIGHT_TOLERANCE, findDifferences, photoDifferences, type Difference, type LineChecks, type NoteLine } from "../domain/delivery-note";
import { sampleById } from "./scan/samples";
import type { CreditRequest, PurchaseRequest, SendChannel, TyllInvoice, User } from "../types";
import { DEMO_TODAY, addDays, diffDays, round2 } from "../util";
import { onPriceChange } from "./margin";
import { notify, peopleWith, resolve } from "./notify";
import { catalogueLine, poRef, supplierAccount } from "./procurement";
import { actOnRequest, canSee, type Result } from "./purchasing";
import { loadStore, mutateStore, nextNumber, type Shape } from "./purchasing-store";

const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const now = () => new Date().toISOString();

/** Reminders go this many days after the credit request, until it is credited, written off or the chase is stopped. */
export const REMINDER_DAYS = [1, 3, 7];

export interface SampleNote {
  id: string;
  title: string;
  image: string;
  supplierId: string;
  docNo: string;
  /** Days before the business date the note is dated. */
  day: number;
  /** The order number printed on the note, which Tyll matches. */
  poRef: string | null;
  lines: NoteLine[];
  /** A photo Tyll cannot read: retake or enter by hand. */
  unreadable?: boolean;
}

/** The demo's sample delivery notes (images in public/samples), with what Tyll reads from each. Simulated reading. */
export function sampleNotes(): SampleNote[] {
  return [
    { id: "peixaria-today", title: "Peixaria Atlântico, today", image: "/samples/delivery-note-peixaria-today.svg", supplierId: "sea", docNo: "GR 2026/4418", day: 0, poRef: STORY.live.po,
      lines: [
        { ingredientId: "salmon", text: "Salmão fresco, filete", qty: 9, unit: "kg", price: 35, confidence: 0.96 },
        { ingredientId: "lobster", text: "Lagosta, cauda", qty: 4, unit: "kg", price: 98, confidence: 0.72 },
      ] },
    { id: "peixaria-hero", title: "Peixaria Atlântico, yesterday", image: "/samples/delivery-note-peixaria-yesterday.svg", supplierId: "sea", docNo: "GR 2026/4391", day: 1, poRef: STORY.hero.po,
      lines: [
        { ingredientId: "lobster", text: "Lagosta, cauda", qty: 8, unit: "kg", price: 98, confidence: 0.94 },
        { ingredientId: "salmon", text: "Salmão fresco, filete", qty: 10, unit: "kg", price: 35, confidence: 0.97 },
      ] },
    { id: "hortas-today", title: "Hortas do Tejo, today", image: "/samples/delivery-note-hortas-today.svg", supplierId: "produce", docNo: "HT-88217", day: 0, poRef: STORY.produce.po,
      lines: [
        { ingredientId: "romaine", text: "Alface romana", qty: 6, unit: "kg", price: 4.2, confidence: 0.9, substituteFor: "asparagus" },
        { ingredientId: "herbs", text: "Ervas aromáticas", qty: 2, unit: "kg", price: 14, confidence: 0.88 },
        { ingredientId: "lemon", text: "Limões", qty: 20, unit: "units", price: 0.5, confidence: 0.62 },
      ] },
    { id: "blurred", title: "A blurred photo", image: "/samples/delivery-note-blurred.svg", supplierId: "sea", docNo: "", day: 0, poRef: null, lines: [], unreadable: true },
  ];
}

/** The hero story's orders, by role in the story. */
export const STORY = {
  hero: { id: "PR-LIS-0901", po: "PO-LIS-0901" },
  live: { id: "PR-LIS-0903", po: "PO-LIS-0903" },
  reply: { id: "PR-LIS-0902", po: "PO-LIS-0902" },
  produce: { id: "PR-LIS-0904", po: "PO-LIS-0904" },
};

export interface DeliveryNoteRecord {
  id: string;
  propertyId: string;
  requestId: string | null;
  sampleId: string;
  image: string;
  uploaded: boolean;
  supplierId: string;
  docNo: string;
  date: string;
  lines: NoteLine[];
  differences: Difference[];
  confirmed: { at: string; by: string };
  creditIds: string[];
  /** Receiving photos per line: the scale, damaged goods and the product label, each kept as evidence. */
  photos?: Record<string, LinePhotos>;
}

/** The photos a person took on one line at the door, with the values they confirmed. */
export interface LinePhotos {
  scale?: { sampleId: string; image: string; weight: number };
  damage?: { sampleId: string; image: string; what: string; qty: number; outcome: "accept" | "reject" | "credit" };
  label?: { sampleId: string; image: string; useBy: string | null; batch: string | null; allergens: string[] };
}

/** The short weight tolerance for a hotel, set in Settings > Purchasing. */
export const toleranceOf = (s: Shape, propertyId: string) => s.procurement?.settings[propertyId]?.shortWeightPct ?? SHORT_WEIGHT_TOLERANCE;

/**
 * Receiving photos sent with a read or a confirm: the values the person checked. Each must name a sample of the right kind
 * (the demo reads samples only); a label read with low confidence must have been looked at (`checked`).
 */
function photosOf(raw: unknown, lines: NoteLine[]): Record<string, LinePhotos> | string {
  const out: Record<string, LinePhotos> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [g, v] of Object.entries(raw as Record<string, Record<string, Record<string, unknown>>>).slice(0, 20)) {
    const line = lines.find((l) => l.ingredientId === g);
    if (!line || !v) continue;
    const p: LinePhotos = {};
    const kind = (x: Record<string, unknown> | undefined, k: string) => { const smp = x && typeof x.sampleId === "string" ? sampleById(x.sampleId) : undefined; return smp && smp.kind === k ? smp : undefined; };
    const sc = kind(v.scale, "scale");
    if (v.scale) {
      const w = Number(v.scale.weight);
      if (!sc || !Number.isFinite(w) || w <= 0 || w > 500) return "Take the scale photo again, or enter the weight.";
      p.scale = { sampleId: sc.id, image: `/api/scan/sample/${sc.id}`, weight: Math.round(w * 1000) / 1000 };
    }
    const dm = kind(v.damage, "damage");
    if (v.damage) {
      const q = Number(v.damage.qty);
      const outcome = v.damage.outcome === "reject" || v.damage.outcome === "credit" ? v.damage.outcome : "accept";
      if (!dm || !Number.isFinite(q) || q < 0 || q > line.qty) return `Enter how much ${line.text} was damaged, up to what arrived.`;
      p.damage = { sampleId: dm.id, image: `/api/scan/sample/${dm.id}`, what: String((dm.data() as { what?: { value?: string } } | null)?.what?.value ?? "Damaged goods"), qty: Math.round(q * 1000) / 1000, outcome };
    }
    const lb = kind(v.label, "label");
    if (v.label) {
      if (!lb) return "Take the label photo again.";
      const read = lb.data() as { useBy: { confidence: number } } | null;
      if (read && read.useBy.confidence < LOW_CONFIDENCE && v.label.checked !== true) return "Check the highlighted use-by date first.";
      const useBy = typeof v.label.useBy === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.label.useBy) ? v.label.useBy : null;
      const allergens = Array.isArray(v.label.allergens) ? (v.label.allergens as unknown[]).filter((a): a is string => typeof a === "string").map((a) => a.slice(0, 30)).slice(0, 14) : [];
      p.label = { sampleId: lb.id, image: `/api/scan/sample/${lb.id}`, useBy, batch: typeof v.label.batch === "string" ? v.label.batch.slice(0, 40) : null, allergens };
    }
    if (p.scale || p.damage || p.label) out[g] = p;
  }
  return out;
}

const checksOf = (photos: Record<string, LinePhotos>): Record<string, LineChecks> => Object.fromEntries(Object.entries(photos).map(([g, p]) => [g, { ...(p.scale ? { scale: { weight: p.scale.weight } } : {}), ...(p.damage ? { damage: { qty: p.damage.qty, outcome: p.damage.outcome } } : {}) }]));

export interface NoteRead {
  sample: SampleNote;
  uploaded: boolean;
  /** "matched": every line matched; "partial": some lines matched; "none": no order found; "unreadable". */
  match: "matched" | "partial" | "none" | "unreadable";
  request: { id: string; po: string; supplier: string } | null;
  matched: string[];
  unmatched: string[];
  differences: (Difference & { key: string; label: string; channel: SendChannel })[];
  lowConfidence: number;
  candidates: { id: string; po: string; supplier: string }[];
  /** The short weight tolerance in force, as a share. */
  tolerance: number;
}

/** Corrections a person made to what Tyll read: a corrected line counts as certain. */
function withFixes(lines: NoteLine[], raw: unknown): NoteLine[] {
  const fixes = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  return lines.map((l) => {
    const f = fixes.find((x) => x.ingredientId === l.ingredientId);
    if (!f) return l;
    const qty = Number.isFinite(Number(f.qty)) && Number(f.qty) >= 0 ? Number(f.qty) : l.qty;
    const price = f.price !== undefined && f.price !== null && Number.isFinite(Number(f.price)) && Number(f.price) >= 0 ? Number(f.price) : l.price;
    return { ...l, qty, price, confidence: 1 };
  });
}

const mayReceive = (user: User) => can(user, "purchase.receive");
const ordersWaiting = (s: Shape, propertyId: string) => s.requests.filter((r) => r.propertyId === propertyId && r.status === "approved" && r.supplierId && !r.deliveryId);
const invoiceLines = (s: Shape, requestId: string) => s.finance.invoices.filter((i) => i.requestId === requestId).flatMap((i) => i.lines);

/** What Tyll reads from a sample (or an uploaded photo, matched to a sample) and how it matches. Saves nothing. */
export function readNote(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Result<{ read: NoteRead }> {
  if (!mayReceive(user) || !allowedProperties(user).includes(propertyId)) return fail(403, "The storekeeper or purchasing records deliveries.");
  const s = loadStore();
  const samples = sampleNotes();
  const uploaded = body.uploaded === true;
  const askedOrder = typeof body.requestId === "string" ? body.requestId : null;
  // An uploaded photo is matched to the sample for the chosen order (the demo reads samples only, and says so).
  const sample = uploaded ? samples.find((n) => n.poRef && s.requests.some((r) => r.id === askedOrder && poRef(r) === n.poRef)) ?? samples[0] : samples.find((n) => n.id === body.sampleId);
  if (!sample) return fail(404, "Choose a sample delivery note.");
  const candidates = ordersWaiting(s, propertyId).filter((r) => r.supplierId === sample.supplierId).map((r) => ({ id: r.id, po: poRef(r), supplier: supplierById[r.supplierId!]?.name ?? r.supplierId! }));
  const base = { sample, uploaded, candidates, lowConfidence: sample.lines.filter((l) => l.confidence < LOW_CONFIDENCE).length, tolerance: toleranceOf(s, propertyId) };
  if (sample.unreadable) return { ok: true, read: { ...base, match: "unreadable", request: null, matched: [], unmatched: [], differences: [] } };
  const r = (askedOrder ? s.requests.find((x) => x.id === askedOrder) : undefined) ?? s.requests.find((x) => sample.poRef && poRef(x) === sample.poRef && x.status === "approved");
  if (!r || r.status !== "approved") return { ok: true, read: { ...base, match: "none", request: null, matched: [], unmatched: sample.lines.map((l) => l.text), differences: [] } };
  const lines = withFixes(sample.lines, body.lines);
  const photos = photosOf(body.photos, lines);
  if (typeof photos === "string") return fail(400, photos);
  return { ok: true, read: { ...base, sample: { ...sample, lines }, lowConfidence: lines.filter((l) => l.confidence < LOW_CONFIDENCE).length, ...compare(s, r, lines, photos) } };
}

function compare(s: Shape, r: PurchaseRequest, lines: NoteLine[], photos: Record<string, LinePhotos> = {}) {
  const order = r.lines.map((l) => ({ ingredientId: l.ingredientId, qty: l.qty, agreed: l.unitPrice }));
  const inv = invoiceLines(s, r.id);
  const charged = (g: string) => inv.find((l) => l.ingredientId === g)?.unitPrice ?? lines.find((l) => l.ingredientId === g)?.price ?? r.lines.find((l) => l.ingredientId === g)?.unitPrice ?? 0;
  const diffs = [...findDifferences(lines, order, inv), ...photoDifferences(lines, checksOf(photos), charged, toleranceOf(s, r.propertyId))];
  // A line counts as matched when it is an ordered item, or the substitute for one (shown as a substitution).
  const matched = lines.filter((l) => r.lines.some((o) => o.ingredientId === l.ingredientId || o.ingredientId === l.substituteFor)).map((l) => l.text);
  const unmatched = lines.filter((l) => !matched.includes(l.text)).map((l) => l.text);
  const channel = (supplierAccount(r.propertyId, r.supplierId!, s)?.channel ?? "email") as SendChannel;
  return {
    match: (unmatched.length || r.lines.some((o) => !lines.some((l) => l.ingredientId === o.ingredientId)) ? "partial" : "matched") as NoteRead["match"],
    request: { id: r.id, po: poRef(r), supplier: supplierById[r.supplierId!]?.name ?? r.supplierId! }, matched, unmatched,
    differences: diffs.map((d, i) => ({ ...d, key: `${d.type}-${d.ingredientId ?? i}`, label: DIFFERENCE_LABEL[d.type], channel })),
  };
}

const REASON: Record<Difference["type"], CreditRequest["lines"][number]["reason"]> = { short_delivery: "short", missing_item: "missing", substitution: "substitution", extra_item: "extra", price_above_agreed: "price", short_weight: "short", damaged: "damaged" };

/**
 * "Confirm delivery": the person's authorisation. Corrections to what was read come in `lines`; each credit request can be
 * skipped or its amount changed in `credits`. Stock follows what was delivered, the invoice record fills in if the
 * supplier's invoice is not in yet, and a price on the note the person accepts (no credit asked) becomes the new price.
 */
export function confirmNote(user: User, body: Record<string, unknown>, opts: { at?: string } = {}): Result<{ note: DeliveryNoteRecord; request: PurchaseRequest; credits: CreditRequest[] }> {
  if (!mayReceive(user)) return fail(403, "The storekeeper or purchasing confirms deliveries.");
  const s = loadStore();
  const sample = sampleNotes().find((n) => n.id === body.sampleId);
  if (!sample || sample.unreadable) return fail(400, "This delivery note cannot be read. Take the photo again, or enter the delivery by hand.");
  const r = s.requests.find((x) => x.id === body.requestId);
  if (!r || !canSee(user, r)) return fail(404, "Choose the order this delivery is for.");
  if (r.status !== "approved") return fail(409, "This order is not waiting for a delivery.");
  const lines = withFixes(sample.lines, body.lines);
  const photos = photosOf(body.photos, lines);
  if (typeof photos === "string") return fail(400, photos);
  const cmp = compare(s, r, lines, photos);
  const choices = Array.isArray(body.credits) ? (body.credits as Record<string, unknown>[]) : [];
  const at = opts.at ?? `${DEMO_TODAY}T${new Date().toISOString().slice(11, 16)}`;
  const acct = supplierAccount(r.propertyId, r.supplierId!, s);
  const channel = (acct?.channel ?? "email") as SendChannel;
  // 1. The goods receipt, through the same action as receiving by hand: what arrived, line by line.
  // The scale's weight is what arrived; rejected damaged goods do not enter stock; the label gives batch, use-by and allergens.
  const receiveLines = r.lines.map((o) => {
    const p = photos[o.ingredientId];
    const onNote = lines.filter((l) => l.ingredientId === o.ingredientId).reduce((t, l) => t + l.qty, 0);
    const delivered = p?.scale ? Math.min(onNote, p.scale.weight) : onNote;
    const damaged = p?.damage?.outcome === "reject" ? Math.min(delivered, p.damage.qty) : 0;
    const note = p?.damage ? `${p.damage.what}: ${p.damage.outcome === "reject" ? "rejected" : p.damage.outcome === "credit" ? "kept with a credit" : "accepted"}.` : undefined;
    return { ingredientId: o.ingredientId, delivered, damaged, batch: p?.label?.batch ?? sample.docNo, ...(p?.label?.useBy ? { expiry: p.label.useBy } : {}), ...(p?.label?.allergens.length ? { allergens: p.label.allergens } : {}), ...(note ? { note } : {}) };
  });
  const rec = actOnRequest(user, r.id, { action: "receive", final: true, lines: receiveLines });
  if (!rec.ok) return rec;
  const noteId = `DN-${poRef(r).replace(/^PO-/, "")}`;
  const out = mutateStore((x) => {
    const y = x.requests.find((z) => z.id === r.id)!;
    // Dated as delivered (the demo's story places some deliveries on earlier days).
    const rc = y.receipts!.at(-1)!;
    rc.at = at;
    y.history.at(-1)!.at = `${at}:00.000Z`;
    y.history.at(-1)!.comment = `From delivery note ${sample.docNo}, confirmed by ${userById[user.id]?.name ?? user.id}.`;
    // 2. The invoice record: the supplier's invoice if it is in; otherwise what the note says, to check against it later.
    if (!x.finance.invoices.some((i) => i.requestId === y.id)) {
      const n = nextNumber(x, `INV-${y.propertyId.toUpperCase()}`);
      const inv: TyllInvoice = { id: `INV-${y.propertyId.toUpperCase()}-${String(n).padStart(4, "0")}`, propertyId: y.propertyId, requestId: y.id, poNumber: poRef(y), supplierId: y.supplierId!, supplierRef: sample.docNo, date: at.slice(0, 10), lines: lines.filter((l) => l.ingredientId && l.price !== null && y.lines.some((o) => o.ingredientId === l.ingredientId)).map((l) => ({ ingredientId: l.ingredientId!, qty: l.qty, unitPrice: l.price! })), status: "to_check", recordedBy: user.id, history: [{ at: now(), by: user.id, action: "Invoice details from the delivery note", note: "Valued delivery note, to check against the supplier's invoice when it arrives." }] };
      x.finance.invoices.push(inv);
    }
    // 3. A credit request for each difference worth money, unless the person skipped it or changed its amount.
    const credits: CreditRequest[] = [];
    for (const d of cmp.differences) {
      const choice = choices.find((c) => c.key === d.key);
      if (d.value <= 0 || choice?.include === false) {
        // A price above agreed that the person did not dispute is the new price: margins follow.
        if (d.type === "price_above_agreed" && d.ingredientId && choice?.include === false) onPriceChange(x, { ingredientId: d.ingredientId, from: d.agreed, to: d.price, at: `${at}:00.000Z`, source: "Delivery note", ref: sample.docNo, by: user.id });
        continue;
      }
      const amount = choice && Number.isFinite(Number(choice.amount)) && Number(choice.amount) > 0 ? round2(Number(choice.amount)) : d.value;
      const k: CreditRequest = {
        id: `CR-${poRef(y).replace(/^PO-/, "")}-${(y.credits?.length ?? 0) + credits.length + 1}`, at: `${at}:00.000Z`, by: user.id, status: "requested", sentAt: at, noteId,
        lines: [{ ingredientId: d.ingredientId ?? "", reason: REASON[d.type], qty: d.type === "price_above_agreed" ? d.delivered : Math.max(0, d.invoiced - d.delivered), amount, text: `${DIFFERENCE_LABEL[d.type]}: ${d.ingredientId ? ingredientById[d.ingredientId].name : d.text}, ${d.text}` }],
        amount, to: channel === "whatsapp" ? `WhatsApp ${acct?.phone ?? ""}` : acct?.orderEmail ?? "", subject: `Credit request, ${poRef(y)}, delivery note ${sample.docNo}`,
        body: `${DIFFERENCE_LABEL[d.type]}: ${d.ingredientId ? ingredientById[d.ingredientId].name : d.text}. ${d.text}. Please send a credit note for €${amount.toFixed(2)}.`,
        channel, schedule: REMINDER_DAYS, reminders: [],
        ...(d.type === "damaged" && d.ingredientId && photos[d.ingredientId]?.damage ? { evidence: { image: photos[d.ingredientId].damage!.image, what: photos[d.ingredientId].damage!.what } } : {}),
        ...(d.type === "short_weight" && d.ingredientId && photos[d.ingredientId]?.scale ? { evidence: { image: photos[d.ingredientId].scale!.image, what: `Scale photo: ${photos[d.ingredientId].scale!.weight.toFixed(2)} kg` } } : {}),
      };
      credits.push(k);
      if (channel === "whatsapp") y.thread = [...(y.thread ?? []), { id: `M-${y.id}-${(y.thread?.length ?? 0) + 1}`, at, from: "tyll", by: user.id, kind: "credit", text: `Credit request ${k.id}: ${k.body}` }];
    }
    y.credits = [...(y.credits ?? []), ...credits];
    const note: DeliveryNoteRecord = { id: noteId, propertyId: y.propertyId, requestId: y.id, sampleId: sample.id, image: sample.image, uploaded: body.uploaded === true, supplierId: y.supplierId!, docNo: sample.docNo, date: at.slice(0, 10), lines, differences: cmp.differences, confirmed: { at: `${at}:00.000Z`, by: user.id }, creditIds: credits.map((k) => k.id), ...(Object.keys(photos).length ? { photos } : {}) };
    x.deliveryNotes = [...(x.deliveryNotes ?? []).filter((n) => n.id !== noteId), note];
    if (credits.length) notify(x, { to: peopleWith("purchase.review", y.propertyId), type: "credit-requested", ref: noteId, propertyId: y.propertyId, from: user.id, title: `Credit request sent: €${round2(credits.reduce((t, k) => t + k.amount, 0)).toFixed(2)} from ${supplierById[y.supplierId!]?.name}`, body: `${credits.length} ${credits.length === 1 ? "difference" : "differences"} on delivery note ${sample.docNo}. Reminders go on a schedule until credited.`, href: "/deliveries#credits" });
    return { note, request: y, credits };
  });
  return { ok: true, ...out };
}

/** Sends the reminders that are due (simulated: logged on the thread or as an email), up to the business date. */
export function ensureReminders(propertyId = "lis") {
  // Seeded demo stories and notices belong to their own group's records only (tenant.ts).
  if (!ownsProperty(propertyId)) return;
  const s = loadStore();
  const due = s.requests.some((r) => r.propertyId === propertyId && (r.credits ?? []).some((k) => isOpen(k) && !k.stopped && dueCount(k) > (k.reminders?.length ?? 0)));
  if (!due) return;
  mutateStore((x) => {
    for (const r of x.requests) {
      if (r.propertyId !== propertyId) continue;
      for (const k of r.credits ?? []) {
        if (!isOpen(k) || k.stopped) continue;
        while ((k.reminders?.length ?? 0) < dueCount(k)) {
          const n = k.reminders?.length ?? 0;
          const day = addDays((k.sentAt ?? k.at).slice(0, 10), k.schedule![n]);
          const text = `Reminder ${n + 1}: credit request ${k.id} for €${k.amount.toFixed(2)} is still open. Please send the credit note.`;
          k.reminders = [...(k.reminders ?? []), { at: `${day}T09:00`, text }];
          k.status = "reminder_sent";
          if (k.channel === "whatsapp") r.thread = [...(r.thread ?? []), { id: `M-${r.id}-${(r.thread?.length ?? 0) + 1}`, at: `${day}T09:00`, from: "tyll", kind: "reminder", text }];
        }
      }
    }
  });
}

const isOpen = (k: CreditRequest) => k.status === "requested" || k.status === "reminder_sent";
const dueCount = (k: CreditRequest) => (k.schedule ?? []).filter((d) => diffDays(DEMO_TODAY, (k.sentAt ?? k.at).slice(0, 10)) >= d).length;

export interface CreditView extends CreditRequest { requestId: string; po: string; supplier: string; nextReminder: string | null }
export interface CreditsOut { credits: CreditView[]; totals: { found: number; recovered: number; chasing: number; notRequested: number; writtenOff: number }; mayChase: boolean; currency: string }

/** Every credit request from delivery notes, open first, with the line for Deliveries and invoices. */
export function creditsFor(user: User, propertyId = homeHotel(user)): Result<CreditsOut> {
  if (!(can(user, "deliveries.view") || can(user, "purchase.review") || can(user, "finance.view")) || !allowedProperties(user).includes(propertyId)) return fail(403, "Your role cannot see credit requests.");
  ensureReminders(propertyId);
  const s = loadStore();
  const credits: CreditView[] = s.requests.filter((r) => r.propertyId === propertyId).flatMap((r) => (r.credits ?? []).filter((k) => k.schedule).map((k) => {
    const next = isOpen(k) && !k.stopped ? k.schedule![k.reminders?.length ?? 0] : undefined;
    return { ...k, requestId: r.id, po: poRef(r), supplier: supplierById[r.supplierId ?? ""]?.name ?? r.supplierId ?? "", nextReminder: next !== undefined ? addDays((k.sentAt ?? k.at).slice(0, 10), next) : null };
  })).sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || b.amount - a.amount);
  // Only credit requests and delivery notes: the screens add the three way check of the dataset's deliveries themselves,
  // with the receiving corrections people recorded, so the figures match the Overview's "to query" to the cent.
  const notes = (s.deliveryNotes ?? []).filter((n) => n.propertyId === propertyId);
  const notesFound = notes.reduce((t, n) => t + n.differences.reduce((u, d) => u + d.value, 0), 0);
  const requestedOnNotes = credits.filter((k) => k.noteId).reduce((t, k) => t + k.amount, 0);
  const totals = {
    // A credit request raised without a note (by email or on WhatsApp) counts as found at the amount asked.
    found: round2(notesFound + credits.filter((k) => !k.noteId).reduce((t, k) => t + k.amount, 0)),
    recovered: round2(credits.filter((k) => k.status === "credited").reduce((t, k) => t + (k.closed?.credited ?? 0), 0)),
    chasing: round2(credits.filter(isOpen).reduce((t, k) => t + k.amount, 0)),
    notRequested: round2(Math.max(0, notesFound - requestedOnNotes)),
    writtenOff: round2(credits.filter((k) => k.status === "written_off").reduce((t, k) => t + k.amount, 0)),
  };
  return { ok: true, credits, totals, mayChase: can(user, "purchase.review"), currency: propertyById[propertyId].currency };
}

/** Purchasing stops or restarts the chase, marks a request credited, or writes it off. Each kept with who and when. */
export function creditAction(user: User, body: Record<string, unknown>): Result<{ credit: CreditRequest }> {
  if (!can(user, "purchase.review")) return fail(403, "Purchasing chases credit requests.");
  const r = loadStore().requests.find((x) => x.id === body.requestId);
  if (!r || !canSee(user, r)) return fail(404, "This order is not available.");
  const k0 = r.credits?.find((k) => k.id === body.creditId && k.schedule);
  if (!k0) return fail(404, "This credit request is not on the order.");
  const action = String(body.action ?? "");
  if (!["stop", "resume", "credited", "written_off"].includes(action)) return fail(400, "Unknown action.");
  if (!isOpen(k0)) return fail(409, "This credit request is closed.");
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  if (action === "written_off" && note.length < 3) return fail(400, "Say why it is written off.");
  const at = now();
  const out = mutateStore((x) => {
    const y = x.requests.find((z) => z.id === r.id)!;
    const k = y.credits!.find((z) => z.id === k0.id)!;
    if (action === "stop") k.stopped = { at, by: user.id };
    if (action === "resume") k.stopped = undefined;
    if (action === "credited") { k.status = "credited"; k.closed = { at, by: user.id, credited: Number.isFinite(Number(body.amount)) && Number(body.amount) > 0 ? round2(Number(body.amount)) : k.amount, note: note || undefined }; }
    if (action === "written_off") { k.status = "written_off"; k.closed = { at, by: user.id, credited: 0, note }; }
    y.history.push({ at, by: user.id, action: action === "stop" ? `Chasing stopped: ${k.id}` : action === "resume" ? `Chasing restarted: ${k.id}` : action === "credited" ? `Credited: ${k.id}` : `Written off: ${k.id}`, status: y.status, comment: note || undefined });
    if (action === "credited" || action === "written_off") resolve(x, "credit-requested", k.noteId ?? "");
    return k;
  });
  return { ok: true, credit: out };
}

/** Delivery notes confirmed, newest first, and the orders still waiting for one. */
export function notesFor(user: User, propertyId = homeHotel(user)) {
  if (!(mayReceive(user) || can(user, "deliveries.view")) || !allowedProperties(user).includes(propertyId)) return fail(403, "Your role cannot see delivery notes.");
  const s = loadStore();
  return {
    ok: true as const,
    notes: (s.deliveryNotes ?? []).filter((n) => n.propertyId === propertyId).sort((a, b) => b.confirmed.at.localeCompare(a.confirmed.at)),
    waiting: ordersWaiting(s, propertyId).filter((r) => r.sentAt && (r.deliveryDate ?? r.period.from) <= addDays(DEMO_TODAY, 0)).map((r) => ({ id: r.id, po: poRef(r), supplier: supplierById[r.supplierId!]?.name ?? r.supplierId!, date: r.deliveryDate ?? r.period.from, lines: r.lines.length })),
    samples: sampleNotes().map(({ id, title, image, poRef }) => ({ id, title, image, poRef })),
    mayConfirm: mayReceive(user),
  };
}

export const agreedOf = (propertyId: string, supplierId: string, g: string) => catalogueLine(propertyId, supplierId, g)?.agreedPrice ?? null;

/** Purchasing or the F&B director sets the short weight tolerance, from 0 to 10 percent. Applies to the next delivery note. */
export function saveTolerance(user: User, body: Record<string, unknown>, propertyId = homeHotel(user)): Result<{ tolerance: number }> {
  if (!can(user, "purchase.review") && !can(user, "purchase.approveFnb")) return fail(403, "Purchasing or the F&B director sets the short weight tolerance.");
  const pct = Number(body.pct);
  if (!Number.isFinite(pct) || pct < 0 || pct > 10) return fail(400, "Enter a tolerance from 0 to 10 percent.");
  const v = Math.round(pct * 10) / 1000;
  mutateStore((x) => { x.procurement!.settings[propertyId] = { ...x.procurement!.settings[propertyId], shortWeightPct: v }; });
  return { ok: true, tolerance: v };
}
