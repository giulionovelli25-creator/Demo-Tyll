// The Simphony data mapping, as the adapter applies it: each field Tyll reads and what it becomes, and each menu item
// number with the Tyll dish it is costed as. Read from the adapter's own configuration and the recorded menu, so the
// screen shows exactly what the code does. Demo connection: recorded responses, no live account.
import { itemById, outletById, propertyById } from "../../data/catalog";
import menu from "./fixtures/simphony-menu.json";
import checks from "./fixtures/simphony-guest-checks.json";
import type { SimphonyCheck } from "./simphony";
import { SIMPHONY_CONFIG as CFG } from "./simphony-config";

export interface FieldRow { simphony: string; field: string; tyll: string; example: string }

const rvc = Object.entries(CFG.outlets)[0];
const mapped = (n: number) => CFG.items[String(n)];
const sample = (n: number) => `${n} → ${itemById[mapped(n)]?.name ?? "not mapped"}`;

export const SIMPHONY_FIELDS: FieldRow[] = [
  { simphony: "Location", field: "locRef", tyll: "Hotel", example: `${CFG.locRef} → ${propertyById[CFG.propertyId].name}` },
  { simphony: "Revenue centre", field: "rvcNum", tyll: "Outlet", example: `${rvc[1].rvcNum} → ${outletById[rvc[0]].name}` },
  { simphony: "Business date", field: "busDt", tyll: "Business day", example: "Read in the hotel's time zone, Europe/Lisbon" },
  { simphony: "Menu item", field: "miNum", tyll: "Dish, costed from its recipe", example: sample(1009) },
  { simphony: "Major group", field: "majGrpName", tyll: "Food or beverage", example: "Beverage → beverage" },
  { simphony: "Family group", field: "famGrpName", tyll: "Menu category", example: "Mains → Mains" },
  { simphony: "Price, level 1", field: "prices.price", tyll: "Menu price", example: "Read at the 06:00 sync" },
  { simphony: "Condiment", field: "condiment miNum", tyll: "Recipe change on the line", example: "9101 Double → doubles the spirit" },
  { simphony: "Check line", field: "dspQty, dspTtl", tyll: "Units sold and sales", example: "Per check, per line" },
  { simphony: "Void", field: "vdFlag, reasonCode", tyll: "Line removed, with its reason", example: "Kept on record, not counted as sold" },
  { simphony: "Discount", field: "discount.name", tyll: "Discount on the check", example: "Share of the check and its name" },
  { simphony: "Guests", field: "gstCnt", tyll: "Covers", example: "Per check" },
  { simphony: "Employee", field: "empNum", tyll: "Staff member", example: `${Object.keys(CFG.staff)[0]} → ${Object.values(CFG.staff)[0]}` },
  { simphony: "Tender", field: "tmedName", tyll: "Payment: card, cash or room", example: `${CFG.roomTender[0]} → room charge` },
];

export interface ItemRow { num: number; name: string; group: string; dish: string | null; recipe: boolean }

/** Every item on the recorded Simphony menu, and the Tyll dish it maps to. An unmapped number is a dish Tyll does not cost yet. */
export const SIMPHONY_ITEMS: ItemRow[] = (menu as { menuItems: { miNum: number; name: string; famGrpName: string }[] }).menuItems.map((m) => {
  const dish = itemById[mapped(m.miNum)];
  return { num: m.miNum, name: m.name, group: m.famGrpName, dish: dish?.name ?? null, recipe: !!dish?.recipe?.length };
});

// ---- One recorded guest check, as Simphony sends it and as Tyll reads it (Connections, "Connecting your Simphony") ----

const CHECK = (checks as unknown as { guestChecks: SimphonyCheck[] }).guestChecks[0];
const condimentName = (n: number) => (menu as { condimentGroups: { condiments: { miNum: number; name: string }[] }[] }).condimentGroups.flatMap((g) => g.condiments).find((c) => c.miNum === n)?.name;
const itemName = (n: number) => (menu as { menuItems: { miNum: number; name: string }[] }).menuItems.find((m) => m.miNum === n)?.name;
const outletOf = Object.entries(CFG.outlets).find(([, o]) => o.rvcNum === CHECK.rvcNum);

/** The check as recorded, trimmed to the fields Tyll reads, for showing beside the reading. */
export const SAMPLE_CHECK_JSON = JSON.stringify({
  chkNum: CHECK.chkNum, rvcNum: CHECK.rvcNum, gstCnt: CHECK.gstCnt, empNum: CHECK.empNum,
  detailLines: CHECK.detailLines.map((l) => ({ lineNum: l.lineNum, dspQty: l.dspQty, dspTtl: l.dspTtl, menuItem: l.menuItem, ...(l.parentLineNum ? { parentLineNum: l.parentLineNum } : {}) })),
  tenders: CHECK.tenders,
}, null, 2);

export interface ReadRow { simphony: string; tyll: string }

/** What Tyll makes of that check, line by line, with the same configuration the adapter uses. */
export const SAMPLE_CHECK_READ: ReadRow[] = [
  { simphony: `Check ${CHECK.chkNum}, revenue centre ${CHECK.rvcNum}`, tyll: `Bill ${outletOf ? `${outletOf[1].code}-${CHECK.chkNum}` : CHECK.chkNum} at ${outletOf ? outletById[outletOf[0]].name : "an unmapped outlet"}` },
  { simphony: `gstCnt ${CHECK.gstCnt}, empNum ${CHECK.empNum}`, tyll: `${CHECK.gstCnt} covers, served by ${CFG.staff[String(CHECK.empNum)] ?? "an unmapped staff number"}` },
  ...CHECK.detailLines.map((l) => {
    const n = l.menuItem?.miNum ?? 0;
    if (l.parentLineNum) return { simphony: `Line ${l.lineNum}: condiment ${n} on line ${l.parentLineNum}`, tyll: `${condimentName(n) ?? "Condiment"}: the recipe on line ${l.parentLineNum} changes` };
    const dish = itemById[mapped(n)];
    return { simphony: `Line ${l.lineNum}: item ${n}, ${l.dspQty} for ${l.dspTtl}`, tyll: dish ? `${l.dspQty} × ${dish.name}, €${l.dspTtl}, costed from its recipe` : `${itemName(n) ?? `Item ${n}`}: new, flagged until it has a recipe` };
  }),
  ...CHECK.tenders.map((t) => ({ simphony: `Tender ${t.tmedName}, ${t.ttl}`, tyll: CFG.roomTender.includes(t.tmedName) ? `Room charge, €${t.ttl}, checked against the room folio` : `Paid by card or cash, €${t.ttl}` })),
];
