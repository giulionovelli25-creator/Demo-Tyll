"use client";
// "Photograph empty bottles" on Over pouring: the shift's crate of empties, counted by label from one photo, checked against
// the glasses the till billed, and confirmed. The counts become that shift's bottles opened.
import { useEffect, useState } from "react";
import { Drawer, Field, TableWrap, Td, Th, rowClass, textLink, toast } from "@/components/ui";
import { CaptureStart, ConfirmBar, PhotoPane, ReadField, ReadProblem, SIMULATED, uploadedNote } from "@/components/scan/capture";
import { outletById } from "@/lib/data/catalog";
import { useMutate } from "@/lib/plan-hooks";
import { api } from "@/lib/api";
import type { CrateReview } from "@/lib/server/empties-photo";
import { fmtDate, fmtNum } from "@/lib/util";

const SHIFT: Record<string, string> = { day: "day shift", evening: "evening shift", late: "late shift" };
const eur0 = (n: number) => `€${Math.round(n).toLocaleString("en-GB")}`;

export function EmptiesPhotoDrawer({ onClose }: { onClose: () => void }) {
  const mutate = useMutate();
  const [review, setReview] = useState<CrateReview | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [last, setLast] = useState<Record<string, unknown>>({});
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  const read = async (body: Record<string, unknown>) => {
    setBusy(true); setLast(body);
    try {
      const r = await api<{ review: CrateReview }>("/api/empties-photo", { method: "POST", body: { action: "read", ...body } });
      setReview(r.review); setCounts(Object.fromEntries(r.review.lines.map((l) => [l.skuId, l.count]))); setChecked(new Set());
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };
  const restart = () => { setReview(null); setPhoto(null); };
  const left = review ? review.lines.filter((l) => l.uncertain > 0 && !checked.has(l.skuId)).length : 0;
  const total = Object.values(counts).reduce((t, n) => t + (n || 0), 0);
  const where = review ? `${outletById[review.outletId].name}, ${fmtDate(review.date, true)} ${SHIFT[review.shift]}` : "";
  const gap = review ? review.lines.reduce((t, l) => t + l.figures.gapValue, 0) : 0;
  const confirm = async () => {
    setBusy(true);
    const res = await mutate("/api/empties-photo", { action: "confirm", ...last, counts, checked: [...checked] });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.done(`Counted: ${total} empty bottles for ${where}. Over pouring now works from them.`);
    onClose();
  };
  return (
    <Drawer open onClose={onClose} title={review ? "What Tyll read" : "Photograph empty bottles"} description={SIMULATED} wide>
      {!review ? (
        <CaptureStart kind="empties" what="crates of empty bottles" busy={busy} suggested="crate-azulejo-fri" suggestedNote="Bar Azulejo, last Friday's late shift, not yet counted"
          onSample={(id) => void read({ sampleId: id })} onPhoto={(f) => { setPhoto(URL.createObjectURL(f)); void read({ uploaded: true, fallbackSampleId: "crate-azulejo-fri" }); }} />
      ) : (
        <div className="space-y-4">
          {review.scan.matchedToSample && <ReadProblem kind="uploaded" why={uploadedNote("crate")} />}
          <div className="grid gap-5 md:grid-cols-2">
            <PhotoPane src={photo ?? review.scan.image} alt={photo ? "Your photo of the crate" : "Sample crate of empty bottles"} />
            <div className="space-y-3">
              <p className="text-sm text-ink">{where}</p>
              {review.duplicate && <div role="alert" className="rounded-[var(--radius-control)] border border-line bg-cloud p-3 text-sm text-ink">This crate is already counted ({review.duplicate.id}). A crate counts once per outlet and shift.</div>}
              {review.scannedBefore > 0 && !review.duplicate && <p className="text-[13px] text-graphite">{review.scannedBefore} {review.scannedBefore === 1 ? "empty was" : "empties were"} scanned one by one on this shift. The photo&rsquo;s count replaces them, so no bottle is counted twice.</p>}
              {review.lines.map((l) => (
                <ReadField key={l.skuId} label={l.name} highlight={l.uncertain > 0} checked={checked.has(l.skuId)} onCheck={(v) => setChecked((c) => { const x = new Set(c); if (v) x.add(l.skuId); else x.delete(l.skuId); return x; })} why={l.uncertain ? `${l.uncertain} ${l.uncertain === 1 ? "bottle is" : "bottles are"} half hidden under a bar towel. Count it by hand.` : undefined}>
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="Empty bottles" type="number" inputMode="numeric" min={0} step={1} value={counts[l.skuId] ?? 0} onChange={(e) => { setCounts({ ...counts, [l.skuId]: Number(e.target.value) }); if (l.uncertain) setChecked((c) => new Set(c).add(l.skuId)); }} className="w-32" />
                    <p className="pb-2 text-[13px] text-graphite">Till: {fmtNum(l.sold)} sold; the bottles should give {fmtNum(l.figures.expected)}.</p>
                  </div>
                </ReadField>
              ))}
              {review.lines.length > 0 && (
                <TableWrap>
                  <table className="w-full text-sm">
                    <thead><tr><Th>Against the till</Th><Th align="right">Not billed</Th></tr></thead>
                    <tbody>{review.lines.filter((l) => l.figures.gapValue > 0).map((l) => <tr key={l.skuId} className={rowClass}><Td>{l.name}: {fmtNum(l.figures.gap)} {l.skuId === "rum" || l.skuId === "vodka" || l.skuId === "liqueur" ? "measures" : "glasses"}</Td><Td align="right" className="font-medium text-ink">{eur0(l.figures.gapValue)}</Td></tr>)}</tbody>
                  </table>
                </TableWrap>
              )}
            </div>
          </div>
          {review.lines.length > 0 && (
            <ConfirmBar busy={busy} left={left} disabled={!!review.duplicate || !review.mayConfirm || total === 0} onConfirm={() => void confirm()}
              summary={!review.mayConfirm ? `You cannot count empties for ${outletById[review.outletId].name}.` : <>Counts {total} empty bottles as bottles opened for {where}. Over pouring marks the shift &ldquo;Based on empty bottles photographed&rdquo;: {eur0(gap)} not billed at today&rsquo;s count.</>}
              note="Recorded with your name, the time and the photo." />
          )}
          <button type="button" className={textLink} onClick={restart}>Choose another photo</button>
        </div>
      )}
    </Drawer>
  );
}
