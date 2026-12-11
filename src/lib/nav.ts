// The sidebar, grouped into the three sections of tyll.ai. One list, read by the sidebar, the phone menu, the page colour and the Back button.
// Each page appears once. Similar pages are merged into one item and reached by the tabs on that page.
import {
  Banknote, Bell, BookOpen, CalendarClock, CalendarX, ClipboardCheck, ListChecks, Plug, Store, FileText, Flag, LayoutDashboard, LayoutGrid, Package, Settings, ShoppingCart, Trash2, Truck, ClipboardList, Wine, Building2, type LucideIcon,
} from "lucide-react";
import { moduleOfPath, type ModuleId, type Permission } from "./domain/access";
import { featureOn } from "./features";

export interface NavItem {
  id: string;
  label: string;
  /** Shorter label for the narrow rail and the phone bar. */
  short?: string;
  href: string;
  icon: LucideIcon;
  /** Other addresses that are this same item: the tabs on its page. */
  also?: string[];
  /** Only for roles with one of these permissions. */
  needs?: Permission[];
  /** What the page does, in one line: under the page title and on the menu item, so a presenter never has to explain it. */
  does?: string;
}

export interface NavSection {
  id: "stock" | "purchasing" | "revenue";
  title: string;
  icon: LucideIcon;
  /** The section colour, a data-mod value in tokens.css. */
  tone: string;
  /** Most used first. */
  items: NavItem[];
}

export const PINNED: NavItem[] = [
  { id: "overview", label: "Overview", href: "/", icon: LayoutDashboard, does: "The hotel today: money lost and saved, what needs you, and each area in one card." },
  { id: "alerts", label: "Alerts", href: "/alerts", icon: Bell, does: "Everything that needs a decision: one from each area first, then by amount, each with the button that acts on it." },
  // The one item a hotel group adds, for the regional manager only: no hotel role sees it.
  { id: "group", label: "Hotels", href: "/group", icon: Building2, needs: ["group.view"], does: "Each hotel side by side: how far its rollout is, who uses Tyll by team, and what it is worth." },
];

export const SECTIONS: NavSection[] = [
  {
    id: "stock", title: "Stock and waste", icon: Package, tone: "teal",
    items: [
      { id: "stock", label: "Stock levels", short: "Stock", href: "/stock", icon: Package, does: "Every item on hand in every store, its value, and what runs out before the next delivery." },
      ...(featureOn("expiry") ? [{ id: "expiry", label: "Expiring soon", short: "Expiry", href: "/stock?tab=expiry", icon: CalendarX, does: "Batches by use-by date, and what to do with each before it is thrown away.", needs: ["stock.count", "stock.review", "purchase.create"] as Permission[] }] : []),
      { id: "waste", label: "Waste and breakage", short: "Waste", href: "/waste", icon: Trash2, does: "What was thrown away or broken, why, and what it cost. Logged in two taps." },
      { id: "missing", label: "Stock takes and missing stock", short: "Counts", href: "/stock?tab=takes", icon: ClipboardCheck, also: ["/stock?tab=where", "/stock?tab=bought", "/stock?tab=counts"], does: "Count the stores, see counted against expected in units and money, and approve. Month-end report and cost of sales." },
      { id: "drinks", label: "Over pouring", short: "Pouring", href: "/drinks", icon: Wine, does: "Wine and spirits poured but not billed, by outlet and shift, from the till and the empty bottles." },
      { id: "recipes", label: "Recipes and costs", short: "Recipes", href: "/stock?tab=recipes", icon: BookOpen, does: "The menu and prices from Simphony each morning, each dish's recipe and what it costs to make." },
    ],
  },
  {
    id: "purchasing", title: "Purchasing", icon: ShoppingCart, tone: "blue",
    items: [
      // The buying loop first, the way a buyer works and a demo shows it: what to order, the orders and their approvals,
      // then what arrived and was invoiced (6 December 2026, for the Radisson demo). Automatic ordering and Predictions,
      // Tyll's main selling point, stay menu items of their own, as the owner asked on 20 November 2026.
      { id: "toorder", label: "To order", short: "To order", href: "/forecast?tab=toorder", icon: ListChecks, also: ["/forecast?tab=pars"], needs: ["purchase.create"], does: "Everything below its minimum, as one purchase order per supplier, with each supplier's delivery day and minimum." },
      { id: "orders", label: "Orders", href: "/forecast?tab=approvals", icon: ClipboardList, also: ["/forecast?tab=buy"], does: "Every purchase order from draft to delivered: approvals by amount, the PDF sent to the supplier, and the reply." },
      { id: "deliveries", label: "Deliveries and invoices", short: "Deliveries", href: "/deliveries", icon: Truck, also: ["/deliveries?tab=invoices", "/finance?tab=approvals", "/finance?tab=reports"], does: "What arrived against what was ordered and invoiced, line by line, and the credit to ask for." },
      { id: "auto", label: "Automatic ordering", short: "Auto order", href: "/forecast?tab=auto", icon: CalendarClock, needs: ["purchase.create"], does: "Each morning the rules build the day's orders; small, routine ones go on their own, the rest wait with the reason." },
      { id: "predictions", label: "Predictions", short: "Predict", href: "/forecast", icon: ShoppingCart, also: ["/forecast?tab=prep", "/forecast?tab=outlook"], does: "What will be used to month end, from sales and recipes, and the quantity to buy, with the working shown." },
      { id: "suppliers", label: "Suppliers", href: "/forecast?tab=suppliers", icon: Store, also: ["/forecast?tab=catalogue", "/forecast?tab=reliability"], needs: ["purchase.create"], does: "Each supplier's terms, catalogue and agreed prices, and how reliably they deliver." },
    ],
  },
  {
    id: "revenue", title: "Revenue and reconciliation", icon: Banknote, tone: "violet",
    items: [
      { id: "revenue", label: "Revenue", href: "/money", icon: Banknote, also: ["/money?tab=outlets", "/money?tab=waiters", "/money?tab=covers"], does: "Sales from the till by outlet and day, against the week before." },
      { id: "flags", label: "Flagged transactions", short: "Flags", href: "/money?tab=flags", icon: Flag, also: ["/money?tab=cash", "/money?tab=rooms", "/money?tab=till", "/money?tab=guests"], does: "Bills, cash and room charges that do not add up, checked against sales. To check, never an accusation." },
      { id: "reports", label: "Reports", href: "/reports", icon: FileText, does: "Records and exports that have no page of their own." },
    ],
  },
];

/** Settings and help, folded at the foot of the sidebar. */
export const FOOT: NavItem[] = [
  { id: "connections", label: "Connections", href: "/settings/adapters", icon: Plug, needs: ["adapters.view"], does: "What Tyll reads from Oracle Simphony, field by field, and the files for the accounting system." },
  { id: "settings", label: "Settings", href: "/settings", icon: Settings, does: "Roles and rights, approval limits, stock valuation, VAT and the record of every change." },
  ...(featureOn("otherTools") ? [{ id: "more", label: "Other tools", href: "/more", icon: LayoutGrid }] : []),
];

export const ALL_ITEMS: NavItem[] = [...PINNED, ...SECTIONS.flatMap((s) => s.items), ...FOOT];

const split = (href: string) => {
  const [path, query] = href.split("?");
  return { path, tab: query ? new URLSearchParams(query).get("tab") : null };
};

/** The module a link belongs to, for access and for the public demo's role switch. */
export const moduleOfItem = (i: NavItem): ModuleId => moduleOfPath(split(i.href).path);

/** Which sidebar item is the current page. Sub pages light up the item they belong to. */
export function activeItem(pathname: string, tab: string | null): NavItem | null {
  const addresses = ALL_ITEMS.flatMap((i) => [i.href, ...(i.also ?? [])].map((h) => ({ i, ...split(h) })));
  if (tab !== null) {
    const exact = addresses.find((x) => x.path === pathname && x.tab === tab);
    if (exact) return exact.i;
  }
  // A page of its own under another page's address (Connections under /settings) lights its own item.
  const own = addresses.find((x) => x.path === pathname && x.tab === null);
  if (own && pathname.split("/").length > 2) return own.i;
  // Pages found inside another page: All transactions, the Money Back List, the menu, the count.
  const SUB: Record<string, string> = { "/investigations": "flags", "/menu": "revenue", "/performance": "revenue", "/finance": "deliveries", "/count": "stock", "/settings": "settings" };
  const root = `/${pathname.split("/")[1]}`;
  if (SUB[root]) return ALL_ITEMS.find((i) => i.id === SUB[root]) ?? null;
  return addresses.find((x) => x.path === pathname && x.tab === null)?.i ?? null;
}

/** The menu item whose own address (its link or one of its tabs) this page is; null for sub pages such as Item history. */
export function exactItem(pathname: string, tab: string | null): NavItem | null {
  return ALL_ITEMS.find((i) => [i.href, ...(i.also ?? [])].some((h) => { const x = split(h); return x.path === pathname && x.tab === tab; })) ?? null;
}

/** The section a page belongs to, or null for Overview, Alerts, settings and the other tools. */
export function sectionOf(pathname: string, tab: string | null): NavSection | null {
  const item = activeItem(pathname, tab);
  return item ? SECTIONS.find((s) => s.items.includes(item)) ?? null : null;
}

/** Addresses that are a sidebar item's own page, including the tabs on it. They need no Back button. */
export const SIDEBAR_PAGES = new Set(SECTIONS.flatMap((s) => s.items.flatMap((i) => [i.href, ...(i.also ?? [])])));
