// The photo capture stories, planted as ordinary records relative to the business date. Each has one finished example
// (photographed and confirmed earlier, with its photo kept) and one untouched live instance a presenter does on stage.
// "Reset this story" takes out only that story's records, undoes what its live run changed, and plants it again.
//  - requisition: this morning Mercado's printed slip was issued (2 kg potatoes above the request); Bar Azulejo's
//    notepad slip waits to be photographed (3 kg lemons, 24 tonic, 2 bottles of house gin; the store has 18 tonic).
//  - menu: last week's drinks list checked, all matching; the new winter menu waits (3 new, 4 prices, 1 removed, 1 renamed).
//  - recipe: two days ago the chef accepted the lemon butter sauce from its typed spec sheet (a house sub-recipe); the
//    handwritten card for Sea bass with lemon butter waits (whole fish to fillet, the sauce linked, a handful of parsley).
//  - receiving: yesterday's lobster was weighed and its label photographed when its note was confirmed (8.00 kg, as on the
//    note); this morning's fish waits: the lobster weighs 3.80 kg against 4 on the note, a salmon carton is crushed, and
//    the salmon label gives the use-by date for Expiring soon.
//  - empties: Bar Azulejo's crate from the late shift before last Friday was photographed and confirmed; last Friday's
//    late shift crate waits (the over pouring worked example: house red poured and not billed), one bottle half hidden.
import { currentOrg } from "./tenant";
import { DEFAULT_ORG } from "../domain/orgs";
import type { Requisition } from "../domain/requisitions";
import type { Role } from "../types";
import { DEMO_TODAY, addDays, rel } from "../util";
import { ensureMenuSync } from "./menu-sync";
import type { MenuPhotoRecord } from "./menu-photo";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";
import { unitCostOf } from "./requisitions";
import { CRATE, crateBottles, sampleById } from "./scan/samples";
import { STORY } from "./delivery-notes";
import { ensureHeroStory, resetLiveDelivery } from "./story";

export const PHOTO_STORIES = ["requisition", "menu", "recipe", "receiving", "empties"] as const;
export type PhotoStory = (typeof PHOTO_STORIES)[number];

const at = (day: number, time: string) => `${rel(day)}T${time}`;
const by = (id: string, role: Role) => ({ by: id, role });

/** Planted history and the finished example of the requisition story. None of it moves stock (planted). */
function plantRequisitions(x: Shape) {
  const cost = unitCostOf("lis");
  const req = (n: number, to: string, day: number, lines: [string, number, number?][], o: { time: string; who: [string, Role]; via?: "app" | "slip"; slip?: Requisition["slip"] }): Requisition => {
    const id = `RQ-LIS-09${String(n).padStart(2, "0")}`;
    return {
      id, propertyId: "lis", kind: "requisition", from: "main", to, planted: true, story: "requisition",
      lines: lines.map(([g, q]) => ({ ingredientId: g, requested: q })),
      requested: { at: at(day, o.time), ...by(...o.who), via: o.via ?? "app" }, ...(o.slip ? { slip: o.slip } : {}),
      issues: [{ id: `${id}-1`, at: at(day, addMin(o.time, 25)), ...by("u-store", "storekeeper"), lines: lines.map(([g, q, issued]) => ({ ingredientId: g, qty: issued ?? q, unitCost: cost(g) })), received: { at: at(day, addMin(o.time, 50)), ...by(o.who[0], o.who[1]) } }],
    };
  };
  const list: Requisition[] = [
    // The finished example: this morning's printed slip from Mercado, photographed by the storekeeper and issued.
    req(1, "lis-terrace", 0, [["potato", 10, 12], ["butter", 2], ["lemon", 30], ["cream", 6]], { time: "07:40", who: ["u-rm", "restaurant_manager"], via: "slip", slip: { sampleId: "slip-mercado-form", image: "/api/scan/sample/slip-mercado-form", uploaded: false, scannedBy: "u-store", scannedAt: at(0, "07:52"), writtenBy: "S. Haddad" } }),
    req(2, "lis-lobby", -1, [["lime", 40], ["soda", 6], ["rum", 2]], { time: "16:10", who: ["u-lby", "restaurant_manager"] }),
    req(3, "lis-ird", -2, [["milk", 12], ["eggs", 60]], { time: "06:20", who: ["u-rm", "restaurant_manager"] }),
    req(4, "lis-terrace", -3, [["herbs", 1], ["oliveoil", 3]], { time: "09:05", who: ["u-chef", "chef"] }),
    req(5, "lis-banquets", -4, [["wine", 9]], { time: "14:30", who: ["u-fnb", "fnb_director"] }),
    req(6, "lis-lobby", -5, [["lemon", 24], ["coke", 48]], { time: "15:45", who: ["u-lby", "restaurant_manager"] }),
  ];
  // The slip's line as written, as the photo was read.
  list[0].lines = list[0].lines.map((l, i) => ({ ...l, written: { text: ["Potatoes 10 kg", "Butter 2 kg", "Lemons 30 pcs", "Cooking cream 6 L"][i], qty: l.requested, unit: ["kg", "kg", "pcs", "l"][i] } }));
  x.requisitions = [...(x.requisitions ?? []), ...list];
}

const addMin = (hhmm: string, m: number) => { const t = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) + m; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

/** The finished example of the menu story: last week's drinks list, photographed and checked, nothing to change. */
function plantMenu(x: Shape) {
  const rec: MenuPhotoRecord = { id: "MP-LIS-901", propertyId: "lis", outletId: "lis-terrace", sampleId: "menu-mercado-drinks", image: "/api/scan/sample/menu-mercado-drinks", uploaded: false, at: `${rel(-6)}T10:20:00.000Z`, by: "u-rm", role: "restaurant_manager", title: "Drinks", applied: { prices: [], added: [], removed: [], renamed: [] }, kept: [], checked: 0, story: "menu" };
  x.menuPhotos = [...(x.menuPhotos ?? []), rec];
}

/** The finished example of the recipe story: the lemon butter sauce, accepted from its typed spec sheet two days ago. */
function plantRecipe(x: Shape) {
  const at = `${rel(-2)}T15:30:00.000Z`;
  x.subRecipes = [...(x.subRecipes ?? []), { id: "SUB-014", name: "Lemon butter sauce", yieldQty: 1, yieldUnit: "kg", lines: [{ ingredientId: "butter", qty: 0.6 }, { ingredientId: "cream", qty: 0.3 }, { ingredientId: "lemon", qty: 4 }, { ingredientId: "herbs", qty: 0.02 }], by: "u-chef", at, fromPhoto: "RP-LIS-901", story: "recipe" }];
  x.recipePhotos = [...(x.recipePhotos ?? []), { id: "RP-LIS-901", sampleId: "recipe-lemon-butter-spec", image: "/api/scan/sample/recipe-lemon-butter-spec", uploaded: false, at, by: "u-chef", role: "chef", name: "Lemon butter sauce", target: "sub:SUB-014", lines: [{ text: "600 g Butter", ingredientId: "butter", subId: null, qty: 0.6, leftOut: false }, { text: "300 ml Cooking cream", ingredientId: "cream", subId: null, qty: 0.3, leftOut: false }, { text: "4 Lemons, juice and zest", ingredientId: "lemon", subId: null, qty: 4, leftOut: false }, { text: "20 g Fresh herbs", ingredientId: "herbs", subId: null, qty: 0.02, leftOut: false }], cost: 0, checked: 0, story: "recipe" }];
}

/** The finished example of the receiving story: yesterday's lobster weighed and its label read at the door. */
function plantReceiving(x: Shape) {
  const note = (x.deliveryNotes ?? []).find((n) => n.id === "DN-LIS-0901");
  if (!note) return;
  const label = sampleById("label-lobster")!.data() as { useBy: { value: string }; batch: { value: string }; allergens: { value: string[] } };
  // Yesterday's label: its use-by and batch a day earlier than today's lobster.
  const useBy = addDays(label.useBy.value, -1);
  const batch = label.batch.value.replace(/-12$/, "-11");
  note.photos = { lobster: { scale: { sampleId: "scale-lobster-hero", image: "/api/scan/sample/scale-lobster-hero", weight: 8 }, label: { sampleId: "label-lobster", image: "/api/scan/sample/label-lobster", useBy, batch, allergens: label.allergens.value } } };
  const rc = x.requests.find((r) => r.id === STORY.hero.id)?.receipts?.at(-1);
  const line = rc?.lines.find((l) => l.ingredientId === "lobster");
  if (line) { line.batch = batch; line.expiry = useBy; line.allergens = label.allergens.value; }
}

/** The finished example of the empty bottles story: the late shift before last Friday, photographed by the bar manager. */
function plantEmpties(x: Shape) {
  const at = CRATE.done();
  const counts = crateBottles(at.outletId, at.date, at.shift);
  x.crates = [...(x.crates ?? []), { id: "CR-PH-901", propertyId: "lis", outletId: at.outletId, date: at.date, shift: at.shift, sampleId: "crate-azulejo-thu", image: "/api/scan/sample/crate-azulejo-thu", uploaded: false, counts, at: `${addDays(at.date, 1)}T01:35:00.000Z`, by: "u-lby", role: "restaurant_manager", story: "empties" }];
}

const PLANT: Record<PhotoStory, (x: Shape) => void> = { requisition: plantRequisitions, menu: plantMenu, recipe: plantRecipe, receiving: plantReceiving, empties: plantEmpties };

/** Plants every photo story once per business day, unless it is there already (it then moves forward with the dates). */
export async function ensurePhotoStories() {
  // Seeded demo stories and notices belong to their own group's records only (tenant.ts).
  if (currentOrg() !== DEFAULT_ORG) return;
  const s = loadStore();
  // "Reset this story" on the WhatsApp story plants yesterday's note again without its photos: put them back.
  const hero = (s.deliveryNotes ?? []).find((n) => n.id === "DN-LIS-0901");
  const due = PHOTO_STORIES.filter((k) => s.photoStoryDays?.[k] !== DEMO_TODAY || (k === "receiving" && hero && !hero.photos));
  if (!due.length) return;
  if (due.includes("menu") || due.includes("recipe")) await ensureMenuSync();
  if (due.includes("receiving")) ensureHeroStory();
  mutateStore((x) => {
    for (const k of due) {
      const there = k === "empties" ? (x.crates ?? []).some((c) => c.story === k) : k === "requisition" ? (x.requisitions ?? []).some((r) => r.story === k) : k === "menu" ? (x.menuPhotos ?? []).some((m) => m.story === k) : k === "recipe" ? (x.subRecipes ?? []).some((m) => m.story === k) : !!(x.deliveryNotes ?? []).find((n) => n.id === "DN-LIS-0901")?.photos;
      if (!there) PLANT[k](x);
      x.photoStoryDays = { ...(x.photoStoryDays ?? {}), [k]: DEMO_TODAY };
    }
  });
}

/** "Reset this story": only this story's records, and what its live run changed, go back to the start. */
export async function resetPhotoStory(story: PhotoStory) {
  if (story === "menu" || story === "recipe") await ensureMenuSync();
  if (story === "receiving") resetLiveDelivery();
  mutateStore((x) => {
    if (story === "requisition") {
      const gone = new Set((x.requisitions ?? []).filter((r) => r.story === "requisition" || r.slip?.sampleId.startsWith("slip-")).map((r) => r.id));
      x.requisitions = (x.requisitions ?? []).filter((r) => !gone.has(r.id));
      x.notify.notices = x.notify.notices.filter((n) => !gone.has(n.ref));
    }
    if (story === "menu") {
      const s = x.menuSync;
      for (const m of [...(x.menuPhotos ?? [])].reverse()) {
        if (!s) break;
        for (const p of m.applied.prices) { if (s.prices[p.itemId] === p.to) s.prices[p.itemId] = p.from; if (s.fromPhoto) delete s.fromPhoto[p.itemId]; }
        for (const r of m.applied.renamed) if (s.names) delete s.names[r.itemId];
        const removed = new Set(m.applied.removed);
        for (const [id, a] of Object.entries(s.archived)) if (removed.has(a.name) && a.at.slice(0, 10) === m.at.slice(0, 10)) delete s.archived[id];
        const added = new Set(m.applied.added);
        s.newDishes = s.newDishes.filter((d) => !(d.source === "photo" && added.has(d.name)));
      }
      x.menuPhotos = [];
      x.notify.notices = x.notify.notices.filter((n) => !n.ref.startsWith("menu-photo-"));
    }
    if (story === "empties") x.crates = [];
    if (story === "recipe") {
      // Recipes accepted from a photo go back to waiting; sub-recipes from photos go, the seeded one is planted again.
      for (const d of x.menuSync?.newDishes ?? []) if (d.confirmed?.fromPhoto) { d.status = "needs_recipe"; delete d.confirmed; }
      x.recipePhotos = [];
      x.subRecipes = [];
    }
    x.photoStoryDays = { ...(x.photoStoryDays ?? {}), [story]: undefined as unknown as string };
    delete x.photoStoryDays[story];
  });
  await ensurePhotoStories();
}
