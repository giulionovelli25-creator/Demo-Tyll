"use client";
// One short hint the first time someone meets a feature: what it does, in one sentence. Dismissed once, it stays away
// for that person in this browser (the same memory as open and closed sections).
import { Lightbulb, X } from "lucide-react";
import { useRemembered } from "@/components/disclosure";

export function FirstHint({ id, children }: { id: string; children: string }) {
  const [state, setState] = useRemembered<"shown" | "dismissed">(`hint.${id}`, "shown");
  if (state === "dismissed") return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-[var(--radius-control)] border border-line bg-cloud px-4 py-3 text-sm text-graphite">
      <Lightbulb size={16} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden />
      <p className="min-w-0 flex-1">{children}</p>
      <button type="button" onClick={() => setState("dismissed")} aria-label="Dismiss the hint" className="-m-1 rounded-full p-1 text-steel hover:bg-mist hover:text-ink"><X size={15} /></button>
    </div>
  );
}
