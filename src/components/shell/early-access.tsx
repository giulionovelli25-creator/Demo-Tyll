"use client";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button, Drawer, cn } from "@/components/ui";
import whatsNew from "../../../config/whats-new.json";
import { api, reloadTo } from "@/lib/api";
import { clearDataset } from "@/lib/data/dataset";
import { useDemo } from "@/lib/store";
import { fmtDate } from "@/lib/util";

/** The changelog, read from config/whats-new.json so it can be edited without touching code. */
export function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} onClose={onClose} title="What's new" description="New features are added regularly.">
      <ol className="space-y-5">
        {whatsNew.entries.map((e) => (
          <li key={e.date + e.title} className="border-s border-line ps-4">
            <p className="text-xs text-steel">{fmtDate(e.date)}</p>
            <p className="mt-0.5 text-[15px] text-ink">{e.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-graphite">{e.text}</p>
          </li>
        ))}
      </ol>
    </Drawer>
  );
}

/**
 * The stops of the public demo, all seen as the F&B Director, so nothing changes under the visitor's feet. The money
 * story in five steps (simplify pass, 20 November 2026): what Tyll found, ordering, the bar, one flagged bill followed
 * to money recovered, and supplier invoices. Each stop shows its point at the top of the page, without scrolling.
 */
export const GUIDED_PATH = [
  { href: "/forecast", userId: "u-fnb", title: "Predictions", text: "What to order before it runs out, worked out by Tyll's own model from sales, bookings, events and hotel occupancy, with the reasoning beside every quantity. No AI chooses a quantity. Deliveries likely to come too late show here too." },
  { href: "/stock", userId: "u-chef", title: "Critical stock, then Order now", text: "What runs out before a later order could arrive. Items already on this morning's order say On order; for a low item, press Order now: the suggested quantity from the usual supplier, sent for approval." },
  { href: "/forecast?tab=approvals", userId: "u-buy", title: "Approval, sending and the supplier's answer", text: "Open an order waiting for approval and approve it as purchasing; \"Approve as\" signs the next steps as the controller and the F&B director, in the demo only. Once fully approved it goes to the supplier on its own. Douro Cellars' system times out once and a retry is safe; Mercearia Lusa answers with less chocolate, for you to accept." },
  { href: "/stock?tab=takes", userId: "u-fnb", title: "Stock count review", text: "This morning's stock take waits for you: expected against counted, the difference in units and euros, a likely reason for each, large ones highlighted. Approve it, or send it back." },
  { href: "/stock?tab=recipes&view=new", userId: "u-chef", title: "Menu from Simphony", text: "Synced at 06:00: two new dishes, a price change and a dish taken off. Check the suggested recipe for a new dish and confirm it. Until then it carries a standard cost." },
  { href: "/stock?tab=expiry", userId: "u-chef", title: "Tonight's special", text: "Sea bass from a cancelled lunch expires tomorrow. Make it tonight's special, move it to another outlet, or log it as waste: the restaurant manager is told." },
] as const;

/** The Purchasing tour: one story in three steps, from the order on WhatsApp to the margin it costs. Starts on a reset copy
 * of the story, so the reply is waiting, the delivery note is unchecked and the margin alert is open. */
export const PURCHASING_TOUR = [
  { href: "/forecast?tab=approvals&request=PR-LIS-0902", userId: "u-buy", title: "Order sent on WhatsApp", text: "Peixaria Atlântico replied on WhatsApp: only 8 kg of salmon, at €38.50 a kilo. Tyll read two proposed changes from the reply. Apply each one to the order, or keep the order as it is." },
  { href: "/deliveries#notes", userId: "u-buy", title: "Delivery note", text: "This morning's fish has arrived. Check the delivery note: Tyll reads it, finds 1 kg of salmon short and lobster above the agreed price, €87 in all. Confirm delivery sends the credit requests and chases them on a schedule." },
  { href: "/alerts?margin=first", userId: "u-fnb", title: "Margin alert", text: "Lobster tail went from €85 to €98 a kilo. Lobster linguine loses 5 points of margin, about €238 a month. Choose what to do: raise the price, switch supplier, adjust the portion or accept." },
] as const;

/** The Photo tour: "you don't type; you take a photo, check what Tyll read, and approve", in five steps, each on a reset
 * copy of its story only. Each stop lands with its photo action in view; the samples stand in for the camera. */
export const PHOTO_TOUR = [
  { href: "/stock?tab=requisitions", userId: "u-buy", title: "Requisition slip", text: "Bar Azulejo's handwritten slip asks for 3 kg of lemons, 24 tonic and 2 bottles of house gin. Press Scan a requisition slip and use the sample: the store has 18 tonic, so issue 18 and confirm. The bar is charged and sees 6 tonic still to come." },
  { href: "/stock?tab=recipes", userId: "u-fnb", title: "Menu photo", text: "Press Update menu from photo and use Mercado's new winter menu: only the differences show, 3 new dishes, 4 price changes, 1 dish taken off and 1 renamed. Check the highlighted price and apply. The head chef is asked for 3 recipes." },
  { href: "/stock?tab=recipes&view=new", userId: "u-chef", title: "Recipe photo", text: "On Sea bass with lemon butter, press Add recipe from photo and use the handwritten card. Tyll works out the fillet from the whole fish, links the lemon butter sauce and flags a handful of parsley. Check the highlighted lines and accept." },
  { href: "/deliveries#notes", userId: "u-buy", title: "Receiving photos", text: "Check the delivery note for this morning's fish. On the lobster, add the scale photo: 3.80 kg against 4. On the salmon, photograph the crushed carton and the label. Confirm delivery: the credit requests go with their photos, the use-by date goes to Expiring soon." },
  { href: "/drinks?open=empties", userId: "u-lby", title: "Empty bottles", text: "Press Photograph empty bottles and use Friday's late shift crate. Tyll counts the bottles by wine and checks them against the till. Confirm: the house red gap is now based on empty bottles photographed." },
] as const;

/**
 * The full story, in the order it is shown in a meeting (6 December 2026): the hotel today, the buying loop from the
 * automatic order to the checked invoice, then suppliers, Simphony, stock and the value. Each step switches to the role
 * that does that job, so the person showing the demo never picks a role or hunts for the next page. Starts on a fresh
 * copy of the demo, so every story is where it starts.
 */
export const STORY_TOUR = [
  { href: "/", userId: "u-fnb", title: "The hotel today", text: "Money lost and saved, the three things that need a manager today, and one card per area. Two items are critical and two automatic orders wait for a check." },
  { href: "/forecast?tab=approvals", userId: "u-buy", title: "Automatic order, approved and sent", text: "Open the Automatic order from Mercearia Lusa. Tyll built it at 06:00 from stock, sales and expiry, and Why it waits gives the reason it was held. Approve it; Approve as signs the next steps, in the demo only. The order goes to the supplier with its PDF, and the supplier's change comes back to accept." },
  { href: "/forecast?tab=toorder", userId: "u-buy", title: "To order", text: "Everything below its minimum, as one order per supplier with its delivery day, cut-off and minimum. What open orders already cover is left out, and stock that expires soon is used first." },
  { href: "/deliveries", userId: "u-buy", title: "Deliveries", text: "What arrived against what was ordered and invoiced. Stock goes up by what arrived, not by what was ordered. A short delivery invoiced in full shows here, with the credit to ask for." },
  { href: "/deliveries?tab=invoices", userId: "u-fc", title: "Invoice approval", text: "Accounting checks each supplier invoice against the order and the delivery before it is paid. Seen as the Financial Controller." },
  { href: "/forecast?tab=reliability", userId: "u-fnb", title: "Supplier reliability", text: "How often each supplier is on time, on which weekdays they run late and by how much. Tyll uses it to warn the day before when an item will arrive too late." },
  { href: "/stock?tab=recipes", userId: "u-fnb", title: "Menu from Simphony", text: "The menu and prices come from Simphony each morning. A new dish is flagged until it has a recipe, and each dish shows what it costs to make." },
  { href: "/settings/adapters#connect", userId: "u-fnb", title: "Connecting to Simphony", text: "What Tyll reads from Simphony, field by field, a recorded response beside what Tyll makes of it, and the steps to connect a hotel's own Simphony." },
  { href: "/stock?tab=expiry", userId: "u-fnb", title: "Expiring soon", text: "Batches that expire first, and what to do with each: use it, move it to another outlet, or make it tonight's special." },
  { href: "/stock?tab=takes", userId: "u-fnb", title: "Stock take", text: "Expected against counted, in units and euros. Nothing changes until a manager who did not count approves it. The month-end report and cost of sales are on the same page." },
  { href: "/?open=value", userId: "u-fnb", title: "Tyll's value", text: "The value this year at the rate of the last 30 days, every assumption listed. Under For your hotel, type your own monthly purchases to see the estimate for your hotel." },
] as const;

/**
 * The hotel group demo (11 December 2026), in the order of DEMO-SCRIPT.md: the group first, then the Oman hotel, approved
 * suppliers and contract prices, and security last. Each step switches to the role that does that job, so the presenter
 * changes no role by hand. Starts on a fresh copy of the demo.
 */
export const GROUP_TOUR = [
  { href: "/", userId: "u-sol-rm", title: "The group today", text: "All three hotels together, in euros at the group's exchange rates: money lost and saved in 30 days, what needs the regional manager, and the hours of work given back to the teams this week." },
  { href: "/group", userId: "u-sol-rm", title: "Every hotel side by side", text: "Rollout, use by team and value for Berlin, Muscat and Dubai. Open Solenne Dubai Creek: two rollout steps to do, automatic ordering still off, and the kitchen below 60% use. Every step comes from the hotel's own records." },
  { href: "/settings?tab=hotel", userId: "u-sol-rm", title: "Muscat: rials to the baisa", text: "Choose Solenne Muscat Bay in Hotel: Oman, OMR with three decimals, Asia/Muscat, VAT 5%. Under Exchange rates, 1 AED in OMR, set by the group's financial controller with its date, never a live feed." },
  { href: "/forecast?tab=approvals&request=PR-MCT-0001", userId: "u-sol-buy", title: "A supplier billing in dirhams", text: "Harbourline Seafood's order for Muscat: line prices to the baisa, and under the totals the amount billed in AED with the rate and its date. An approved amount never moves afterwards." },
  { href: "/forecast?tab=suppliers", userId: "u-sol-buy", title: "Approved suppliers", text: "Approved for the group and approved for this hotel, approved suppliers first. An order from a supplier not on the list says so before anyone approves it." },
  { href: "/forecast?tab=catalogue", userId: "u-sol-buy", title: "Today's contract price", text: "Salmon from Harbourline goes up 7.2% from tomorrow, above the 5% alert. The line shows today's contract price in AED and OMR, the contract end and the next price. Price checked closes the alert, with a name in the log." },
  { href: "/settings?tab=security", userId: "u-sol-rm", title: "Security", text: "Each hotel group's records in their own files, every page and request checked on the server for role and hotel, and the log of who did what. People and access shows the three hotels the regional manager sees, and nothing else." },
  { href: "/group?step=close", userId: "u-sol-rm", title: "The pilot", text: "Back on Hotels with Dubai's two steps to do: that is the pilot plan. Ask which hotel to start with, and what would make the first eight weeks a success." },
] as const;

type Path = "guided" | "purchasing" | "photo" | "story" | "group";
const STEPS: Record<Path, readonly { href: string; userId: string; title: string; text: string }[]> = { guided: GUIDED_PATH, purchasing: PURCHASING_TOUR, photo: PHOTO_TOUR, story: STORY_TOUR, group: GROUP_TOUR };
const NAME: Record<Path, string> = { guided: "Guided path", purchasing: "Purchasing tour", photo: "Photo tour", story: "Full story", group: "Hotel group tour" };

const KEY = "tyll-guided-path";
type PathState = { step: number; path?: Path } | "off" | null;
const listeners = new Set<() => void>();
const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return "off"; } };
const write = (s: PathState) => { try { if (s === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window */ } listeners.forEach((l) => l()); };
const parse = (raw: string | null): PathState => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };

/** Starts (or restarts) the guided path from its first stop. From the Overview's offer it starts on a fresh copy of the
 * demo, so every story is where it starts: the orders and the stock take waiting, the new dishes and the sea bass still to
 * decide. From Help it keeps what the visitor has done. */
export async function startGuidedPath(fresh = false) {
  if (fresh) await api("/api/demo/reset", { method: "POST", body: { scope: "all", confirm: true } }).catch(() => undefined);
  return openStep(0);
}

/** Starts the full story on a fresh copy of the whole demo. */
export async function startStoryTour() {
  await api("/api/demo/reset", { method: "POST", body: { scope: "all", confirm: true } }).catch(() => undefined);
  return openStep(0, "story");
}

/** Starts the hotel group tour on a fresh copy of the whole demo. */
export async function startGroupTour() {
  await api("/api/demo/reset", { method: "POST", body: { scope: "all", confirm: true } }).catch(() => undefined);
  return openStep(0, "group");
}

/** Starts the Purchasing tour on a fresh copy of its story only: nothing else in the demo is reset. */
export async function startPurchasingTour() {
  await api("/api/demo/story", { method: "POST", body: { action: "reset" } }).catch(() => undefined);
  return openStep(0, "purchasing");
}

/** Starts the Photo tour on fresh copies of the five photo stories only: nothing else in the demo is reset. */
export async function startPhotoTour() {
  await api("/api/demo/story", { method: "POST", body: { story: "all-photo" } }).catch(() => undefined);
  return openStep(0, "photo");
}

/** Switches to the stop's role (a public demo session switch), then opens its page. */
async function openStep(step: number, path: Path = "guided") {
  write(path === "guided" ? { step } : { step, path });
  const s = STEPS[path][step];
  await api("/api/auth/demo", { method: "POST", body: { userId: s.userId } }).catch(() => undefined);
  useDemo.getState().signOut();
  clearDataset();
  reloadTo(s.href);
}

/**
 * An optional guided path, shown as a strip in the page flow (never on top of content). Before it starts it is a
 * one-line offer; while running it shows the step, Back, Next and Close. Closing remembers the choice in this browser.
 */
export function GuidedPath({ offer = false, group = false }: { offer?: boolean; group?: boolean }) {
  const raw = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => "off");
  const [, force] = useState(0);
  const state = parse(raw);
  if (state === "off") return null;
  const go = (step: number) => void openStep(step, state && state.path ? state.path : "guided");
  const close = () => { write("off"); force((n) => n + 1); };

  if (state === null) {
    // The offer is one line at the top of the Overview, the first page a visitor sees.
    if (!offer) return null;
    return (
      <div className="no-print mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-paper px-4 py-1.5">
        <Compass size={18} strokeWidth={1.6} className="shrink-0 text-graphite" aria-hidden />
        <p className="min-w-[160px] flex-1 text-sm text-ink">New here? Take a short tour.</p>
        <span className="flex items-center gap-1">
          {group && <button type="button" onClick={() => void startGroupTour()} className="me-2 text-[13px] font-medium text-accent-ink underline-offset-4 hover:underline">Hotel group</button>}
          <button type="button" onClick={() => void startStoryTour()} className="me-2 text-[13px] font-medium text-accent-ink underline-offset-4 hover:underline">Full story</button>
          <button type="button" onClick={() => void startPurchasingTour()} className="me-2 text-[13px] font-medium text-accent-ink underline-offset-4 hover:underline">Purchasing</button>
          <button type="button" onClick={() => void startPhotoTour()} className="me-2 text-[13px] font-medium text-accent-ink underline-offset-4 hover:underline">Photos</button>
          <Button size="sm" variant="primary" onClick={() => void startGuidedPath(true)}>Start the tour</Button>
          <button type="button" onClick={close} aria-label="Close the guided path offer" className="rounded-full p-1.5 text-steel hover:bg-mist hover:text-ink"><X size={16} /></button>
        </span>
      </div>
    );
  }
  const path: Path = state.path && state.path in STEPS ? state.path : "guided";
  const steps = STEPS[path];
  const at = Math.min(Math.max(state.step, 0), steps.length - 1);
  const step = steps[at];
  const last = at === steps.length - 1;
  return (
    <div role="region" aria-label={NAME[path]} className="no-print mb-5 rounded-2xl border border-ink/15 bg-paper px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-steel">{NAME[path]}, step {at + 1} of {steps.length}</p>
          <p className="mt-0.5 text-[15px] text-ink">{step.title}</p>
          <p className="mt-0.5 text-sm text-graphite">{step.text}</p>
        </div>
        <button type="button" onClick={close} aria-label={`Close the ${NAME[path].toLowerCase()}`} className="-me-1 shrink-0 rounded-full p-2 text-steel hover:bg-mist hover:text-ink"><X size={16} /></button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ol className="me-auto flex gap-1.5" aria-hidden>
          {steps.map((s, i) => <li key={s.href} className={cn("h-1.5 w-6 rounded-full", i <= at ? "bg-accent" : "bg-line")} />)}
        </ol>
        {at > 0 && <Button size="sm" variant="ghost" onClick={() => go(at - 1)}><ArrowLeft size={14} aria-hidden /> Back</Button>}
        {last ? <Button size="sm" variant="primary" onClick={close}>Finish</Button> : <Button size="sm" variant="primary" onClick={() => go(at + 1)}>Next: {steps[at + 1].title} <ArrowRight size={14} aria-hidden /></Button>}
      </div>
    </div>
  );
}
