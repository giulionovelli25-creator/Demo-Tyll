"use client";
// One capture and review pattern for every photo in Tyll: requisition slips, menus, recipe cards, scale displays, labels,
// damaged goods and empty bottles. Capture: on a phone "Take photo" opens the rear camera; on a laptop "Use a sample photo".
// Review: the photo on one side (tap to zoom), "What Tyll read" on the other, a confidence on every field, uncertain fields
// highlighted until a person has looked at them. Confirm: one button with a plain summary of what will change.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Camera, Check, FileWarning, ImageIcon, Maximize2, X } from "lucide-react";
import { Badge, Button, Note, cn, textLink } from "@/components/ui";
import { INGREDIENTS, ingredientById } from "@/lib/data/catalog";
import { STOCK_AREAS, stockAreaOf } from "@/lib/data/locations";
import { api } from "@/lib/api";
import { FirstHint } from "@/components/first-hint";

export interface SampleItem { id: string; title: string; image: string; problem: boolean }

const svgCache = new Map<string, Promise<string>>();
const loadSvg = (src: string) => {
  let p = svgCache.get(src);
  if (!p) { p = fetch(src, { credentials: "same-origin" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error("Could not load the photo.")))); svgCache.set(src, p); p.catch(() => svgCache.delete(src)); }
  return p;
};

/**
 * A photo: a sample drawn by Tyll (inline, so its printed text uses the page's fonts) or a photo taken on the device.
 * Samples are fetched only when shown. Words in a photo are never translated.
 */
export function PhotoImage({ src, alt, className, fit = "contain" }: { src: string; alt: string; className?: string; fit?: "contain" | "cover" }) {
  const [svg, setSvg] = useState<string | null>(null);
  const inline = src.startsWith("/api/scan/sample/");
  useEffect(() => {
    if (!inline) return;
    let live = true;
    loadSvg(src).then((t) => live && setSvg(t)).catch(() => live && setSvg(""));
    return () => { live = false; };
  }, [src, inline]);
  if (!inline) {
    // eslint-disable-next-line @next/next/no-img-element
    return <div className={cn("block overflow-hidden bg-cloud", /(^|\s)w-/.test(className ?? "") ? "" : "w-full", className)}><img src={src} alt={alt} translate="no" className={cn("block h-full w-full", fit === "cover" ? "object-cover object-top" : "object-contain")} /></div>;
  }
  return (
    <div role="img" aria-label={alt} translate="no" className={cn("scan-photo block overflow-hidden bg-cloud", /(^|\s)w-/.test(className ?? "") ? "" : "w-full", " [&>svg]:h-full [&>svg]:w-full", fit === "cover" ? "[&>svg]:[preserveAspectRatio:xMidYMin_slice]" : "", className)}>
      {svg === null ? <div className="h-full min-h-24 w-full animate-pulse bg-mist" aria-hidden /> : svg === "" ? <p className="p-4 text-sm text-steel">The photo could not load.</p> : <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: fit === "cover" ? svg.replace("<svg ", '<svg preserveAspectRatio="xMidYMin slice" ') : svg }} />}
    </div>
  );
}

/** The photo beside what was read: tap to see it full size. On a phone it sits above the fields, at most a third of the screen. */
export function PhotoPane({ src, alt, caption }: { src: string; alt: string; caption?: ReactNode }) {
  const [zoom, setZoom] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!zoom) return;
    close.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setZoom(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [zoom]);
  return (
    <figure className="min-w-0">
      <button type="button" onClick={() => setZoom(true)} className="group relative block w-full overflow-hidden rounded-[var(--radius-control)] border border-line focus-visible:ring-2 focus-visible:ring-accent" aria-label={`${alt}. Show full size`}>
        <PhotoImage src={src} alt={alt} className="h-[34vh] md:h-auto md:max-h-[70vh] md:min-h-[320px]" />
        <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-full bg-paper/90 px-2.5 py-1 text-xs font-medium text-ink shadow-panel"><Maximize2 size={13} aria-hidden /> Zoom</span>
      </button>
      {caption && <figcaption className="mt-1.5 text-xs text-steel">{caption}</figcaption>}
      {zoom && (
        <div role="dialog" aria-modal="true" aria-label={alt} className="fixed inset-0 z-[80] flex flex-col bg-ink/85 p-3 backdrop-blur-sm sm:p-6" onClick={() => setZoom(false)}>
          <div className="flex justify-end"><button ref={close} type="button" onClick={() => setZoom(false)} className="rounded-full bg-paper p-2 text-ink" aria-label="Close the photo"><X size={18} /></button></div>
          <div className="mx-auto mt-2 w-full max-w-4xl flex-1 overflow-auto" onClick={(e) => e.stopPropagation()}><PhotoImage src={src} alt={alt} className="h-auto min-h-[60vh]" /></div>
        </div>
      )}
    </figure>
  );
}

/** The sample photos for one kind of capture, loaded when the drawer opens. */
export function useSamples(kind: string) {
  const [list, setList] = useState<SampleItem[] | null>(null);
  useEffect(() => {
    let live = true;
    api<{ samples: SampleItem[] }>(`/api/scan/samples?kind=${kind}`).then((r) => live && setList(r.samples)).catch(() => live && setList([]));
    return () => { live = false; };
  }, [kind]);
  return list;
}

/**
 * Capture: "Take photo" on a phone opens the rear camera directly; "Use a sample photo" shows the samples for this step;
 * on a laptop the samples come first and a photo can be uploaded. `suggested` marks the sample that goes with what the
 * person is doing (the slip for this outlet, the label for this line).
 */
export function CaptureStart({ kind, what, onSample, onPhoto, busy, suggested, suggestedNote, hint }: { kind: string; what: string; onSample: (id: string) => void; onPhoto: (file: File) => void; busy?: boolean; suggested?: string; suggestedNote?: string; hint?: string }) {
  const samples = useSamples(kind);
  const real = (samples ?? []).filter((s) => !s.problem).sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested));
  const problems = (samples ?? []).filter((s) => s.problem);
  const tile = (s: SampleItem, small = false) => (
    <li key={s.id}>
      <button type="button" data-sample={s.id} disabled={busy} onClick={() => onSample(s.id)} className={cn("block w-full overflow-hidden rounded-[var(--radius-control)] border bg-paper text-start transition-colors duration-150 hover:border-accent focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60", s.id === suggested ? "border-accent" : "border-line")}>
        <PhotoImage src={s.image} alt="" fit="cover" className={small ? "h-20" : "h-36"} />
        <span className={cn("block px-3 py-2 text-ink", small ? "text-xs" : "text-[13px]")}>{s.title}{s.id === suggested && suggestedNote && <span className="block text-xs text-accent-ink">{suggestedNote}</span>}</span>
      </button>
    </li>
  );
  return (
    <div className="space-y-5">
      {hint && <FirstHint id={`capture-${kind}`}>{hint}</FirstHint>}
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-5 py-3.5 text-[15px] font-medium text-on-accent shadow-panel focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 md:hidden">
        <Camera size={19} aria-hidden /> Take photo
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ""; }} />
      </label>
      <div>
        <h3 className="text-[13px] font-medium text-graphite">Use a sample photo</h3>
        <p className="mt-0.5 text-xs text-steel">Sample photos of {what}, drawn for this demo.</p>
        {samples === null ? <div className="mt-2 grid grid-cols-2 gap-3"><div className="h-44 animate-pulse rounded-[var(--radius-control)] bg-mist" /><div className="h-44 animate-pulse rounded-[var(--radius-control)] bg-mist" /></div> : (
          <ul className="mt-2 grid grid-cols-2 gap-3">{real.map((s) => tile(s))}</ul>
        )}
      </div>
      {problems.length > 0 && (
        <div>
          <h3 className="text-[13px] font-medium text-graphite">Photos with a problem</h3>
          <ul className="mt-2 grid grid-cols-3 gap-2">{problems.map((s) => tile(s, true))}</ul>
        </div>
      )}
      <label className="hidden cursor-pointer items-center gap-2 text-[13px] text-graphite md:flex">
        <ImageIcon size={15} aria-hidden /> <span className="underline-offset-4 hover:underline">Or upload a photo</span>
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ""; }} />
      </label>
    </div>
  );
}

/** How sure Tyll is of a value: read clearly, check (highlighted), or checked by a person. */
export function Confidence({ value, checked }: { value: number; checked?: boolean }) {
  if (checked || value >= 1) return <Badge tone="pos">Checked by a person</Badge>;
  if (value < 0.8) return <Badge tone="warn">Check</Badge>;
  return <Badge>Read clearly</Badge>;
}

/** A field Tyll read. Highlighted ones must be looked at: changing the value or ticking "Looks right" counts. */
export function ReadField({ label, written, highlight, checked, onCheck, why, children }: { label: ReactNode; written?: ReactNode; highlight: boolean; checked: boolean; onCheck: (v: boolean) => void; why?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-[var(--radius-control)] border px-3 py-2.5", highlight && !checked ? "border-warn/60 bg-warn-soft/40" : "border-line")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm text-ink">{label}{written && <span className="block text-xs text-steel"><span>Written:</span> <span translate="no">&ldquo;{written}&rdquo;</span></span>}</div>
        {highlight ? (checked ? <Badge tone="pos">Checked</Badge> : <Badge tone="warn">Check</Badge>) : <Badge>Read clearly</Badge>}
      </div>
      <div className="mt-2">{children}</div>
      {highlight && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {why && <p className="text-xs text-graphite">{why}</p>}
          <label className="ms-auto flex items-center gap-2 text-[13px] text-ink"><input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={checked} onChange={(e) => onCheck(e.target.checked)} /> Looks right</label>
        </div>
      )}
    </div>
  );
}

/** "Match to stock item": every stock item, by part of stock, with "Create new item" at the end. */
export function ItemPicker({ value, onChange, label = "Match to stock item", allowCreate = true, id }: { value: string | null; onChange: (v: { ingredientId: string } | { create: true }) => void; label?: string; allowCreate?: boolean; id?: string }) {
  return (
    <label className="block text-xs text-steel" htmlFor={id}>
      {label}
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value === "__new" ? { create: true } : { ingredientId: e.target.value })} className="mt-1 block h-10 w-full rounded-[var(--radius-control)] border border-line-strong bg-paper px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-accent">
        <option value="" disabled>Choose a stock item</option>
        {STOCK_AREAS.map((a) => (
          <optgroup key={a.id} label={a.name}>
            {INGREDIENTS.filter((g) => stockAreaOf(g.id) === a.id).sort((p, q) => p.name.localeCompare(q.name)).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit === "each" ? "each" : g.unit === "l" ? "L" : g.unit})</option>)}
          </optgroup>
        ))}
        {allowCreate && <option value="__new">Create new item</option>}
      </select>
    </label>
  );
}

/** The one Confirm button, with a plain summary of what will change and how many highlighted fields are left. */
export function ConfirmBar({ summary, left, onConfirm, busy, label = "Confirm", note, disabled }: { summary: ReactNode; left: number; onConfirm: () => void; busy?: boolean; label?: string; note?: ReactNode; disabled?: boolean }) {
  return (
    <div className="sticky bottom-0 -mx-4 border-t border-line bg-paper px-4 pb-4 pt-3 sm:-mx-6 sm:px-6">
      <p className="text-sm text-ink">{summary}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-3">
        <Button variant="primary" data-action="confirm" disabled={busy || left > 0 || disabled} onClick={onConfirm}><Check size={15} aria-hidden /> {label}</Button>
        {left > 0 ? <p className="text-[13px] font-medium text-warn">Check highlighted fields ({left} left)</p> : note ? <p className="text-xs text-steel">{note}</p> : null}
      </div>
    </div>
  );
}

/** What went wrong with a photo, and what to do: retake, enter by hand, or open the right capture. */
export function ReadProblem({ kind, onRetake, onByHand, open, lines, why }: { kind: "blurred" | "wrong" | "partial" | "uploaded"; onRetake?: () => void; onByHand?: () => void; open?: { label: string; href: string }; lines?: number; why?: string }) {
  if (kind === "uploaded") return <Note>{why}</Note>;
  const title = kind === "blurred" ? "Tyll cannot read this photo" : kind === "wrong" ? "This looks like a delivery note" : `${lines === 1 ? "One line" : `${lines} lines`} could not be read`;
  const body = kind === "blurred" ? "It is blurred. Take it again in good light, flat and filling the frame, or enter it by hand." : kind === "wrong" ? "It is not what this step reads. Open delivery note capture to check it against its order." : `${why ?? ""} Confirm what was read, and add the rest by hand.`.trim();
  return (
    <div role="alert" className="rounded-[var(--radius-control)] border border-warn/50 bg-warn-soft/40 p-4 text-sm">
      <p className="flex items-center gap-2 font-medium text-ink">{kind === "wrong" ? <FileWarning size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}{title}</p>
      <p className="mt-1 text-graphite">{body}</p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {open && <a href={open.href} className={textLink}>{open.label === "delivery" ? "Open delivery note capture?" : open.label}</a>}
        {onRetake && <button type="button" className={textLink} onClick={onRetake}>Retake</button>}
        {onByHand && <button type="button" className={textLink} onClick={onByHand}>Enter by hand</button>}
      </div>
    </div>
  );
}

export const SIMULATED = "Simulated reading: the demo reads its sample photos only.";
export const uploadedNote = (what: string) => `This demo does not read photos. Tyll matched your photo to the sample ${what} and shows what it reads from that sample. Your photo is not kept.`;
export const unitWord = (g: string) => { const u = ingredientById[g]?.unit; return u === "each" ? "" : u === "l" ? "L" : u ?? ""; };
