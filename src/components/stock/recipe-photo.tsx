"use client";
// "Add recipe from photo" on Recipes and costs, and from each dish waiting for a recipe. The chef photographs the card;
// Tyll matches each line to a stock item or a house sub-recipe, converts the units, and shows the cost per plate and the
// margin as the chef checks the highlighted lines. Accepting saves a normal recipe.
import { useEffect, useMemo, useState } from "react";
import { Drawer, Field, Select, cn, textLink, toast } from "@/components/ui";
import { CaptureStart, ConfirmBar, ItemPicker, PhotoPane, ReadField, ReadProblem, SIMULATED, uploadedNote } from "@/components/scan/capture";
import { ingredientById } from "@/lib/data/catalog";
import { useMutate } from "@/lib/plan-hooks";
import { api } from "@/lib/api";
import type { RecipeReview } from "@/lib/server/recipe-photo";
import { fmtPct } from "@/lib/util";

const eur = (n: number) => `€${n.toFixed(2)}`;
const unit = (g: string) => { const u = ingredientById[g]?.unit; return u === "each" ? "each" : u === "l" ? "L" : u; };
const grams = (g: string, q: number) => { const u = ingredientById[g]?.unit; return u === "kg" ? `${Math.round(q * 1000)} g` : u === "l" ? `${Math.round(q * 1000)} ml` : `${Math.round(q * 100) / 100}`; };
interface L { key: string; ingredientId: string | null; subId: string | null; qty: number | null; leftOut: boolean; checked: boolean }
const WHY: Record<string, string> = { qty: "The quantity was hard to read.", item: "Tyll could not match this to a stock item.", vague: "A rule of thumb, not a measure. Confirm the amount.", to_taste: "To taste: left out of the cost.", yield: "Written for the whole fish: the usable part is worked out with the yield.", conversion: "No written rule for this unit. Enter the amount." };

export function RecipePhotoDrawer({ target: asked, onClose }: { target?: string; onClose: () => void }) {
  const mutate = useMutate();
  const [review, setReview] = useState<RecipeReview | null>(null);
  const [wrong, setWrong] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<L[]>([]);
  const [plates, setPlates] = useState(false);
  const [last, setLast] = useState<Record<string, unknown>>({});
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const read = async (body: Record<string, unknown>) => {
    setBusy(true); setWrong(false); setLast(body);
    try {
      const r = await api<{ review?: RecipeReview; wrongDocument?: unknown }>("/api/recipe-photo", { method: "POST", body: { action: "read", ...(asked ? { target: asked } : {}), ...body } });
      if (r.wrongDocument) { setWrong(true); setReview(null); return; }
      const rv = r.review!;
      setReview(rv); setPlates(false);
      setLines(rv.lines.map((l) => ({ key: l.key, ingredientId: l.ingredientId, subId: l.subId, qty: l.qty, leftOut: l.leftOut, checked: false })));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };
  const restart = () => { setReview(null); setWrong(false); setPhoto(null); };
  const set = (key: string, patch: Partial<L>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const t = review?.targets.find((x) => x.key === review.target);
  const subCost = (id: string) => review?.subs.find((s) => s.id === id)?.costPerKg ?? 0;
  const cost = useMemo(() => lines.filter((l) => !l.leftOut && l.qty).reduce((s, l) => s + (l.qty ?? 0) * (l.ingredientId ? review?.unitCost[l.ingredientId] ?? 0 : l.subId ? subCost(l.subId) : 0), 0), [lines, review]); // eslint-disable-line react-hooks/exhaustive-deps
  const need = review ? review.highlight.filter((k) => k === "plates" ? !plates : k === "target" ? false : !lines.find((l) => l.key === k)?.checked).length : 0;
  const isDish = t?.kind === "dish";
  const accept = async () => {
    if (!review || !t) return;
    setBusy(true);
    const checked = [...(plates ? ["plates"] : []), ...lines.filter((l) => l.checked).map((l) => l.key)];
    const res = await mutate("/api/recipe-photo", { action: "accept", ...last, target: t.key, checked, lines: lines.map((l) => ({ key: l.key, ingredientId: l.ingredientId, subId: l.subId, qty: l.qty ?? 0, leftOut: l.leftOut })) });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.done(isDish ? `${t.label}: recipe accepted. It is costed from this recipe from now on.` : `${review.name.value}: saved as a house sub-recipe.`);
    onClose();
  };

  return (
    <Drawer open onClose={onClose} title={review ? "What Tyll read" : "Add recipe from photo"} description={SIMULATED} wide>
      {!review && !wrong ? (
        <CaptureStart kind="recipe" what="recipe cards" hint="Photograph a recipe card: Tyll matches each line to a stock item and works out the cost per plate; you check the highlighted lines and accept." busy={busy} suggested="recipe-seabass-notebook" suggestedNote="For Sea bass with lemon butter, waiting for a recipe"
          onSample={(id) => void read({ sampleId: id })} onPhoto={(f) => { setPhoto(URL.createObjectURL(f)); void read({ uploaded: true, fallbackSampleId: "recipe-seabass-notebook" }); }} />
      ) : wrong ? <ReadProblem kind="wrong" open={{ label: "delivery", href: "/deliveries#notes" }} onRetake={restart} /> : review && (
        <div className="space-y-4">
          {review.scan.matchedToSample && <ReadProblem kind="uploaded" why={uploadedNote("recipe card")} />}
          <div className="grid gap-5 md:grid-cols-2">
            <PhotoPane src={photo ?? review.scan.image} alt={photo ? "Your photo of the recipe card" : "Sample recipe card"} />
            <div className="space-y-3">
              {review.scan.quality !== "ok" ? <ReadProblem kind="blurred" onRetake={restart} /> : (
                <>
                  <div className="rounded-[var(--radius-control)] border border-line px-3 py-2.5">
                    <p className="text-sm text-ink" translate="no">{review.name.value}</p>
                    <p className="text-xs text-steel">{review.language === "pt" ? "Written in Portuguese. " : review.language === "ar" ? "Written in Arabic. " : ""}{review.portions.written ? <span>On the card: <span translate="no">&ldquo;{review.portions.written}&rdquo;</span></span> : null}</p>
                    <Select label="For" value={review.target ?? ""} onChange={(e) => void read({ ...last, target: e.target.value })} className="mt-2">
                      <option value="" disabled>Choose the dish</option>
                      {review.targets.map((x) => <option key={x.key} value={x.key}>{x.label}{x.price ? `, ${eur(x.price)}` : ""}</option>)}
                    </Select>
                  </div>
                  {review.highlight.includes("plates") && t && (
                    <ReadField label="Plates" highlight checked={plates} onCheck={setPlates} why={`The card makes ${review.portions.value}; the dish's name says ${t.pieces} pieces a plate.`}>
                      <p className="text-sm text-ink">{review.plates} plates from the card</p>
                    </ReadField>
                  )}
                  {lines.map((l) => {
                    const r = review.lines.find((x) => x.key === l.key)!;
                    const hl = r.flags.length > 0;
                    const name = l.ingredientId ? ingredientById[l.ingredientId].name : l.subId ? review.subs.find((s) => s.id === l.subId)?.name ?? "Sub-recipe" : "Not matched";
                    return (
                      <ReadField key={l.key} highlight={hl} checked={l.checked} onCheck={(v) => set(l.key, { checked: v })} why={r.flags.map((f) => WHY[f]).join(" ")}
                        label={<>{name}{l.subId && <span className="ms-1.5 text-xs font-medium text-accent-ink">House sub-recipe, linked</span>}</>} written={r.text}>
                        <div className="space-y-2">
                          {(r.flags.includes("item") || (!l.ingredientId && !l.subId && !l.leftOut)) && <ItemPicker value={l.ingredientId} allowCreate={false} onChange={(v) => "ingredientId" in v && set(l.key, { ingredientId: v.ingredientId, leftOut: false, checked: true })} />}
                          {l.leftOut ? (
                            <p className="text-[13px] text-graphite">Left out of the cost.{l.ingredientId && <> <button type="button" className={textLink} onClick={() => set(l.key, { leftOut: false, checked: true })}>Count it</button></>}</p>
                          ) : (l.ingredientId || l.subId) && (
                            <div className="flex flex-wrap items-end gap-3">
                              <Field label={`${isDish ? "Per plate" : "In the batch"} (${l.subId ? "kg" : unit(l.ingredientId!)})`} type="number" inputMode="decimal" min={0} step="any" value={l.qty ?? ""} onChange={(e) => set(l.key, { qty: Number(e.target.value), checked: true })} className="w-36" />
                              {l.qty ? <span className="num pb-2 text-[13px] text-graphite">{l.ingredientId ? grams(l.ingredientId, l.qty) : `${Math.round(l.qty * 1000)} g`}, {eur((l.qty ?? 0) * (l.ingredientId ? review.unitCost[l.ingredientId] ?? 0 : subCost(l.subId!)))}</span> : null}
                              {!r.flags.includes("to_taste") && <button type="button" className={cn(textLink, "pb-2")} onClick={() => set(l.key, { leftOut: true, checked: true })}>Leave out</button>}
                            </div>
                          )}
                          {r.yield && <p className="text-xs text-graphite">{r.yield.text}: about {Math.round(r.yield.share * 100)}% usable.</p>}
                          {r.rule && <p className="text-xs text-graphite">{r.rule}.</p>}
                        </div>
                      </ReadField>
                    );
                  })}
                  {isDish && (
                    <dl className="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] bg-cloud px-3 py-2.5 text-sm">
                      <div><dt className="text-xs text-steel">Cost per plate</dt><dd className="num font-medium text-ink">{eur(cost)}</dd></div>
                      <div><dt className="text-xs text-steel">Selling price</dt><dd className="num text-ink">{t?.price ? eur(t.price) : "None"}</dd></div>
                      <div><dt className="text-xs text-steel">Margin</dt><dd className="num font-medium text-ink">{t?.price ? fmtPct((t.price - cost) / t.price) : "None"}</dd></div>
                    </dl>
                  )}
                </>
              )}
            </div>
          </div>
          {review.scan.quality === "ok" && (
            <ConfirmBar busy={busy} left={need} disabled={!t} label="Accept recipe" onConfirm={() => void accept()}
              summary={!t ? "Choose the dish this recipe is for." : isDish ? <>Saves the recipe for {t.label}: {eur(cost)} a plate{t.price ? `, margin ${fmtPct((t.price - cost) / t.price)} at ${eur(t.price)}` : ""}. It is costed from this recipe from now on.</> : <>Saves {review.name.value} as a house sub-recipe{review.yieldKg ? `, making ${review.yieldKg} kg` : ""}, for dishes to use.</>}
              note="Recorded with your name, the time and the photo." />
          )}
          <button type="button" className={textLink} onClick={restart}>Choose another photo</button>
        </div>
      )}
    </Drawer>
  );
}
