"use client";
// "Scan": the one quick action for photo capture, next to Log waste. It asks what you are photographing and offers only
// what your role may do, then opens that capture on its page.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ChefHat, ClipboardList, FileText, ScrollText, Wine } from "lucide-react";
import { Drawer, cn } from "@/components/ui";
import { can } from "@/lib/domain/access";
import { mayLogEmpty } from "@/lib/domain/empties";
import type { User } from "@/lib/types";

interface Option { id: string; label: string; text: string; href: string; icon: typeof Camera }

/** What this role may photograph, in the order the brief lists them. */
export function scanOptions(user: User): Option[] {
  const out: Option[] = [];
  if (can(user, "stock.requisition") || can(user, "stock.issue")) out.push({ id: "slip", label: "Requisition slip", text: "An outlet's paper slip, read into a requisition.", href: "/stock?tab=requisitions&scan=slip", icon: ClipboardList });
  if (can(user, "purchase.receive")) out.push({ id: "note", label: "Delivery note", text: "Checked against the order and the invoice, with the scale, damage and label photos.", href: "/deliveries?scan=note#notes", icon: FileText });
  if (mayLogEmpty(user)) out.push({ id: "empties", label: "Empty bottles", text: "The crate at close, counted by label against the till.", href: "/drinks?open=empties&scan=empties", icon: Wine });
  if (can(user, "prep.plan") || can(user, "stock.editPrices")) out.push({ id: "recipe", label: "Recipe", text: "A recipe card, matched to stock and costed per plate.", href: "/stock?tab=recipes&scan=recipe", icon: ChefHat });
  if (can(user, "menu.update")) out.push({ id: "menu", label: "Menu", text: "The printed menu: only what changed, to apply.", href: "/stock?tab=recipes&scan=menu", icon: ScrollText });
  return out;
}

export function ScanButton({ user, compact, iconOnly }: { user: User; compact?: boolean; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  // The sheet is rendered at the page root: the sidebar and top bar blur their background, which would trap it inside them.
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => { setRoot(document.body); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  const options = scanOptions(user);
  if (!options.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={iconOnly || compact ? "Scan" : undefined} aria-haspopup="dialog"
        className={cn(iconOnly ? "flex h-10 w-10 items-center justify-center rounded-full text-graphite transition-colors duration-200 hover:bg-mist" : "flex h-10 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-paper text-sm font-medium text-ink shadow-panel transition-colors duration-150 ease-tyll hover:bg-cloud", compact && !iconOnly && "flex-col gap-0.5 text-xs")}>
        <Camera size={iconOnly ? 18 : compact ? 16 : 17} aria-hidden />{!iconOnly && !compact && "Scan"}
      </button>
      {root && createPortal(<Drawer open={open} onClose={() => setOpen(false)} title="Scan" description="What are you photographing?">
        <ul className="space-y-2">
          {options.map((o) => (
            <li key={o.id}>
              {/* A full page load: the capture opens from the address, also when you are already on that page. */}
              <a href={o.href} className="flex items-center gap-3 rounded-[var(--radius-control)] border border-line px-4 py-3 transition-colors duration-150 hover:border-accent hover:bg-cloud focus-visible:ring-2 focus-visible:ring-accent">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-soft text-accent"><o.icon size={18} aria-hidden /></span>
                <span className="min-w-0"><span className="block text-[15px] text-ink">{o.label}</span><span className="block text-[13px] text-graphite">{o.text}</span></span>
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-steel">On a phone, Take photo opens the camera. In this demo, sample photos stand in for real ones.</p>
      </Drawer>, root)}
    </>
  );
}
