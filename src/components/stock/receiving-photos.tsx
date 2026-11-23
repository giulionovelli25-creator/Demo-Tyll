"use client";
// Receiving photos, optional steps on each line of a delivery note: the scale display (weight against the note), damaged
// goods (accept, reject or accept with credit, the photo kept as evidence) and the product label (use-by date, batch and
// allergens onto the received batch). Each is one tap to a photo; nothing is typed except corrections.
import { useState } from "react";
import { Scale, ShieldAlert, Tag } from "lucide-react";
import { Badge, Field, Segmented, cn, textLink, toast } from "@/components/ui";
import { CaptureStart, PhotoImage } from "@/components/scan/capture";
import { api } from "@/lib/api";
import { ingredientById } from "@/lib/data/catalog";
import { fmtDate } from "@/lib/util";
import type { ScanResult } from "@/lib/adapters";

export interface LinePhotoState {
  scale?: { sampleId: string; weight: number; image: string };
  damage?: { sampleId: string; qty: number; outcome: "accept" | "reject" | "credit" | null; what: string; image: string };
  label?: { sampleId: string; useBy: string | null; batch: string | null; allergens: string[]; checked: boolean; low: boolean; image: string };
}
type Kind = "scale" | "damage" | "label";
const SUGGEST: Record<Kind, Record<string, string>> = { scale: { lobster: "scale-lobster" }, damage: { salmon: "damage-salmon" }, label: { salmon: "label-salmon", lobster: "label-lobster" } };
const WHAT: Record<Kind, string> = { scale: "scale displays", damage: "damaged goods", label: "product labels" };

/** Fields still to look at on a line's photos: a use-by read with low confidence, damaged goods with no decision. */
export const photosLeft = (p: Record<string, LinePhotoState>) => Object.values(p).reduce((t, x) => t + (x.label?.low && !x.label.checked ? 1 : 0) + (x.damage && !x.damage.outcome ? 1 : 0), 0);
/** What the server needs: the values the person checked. */
export const photosBody = (p: Record<string, LinePhotoState>) => Object.fromEntries(Object.entries(p).map(([g, x]) => [g, {
  ...(x.scale ? { scale: { sampleId: x.scale.sampleId, weight: x.scale.weight } } : {}),
  ...(x.damage && x.damage.outcome ? { damage: { sampleId: x.damage.sampleId, qty: x.damage.qty, outcome: x.damage.outcome } } : {}),
  ...(x.label ? { label: { sampleId: x.label.sampleId, useBy: x.label.useBy, batch: x.label.batch, allergens: x.label.allergens, checked: x.label.checked } } : {}),
}]));

export function LinePhotos({ g, noteQty, unit, value, onChange }: { g: string; noteQty: number; unit: string; value: LinePhotoState; onChange: (v: LinePhotoState) => void }) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const byWeight = ingredientById[g]?.unit === "kg";
  const take = async (kind: Kind, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await api<{ result: ScanResult }>("/api/scan/read", { method: "POST", body: { kind, ...body } });
      const res = r.result;
      const d = res.data as Record<string, { value: unknown; confidence: number }> | null;
      if (!d) { toast.error("Tyll cannot read this photo. Take it again."); return; }
      if (kind === "scale") onChange({ ...value, scale: { sampleId: res.sampleId, weight: Number(d.weight.value), image: res.image } });
      if (kind === "damage") onChange({ ...value, damage: { sampleId: res.sampleId, qty: byWeight ? 1 : 1, outcome: null, what: String(d.what.value), image: res.image } });
      if (kind === "label") onChange({ ...value, label: { sampleId: res.sampleId, useBy: (d.useBy.value as string) ?? null, batch: (d.batch.value as string) ?? null, allergens: (d.allergens.value as string[]) ?? [], checked: false, low: d.useBy.confidence < 0.8, image: res.image } });
      setOpen(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };
  const btn = (kind: Kind, Icon: typeof Scale, label: string, done: boolean) => (
    <button type="button" data-action={`photo-${kind}`} onClick={() => setOpen(open === kind ? null : kind)} aria-expanded={open === kind} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors duration-150", done ? "border-pos/40 bg-pos-soft/50 text-ink" : open === kind ? "border-accent text-accent-ink" : "border-line text-graphite hover:border-line-strong hover:text-ink")}>
      <Icon size={14} aria-hidden /> {label}
    </button>
  );
  const short = value.scale ? Math.round((noteQty - value.scale.weight) * 1000) / 1000 : 0;
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {byWeight && btn("scale", Scale, value.scale ? `Scale: ${value.scale.weight.toFixed(2)} kg` : "Scale photo", !!value.scale)}
        {btn("damage", ShieldAlert, value.damage ? "Damaged: photographed" : "Damaged", !!value.damage)}
        {btn("label", Tag, value.label ? "Label: read" : "Label photo", !!value.label)}
      </div>
      {open && (
        <div className="rounded-[var(--radius-control)] border border-line bg-cloud p-3">
          <CaptureStart kind={open} what={WHAT[open]} busy={busy} suggested={SUGGEST[open][g]} suggestedNote="For this line" onSample={(id) => void take(open, { sampleId: id })} onPhoto={() => void take(open, { uploaded: true, fallbackSampleId: SUGGEST[open][g] ?? Object.values(SUGGEST[open])[0] })} />
        </div>
      )}
      {value.scale && (
        <div className="flex gap-3 rounded-[var(--radius-control)] border border-line p-2.5">
          <PhotoImage src={value.scale.image} alt="Scale photo" fit="cover" className="h-16 w-20 shrink-0 rounded" />
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="text-ink">{value.scale.weight.toFixed(2)} kg on the scale, {noteQty} kg on the note</p>
            <p className={short > 0 ? "text-warn" : "text-steel"}>{short > 0 ? `${short.toFixed(2)} kg short` : "Weight checked"}</p>
            <Field label="Weight (kg)" type="number" inputMode="decimal" min={0} step="0.01" value={value.scale.weight} onChange={(e) => onChange({ ...value, scale: { ...value.scale!, weight: Number(e.target.value) } })} className="mt-1 w-32" />
          </div>
        </div>
      )}
      {value.damage && (
        <div className={cn("flex gap-3 rounded-[var(--radius-control)] border p-2.5", !value.damage.outcome ? "border-warn/60 bg-warn-soft/40" : "border-line")}>
          <PhotoImage src={value.damage.image} alt="Photo of the damaged goods" fit="cover" className="h-16 w-20 shrink-0 rounded" />
          <div className="min-w-0 flex-1 space-y-1.5 text-[13px]">
            <p className="text-ink" translate="no">{value.damage.what}</p>
            <div className="flex flex-wrap items-end gap-2">
              <Field label={`Damaged (${unit})`} type="number" inputMode="decimal" min={0} step="any" value={value.damage.qty} onChange={(e) => onChange({ ...value, damage: { ...value.damage!, qty: Number(e.target.value) } })} className="w-28" />
              <Segmented size="sm" label="What to do with the damaged goods" value={value.damage.outcome ?? ("" as "accept")} onChange={(v) => onChange({ ...value, damage: { ...value.damage!, outcome: v } })} options={[{ value: "accept", label: "Accept" }, { value: "reject", label: "Reject" }, { value: "credit", label: "Accept with credit" }]} />
            </div>
            <p className="text-xs text-steel">{!value.damage.outcome ? "Choose what to do. " : value.damage.outcome === "accept" ? "Kept, no credit asked. " : value.damage.outcome === "reject" ? "Sent back, left out of stock; a credit request goes with the photo. " : "Kept; a credit request goes with the photo. "}</p>
          </div>
        </div>
      )}
      {value.label && (
        <div className={cn("flex gap-3 rounded-[var(--radius-control)] border p-2.5", value.label.low && !value.label.checked ? "border-warn/60 bg-warn-soft/40" : "border-line")}>
          <PhotoImage src={value.label.image} alt="Photo of the product label" fit="cover" className="h-16 w-20 shrink-0 rounded" />
          <div className="min-w-0 flex-1 space-y-1.5 text-[13px]">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Use-by date" type="date" value={value.label.useBy ?? ""} onChange={(e) => onChange({ ...value, label: { ...value.label!, useBy: e.target.value || null, checked: true } })} className="w-40" />
              <Field label="Batch" value={value.label.batch ?? ""} onChange={(e) => onChange({ ...value, label: { ...value.label!, batch: e.target.value } })} className="w-36" />
            </div>
            <p className="text-ink">Allergens: {value.label.allergens.length ? value.label.allergens.map((a) => <Badge key={a} tone="warn" className="ms-1">{a}</Badge>) : "none on the label"}</p>
            {value.label.useBy && <p className="text-xs text-steel">Use by {fmtDate(value.label.useBy, true)}. Expiring soon uses this date instead of the usual shelf life.</p>}
            {value.label.low && <label className="flex items-center gap-2 text-ink"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={value.label.checked} onChange={(e) => onChange({ ...value, label: { ...value.label!, checked: e.target.checked } })} /> The use-by date was hard to read: looks right</label>}
          </div>
        </div>
      )}
      {(value.scale || value.damage || value.label) && <button type="button" className={textLink} onClick={() => onChange({})}>Remove these photos</button>}
    </div>
  );
}
