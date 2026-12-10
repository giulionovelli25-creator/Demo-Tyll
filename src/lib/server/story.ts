// The WhatsApp, delivery note and margin story, planted as ordinary records when the demo is opened, relative to the
// business date so it reads the same on any day. One hero line (Peixaria Atlântico, lobster tail):
//  1. two days ago an approved order (12 kg lobster tail, 10 kg salmon) went to the supplier on WhatsApp;
//  2. the supplier replied "only 8 kg lobster, price now €98/kg"; purchasing applied both changes;
//  3. yesterday the delivery note said 8 kg, the invoice charged 9: a credit request went on WhatsApp, a reminder today;
//  4. the confirmed price rise took Lobster linguine's margin down about 5 points: a margin alert waits for the F&B director.
// Plus an untouched second instance of each live step (a reply to apply, a delivery to photograph; the margin alert is
// still open) and smaller supporting cases. "Reset this story" removes only these records and plants them again.
import { currentOrg } from "./tenant";
import { DEFAULT_ORG } from "../domain/orgs";
import { ingredientById, userById } from "../data/catalog";
import { sendKey } from "../domain/dispatch";
import type { ChatMessage, PurchaseRequest, RequestLine, TyllInvoice } from "../types";
import { DEMO_TODAY, addDays, rel } from "../util";
import { STORY, confirmNote, ensureReminders } from "./delivery-notes";
import { onPriceChange } from "./margin";
import { whatsappOrderText } from "./procurement";
import { seedProcurement } from "./procurement-seed";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";
import { receiveReply } from "./whatsapp";

const IDS = ["PR-LIS-0901", "PR-LIS-0902", "PR-LIS-0903", "PR-LIS-0904", "PR-LIS-0905", "PR-LIS-0906", "PR-LIS-0907", "PR-LIS-0908"];
const STORY_NOTICES = ["supplier-reply", "margin-alert", "credit-requested"];
const stamp = (day: number, time: string) => `${rel(day)}T${time}`;
const iso = (day: number, time: string) => `${rel(day)}T${time}:00.000Z`;

function line(g: string, qty: number, price: number, supplierId: string): RequestLine {
  return { ingredientId: g, qty, suggested: qty, requirement: qty, available: 0, incoming: 0, safety: 0, supplierId, unitPrice: price, vatRate: 0.06, packSize: 1, packLabel: "Per kg" };
}

/** An order approved by purchasing and accounting and sent on the supplier's channel, as the sending code leaves it. */
function sentOrder(id: string, supplierId: string, lines: [string, number, number][], o: { created: number; sent: number; sentTime: string; delivery: number; createdBy?: string; channel?: "whatsapp" | "email"; contact: string; phone: string }): PurchaseRequest {
  const po = id.replace(/^PR-/, "PO-");
  const date = rel(o.delivery);
  const r: PurchaseRequest = {
    id, propertyId: "lis", outletIds: ["lis-terrace", "lis-lobby", "lis-banquets", "lis-ird"], period: { from: date, to: date }, createdBy: o.createdBy ?? "u-buy",
    createdAt: iso(o.created, "16:10"), updatedAt: iso(o.sent, o.sentTime), status: "approved", supplierId, deliveryDate: date, poNumber: po, costCentre: "4100 F&B food",
    lines: lines.map(([g, q, p]) => line(g, q, p, supplierId)),
    sentAt: stamp(o.sent, o.sentTime), expectedAt: `${date}T07:30`,
    sent: { at: stamp(o.sent, o.sentTime), by: "u-buy", to: o.channel === "email" ? "order email" : `WhatsApp ${o.phone}`, subject: `Purchase order ${po}`, pdf: `${po}.pdf`, emailId: "" },
    dispatch: { channel: o.channel ?? "whatsapp", key: sendKey({ id, poNumber: po }), state: "sent", attempts: [{ at: stamp(o.sent, o.sentTime), by: "u-buy", channel: o.channel ?? "whatsapp", result: "sent", detail: o.channel === "email" ? "Logged with its PDF. Not emailed in this demo." : `Order sent on WhatsApp to ${o.contact}, ${o.phone}, with ${po}.pdf. Simulated: no WhatsApp message leaves the demo.` }] },
    history: [
      { at: iso(o.created, "16:10"), by: o.createdBy ?? "u-buy", action: "Draft purchase order created from To order", status: "draft" },
      { at: iso(o.created, "16:12"), by: o.createdBy ?? "u-buy", action: "Submitted to purchasing", status: "purchasing" },
      { at: iso(o.created, "17:30"), by: "u-buy", action: "Purchasing review approved", status: "accounting" },
      { at: iso(o.sent, "08:40"), by: "u-fc", action: "Accounting review approved", status: "approved" },
      { at: iso(o.sent, o.sentTime), by: "u-buy", action: o.channel === "email" ? "Order logged for the supplier with its PDF" : "Order sent on WhatsApp", status: "approved", comment: "Sent automatically once fully approved. Simulated: nothing leaves the demo." },
    ],
  };
  if ((o.channel ?? "whatsapp") === "whatsapp") r.thread = [{ id: `M-${id}-1`, at: stamp(o.sent, o.sentTime), from: "tyll", by: "u-buy", kind: "order", attachment: `${po}.pdf`, text: whatsappOrderText(r, po, date, "Grand Hotel Lumière") }];
  return r;
}

/** Applies proposals as a person did, at a time in the story. */
function applyAs(x: Shape, r: PurchaseRequest, by: string, at: string, kinds: ("qty" | "price" | "date")[], keep = false) {
  for (const p of r.proposals ?? []) {
    if (p.status !== "proposed" || !kinds.includes(p.kind)) continue;
    p.status = keep ? "kept" : "applied";
    p.decided = { at, by };
    const l = p.ingredientId ? r.lines.find((z) => z.ingredientId === p.ingredientId) : undefined;
    if (!keep && l && p.kind === "qty") l.qty = Number(p.to);
    if (!keep && l && p.kind === "price") { const old = l.unitPrice; l.unitPrice = Number(p.to); onPriceChange(x, { ingredientId: l.ingredientId, from: old, to: l.unitPrice, at, source: "WhatsApp reply", ref: r.poNumber ?? r.id, by }); }
    r.history.push({ at, by, action: keep ? "Kept order as it is" : "Supplier change applied", status: r.status, comment: `${ingredientById[p.ingredientId ?? ""]?.name ?? "Delivery"}: ${p.from} to ${p.to}. From the supplier's WhatsApp reply.` });
  }
}

const invoice = (id: string, r: PurchaseRequest, day: number, lines: [string, number, number][]): TyllInvoice => ({
  id, propertyId: "lis", requestId: r.id, poNumber: r.poNumber!, supplierId: r.supplierId!, supplierRef: `FT ${id.slice(-4)}`, date: rel(day), status: "to_check", recordedBy: "u-fc",
  lines: lines.map(([g, q, p]) => ({ ingredientId: g, qty: q, unitPrice: p })),
  history: [{ at: iso(day, "06:30"), by: "u-fc", action: "Supplier invoice recorded", note: "Received by email. Simulated in this demo." }],
});

/** Plants the story once per business day, unless it is already there. Safe to call on every read. */
export function ensureHeroStory() {
  // Seeded demo stories and notices belong to their own group's records only (tenant.ts).
  if (currentOrg() !== DEFAULT_ORG) return;
  const s = loadStore();
  if (s.heroStoryDay === DEMO_TODAY && s.requests.some((r) => r.id === STORY.hero.id)) return;
  if (s.requests.some((r) => IDS.includes(r.id))) {
    // Planted on an earlier day: keep it, it moves forward with the store's dates.
    mutateStore((x) => { x.heroStoryDay = DEMO_TODAY; });
    ensureReminders();
    return;
  }
  const sea = { contact: "Marta Sousa", phone: "+351 21 000 0102" };
  const tejo = { contact: "Joana Tejo", phone: "+351 21 000 0103" };
  mutateStore((x) => {
    x.procurement ??= seedProcurement();
    // 1 and 2. The hero order, sent two days ago, the supplier's reply, both changes applied by purchasing.
    const hero = sentOrder(STORY.hero.id, "sea", [["lobster", 12, 85], ["salmon", 10, 35]], { created: -3, sent: -2, sentTime: "09:10", delivery: -1, ...sea });
    hero.story = true;
    x.requests.push(hero);
    receiveReply(x, hero, "Bom dia! Only 8 kg lobster this week, price now €98/kg. Salmon all fine.", stamp(-2, "11:40"));
    applyAs(x, hero, "u-buy", iso(-2, "11:52"), ["qty", "price"]);
    // The supplier's invoice, received yesterday morning: 9 kg of lobster charged.
    x.finance.invoices.push(invoice("INV-LIS-H901", hero, -1, [["lobster", 9, 98], ["salmon", 10, 35]]));
    // The live reply: today, not applied. A presenter applies it.
    const reply = sentOrder(STORY.reply.id, "sea", [["salmon", 12, 35], ["lobster", 3, 85]], { created: -1, sent: 0, sentTime: "08:05", delivery: 1, ...sea });
    reply.story = true;
    x.requests.push(reply);
    receiveReply(x, reply, "Good morning, only 8 kg salmon tomorrow, price now €38.50/kg. Lobster ok.", stamp(0, "09:20"));
    // The live delivery: arrived this morning, invoice in, the note still to photograph.
    plantLive(x);
    // Supporting: Hortas do Tejo, a reply in Portuguese kept as it was, and a delivery today to photograph (partial match).
    const tejoToday = sentOrder(STORY.produce.id, "produce", [["asparagus", 5, 18.6], ["herbs", 2, 14]], { created: -2, sent: -1, sentTime: "11:00", delivery: 0, ...tejo });
    tejoToday.story = true;
    x.requests.push(tejoToday);
    receiveReply(x, tejoToday, "Bom dia! Espargos só 3 kg, desculpe.", stamp(-1, "12:05"));
    applyAs(x, tejoToday, "u-buy", iso(-1, "12:20"), ["qty"], true);
    // Supporting: a reply in Arabic from Mar Azul, applied; and one Tyll could not read.
    const azul = sentOrder("PR-LIS-0905", "sea-alt", [["salmon", 6, 36.5]], { created: -3, sent: -2, sentTime: "10:00", delivery: 1, contact: "Elena Mar", phone: "+351 21 000 0202" });
    azul.story = true;
    x.requests.push(azul);
    receiveReply(x, azul, "صباح الخير، فقط ٤ كغ سلمون", stamp(-2, "13:15"));
    applyAs(x, azul, "u-buy", iso(-2, "13:30"), ["qty"]);
    const unclear = sentOrder("PR-LIS-0906", "produce", [["saladveg", 8, 5.4], ["berries", 3, 24]], { created: -1, sent: 0, sentTime: "07:50", delivery: 2, ...tejo });
    unclear.story = true;
    x.requests.push(unclear);
    receiveReply(x, unclear, "ok ok maybe less tmrw, the van is full, call me 🙏", stamp(0, "08:35"));
    // Supporting credits: one recovered by email, one the supplier agreed to on WhatsApp.
    const meat = sentOrder("PR-LIS-0907", "meat", [["tenderloin", 8, 63.2]], { created: -12, sent: -11, sentTime: "09:00", delivery: -10, channel: "email", contact: "Rui Ribeiro", phone: "+351 21 000 0101" });
    meat.status = "received";
    meat.lines[0].received = 7;
    meat.receipts = [{ id: "GR-LIS-0907-1", at: stamp(-10, "07:20"), by: "u-store", final: true, planted: true, lines: [{ ingredientId: "tenderloin", delivered: 7, damaged: 0, accepted: 7, batch: "CR-5521" }] }];
    meat.credits = [{ id: "CR-LIS-0907-1", at: iso(-10, "07:30"), by: "u-store", status: "credited", sentAt: stamp(-10, "07:30"), channel: "email", schedule: [1, 3, 7], reminders: [{ at: stamp(-9, "09:00"), text: "Reminder 1: credit request CR-LIS-0907-1 for €63.20 is still open." }], lines: [{ ingredientId: "tenderloin", reason: "short", qty: 1, amount: 63.2, text: "Short delivery: Beef tenderloin, invoiced 8, delivered 7" }], amount: 63.2, to: "encomendas@carnes-ribeiro.example", subject: "Credit request, PO-LIS-0907", body: "Short delivery: Beef tenderloin. Please send a credit note for €63.20.", closed: { at: iso(-7, "15:10"), by: "u-buy", credited: 63.2, note: "Credit note CN-2231 received by email." } }];
    meat.story = true;
    x.requests.push(meat);
    x.finance.invoices.push(invoice("INV-LIS-H907", meat, -10, [["tenderloin", 8, 63.2]]));
    const tejoOld = sentOrder("PR-LIS-0908", "produce", [["berries", 4, 24]], { created: -8, sent: -7, sentTime: "10:30", delivery: -6, ...tejo });
    tejoOld.status = "received";
    tejoOld.lines[0].received = 3;
    tejoOld.receipts = [{ id: "GR-LIS-0908-1", at: stamp(-6, "07:40"), by: "u-store", final: true, planted: true, lines: [{ ingredientId: "berries", delivered: 3, damaged: 0, accepted: 3, batch: "HT-87990" }] }];
    tejoOld.credits = [{ id: "CR-LIS-0908-1", at: iso(-6, "07:45"), by: "u-store", status: "credited", sentAt: stamp(-6, "07:45"), channel: "whatsapp", schedule: [1, 3, 7], reminders: [], lines: [{ ingredientId: "berries", reason: "short", qty: 1, amount: 24, text: "Short delivery: Mixed berries, invoiced 4, delivered 3" }], amount: 24, to: "WhatsApp +351 21 000 0103", subject: "Credit request, PO-LIS-0908", body: "Short delivery: Mixed berries. Please send a credit note for €24.00.", closed: { at: iso(-6, "10:02"), by: "u-buy", credited: 24, note: "Agreed by the supplier on WhatsApp." } }];
    tejoOld.thread = [...(tejoOld.thread ?? []), { id: "M-PR-LIS-0908-2", at: stamp(-6, "07:45"), from: "tyll", by: "u-store", kind: "credit", text: "Credit request CR-LIS-0908-1: Short delivery: Mixed berries. Please send a credit note for €24.00." } as ChatMessage, { id: "M-PR-LIS-0908-3", at: stamp(-6, "09:58"), from: "supplier", kind: "reply", text: "Sim, desculpe! Nota de crédito segue amanhã 👍", read: { lang: "pt", needsPerson: false, confirms: true } } as ChatMessage];
    tejoOld.story = true;
    x.requests.push(tejoOld);
    x.finance.invoices.push(invoice("INV-LIS-H908", tejoOld, -6, [["berries", 4, 24]]));
    // Supporting margin: two small rises in the house wine's price within the week, one alert together.
    onPriceChange(x, { ingredientId: "wine", from: 27, to: 28.1, at: iso(-5, "11:00"), source: "Supplier invoice", ref: "Douro Cellars FT 7731", by: "u-fc" });
    onPriceChange(x, { ingredientId: "wine", from: 28.1, to: 29.3, at: iso(-1, "11:00"), source: "Supplier invoice", ref: "Douro Cellars FT 7802", by: "u-fc" });
    x.heroStoryDay = DEMO_TODAY;
  });
  // 3. Yesterday's delivery note, confirmed by the storekeeper through the same function a person uses.
  const store = userById["u-store"];
  confirmNote(store, { sampleId: "peixaria-hero", requestId: STORY.hero.id }, { at: stamp(-1, "07:40") });
  // Past history: the dataset already has yesterday's fish, so this receipt is not added to stock again.
  mutateStore((x) => { for (const rc of x.requests.find((r) => r.id === STORY.hero.id)?.receipts ?? []) rc.planted = true; });
  ensureReminders();
}

/** This morning's fish delivery from Peixaria Atlântico, invoice in, waiting for its delivery note. */
function plantLive(x: Shape) {
  const live = sentOrder(STORY.live.id, "sea", [["salmon", 10, 35], ["lobster", 4, 85]], { created: -2, sent: -1, sentTime: "10:15", delivery: 0, contact: "Marta Sousa", phone: "+351 21 000 0102" });
  live.story = true;
  x.requests.push(live);
  x.finance.invoices.push(invoice("INV-LIS-H903", live, 0, [["salmon", 10, 35], ["lobster", 4, 98]]));
}

/**
 * Puts this morning's fish delivery back to waiting for its note: the receiving photo story reuses it. Its receipt, note,
 * invoice record, credit requests, notices and any price accepted from its note go; the rest of the story stays.
 */
export function resetLiveDelivery() {
  ensureHeroStory();
  mutateStore((x) => {
    const docNo = "GR 2026/4418";
    x.requests = x.requests.filter((r) => r.id !== STORY.live.id);
    x.finance.invoices = x.finance.invoices.filter((i) => i.requestId !== STORY.live.id);
    x.deliveryNotes = (x.deliveryNotes ?? []).filter((n) => n.requestId !== STORY.live.id);
    x.priceChanges = (x.priceChanges ?? []).filter((p) => p.ref !== docNo);
    x.notify.notices = x.notify.notices.filter((n) => n.ref !== "DN-LIS-0903");
    plantLive(x);
  });
}

/** "Reset this story": takes out only this story's records and plants it again. No other story is touched. */
export function resetHeroStory() {
  mutateStore((x) => {
    x.requests = x.requests.filter((r) => !IDS.includes(r.id));
    x.finance.invoices = x.finance.invoices.filter((i) => !IDS.includes(i.requestId));
    x.deliveryNotes = (x.deliveryNotes ?? []).filter((n) => !n.requestId || !IDS.includes(n.requestId));
    x.marginAlerts = [];
    x.priceChanges = [];
    x.notify.notices = x.notify.notices.filter((n) => !STORY_NOTICES.includes(n.type));
    // Switching supplier on a margin alert changes the catalogue's preferred supplier: put the seed's back.
    const seed = seedProcurement();
    if (x.procurement) for (const c of x.procurement.catalogue) {
      const orig = seed.catalogue.find((o) => o.propertyId === c.propertyId && o.supplierId === c.supplierId && o.ingredientId === c.ingredientId);
      if (orig) c.preferred = orig.preferred;
    }
    x.heroStoryDay = undefined;
  });
  ensureHeroStory();
}

export const storyDayOf = (d = DEMO_TODAY) => addDays(d, 0);
