// The demo's sample photos, drawn as SVG by this project: paper on a surface, a little shadow, grain and tilt so they read
// as photos. Printed text uses the page's own fonts (Inter and Noto Sans Arabic, both open licence); handwriting is the
// project's own stroke alphabet (hand.ts). Each carries a small "Sample" mark. Some show the business date or a shift's
// bottles, which move with the demo's date, so they are drawn when asked for rather than saved as fixed pictures.
import { handText, handWidth, type HandOpts } from "./hand";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Printed text uses the page's Inter (open licence) when the photo is shown inside Tyll; a plain sans serif elsewhere. */
const FONT = "font-family: var(--font-inter), Inter, Arial, sans-serif";

export interface Canvas { w: number; h: number }

/** Grain, soft shadow and a surface, around the drawing. `id` keeps filter names apart when several are on one page. */
export function photo(id: string, c: Canvas, surface: "wood" | "steel" | "linen" | "dark", body: string, opts: { blur?: number; glare?: { x: number; y: number; r: number } } = {}): string {
  const bg = surface === "wood"
    ? `<linearGradient id="${id}-s" x1="0" y1="0" x2="1" y2="0.15"><stop offset="0" stop-color="#8a6a4c"/><stop offset="0.5" stop-color="#9c7a58"/><stop offset="1" stop-color="#7d5f43"/></linearGradient>`
    : surface === "steel"
      ? `<linearGradient id="${id}-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9cdd1"/><stop offset="0.55" stop-color="#e3e6e8"/><stop offset="1" stop-color="#b9bec3"/></linearGradient>`
      : surface === "dark"
        ? `<linearGradient id="${id}-s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3f45"/><stop offset="1" stop-color="#2a2d31"/></linearGradient>`
        : `<linearGradient id="${id}-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dcd6c8"/><stop offset="1" stop-color="#cfc8b8"/></linearGradient>`;
  const grainOpacity = surface === "dark" ? 0.1 : 0.07;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c.w} ${c.h}" width="${c.w}" height="${c.h}" role="img" style="${FONT}">
<defs>${bg}
<filter id="${id}-g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.18  0 0 0 0 0.15  0 0 0 ${grainOpacity * 9} 0"/></filter>
<filter id="${id}-d" x="-10%" y="-10%" width="120%" height="125%"><feGaussianBlur in="SourceAlpha" stdDeviation="6"/><feOffset dx="3" dy="7"/><feComponentTransfer><feFuncA type="linear" slope="0.32"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
${opts.blur ? `<filter id="${id}-b"><feGaussianBlur stdDeviation="${opts.blur}"/></filter>` : ""}
<radialGradient id="${id}-v" cx="0.5" cy="0.45" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.28"/></radialGradient>
${opts.glare ? `<radialGradient id="${id}-gl"><stop offset="0" stop-color="#fff" stop-opacity="0.92"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` : ""}
</defs>
<rect width="${c.w}" height="${c.h}" fill="url(#${id}-s)"/>
<g ${opts.blur ? `filter="url(#${id}-b)"` : ""}>${body}</g>
${opts.glare ? `<ellipse cx="${opts.glare.x}" cy="${opts.glare.y}" rx="${opts.glare.r * 1.6}" ry="${opts.glare.r}" fill="url(#${id}-gl)"/>` : ""}
<rect width="${c.w}" height="${c.h}" filter="url(#${id}-g)"/>
<rect width="${c.w}" height="${c.h}" fill="url(#${id}-v)"/>
${sampleMark(c)}
</svg>`;
}

/** The small "Sample" mark every sample photo carries, bottom right. */
const sampleMark = (c: Canvas) => `<g transform="translate(${c.w - 74} ${c.h - 30})" opacity="0.78"><rect width="62" height="20" rx="10" fill="#ffffff" fill-opacity="0.82"/><text x="31" y="14" text-anchor="middle" font-size="11" font-weight="600" fill="#3b3f9c">Sample</text></g>`;

const T = (x: number, y: number, s: string, o: { size?: number; weight?: number; anchor?: "start" | "middle" | "end"; fill?: string; family?: string; spacing?: number; italic?: boolean } = {}) =>
  `<text x="${x}" y="${y}" font-size="${o.size ?? 12}" font-weight="${o.weight ?? 400}" text-anchor="${o.anchor ?? "start"}" fill="${o.fill ?? "#23262b"}"${o.family ? ` font-family="${o.family}"` : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""}${o.italic ? ` font-style="italic"` : ""}>${esc(s)}</text>`;
const H = (s: string, x: number, y: number, o: HandOpts = {}) => handText(s, x, y, { unit: 2.5, ...o });
const MONO = "ui-monospace, Menlo, Consolas, monospace";
const BLUE = "#1f2f6b", PENCIL = "#3c3c3c", GREEN = "#1e5b3a";
const dmy = (iso: string, sep = "/") => `${iso.slice(8, 10)}${sep}${iso.slice(5, 7)}${sep}${iso.slice(0, 4)}`;

// ---- Requisition slips ----------------------------------------------------------------------------------------------

export interface SlipLine { item: string; qty: string; unit: string; issued?: string }

/** A printed store requisition form, filled in by hand at the outlet; the store's issued column in another pen. */
export function formSlip(id: string, o: { outlet: string; date: string; by: string; lines: SlipLine[]; issuedBy?: string }) {
  const W = 600, H0 = 800;
  const rows = o.lines.map((l, i) => {
    const y = 322 + i * 44;
    const u = { unit: 2.15 };
    return `${H(l.item, 92, y, { seed: `${id}-i${i}`, color: BLUE, ...u })}${H(l.qty, 330, y, { seed: `${id}-q${i}`, color: BLUE, ...u })}${H(l.unit, 392, y, { seed: `${id}-u${i}`, color: BLUE, ...u })}${l.issued ? H(l.issued, 474, y, { seed: `${id}-s${i}`, color: GREEN, ...u }) : ""}`;
  }).join("");
  const grid = Array.from({ length: 9 }, (_, i) => `<line x1="78" y1="${286 + i * 44 + 44}" x2="540" y2="${286 + i * 44 + 44}" stroke="#b9c2cc" stroke-width="1"/>`).join("");
  const body = `<g transform="rotate(-1.6 300 400)" filter="url(#${id}-d)">
<rect x="58" y="40" width="490" height="716" fill="#fdfdfb"/>
${T(78, 82, "Grand Hotel Lumière, Lisboa", { size: 13, weight: 600, fill: "#3a4150" })}
${T(78, 112, "Requisição de armazém", { size: 22, weight: 600 })}
${T(78, 134, "Store requisition, form A5-07", { size: 12, fill: "#5c6470" })}
${T(78, 166, "Ponto de venda / Outlet", { size: 11, fill: "#5c6470" })}<line x1="78" y1="206" x2="300" y2="206" stroke="#9aa3ad"/>${H(o.outlet, 84, 201, { seed: `${id}-o`, color: BLUE, unit: 2.4 })}
${T(330, 166, "Data / Date", { size: 11, fill: "#5c6470" })}<line x1="330" y1="206" x2="530" y2="206" stroke="#9aa3ad"/>${H(dmy(o.date), 336, 201, { seed: `${id}-d`, color: BLUE, unit: 2.3 })}
${T(78, 226, "Pedido por / Requested by", { size: 11, fill: "#5c6470" })}<line x1="78" y1="264" x2="300" y2="264" stroke="#9aa3ad"/>${H(o.by, 84, 259, { seed: `${id}-b`, color: BLUE, unit: 2.3 })}
<rect x="78" y="276" width="462" height="24" fill="#eef1f4"/>
${T(88, 293, "Artigo / Item", { size: 11, weight: 600, fill: "#3a4150" })}${T(326, 293, "Qtd.", { size: 11, weight: 600, fill: "#3a4150" })}${T(390, 293, "Un.", { size: 11, weight: 600, fill: "#3a4150" })}${T(468, 293, "Entregue", { size: 11, weight: 600, fill: "#3a4150" })}
${grid}<line x1="318" y1="276" x2="318" y2="682" stroke="#d3d9df"/><line x1="382" y1="276" x2="382" y2="682" stroke="#d3d9df"/><line x1="458" y1="276" x2="458" y2="682" stroke="#d3d9df"/>
${rows}
${T(78, 708, "Armazém / Store use only", { size: 11, fill: "#5c6470" })}
${o.issuedBy ? H(o.issuedBy, 250, 712, { seed: `${id}-ib`, color: GREEN, unit: 2.4 }) : ""}
<line x1="240" y1="716" x2="530" y2="716" stroke="#9aa3ad"/>
</g>`;
  return photo(id, { w: W, h: H0 }, "steel", body);
}

/** A page torn from a bar notepad, written in a hurry. `torn` drops the last line under a tear (a partial read). */
export function notepadSlip(id: string, o: { header: string; lines: string[]; sign: string; torn?: boolean; blur?: number }) {
  const W = 600, H0 = 760;
  const edge = Array.from({ length: 25 }, (_, i) => `${110 + i * 16},${92 + ((i * 7919) % 9) - 4}`).join(" ");
  const shown = o.torn ? o.lines.slice(0, -1) : o.lines;
  const lines = Array.from({ length: 13 }, (_, i) => `<line x1="110" y1="${170 + i * 40}" x2="494" y2="${170 + i * 40}" stroke="#a9c4e0" stroke-width="1"/>`).join("");
  const body = `<g transform="rotate(2.4 300 380)" filter="url(#${id}-d)">
<polygon points="110,640 110,92 ${edge} 494,92 494,${o.torn ? 470 : 690} ${o.torn ? "470,486 430,470 392,492 350,474 300,496 262,476 220,494 176,474 140,492 110,478" : "110,690"}" fill="#fffef4"/>
<line x1="146" y1="92" x2="146" y2="${o.torn ? 480 : 690}" stroke="#e8a3a3" stroke-width="1.2"/>
${lines.split("<line").filter((_, i) => !o.torn || i <= 8).join("<line")}
<ellipse cx="430" cy="610" rx="58" ry="54" fill="none" stroke="#b98d5a" stroke-opacity="${o.torn ? 0 : 0.35}" stroke-width="7"/>
${H(o.header, 160, 155, { seed: `${id}-h`, color: PENCIL, unit: 2.7, width: 2.2 })}
${shown.map((l, i) => H(l, 166, 236 + i * 80, { seed: `${id}-l${i}`, color: PENCIL, unit: 3.6, width: 2.5, slant: 0.22 })).join("")}
${o.torn ? "" : H(o.sign, 360, 236 + o.lines.length * 80, { seed: `${id}-s`, color: PENCIL, unit: 3.2, width: 2.2 })}
</g>`;
  return photo(id, { w: W, h: H0 }, "wood", body, { blur: o.blur });
}

// ---- Menus ----------------------------------------------------------------------------------------------------------

export interface MenuSection { name: string; items: { name: string; note?: string; price: string }[] }

/** A printed menu card. A glare over one price makes it hard to read, as on a laminated card under a lamp. */
export function menuCard(id: string, o: { outlet: string; title: string; sections: MenuSection[]; footer: string; glareAt?: string; w?: number; h?: number; blur?: number }) {
  const W = o.w ?? 640, H0 = o.h ?? 940;
  let y = 196;
  let glare: { x: number; y: number; r: number } | undefined;
  const parts: string[] = [];
  for (const s of o.sections) {
    parts.push(T(W / 2, y, s.name, { size: 15, weight: 600, anchor: "middle", fill: "#7a5a2f", spacing: 2.2 }));
    parts.push(`<line x1="${W / 2 - 26}" y1="${y + 10}" x2="${W / 2 + 26}" y2="${y + 10}" stroke="#c8b48f"/>`);
    y += 40;
    for (const it of s.items) {
      parts.push(T(118, y, it.name, { size: 15, weight: 500, fill: "#1f2328" }));
      parts.push(T(W - 118, y, it.price, { size: 15, weight: 500, anchor: "end", fill: "#1f2328" }));
      if (it.note) parts.push(T(118, y + 17, it.note, { size: 11, fill: "#6b6f76", italic: true }));
      if (o.glareAt && it.name === o.glareAt) glare = { x: W - 142, y: y - 6, r: 22 };
      y += it.note ? 40 : 30;
    }
    y += 16;
  }
  const body = `<g transform="rotate(-0.9 ${W / 2} ${H0 / 2})" filter="url(#${id}-d)">
<rect x="70" y="40" width="${W - 140}" height="${H0 - 90}" rx="4" fill="#fbf7ee"/>
<rect x="84" y="54" width="${W - 168}" height="${H0 - 118}" rx="2" fill="none" stroke="#c8b48f"/>
${T(W / 2, 112, o.outlet, { size: 34, weight: 300, anchor: "middle", fill: "#1f2328", spacing: 1 })}
${T(W / 2, 144, o.title, { size: 14, anchor: "middle", fill: "#7a5a2f", italic: true })}
${parts.join("\n")}
${T(W / 2, H0 - 76, o.footer, { size: 10.5, anchor: "middle", fill: "#6b6f76" })}
</g>`;
  return photo(id, { w: W, h: H0 }, "linen", body, { glare, blur: o.blur });
}

// ---- Recipe cards ---------------------------------------------------------------------------------------------------

/** A typed recipe specification sheet, as printed from the kitchen's own template. */
export function specSheet(id: string, o: { title: string; code: string; yieldText: string; lines: [string, string][]; method: string[]; approved: string; date: string }) {
  const W = 620, H0 = 860;
  const rows = o.lines.map(([q, n], i) => `${T(108, 312 + i * 30, q, { size: 13, family: MONO })}${T(230, 312 + i * 30, n, { size: 13, family: MONO })}<line x1="96" y1="${320 + i * 30}" x2="524" y2="${320 + i * 30}" stroke="#e1e4e8"/>`).join("");
  const my = 330 + o.lines.length * 30 + 50;
  const body = `<g transform="rotate(0.8 310 430)" filter="url(#${id}-d)">
<rect x="70" y="36" width="480" height="780" fill="#ffffff"/>
<rect x="70" y="36" width="480" height="58" fill="#24324a"/>
${T(96, 72, "Grand Hotel Lumière, Kitchen", { size: 14, weight: 600, fill: "#ffffff" })}${T(524, 72, o.code, { size: 12, anchor: "end", fill: "#cdd6e4", family: MONO })}
${T(96, 140, "Recipe specification", { size: 12, fill: "#5c6470" })}
${T(96, 172, o.title, { size: 24, weight: 600 })}
${T(96, 204, o.yieldText, { size: 13, fill: "#3a4150" })}
<rect x="96" y="262" width="428" height="28" fill="#eef1f4"/>${T(108, 281, "Quantity", { size: 11, weight: 600, fill: "#3a4150" })}${T(230, 281, "Ingredient", { size: 11, weight: 600, fill: "#3a4150" })}
${rows}
${T(96, my, "Method", { size: 12, weight: 600, fill: "#3a4150" })}
${o.method.map((m, i) => T(96, my + 26 + i * 22, m, { size: 12.5, fill: "#30353c" })).join("")}
${T(96, 776, `Approved: ${o.approved}`, { size: 11, fill: "#5c6470" })}${T(524, 776, dmy(o.date, "."), { size: 11, anchor: "end", fill: "#5c6470", family: MONO })}
</g>`;
  return photo(id, { w: W, h: H0 }, "steel", body);
}

/** A page of a chef's notebook, handwritten, with a grease mark. */
export function notebookPage(id: string, o: { title: string; sub: string; lines: string[]; method: string[]; blur?: number }) {
  const W = 640, H0 = 860;
  const ruled = Array.from({ length: 18 }, (_, i) => `<line x1="96" y1="${150 + i * 36}" x2="560" y2="${150 + i * 36}" stroke="#bcd0e4" stroke-width="1"/>`).join("");
  const body = `<g transform="rotate(-2.2 320 430)" filter="url(#${id}-d)">
<rect x="80" y="44" width="500" height="772" rx="6" fill="#fffdf6"/>
<rect x="80" y="44" width="20" height="772" fill="#e9e3d2"/>
${Array.from({ length: 16 }, (_, i) => `<circle cx="90" cy="${80 + i * 46}" r="5" fill="#cfc7b2"/>`).join("")}
${ruled}
<ellipse cx="470" cy="700" rx="64" ry="40" fill="#e8d7a8" fill-opacity="0.45"/>
${H(o.title, 120, 136, { seed: `${id}-t`, color: BLUE, unit: 3.4, width: 2.4 })}
${H(o.sub, 120 + handWidth(o.title, 3.4) + 18, 136, { seed: `${id}-s`, color: BLUE, unit: 2.6, width: 2 })}
${o.lines.map((l, i) => H(l, 128, 216 + i * 36, { seed: `${id}-l${i}`, color: BLUE, unit: 2.7, width: 2.1 })).join("")}
${o.method.map((l, i) => H(l, 128, 216 + (o.lines.length + 1) * 36 + i * 36, { seed: `${id}-m${i}`, color: BLUE, unit: 2.4, width: 1.9 })).join("")}
</g>`;
  return photo(id, { w: W, h: H0 }, "steel", body, { blur: o.blur });
}

/** A lined index card, handwritten. */
export function indexCard(id: string, o: { title: string; lines: string[] }) {
  const W = 720, H0 = 540;
  const ruled = Array.from({ length: 10 }, (_, i) => `<line x1="80" y1="${150 + i * 34}" x2="640" y2="${150 + i * 34}" stroke="#9fc0de" stroke-width="1"/>`).join("");
  const body = `<g transform="rotate(1.8 360 270)" filter="url(#${id}-d)">
<rect x="60" y="56" width="600" height="420" fill="#fffef8"/>
<line x1="60" y1="112" x2="660" y2="112" stroke="#e39b9b" stroke-width="1.6"/>
${ruled}
${H(o.title, 84, 98, { seed: `${id}-t`, color: "#2c2c2c", unit: 3.4, width: 2.3 })}
${o.lines.map((l, i) => H(l, 92, 144 + i * 34, { seed: `${id}-l${i}`, color: "#2c2c2c", unit: 2.5, width: 1.9 })).join("")}
</g>`;
  return photo(id, { w: W, h: H0 }, "wood", body);
}

// ---- Receiving: scale, damage, label --------------------------------------------------------------------------------

const SEG: Record<string, number[]> = { "0": [1, 1, 1, 1, 1, 1, 0], "1": [0, 1, 1, 0, 0, 0, 0], "2": [1, 1, 0, 1, 1, 0, 1], "3": [1, 1, 1, 1, 0, 0, 1], "4": [0, 1, 1, 0, 0, 1, 1], "5": [1, 0, 1, 1, 0, 1, 1], "6": [1, 0, 1, 1, 1, 1, 1], "7": [1, 1, 1, 0, 0, 0, 0], "8": [1, 1, 1, 1, 1, 1, 1], "9": [1, 1, 1, 1, 0, 1, 1] };
/** Seven segment digits, as on a scale display. */
function sevenSeg(text: string, x: number, y: number, h: number, color: string) {
  const w = h * 0.55, t = h * 0.12;
  let cx = x;
  const out: string[] = [];
  for (const ch of text) {
    if (ch === ".") { out.push(`<rect x="${cx - t * 0.4}" y="${y + h - t}" width="${t}" height="${t}" fill="${color}"/>`); cx += t * 1.2; continue; }
    const on = SEG[ch];
    if (!on) { cx += w * 0.6; continue; }
    const segs = [[cx + t, y, w - 2 * t, t], [cx + w - t, y + t, t, h / 2 - 1.5 * t], [cx + w - t, y + h / 2 + t / 2, t, h / 2 - 1.5 * t], [cx + t, y + h - t, w - 2 * t, t], [cx, y + h / 2 + t / 2, t, h / 2 - 1.5 * t], [cx, y + t, t, h / 2 - 1.5 * t], [cx + t, y + h / 2 - t / 2, w - 2 * t, t]];
    segs.forEach((s, i) => out.push(`<rect x="${s[0]}" y="${s[1]}" width="${s[2]}" height="${s[3]}" rx="${t * 0.3}" fill="${color}" fill-opacity="${on[i] ? 1 : 0.07}"/>`));
    cx += w + t * 1.4;
  }
  return out.join("");
}

/** A receiving scale seen from above, a box of the product on the platform and the display showing the weight. */
export function scalePhoto(id: string, o: { weight: string; product: string; supplier: string }) {
  const W = 800, H0 = 600;
  const body = `<g filter="url(#${id}-d)">
<rect x="150" y="70" width="500" height="340" rx="14" fill="#9ca3ab"/><rect x="164" y="84" width="472" height="312" rx="8" fill="#b9c0c7"/>
${Array.from({ length: 11 }, (_, i) => `<line x1="${180 + i * 44}" y1="92" x2="${180 + i * 44}" y2="388" stroke="#a7aeb5" stroke-width="2"/>`).join("")}
<g transform="rotate(-4 400 236)"><rect x="236" y="120" width="330" height="232" rx="6" fill="#f2f4f6"/><rect x="236" y="120" width="330" height="232" rx="6" fill="none" stroke="#cfd5db" stroke-width="3"/>
<rect x="268" y="178" width="266" height="96" fill="#ffffff" stroke="#d9dde2"/>${T(400, 212, o.supplier, { size: 16, weight: 600, anchor: "middle", fill: "#1d4e7a" })}${T(400, 240, o.product, { size: 14, anchor: "middle", fill: "#30353c" })}${T(400, 262, "Gelo / Ice", { size: 11, anchor: "middle", fill: "#6b6f76" })}</g>
<rect x="250" y="430" width="300" height="130" rx="12" fill="#2e3237"/>
<rect x="272" y="448" width="256" height="82" rx="6" fill="#a9c6a0"/><rect x="272" y="448" width="256" height="82" rx="6" fill="#8fb487" fill-opacity="0.35"/>
${sevenSeg(o.weight, 300, 460, 58, "#17251a")}${T(506, 520, "kg", { size: 16, weight: 600, anchor: "end", fill: "#17251a" })}${T(286, 524, "NET", { size: 10, weight: 700, fill: "#17251a" })}
${T(400, 552, "Balança de receção, máx. 30 kg", { size: 10.5, anchor: "middle", fill: "#9aa0a7" })}
</g>`;
  return photo(id, { w: W, h: H0 }, "dark", body);
}

/** A crushed carton of fish, as photographed at the door: a dented corner, torn side and a wet patch. */
export function damagePhoto(id: string, o: { supplier: string; product: string }) {
  const W = 800, H0 = 600;
  const body = `<g filter="url(#${id}-d)">
<path d="M170 170 L600 140 L660 410 L230 470 Z" fill="#e9eef2"/>
<path d="M170 170 L600 140 L612 180 L186 214 Z" fill="#f7f9fb"/>
<path d="M600 140 L660 410 L640 424 L590 190 Z" fill="#cfd8df"/>
<path d="M520 146 L600 140 L612 180 L560 230 L530 196 Z" fill="#c4ced6"/>
<path d="M560 230 L600 300 L582 320 L540 262 Z" fill="#b6c1ca"/>
<path d="M548 168 L566 210 L540 200 Z M572 214 L590 252 L566 238 Z" fill="#9aa7b2"/>
<path d="M300 430 C330 380 420 392 470 420 C500 440 470 462 420 466 C370 470 310 462 300 430 Z" fill="#a9b9c6" fill-opacity="0.55"/>
<rect x="260" y="236" width="230" height="118" fill="#ffffff" transform="rotate(-4 375 295)"/>
<g transform="rotate(-4 375 295)">${T(375, 272, o.supplier, { size: 16, weight: 600, anchor: "middle", fill: "#1d4e7a" })}${T(375, 300, o.product, { size: 14, anchor: "middle", fill: "#30353c" })}${T(375, 326, "Manter refrigerado 0–2 °C", { size: 11, anchor: "middle", fill: "#6b6f76" })}</g>
<path d="M470 210 L520 196 L536 228 L500 252 Z" fill="none" stroke="#7d8a95" stroke-width="2" stroke-dasharray="4 4"/>
</g>`;
  return photo(id, { w: W, h: H0 }, "steel", body);
}

/** A supplier's product label stuck on a box: product, weight, batch, use-by date, allergens and a barcode. */
export function labelPhoto(id: string, o: { supplier: string; product: string; productEn: string; weight: string; batch: string; useBy: string; allergens: string }) {
  const W = 760, H0 = 540;
  const bars = Array.from({ length: 46 }, (_, i) => { const w = [2, 1, 3, 1, 2, 2, 1, 3][(i * 5) % 8]; return `<rect x="${430 + i * 5.4}" y="372" width="${w}" height="60" fill="#111"/>`; }).join("");
  const body = `<rect x="0" y="0" width="${W}" height="${H0}" fill="#e8ecef"/><rect x="0" y="0" width="${W}" height="${H0}" fill="#d9dfe4" fill-opacity="0.5"/>
<g transform="rotate(-3 380 270)" filter="url(#${id}-d)">
<rect x="110" y="80" width="540" height="390" rx="10" fill="#ffffff"/>
<rect x="110" y="80" width="540" height="56" rx="10" fill="#1d4e7a"/><rect x="110" y="120" width="540" height="16" fill="#1d4e7a"/>
${T(136, 117, o.supplier, { size: 20, weight: 600, fill: "#ffffff" })}${T(624, 117, "Lisboa, PT", { size: 12, anchor: "end", fill: "#cfe0ef" })}
${T(136, 176, o.product, { size: 22, weight: 600 })}${T(136, 200, o.productEn, { size: 13, fill: "#5c6470" })}
${T(136, 246, "Peso líquido / Net weight", { size: 11, fill: "#5c6470" })}${T(136, 270, o.weight, { size: 18, weight: 600 })}
${T(380, 246, "Lote / Batch", { size: 11, fill: "#5c6470" })}${T(380, 270, o.batch, { size: 18, weight: 600, family: MONO })}
<rect x="130" y="292" width="248" height="62" rx="6" fill="#fff4d6" stroke="#e0b44c"/>
${T(144, 314, "Consumir até / Use by", { size: 11, fill: "#7a5a12" })}${T(144, 342, dmy(o.useBy, "."), { size: 22, weight: 700, family: MONO, fill: "#1f2328" })}
${T(136, 384, "Alergénios / Allergens", { size: 11, fill: "#5c6470" })}${T(136, 410, o.allergens, { size: 16, weight: 700, fill: "#9b2c2c" })}
${T(136, 446, "Conservar entre 0 °C e 2 °C", { size: 11, fill: "#5c6470" })}
${bars}${T(554, 450, "2900000 412207", { size: 11, anchor: "middle", family: MONO })}
</g>`;
  return photo(id, { w: W, h: H0 }, "steel", body);
}

// ---- Empty bottles --------------------------------------------------------------------------------------------------

export interface BottleStyle { label: string; sub: string; glass: string; labelFill: string; ink: string; cap: string; long: number }

/** Empty bottles lying in a bar crate, seen from above, labels up. `hidden` bottles are half under a bar towel. */
export function cratePhoto(id: string, o: { title: string; bottles: { style: BottleStyle; hidden?: boolean }[] }) {
  const perCrate = 12;
  const crates = Math.max(1, Math.ceil(o.bottles.length / perCrate));
  const cw = 380, ch = 470;
  const W = 60 + crates * (cw + 30), H0 = 600;
  const out: string[] = [];
  for (let c = 0; c < crates; c++) {
    const x0 = 40 + c * (cw + 30), y0 = 70;
    out.push(`<rect x="${x0}" y="${y0}" width="${cw}" height="${ch}" rx="12" fill="#2f5f8a"/><rect x="${x0 + 12}" y="${y0 + 12}" width="${cw - 24}" height="${ch - 24}" rx="6" fill="#244c70"/>`);
    out.push(`<rect x="${x0 + cw / 2 - 40}" y="${y0 + 2}" width="80" height="14" rx="7" fill="#1b3a57"/>`);
    const mine = o.bottles.slice(c * perCrate, (c + 1) * perCrate);
    mine.forEach((b, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const bx = x0 + 22 + col * 172, by = y0 + 30 + row * 72;
      const s = b.style, len = 158 * s.long;
      out.push(`<g transform="translate(${bx} ${by}) rotate(${col ? 1.5 : -1.2} 80 28)">
<rect x="0" y="6" width="${len - 38}" height="46" rx="16" fill="${s.glass}"/>
<path d="M${len - 40} 14 Q${len - 22} 18 ${len - 14} 23 L${len + 2} 23 L${len + 2} 35 L${len - 14} 35 Q${len - 22} 40 ${len - 40} 44 Z" fill="${s.glass}"/>
<rect x="${len - 2}" y="21" width="12" height="16" rx="3" fill="${s.cap}"/>
<rect x="10" y="10" width="${len - 58}" height="38" rx="3" fill="${s.labelFill}"/>
<text x="${10 + (len - 58) / 2}" y="27" font-size="8.6" font-weight="600" text-anchor="middle" fill="${s.ink}">${esc(s.label)}</text>
<text x="${10 + (len - 58) / 2}" y="40" font-size="7" text-anchor="middle" fill="${s.ink}" fill-opacity="0.8">${esc(s.sub)}</text>
<rect x="6" y="12" width="${len - 50}" height="6" rx="3" fill="#ffffff" fill-opacity="0.22"/>
</g>`);
      if (b.hidden) out.push(`<path d="M${bx - 6} ${by + 2} L${bx + 120} ${by - 6} L${bx + 112} ${by + 64} L${bx - 10} ${by + 66} Z" fill="#e9e3d6"/><path d="M${bx - 6} ${by + 14} L${bx + 118} ${by + 8} M${bx - 8} ${by + 30} L${bx + 116} ${by + 24} M${bx - 8} ${by + 46} L${bx + 114} ${by + 40}" stroke="#cfc6b3" stroke-width="2"/>`);
    });
  }
  out.push(T(48, 48, o.title, { size: 13, fill: "#e6e8ea" }));
  return photo(id, { w: W, h: H0 }, "dark", `<g filter="url(#${id}-d)">${out.join("")}</g>`);
}
