// "Photograph empty bottles" on Over pouring: the crate of a shift's empties, photographed at close. Tyll counts the bottles
// by label (ScanProvider), highlights the ones it is not sure of, compares each label with the glasses the till billed on
// that shift, and a person confirms. The counts then stand in for that shift's bottles opened, so Over pouring works from
// them; a crate is counted once per outlet and shift.
import { getDataset } from "../data/generate";
import { outletById } from "../data/catalog";
import { allowedOutlets, can, homeHotel } from "../domain/access";
import { emptyOutlets } from "../domain/empties";
import { POUR_SKUS, figures, pourLog, type PourFigures } from "../domain/pour";
import type { Role, User } from "../types";
import { emptyScans } from "./empties";
import { withScans } from "../domain/empties";
import { loadStore, mutateStore, nextNumber } from "./purchasing-store";
import { scanProvider } from "./scan/demo-provider";
import { CRATE, sampleById } from "./scan/samples";

type Fail = { ok: false; status: number; error: string };
type Result<T> = ({ ok: true } & T) | Fail;
const fail = (status: number, error: string): Fail => ({ ok: false, status, error });

export interface CrateRecord {
  id: string;
  propertyId: string;
  outletId: string;
  date: string;
  shift: "day" | "evening" | "late";
  sampleId: string;
  image: string;
  uploaded: boolean;
  counts: { skuId: string; count: number }[];
  at: string;
  by: string;
  role: Role;
  story?: string;
}

export interface CrateLine { skuId: string; name: string; count: number; uncertain: number; sold: number; figures: PourFigures }
export interface CrateReview {
  scan: { sampleId: string; image: string; quality: "ok" | "blurred"; matchedToSample: boolean };
  outletId: string; date: string; shift: "day" | "evening" | "late";
  lines: CrateLine[];
  /** This outlet and shift already has a crate counted. */
  duplicate: { id: string; at: string; by: string } | null;
  /** Empties scanned one by one on that shift before the photo. */
  scannedBefore: number;
  mayConfirm: boolean;
  outlets: string[];
}

const mayPhoto = (u: User) => can(u, "stock.logEmpty");

/** The shift a sample crate comes from: its outlet, date and shift. */
const shiftOf = (sampleId: string) => (sampleId === "crate-azulejo-thu" ? CRATE.done() : CRATE.live());

/** The till against the counts: for each label, what the bottles should have given, what was sold, and the gap. */
function lines(outletId: string, date: string, shift: string, counts: { skuId: string; count: number; uncertain?: number }[]): CrateLine[] {
  const log = pourLog(getDataset().orders).filter((e) => e.outletId === outletId && e.date === date && e.shift === shift);
  const applied = withScans(log, emptyScans(outletById[outletId].propertyId));
  return counts.map((c) => {
    const e = applied.find((x) => x.skuId === c.skuId) ?? { date, outletId, shift: shift as CrateRecord["shift"], skuId: c.skuId, sold: 0, ml: 0, part: 0 };
    const f = figures([{ ...e, scanned: c.count, part: e.part ?? 0 }], 1);
    return { skuId: c.skuId, name: POUR_SKUS.find((s) => s.id === c.skuId)!.name, count: c.count, uncertain: c.uncertain ?? 0, sold: e.sold, figures: f };
  });
}

export async function readCrate(user: User, body: Record<string, unknown>): Promise<Result<{ review: CrateReview }>> {
  if (!mayPhoto(user)) return fail(403, "Bar staff and managers photograph empty bottles.");
  const uploaded = body.uploaded === true;
  const sampleId = String(uploaded ? body.fallbackSampleId ?? "crate-azulejo-fri" : body.sampleId ?? "");
  const sample = sampleById(sampleId);
  if (!sample || sample.kind !== "empties") return fail(404, "Choose a sample photo of a crate.");
  const res = await scanProvider().read("empties", uploaded ? { uploaded: true, fallbackSampleId: sampleId } : { sampleId });
  const at = shiftOf(res.sampleId);
  const outlets = emptyOutlets(allowedOutlets(user));
  const done = (loadStore().crates ?? []).find((c) => c.outletId === at.outletId && c.date === at.date && c.shift === at.shift);
  const scannedBefore = emptyScans(outletById[at.outletId].propertyId).filter((x) => x.outletId === at.outletId && x.date === at.date && x.shift === at.shift && x.method !== "photo" && !x.withdrawnAt).length;
  const counts = res.data ? res.data.bottles.map((b) => ({ skuId: b.label, count: b.count, uncertain: b.uncertain })) : [];
  return {
    ok: true,
    review: {
      scan: { sampleId: res.sampleId, image: res.image, quality: res.quality, matchedToSample: res.matchedToSample }, ...at,
      lines: res.data ? lines(at.outletId, at.date, at.shift, counts) : [], duplicate: done ? { id: done.id, at: done.at, by: done.by } : null,
      scannedBefore, mayConfirm: outlets.includes(at.outletId), outlets,
    },
  };
}

/** "Confirm": the person's count, label by label. Uncertain labels must have been looked at (`checked`). */
export async function confirmCrate(user: User, body: Record<string, unknown>, opts: { at?: string; story?: string } = {}): Promise<Result<{ crate: CrateRecord }>> {
  const read = await readCrate(user, body);
  if (!read.ok) return read;
  const rv = read.review;
  if (rv.scan.quality !== "ok" || !rv.lines.length) return fail(400, "Tyll cannot count the bottles in this photo. Take it again from above, or scan the empties one by one.");
  if (!rv.mayConfirm) return fail(403, `You cannot count empties for ${outletById[rv.outletId].name}.`);
  if (rv.duplicate) return fail(409, `This crate is already counted for ${outletById[rv.outletId].name}, this shift. A crate counts once.`);
  const checked = new Set(Array.isArray(body.checked) ? (body.checked as unknown[]).map(String) : []);
  const missed = rv.lines.filter((l) => l.uncertain > 0 && !checked.has(l.skuId));
  if (missed.length) return fail(400, "Check the highlighted bottles first.");
  const raw = (body.counts && typeof body.counts === "object" ? body.counts : {}) as Record<string, unknown>;
  const counts = POUR_SKUS.map((s) => ({ skuId: s.id, count: raw[s.id] === undefined ? rv.lines.find((l) => l.skuId === s.id)?.count ?? 0 : Number(raw[s.id]) }))
    .filter((c) => Number.isFinite(c.count) && c.count > 0);
  if (counts.some((c) => !Number.isInteger(c.count) || c.count > 60)) return fail(400, "Count whole bottles, up to 60 of a label.");
  if (!counts.length) return fail(400, "No bottle counted.");
  const at = opts.at ?? new Date().toISOString();
  const crate = mutateStore((x) => {
    const c: CrateRecord = { id: `CR-PH-${String(nextNumber(x, "CR-PH")).padStart(3, "0")}`, propertyId: outletById[rv.outletId].propertyId, outletId: rv.outletId, date: rv.date, shift: rv.shift, sampleId: rv.scan.sampleId, image: rv.scan.image, uploaded: rv.scan.matchedToSample, counts, at, by: user.id, role: user.role, ...(opts.story ? { story: opts.story } : {}) };
    x.crates = [...(x.crates ?? []), c];
    return c;
  });
  return { ok: true, crate };
}

export function cratesFor(user: User, propertyId = homeHotel(user)) {
  const mine = new Set(allowedOutlets(user));
  return (loadStore().crates ?? []).filter((c) => c.propertyId === propertyId && mine.has(c.outletId)).sort((a, b) => b.date.localeCompare(a.date));
}
