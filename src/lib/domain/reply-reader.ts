// How Tyll reads a supplier's WhatsApp reply: fixed rules, no AI. It looks for an item of the order, a quantity with its
// unit, a price, and a delivery day, in English, Portuguese or Arabic. Each value it finds becomes a "Proposed change"
// that a person applies or keeps. Anything it cannot tie to one line of the order with confidence "Needs a person".
import { ingredientById } from "../data/catalog";
import { addDays } from "../util";

export interface ReplyLine { ingredientId: string; qty: number; unitPrice: number }

export type ProposalKind = "qty" | "price" | "date";
export interface ReadProposal { kind: ProposalKind; ingredientId?: string; from: string; to: string; evidence: string }
export interface ReadResult {
  lang: "en" | "pt" | "ar" | "unknown";
  proposals: ReadProposal[];
  /** The reply only confirms the order as it is. */
  confirms: boolean;
  /** True when the reply has numbers or words Tyll cannot tie to the order with confidence. */
  needsPerson: boolean;
  reason?: string;
}

/** Other names suppliers use for the items, in Portuguese and Arabic as well as the catalogue's own. */
const ALIASES: Record<string, string[]> = {
  lobster: ["lobster", "lagosta", "lagostas", "كركند", "جراد البحر"],
  salmon: ["salmon", "salmão", "salmao", "سلمون", "سالمون"],
  hammour: ["sea bass", "bass", "robalo", "robalos", "قاروص"],
  asparagus: ["asparagus", "espargos", "espargo", "هليون"],
  saladveg: ["salad", "salada", "سلطة"],
  romaine: ["romaine", "alface", "خس"],
  herbs: ["herbs", "ervas", "أعشاب"],
  berries: ["berries", "frutos vermelhos", "توت"],
  lemon: ["lemons", "lemon", "limões", "limoes", "ليمون"],
  orange: ["oranges", "orange", "laranjas", "برتقال"],
  potato: ["potatoes", "batatas", "بطاطس"],
};
const namesOf = (g: string) => [...(ALIASES[g] ?? []), ingredientById[g]?.name.toLowerCase() ?? g, ingredientById[g]?.nameAr ?? ""].filter(Boolean);

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** Western digits and dot decimals, lower case, so one set of rules reads all three languages. */
export function normalise(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/(\d),(\d)/g, "$1.$2").replace(/٫/g, ".").toLowerCase();
}

const QTY = /(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|quilos?|كغ|كيلو(?:غرام)?|units?|unidades|un\b|l\b|litros?|لتر)/g;
const PRICE = /(?:€\s*(\d+(?:\.\d+)?))|(?:(\d+(?:\.\d+)?)\s*(?:€|eur\b|euros?|يورو))/g;
const CONFIRM = /^(ok|okay|confirmed|confirmado|confirmada|tudo bem|tudo certo|obrigad[oa]|perfeito|done|تم|موافق|حسنا|شكرا)[\s!.👍]*$/u;
/** A reply that opens with a confirmation and says nothing else that could change the order ("Confirmed, thank you. See
 * you tomorrow.") also confirms: no number, no item named, and none of the words that announce a change. */
const CONFIRM_LEAD = /^(ok|okay|yes|confirmed|noted|confirmado|confirmada|confirmo|sim|tudo bem|tudo certo|perfeito|done|تم|موافق|حسنا|نعم)(?=$|[\s,.!👍])/u;
const CHANGE_WORD = /(?:^|[\s,.!])(less|more|only|maybe|not|no|cannot|can't|late|later|change|instead|short|missing|só|apenas|menos|mais|talvez|não|atraso|falta|فقط|أقل|أكثر|ربما|لا|تأخير|بدل)(?=$|[\s,.!])/u;
const TOMORROW = /\b(tomorrow|amanhã|amanha)\b|غد[اًا]?/;
const AFTER_TOMORROW = /\b(day after tomorrow|depois de amanhã)\b|بعد غد/;

function langOf(t: string): ReadResult["lang"] {
  if (/[؀-ۿ]/.test(t)) return "ar";
  if (/\b(só|apenas|amanhã|preço|bom dia|obrigad|quilos|temos|agora|não)\b/.test(t)) return "pt";
  if (/[a-z]/.test(t)) return "en";
  return "unknown";
}

/** Reads one reply against the order's lines. `sentOn` is the day the reply came, for "tomorrow". */
export function readReply(text: string, lines: ReplyLine[], deliveryDate: string | undefined, sentOn: string): ReadResult {
  const t = normalise(text).trim();
  const lang = langOf(t);
  if (!t) return { lang, proposals: [], confirms: false, needsPerson: true, reason: "The reply is empty." };
  if (CONFIRM.test(t)) return { lang, proposals: [], confirms: true, needsPerson: false };
  if (CONFIRM_LEAD.test(t) && !/\d/.test(t) && !CHANGE_WORD.test(t) && !lines.some((l) => namesOf(l.ingredientId).some((n) => t.includes(n)))) return { lang, proposals: [], confirms: true, needsPerson: false };
  // Sentences end at . ! ? or a new line; a decimal point (38.50) is not an end. A comma before a word starts a new part.
  const segments = t.split(/[!?\n;]+|\.(?=\s|$)|،|,\s+(?=\D)/).map((s) => s.trim()).filter(Boolean);
  const mentioned = (s: string) => lines.filter((l) => namesOf(l.ingredientId).some((n) => s.includes(n)));
  const proposals: ReadProposal[] = [];
  let loose = false;
  let lastItem: string | undefined;
  for (const seg of segments) {
    const items = mentioned(seg);
    if (items.length > 1) { loose = /\d/.test(seg) || loose; continue; }
    const item = items[0]?.ingredientId ?? (/\d/.test(seg) ? lastItem : undefined);
    const qtys = [...seg.matchAll(QTY)].map((m) => Number(m[1]));
    const prices = [...seg.matchAll(PRICE)].map((m) => Number(m[1] ?? m[2]));
    if ((qtys.length || prices.length) && !item) { loose = true; continue; }
    const line = item ? lines.find((l) => l.ingredientId === item) : undefined;
    if (line && qtys.length === 1 && Math.abs(qtys[0] - line.qty) > 1e-9) proposals.push({ kind: "qty", ingredientId: line.ingredientId, from: String(line.qty), to: String(qtys[0]), evidence: seg });
    if (line && qtys.length > 1) loose = true;
    if (line && prices.length === 1 && Math.abs(prices[0] - line.unitPrice) > 0.004) proposals.push({ kind: "price", ingredientId: line.ingredientId, from: line.unitPrice.toFixed(2), to: prices[0].toFixed(2), evidence: seg });
    if (line && prices.length > 1) loose = true;
    if (item) lastItem = item;
  }
  // A new delivery day, said once for the whole order.
  if (deliveryDate) {
    const day = AFTER_TOMORROW.test(t) ? addDays(sentOn, 2) : TOMORROW.test(t) ? addDays(sentOn, 1) : null;
    if (day && day !== deliveryDate && /\b(deliver|entrega|chega|send|envio)|توصيل|نرسل/.test(t)) proposals.push({ kind: "date", from: deliveryDate, to: day, evidence: segments.find((s) => TOMORROW.test(s) || AFTER_TOMORROW.test(s)) ?? t });
  }
  const unique = proposals.filter((p, i) => proposals.findIndex((q) => q.kind === p.kind && q.ingredientId === p.ingredientId) === i);
  if (loose || (!unique.length && /\d/.test(t))) return { lang, proposals: unique, confirms: false, needsPerson: true, reason: unique.length ? "Part of the reply could not be tied to one line of the order." : "The reply has numbers Tyll cannot tie to the order." };
  if (!unique.length) return { lang, proposals: [], confirms: false, needsPerson: true, reason: "Tyll found no quantity, price or day it could read." };
  return { lang, proposals: unique, confirms: false, needsPerson: false };
}
