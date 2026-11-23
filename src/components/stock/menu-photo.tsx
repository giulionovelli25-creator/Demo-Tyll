"use client";
// "Update menu from photo" on Recipes and costs: photograph the printed menu, see only what differs from the menu Tyll
// costs, choose the menu's or the till's price where they disagree, and apply. New dishes go to New dishes, waiting for a
// recipe, and the chef is told; dishes gone are archived; a renamed dish is offered as a match to accept or refuse.
import { useEffect, useState } from "react";
import { Badge, Drawer, Segmented, cn, textLink, toast } from "@/components/ui";
import { CaptureStart, ConfirmBar, PhotoPane, ReadField, ReadProblem, SIMULATED, uploadedNote } from "@/components/scan/capture";
import { useMutate } from "@/lib/plan-hooks";
import { api } from "@/lib/api";
import type { MenuReview } from "@/lib/server/menu-photo";
import { fmtPct } from "@/lib/util";

const eur = (n: number) => `€${n.toFixed(2)}`;
const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function MenuPhotoDrawer({ onClose }: { onClose: () => void }) {
  const mutate = useMutate();
  const [review, setReview] = useState<MenuReview | null>(null);
  const [wrong, setWrong] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [renames, setRenames] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const read = async (body: Record<string, unknown>) => {
    setBusy(true); setWrong(false);
    try {
      const r = await api<{ review?: MenuReview; wrongDocument?: unknown }>("/api/menu-photo", { method: "POST", body: { action: "read", ...body } });
      if (r.wrongDocument) { setWrong(true); setReview(null); return; }
      setReview(r.review!); setChoices({}); setRenames({}); setChecked(new Set());
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };
  const restart = () => { setReview(null); setWrong(false); setPhoto(null); };
  const tick = (key: string, v: boolean) => setChecked((c) => { const x = new Set(c); if (v) x.add(key); else x.delete(key); return x; });
  const d = review?.diff;
  const left = review ? review.highlight.filter((k) => !checked.has(k)).length : 0;
  const prices = d ? d.priceChanged.filter((p) => (choices[p.key] ?? "photo") === "photo" && p.to !== p.from) : [];
  const added = d ? d.added.filter((a) => choices[a.key] !== "skip").length + d.renamed.filter((r) => renames[r.key] === "new").length : 0;
  const removed = d ? d.removed.filter((r) => choices[r.key] !== "skip").length : 0;
  const renamed = d ? d.renamed.filter((r) => (renames[r.key] ?? "rename") === "rename").length : 0;
  const kept = d ? d.priceChanged.filter((p) => choices[p.key] === "till").length : 0;
  const parts = [prices.length && `updates ${n(prices.length, "price", "prices")}`, added && `adds ${n(added, "new dish", "new dishes")} (${added === 1 ? "it needs" : "they need"} a recipe)`, removed && `archives ${n(removed, "dish", "dishes")}`, renamed && `renames ${n(renamed, "dish", "dishes")}`].filter(Boolean) as string[];
  const apply = async () => {
    if (!review) return;
    setBusy(true);
    const res = await mutate<{ newDishes: number }>("/api/menu-photo", { action: "apply", sampleId: review.scan.sampleId, uploaded: review.scan.matchedToSample, fallbackSampleId: review.scan.sampleId, choices, renames, checked: [...checked] });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.done(`Menu updated. Margins on Recipes and costs follow.${res.data.newDishes ? ` The chef is asked for ${n(res.data.newDishes, "recipe", "recipes")}.` : ""}`);
    onClose();
  };

  return (
    <Drawer open onClose={onClose} title={review ? "What Tyll read" : "Update menu from photo"} description={SIMULATED} wide>
      {!review && !wrong ? (
        <CaptureStart kind="menu" what="printed menus" hint="Photograph the printed menu: Tyll shows only what changed against the menu it costs, and you apply it." busy={busy} suggested="menu-mercado-winter" suggestedNote="The new winter menu, not yet applied"
          onSample={(id) => void read({ sampleId: id })} onPhoto={(f) => { setPhoto(URL.createObjectURL(f)); void read({ uploaded: true, fallbackSampleId: "menu-mercado-winter" }); }} />
      ) : wrong ? <ReadProblem kind="wrong" open={{ label: "delivery", href: "/deliveries#notes" }} onRetake={restart} /> : review && (
        <div className="space-y-4">
          {review.scan.matchedToSample && <ReadProblem kind="uploaded" why={uploadedNote("menu")} />}
          <div className="grid gap-5 md:grid-cols-2">
            <PhotoPane src={photo ?? review.scan.image} alt={photo ? "Your photo of the menu" : "Sample menu"} />
            <div className="space-y-4">
              {!d ? <ReadProblem kind="blurred" onRetake={restart} /> : (
                <>
                  {review.applied && <div role="alert" className="rounded-[var(--radius-control)] border border-line bg-cloud p-3 text-sm text-ink">This menu was already applied ({review.applied.id}). Nothing is applied twice.</div>}
                  <p className="text-sm text-graphite">{review.outlet.text}, {review.title}. {d.priceChanged.length + d.added.length + d.removed.length + d.renamed.length === 0 ? "Everything matches the menu Tyll costs. Nothing to change." : `Only the differences are shown: ${d.same} ${d.same === 1 ? "dish matches" : "dishes match"}.`} {d.notCompared > 0 && <span>{review.sections.length ? `Only ${review.sections.join(", ").toLowerCase()} are on this photo, so the other ${d.notCompared} dishes are not compared.` : ""}</span>}</p>
                  {d.priceChanged.length > 0 && (
                    <section aria-label="Price changes" className="space-y-2">
                      <h3 className="text-[13px] font-medium text-graphite">{n(d.priceChanged.length, "price change", "price changes")}</h3>
                      {d.priceChanged.map((p) => {
                        const m = review.margins[p.itemId];
                        const till = review.till[p.itemId];
                        return (
                          <ReadField key={p.key} label={p.name} highlight={review.highlight.includes(p.key)} checked={checked.has(p.key)} onCheck={(v) => tick(p.key, v)} why="The price was hard to read under the glare.">
                            <p className="num text-sm text-ink">{eur(p.from)} now, {eur(p.to)} on the menu{m ? <span className="text-graphite">, margin {fmtPct(m.before)} to {fmtPct(choices[p.key] === "till" ? m.before : m.after)}</span> : null}</p>
                            {till !== undefined && (
                              <div className="mt-2">
                                <p className="mb-1.5 text-xs text-steel">The till (Simphony) says {eur(till)}. Which is right?</p>
                                <Segmented size="sm" label={`Price for ${p.name}`} value={choices[p.key] ?? "photo"} onChange={(v) => { setChoices({ ...choices, [p.key]: v }); tick(p.key, true); }} options={[{ value: "photo", label: `Menu ${eur(p.to)}` }, { value: "till", label: `Till ${eur(till)}` }, { value: "skip", label: "Skip" }]} />
                              </div>
                            )}
                          </ReadField>
                        );
                      })}
                    </section>
                  )}
                  {d.added.length > 0 && (
                    <section aria-label="New dishes" className="space-y-2">
                      <h3 className="text-[13px] font-medium text-graphite">{n(d.added.length, "new dish", "new dishes")}</h3>
                      {d.added.map((a) => (
                        <div key={a.key} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line px-3 py-2.5", choices[a.key] === "skip" && "opacity-60")}>
                          <span className="min-w-0 text-sm text-ink"><span translate="no">{a.name}</span><span className="block text-xs text-steel">{a.section}, {a.price !== null ? eur(a.price) : "no price read"}. Goes to New dishes, costed at a standard cost until the chef confirms its recipe.</span></span>
                          <button type="button" className={textLink} onClick={() => setChoices({ ...choices, [a.key]: choices[a.key] === "skip" ? "add" : "skip" })}>{choices[a.key] === "skip" ? "Add it" : "Leave it out"}</button>
                        </div>
                      ))}
                    </section>
                  )}
                  {d.renamed.length > 0 && (
                    <section aria-label="Renamed dishes" className="space-y-2">
                      <h3 className="text-[13px] font-medium text-graphite">Renamed?</h3>
                      {d.renamed.map((r) => (
                        <ReadField key={r.key} label={<><span>{r.from}</span> <span className="text-steel">is now</span> <span translate="no">&ldquo;{r.to}&rdquo;</span>?</>} highlight checked={checked.has(r.key)} onCheck={(v) => tick(r.key, v)} why="Most of the words match and it is in the same section. Is it the same dish?">
                          <Segmented size="sm" label={`Is ${r.from} the same dish?`} value={renames[r.key] ?? "rename"} onChange={(v) => { setRenames({ ...renames, [r.key]: v }); tick(r.key, true); }} options={[{ value: "rename", label: "Same dish, rename" }, { value: "new", label: "A new dish" }]} />
                          {r.price !== null && r.price !== r.was && <p className="mt-1.5 text-xs text-graphite">Price {eur(r.was)} to {eur(r.price)}.</p>}
                        </ReadField>
                      ))}
                    </section>
                  )}
                  {d.removed.length > 0 && (
                    <section aria-label="Dishes no longer on the menu" className="space-y-2">
                      <h3 className="text-[13px] font-medium text-graphite">Not on the new menu</h3>
                      {d.removed.map((r) => (
                        <div key={r.key} className={cn("flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line px-3 py-2.5", choices[r.key] === "skip" && "opacity-60")}>
                          <span className="min-w-0 text-sm text-ink">{r.name}<span className="block text-xs text-steel">{r.section}, {eur(r.price)}. Archived: its recipe and history are kept.</span></span>
                          <button type="button" className={textLink} onClick={() => setChoices({ ...choices, [r.key]: choices[r.key] === "skip" ? "archive" : "skip" })}>{choices[r.key] === "skip" ? "Archive it" : "Keep it"}</button>
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
          {d && (d.priceChanged.length + d.added.length + d.removed.length + d.renamed.length > 0) && (
            <ConfirmBar busy={busy} left={left} disabled={!!review.applied || !review.mayApply || !parts.length} label="Apply changes" onConfirm={() => void apply()}
              summary={!review.mayApply ? "The F&B director or a restaurant manager applies menu changes." : <>{parts.length ? `${parts.join(", ").replace(/^./, (c) => c.toUpperCase())}.` : "Nothing selected."}{kept ? ` Keeps the till's price for ${n(kept, "dish", "dishes")}.` : ""} Margins on Recipes and costs follow. The till is not changed.</>}
              note="Recorded with your name, the time and the photo." />
          )}
          <div className="flex flex-wrap items-center gap-3"><button type="button" className={textLink} onClick={restart}>Choose another photo</button>{review.applied && <Badge>Applied</Badge>}</div>
        </div>
      )}
    </Drawer>
  );
}
