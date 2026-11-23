// The photo capture stories, planted as ordinary records relative to the business date. Each has one finished example
// (photographed and confirmed earlier, with its photo kept) and one untouched live instance a presenter does on stage.
// "Reset this story" takes out only that story's records, undoes what its live run changed, and plants it again.
//  - requisition: this morning Mercado's printed slip was issued (2 kg potatoes above the request); Bar Azulejo's
//    notepad slip waits to be photographed (3 kg lemons, 24 tonic, 2 bottles of house gin; the store has 18 tonic).
//  - menu: last week's drinks list checked, all matching; the new winter menu waits (3 new, 4 prices, 1 removed, 1 renamed).
import type { Requisition } from "../domain/requisitions";
import type { Role } from "../types";
import { DEMO_TODAY, rel } from "../util";
import { ensureMenuSync } from "./menu-sync";
import type { MenuPhotoRecord } from "./menu-photo";
import { loadStore, mutateStore, type Shape } from "./purchasing-store";
import { unitCostOf } from "./requisitions";

export const PHOTO_STORIES = ["requisition", "menu"] as const;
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

const PLANT: Record<PhotoStory, (x: Shape) => void> = { requisition: plantRequisitions, menu: plantMenu };

/** Plants every photo story once per business day, unless it is there already (it then moves forward with the dates). */
export async function ensurePhotoStories() {
  const s = loadStore();
  const due = PHOTO_STORIES.filter((k) => s.photoStoryDays?.[k] !== DEMO_TODAY);
  if (!due.length) return;
  if (due.includes("menu")) await ensureMenuSync();
  mutateStore((x) => {
    for (const k of due) {
      const there = k === "requisition" ? (x.requisitions ?? []).some((r) => r.story === k) : (x.menuPhotos ?? []).some((m) => m.story === k);
      if (!there) PLANT[k](x);
      x.photoStoryDays = { ...(x.photoStoryDays ?? {}), [k]: DEMO_TODAY };
    }
  });
}

/** "Reset this story": only this story's records, and what its live run changed, go back to the start. */
export async function resetPhotoStory(story: PhotoStory) {
  if (story === "menu") await ensureMenuSync();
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
    x.photoStoryDays = { ...(x.photoStoryDays ?? {}), [story]: undefined as unknown as string };
    delete x.photoStoryDays[story];
  });
  await ensurePhotoStories();
}
