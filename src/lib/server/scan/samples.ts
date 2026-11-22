// The demo's sample photos and what the demo reader reads from each (prepared results, with a confidence per value).
// Dates and bottle counts are worked out from the business date and the shift, so a sample reads the same on any day.
import { POUR_SKUS } from "../../domain/pour";
import type { ScanData, ScanKind } from "../../adapters";
import { DEMO_TODAY, addDays } from "../../util";
import { seededScans } from "../empties";
import { cratePhoto, damagePhoto, formSlip, indexCard, labelPhoto, menuCard, notebookPage, notepadSlip, scalePhoto, specSheet, type BottleStyle } from "./art";

export interface Sample<K extends ScanKind = ScanKind> {
  id: string;
  kind: K;
  /** What the photo looks like: a delivery note offered as a requisition slip is caught. */
  looksLike: ScanKind;
  title: string;
  quality: "ok" | "blurred";
  /** Lines the reader could not read (a torn or folded slip): confirm what was read, add the rest by hand. */
  partial?: { lines: number; why: string };
  /** Shown only with the problems a photo can have, after the real samples. */
  problem?: boolean;
  data: () => ScanData[K] | null;
  svg: () => string;
}

const r = <T,>(value: T, confidence: number, text?: string) => ({ value, confidence, ...(text ? { text } : {}) });

/** The last Friday before today, whose late shift at Bar Azulejo is the over pouring worked example. */
export function lastFriday(today = DEMO_TODAY) {
  return [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, -n)).find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 5)!;
}
/** The crate stories: the Friday late shift (to photograph live) and the late shift before it (photographed, confirmed). */
export const CRATE = {
  live: () => ({ outletId: "lis-lobby", date: lastFriday(), shift: "late" as const }),
  done: () => ({ outletId: "lis-lobby", date: addDays(lastFriday(), -1), shift: "late" as const }),
};

/** Bottles in a crate: the empties of that shift in the simulated history, so a confirmed photo leaves the figures as they were. */
export function crateBottles(outletId: string, date: string, shift: string) {
  const counts = new Map<string, number>();
  for (const s of seededScans()) if (s.outletId === outletId && s.date === date && s.shift === shift) counts.set(s.skuId, (counts.get(s.skuId) ?? 0) + 1);
  return POUR_SKUS.filter((s) => counts.has(s.id)).map((s) => ({ skuId: s.id, count: counts.get(s.id)! }));
}

export const BOTTLE_STYLE: Record<string, BottleStyle> = {
  white: { label: "Quinta do Azulejo", sub: "Vinho Branco 2024", glass: "#9db28a", labelFill: "#f6f1e3", ink: "#3d4a2a", cap: "#c9b26a", long: 1 },
  red: { label: "Quinta do Azulejo", sub: "Vinho Tinto 2023", glass: "#26301f", labelFill: "#efe4cf", ink: "#6b1d2a", cap: "#6b1d2a", long: 1 },
  rose: { label: "Azulejo Rosé", sub: "Vinho Rosé 2024", glass: "#e3b2ab", labelFill: "#fdf3ef", ink: "#9b3d52", cap: "#d9a0a8", long: 1 },
  prosecco: { label: "Lumière Prosecco", sub: "DOC Extra Dry", glass: "#34502a", labelFill: "#1f2a3a", ink: "#e5c97a", cap: "#d8b65a", long: 1.04 },
  rum: { label: "Cais Branco", sub: "White rum, 1 L", glass: "#cfd9dc", labelFill: "#0f5e58", ink: "#ffffff", cap: "#1b1b1b", long: 1.08 },
  vodka: { label: "Neva", sub: "Vodka, 1 L", glass: "#d8e1e6", labelFill: "#ffffff", ink: "#1f4f8f", cap: "#1f4f8f", long: 1.08 },
  liqueur: { label: "Café Lumière", sub: "Licor de café, 1 L", glass: "#4a2f1d", labelFill: "#e9dcc6", ink: "#4a2f1d", cap: "#2b1a10", long: 1.02 },
};

/** The crate as photographed: every bottle of the shift, one red bottle half under a bar towel on the live crate. */
function crateSample(id: string, which: "live" | "done", title: string): Sample<"empties"> {
  const at = () => CRATE[which]();
  const bottles = () => crateBottles(at().outletId, at().date, at().shift);
  return {
    id, kind: "empties", looksLike: "empties", title, quality: "ok",
    data: () => ({ bottles: bottles().map((b) => ({ label: b.skuId, count: b.count, uncertain: which === "live" && b.skuId === "red" ? 1 : 0 })) }),
    svg: () => {
      const list = bottles().flatMap((b) => Array.from({ length: b.count }, (_, i) => ({ style: BOTTLE_STYLE[b.skuId], hidden: which === "live" && b.skuId === "red" && i === 0 })));
      // Mixed as they come out of the bin, the same order every time.
      const mixed = list.map((b, i) => ({ b, k: (i * 7919) % 101 })).sort((p, q) => p.k - q.k).map((x) => x.b);
      return cratePhoto(id, { title: `Bar Azulejo, ${which === "live" ? "Friday" : "Thursday"} late shift`, bottles: mixed });
    },
  };
}

const today = () => DEMO_TODAY;
const slipAzulejo = { header: "Bar Azulejo - please send", lines: ["Lemons 3 kg", "Tonic x 24", "House gin - 2 btls"], sign: "Karim" };

export const SAMPLES: Sample[] = [
  // Requisition slips.
  {
    id: "slip-azulejo-note", kind: "requisition", looksLike: "requisition", title: "Bar Azulejo, notepad slip", quality: "ok",
    data: () => ({ outlet: r("Bar Azulejo", 0.93, "Bar Azulejo - please send"), date: r(null, 0), writtenBy: r("Karim", 0.81),
      lines: [{ text: "Lemons 3 kg", qty: r(3, 0.92), unit: "kg" }, { text: "Tonic x 24", qty: r(24, 0.95), unit: "x" }, { text: "House gin - 2 btls", qty: r(2, 0.68), unit: "btls" }] }),
    svg: () => notepadSlip("slip-azulejo-note", slipAzulejo),
  },
  {
    id: "slip-mercado-form", kind: "requisition", looksLike: "requisition", title: "Mercado, printed form", quality: "ok",
    data: () => ({ outlet: r("Mercado", 0.97), date: r(today(), 0.9), writtenBy: r("S. Haddad", 0.88),
      lines: [{ text: "Potatoes 10 kg", qty: r(10, 0.95), unit: "kg" }, { text: "Butter 2 kg", qty: r(2, 0.94), unit: "kg" }, { text: "Lemons 30 pcs", qty: r(30, 0.9), unit: "pcs" }, { text: "Cooking cream 6 L", qty: r(6, 0.91), unit: "l" }] }),
    svg: () => formSlip("slip-mercado-form", { outlet: "Mercado", date: today(), by: "S. Haddad", issuedBy: "A. Karimi", lines: [{ item: "Potatoes", qty: "10", unit: "kg", issued: "12" }, { item: "Butter", qty: "2", unit: "kg", issued: "2" }, { item: "Lemons", qty: "30", unit: "pcs", issued: "30" }, { item: "Cooking cream", qty: "6", unit: "L", issued: "6" }] }),
  },
  {
    id: "slip-azulejo-torn", kind: "requisition", looksLike: "requisition", title: "A torn slip", quality: "ok", problem: true, partial: { lines: 1, why: "The bottom of the slip is torn off." },
    data: () => ({ outlet: r("Bar Azulejo", 0.93), date: r(null, 0), writtenBy: r(null, 0), lines: [{ text: "Lemons 3 kg", qty: r(3, 0.92), unit: "kg" }, { text: "Tonic x 24", qty: r(24, 0.95), unit: "x" }] }),
    svg: () => notepadSlip("slip-azulejo-torn", { ...slipAzulejo, torn: true }),
  },
  { id: "slip-blurred", kind: "requisition", looksLike: "requisition", title: "A blurred photo", quality: "blurred", problem: true, data: () => null, svg: () => notepadSlip("slip-blurred", { ...slipAzulejo, blur: 7 }) },

  // Menus.
  {
    id: "menu-mercado-winter", kind: "menu", looksLike: "menu", title: "Mercado, new winter menu", quality: "ok",
    data: () => ({
      outlet: r("Mercado", 0.98), title: "Winter menu", sections: ["Starters", "Mains", "Desserts"],
      items: [
        ["Starters", "Caesar salad, grilled chicken", 16, 0.95], ["Starters", "Roasted tomato soup", 9.5, 0.94], ["Starters", "Truffle fries", 8, 0.96], ["Starters", "Octopus salad, smoked paprika", 14, 0.93],
        ["Mains", "Wagyu beef burger", 24, 0.96], ["Mains", "Club sandwich", 19, 0.62], ["Mains", "Grilled salmon", 29, 0.95], ["Mains", "Sea bass with lemon butter", 29, 0.94], ["Mains", "Lobster burger", 34, 0.95], ["Mains", "Beef tenderloin", 38, 0.96],
        ["Mains", "Lobster linguine", 39, 0.96], ["Mains", "Truffle risotto", 26, 0.95], ["Mains", "Margherita pizza", 16, 0.97], ["Mains", "Lamb chops", 34, 0.96], ["Mains", "Bacalhau à Brás", 22, 0.92],
        ["Desserts", "Chocolate fondant", 11, 0.96], ["Desserts", "Berry cheesecake", 10.5, 0.93], ["Desserts", "Pastel de nata, two pieces", 6, 0.94],
      ].map(([section, text, price, c]) => ({ text: text as string, section: section as string, price: r(price as number, c as number) })),
    }),
    svg: () => menuCard("menu-mercado-winter", {
      outlet: "Mercado", title: "Winter menu", footer: "Grand Hotel Lumière, Lisbon. Prices in euros, VAT included.", glareAt: "Club sandwich", h: 1040,
      sections: [
        { name: "Starters", items: [{ name: "Caesar salad, grilled chicken", price: "16.00" }, { name: "Roasted tomato soup", price: "9.50" }, { name: "Truffle fries", price: "8.00" }, { name: "Octopus salad, smoked paprika", price: "14.00", note: "New" }] },
        { name: "Mains", items: [{ name: "Wagyu beef burger", price: "24.00" }, { name: "Club sandwich", price: "19.00" }, { name: "Grilled salmon", price: "29.00" }, { name: "Sea bass with lemon butter", price: "29.00" }, { name: "Lobster burger", price: "34.00" }, { name: "Beef tenderloin", price: "38.00" }, { name: "Lobster linguine", price: "39.00" }, { name: "Truffle risotto", price: "26.00" }, { name: "Margherita pizza", price: "16.00" }, { name: "Lamb chops", price: "34.00" }, { name: "Bacalhau à Brás", price: "22.00", note: "New" }] },
        { name: "Desserts", items: [{ name: "Chocolate fondant", price: "11.00" }, { name: "Berry cheesecake", price: "10.50" }, { name: "Pastel de nata, two pieces", price: "6.00", note: "New" }] },
      ],
    }),
  },
  {
    id: "menu-mercado-drinks", kind: "menu", looksLike: "menu", title: "Mercado, drinks list", quality: "ok",
    data: () => ({
      outlet: r("Mercado", 0.97), title: "Drinks", sections: ["Soft drinks", "Coffee", "Cocktails", "Wine and beer"],
      items: [["Soft drinks", "Coca-Cola", 5], ["Soft drinks", "Fresh orange juice", 6.5], ["Soft drinks", "Still water", 4.5], ["Soft drinks", "Sparkling water", 5], ["Coffee", "Cappuccino", 4.5], ["Cocktails", "Signature mojito", 13], ["Cocktails", "Espresso martini", 14], ["Wine and beer", "House wine, glass", 9], ["Wine and beer", "Draught beer", 6.5]]
        .map(([section, text, price]) => ({ text: text as string, section: section as string, price: r(price as number, 0.96) })),
    }),
    svg: () => menuCard("menu-mercado-drinks", {
      outlet: "Mercado", title: "Drinks", footer: "Grand Hotel Lumière, Lisbon. Prices in euros, VAT included.", h: 700,
      sections: [
        { name: "Soft drinks", items: [{ name: "Coca-Cola", price: "5.00" }, { name: "Fresh orange juice", price: "6.50" }, { name: "Still water", price: "4.50" }, { name: "Sparkling water", price: "5.00" }] },
        { name: "Coffee", items: [{ name: "Cappuccino", price: "4.50" }] },
        { name: "Cocktails", items: [{ name: "Signature mojito", price: "13.00" }, { name: "Espresso martini", price: "14.00" }] },
        { name: "Wine and beer", items: [{ name: "House wine, glass", price: "9.00" }, { name: "Draught beer", price: "6.50" }] },
      ],
    }),
  },
  { id: "menu-blurred", kind: "menu", looksLike: "menu", title: "A blurred photo", quality: "blurred", problem: true, data: () => null, svg: () => menuCard("menu-blurred", { outlet: "Mercado", title: "Winter menu", footer: "", sections: [{ name: "Starters", items: [{ name: "Caesar salad, grilled chicken", price: "16.00" }, { name: "Roasted tomato soup", price: "9.50" }] }], h: 520, blur: 6 }) },

  // Recipe cards.
  {
    id: "recipe-seabass-notebook", kind: "recipe", looksLike: "recipe", title: "Sea bass, handwritten", quality: "ok",
    data: () => ({ name: r("Sea bass with lemon butter", 0.86, "Sea bass, lemon butter"), language: "en", portions: r(1, 0.9, "for 1"),
      lines: [
        { text: "1 whole sea bass (about 600 g)", qty: r(0.6, 0.88), unit: "whole" }, { text: "150 g potatoes", qty: r(150, 0.93), unit: "g" }, { text: "80 g asparagus", qty: r(80, 0.9), unit: "g" },
        { text: "60 ml lemon butter sauce", qty: r(60, 0.84), unit: "ml" }, { text: "1 tbsp olive oil", qty: r(1, 0.9), unit: "tbsp" }, { text: "a handful of parsley", qty: r(null, 0.74), unit: "handful" }, { text: "salt to taste", qty: r(null, 0.9), unit: "to taste" },
      ],
      method: "Fillet the fish, pan fry skin side down 4 min, turn, 1 min. Crushed potatoes, asparagus. Sauce over at the pass." }),
    svg: () => notebookPage("recipe-seabass-notebook", { title: "Sea bass, lemon butter", sub: "for 1", lines: ["1 whole sea bass (about 600 g)", "150 g potatoes", "80 g asparagus", "60 ml lemon butter sauce", "1 tbsp olive oil", "a handful of parsley", "salt to taste"], method: ["Fillet, pan fry skin down 4 min,", "turn 1 min. Crushed potatoes,", "asparagus. Sauce at the pass."] }),
  },
  {
    id: "recipe-lemon-butter-spec", kind: "recipe", looksLike: "recipe", title: "Lemon butter sauce, typed spec", quality: "ok",
    data: () => ({ name: r("Lemon butter sauce", 0.98), language: "en", portions: r(null, 0.95, "Makes 1 kg"),
      lines: [{ text: "600 g Butter", qty: r(600, 0.97), unit: "g" }, { text: "300 ml Cooking cream", qty: r(300, 0.97), unit: "ml" }, { text: "4 Lemons, juice and zest", qty: r(4, 0.96), unit: "each" }, { text: "20 g Fresh herbs", qty: r(20, 0.95), unit: "g" }],
      method: "Reduce the lemon juice and zest by half, add the cream, whisk in the cold butter off the heat, finish with chopped herbs. Hold at 60 °C for the service." }),
    svg: () => specSheet("recipe-lemon-butter-spec", { title: "Lemon butter sauce", code: "SUB-014", yieldText: "Makes 1 kg (about 16 portions of 60 ml)", date: addDays(today(), -2), approved: "R. Costa, Executive Chef",
      lines: [["600 g", "Butter, unsalted, cold"], ["300 ml", "Cooking cream"], ["4", "Lemons, juice and zest"], ["20 g", "Fresh herbs (parsley, chives)"]],
      method: ["Reduce the lemon juice and zest by half.", "Add the cream and bring to a simmer.", "Off the heat, whisk in the cold butter.", "Finish with chopped herbs. Hold at 60 °C."] }),
  },
  {
    id: "recipe-nata-pt", kind: "recipe", looksLike: "recipe", title: "Pastel de nata, in Portuguese", quality: "ok",
    data: () => ({ name: r("Pastel de nata", 0.95), language: "pt", portions: r(12, 0.93, "12 un."),
      lines: [
        { text: "250 g farinha", qty: r(250, 0.94), unit: "g" }, { text: "200 g manteiga", qty: r(200, 0.94), unit: "g" }, { text: "500 ml leite", qty: r(500, 0.93), unit: "ml" }, { text: "250 g açúcar", qty: r(250, 0.92), unit: "g" },
        { text: "6 gemas", qty: r(6, 0.9), unit: "each" }, { text: "40 g farinha", qty: r(40, 0.91), unit: "g" }, { text: "1 casca de limão", qty: r(1, 0.85), unit: "each" }, { text: "canela q.b.", qty: r(null, 0.88), unit: "q.b." },
      ],
      method: "Massa folhada fina nas formas. Creme: leite com casca de limão, açúcar em calda, gemas no fim. Forno 280 °C, 9 minutos." }),
    svg: () => indexCard("recipe-nata-pt", { title: "Pastel de nata (12 un.)", lines: ["Massa: 250 g farinha, 200 g manteiga", "Creme: 500 ml leite, 250 g açúcar", "6 gemas, 40 g farinha", "1 casca de limão, canela q.b.", "Forno 280 °C, 9 minutos"] }),
  },
  { id: "recipe-blurred", kind: "recipe", looksLike: "recipe", title: "A blurred photo", quality: "blurred", problem: true, data: () => null, svg: () => notebookPage("recipe-blurred", { title: "Sea bass", sub: "", lines: ["1 whole sea bass", "150 g potatoes"], method: [], blur: 6 }) },

  // Receiving photos.
  { id: "scale-lobster", kind: "scale", looksLike: "scale", title: "Scale, lobster tail", quality: "ok", data: () => ({ weight: r(3.8, 0.97, "3.80 kg"), unit: "kg" }), svg: () => scalePhoto("scale-lobster", { weight: "3.80", product: "Lagosta, cauda", supplier: "Peixaria Atlântico" }) },
  { id: "scale-lobster-hero", kind: "scale", looksLike: "scale", title: "Scale, lobster tail, yesterday", quality: "ok", data: () => ({ weight: r(8, 0.98, "8.00 kg"), unit: "kg" }), svg: () => scalePhoto("scale-lobster-hero", { weight: "8.00", product: "Lagosta, cauda", supplier: "Peixaria Atlântico" }) },
  { id: "damage-salmon", kind: "damage", looksLike: "damage", title: "Crushed carton, salmon", quality: "ok", data: () => ({ what: r("Crushed carton, torn corner: one 1 kg pack of salmon fillet", 0.9) }), svg: () => damagePhoto("damage-salmon", { supplier: "Peixaria Atlântico", product: "Salmão fresco, filete 1 kg" }) },
  { id: "label-salmon", kind: "label", looksLike: "label", title: "Label, salmon fillet", quality: "ok", data: () => ({ product: r("Salmão fresco, filete", 0.95), useBy: r(addDays(today(), 3), 0.94), batch: r(batchOf("salmon"), 0.92), allergens: r(["Fish"], 0.96) }), svg: () => labelPhoto("label-salmon", { supplier: "Peixaria Atlântico", product: "Salmão fresco, filete", productEn: "Fresh salmon fillet", weight: "1.000 kg", batch: batchOf("salmon"), useBy: addDays(today(), 3), allergens: "PEIXE / FISH" }) },
  { id: "label-lobster", kind: "label", looksLike: "label", title: "Label, lobster tail", quality: "ok", data: () => ({ product: r("Lagosta, cauda", 0.94), useBy: r(addDays(today(), 2), 0.71), batch: r(batchOf("lobster"), 0.9), allergens: r(["Crustaceans"], 0.95) }), svg: () => labelPhoto("label-lobster", { supplier: "Peixaria Atlântico", product: "Lagosta, cauda", productEn: "Lobster tail", weight: "1.000 kg", batch: batchOf("lobster"), useBy: addDays(today(), 2), allergens: "CRUSTÁCEOS / CRUSTACEANS" }) },

  // Empty bottles.
  crateSample("crate-azulejo-fri", "live", "Bar Azulejo, Friday late shift"),
  crateSample("crate-azulejo-thu", "done", "Bar Azulejo, Thursday late shift"),
];

/** Batch numbers printed on the supplier's labels: supplier, packing day, line. */
export function batchOf(g: "salmon" | "lobster") {
  const d = addDays(DEMO_TODAY, -1);
  return `PA-${d.slice(8, 10)}${d.slice(5, 7)}-${g === "salmon" ? "07" : "12"}`;
}

/** A delivery note offered where something else is asked for: the wrong document, caught. */
export const WRONG_DOCUMENT = { id: "wrong-delivery-note", title: "A delivery note", image: "/samples/delivery-note-peixaria-today.svg" };

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id);
