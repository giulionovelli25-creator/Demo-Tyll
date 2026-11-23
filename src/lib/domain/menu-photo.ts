// A photographed menu against the menu Tyll costs: only the differences. Pure rules, tested in photo-capture.test.ts.
// Dishes are matched by name; a dish whose name changed but whose words mostly match one that disappeared, in the same
// section, is offered as "the same dish, renamed" for a person to accept or refuse. Only sections printed on the photo are
// compared, so a food menu never takes the drinks off.

export interface MenuNow { itemId: string; name: string; price: number; section: string }
export interface PhotoDish { text: string; section: string; price: number | null; confidence: number }

export interface MenuDiff {
  priceChanged: { key: string; itemId: string; name: string; from: number; to: number; confidence: number }[];
  added: { key: string; name: string; section: string; price: number | null; confidence: number }[];
  removed: { key: string; itemId: string; name: string; price: number; section: string }[];
  renamed: { key: string; itemId: string; from: string; to: string; price: number | null; was: number; confidence: number }[];
  /** Dishes on the photo at the same name and price. */
  same: number;
  /** Dishes Tyll costs in sections the photo does not show: not compared. */
  notCompared: number;
}

const words = (s: string) => new Set(s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z]+/).filter((w) => w.length > 2 && !["with", "and", "the", "two", "pieces"].includes(w)));
const norm = (s: string) => [...words(s)].sort().join(" ");
/** Share of words two dish names have in common (Jaccard). */
export function likeness(a: string, b: string) {
  const x = words(a), y = words(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.max(1, new Set([...x, ...y]).size);
}
/** Names this alike, in the same section, are offered as one dish renamed. */
export const RENAME_LIKENESS = 0.6;

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function diffMenuPhoto(photo: { sections: string[]; items: PhotoDish[] }, now: MenuNow[]): MenuDiff {
  const printed = new Set(photo.sections.map((s) => s.toLowerCase()));
  const compared = now.filter((m) => printed.has(m.section.toLowerCase()));
  const left = new Set(compared.map((m) => m.itemId));
  const out: MenuDiff = { priceChanged: [], added: [], removed: [], renamed: [], same: 0, notCompared: now.length - compared.length };
  const unmatched: PhotoDish[] = [];
  for (const p of photo.items) {
    const m = compared.find((c) => left.has(c.itemId) && norm(c.name) === norm(p.text));
    if (!m) { unmatched.push(p); continue; }
    left.delete(m.itemId);
    if (p.price !== null && Math.abs(p.price - m.price) >= 0.005) out.priceChanged.push({ key: `price-${m.itemId}`, itemId: m.itemId, name: m.name, from: m.price, to: p.price, confidence: p.confidence });
    else if (p.price === null) out.priceChanged.push({ key: `price-${m.itemId}`, itemId: m.itemId, name: m.name, from: m.price, to: m.price, confidence: 0 });
    else out.same += 1;
  }
  for (const p of unmatched) {
    const best = compared.filter((c) => left.has(c.itemId) && c.section.toLowerCase() === p.section.toLowerCase()).map((c) => ({ c, l: likeness(c.name, p.text) })).sort((a, b) => b.l - a.l)[0];
    if (best && best.l >= RENAME_LIKENESS) {
      left.delete(best.c.itemId);
      out.renamed.push({ key: `rename-${best.c.itemId}`, itemId: best.c.itemId, from: best.c.name, to: p.text, price: p.price, was: best.c.price, confidence: p.confidence });
    } else out.added.push({ key: `new-${slug(p.text)}`, name: p.text, section: p.section, price: p.price, confidence: p.confidence });
  }
  for (const id of left) { const m = compared.find((c) => c.itemId === id)!; out.removed.push({ key: `removed-${id}`, itemId: id, name: m.name, price: m.price, section: m.section }); }
  return out;
}

export const photoPosId = (name: string) => `PHOTO-${slug(name).toUpperCase()}`;
