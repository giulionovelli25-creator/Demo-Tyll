// Role-based access. Every query and every mutation goes through these checks,
// so hiding a button is never the only thing standing between a user and data.
import { OUTLETS, PROPERTIES, outletById } from "../data/catalog";
import type { Currency, Role, Scope, User } from "../types";
import { orgOfUser, propertiesOfOrg, regionOfProperty, reportingCurrency } from "./orgs";

export type ModuleId = "overview" | "money" | "stock" | "forecast" | "events" | "flow" | "rooms" | "investigations" | "reports" | "settings" | "tasks" | "finance" | "staff" | "alerts" | "more" | "waste" | "drinks";

export type Permission =
  | "investigation.assign"
  | "investigation.note"
  | "investigation.close"
  | "investigation.reopen"
  | "stock.logWaste"
  | "stock.count"
  | "stock.editPrices"
  | "forecast.approve"
  | "flow.updateOrder"
  | "rooms.manage"
  | "reports.export"
  | "settings.reset"
  | "settings.audit"
  /** Create and submit purchase requests from a forecast. */
  | "purchase.create"
  /** Purchasing department review: quantities, suppliers and prices. */
  | "purchase.review"
  /** Accounting review of the spend. */
  | "purchase.approveFinance"
  /** F&B director sign-off for orders above the hotel's F&B limit. */
  | "purchase.approveFnb"
  /** Senior manager sign-off where a hotel's policy asks for it. */
  | "purchase.approveManager"
  /** Record that an approved order has arrived. Stock rises only then. */
  | "purchase.receive"
  /** Create and change kitchen preparation plans. */
  | "prep.plan"
  /** Tick off preparation tasks. */
  | "prep.complete"
  /** Create and change events. */
  | "events.plan"
  /** Ask other departments for staff. */
  | "staff.request"
  /** Release staff from a department the user manages. Which departments is checked separately. */
  | "staff.lend"
  /** See room readiness and guest-service records. Oversight; it brings no frontline buttons. */
  | "rooms.view"
  /** Run housekeeping: assign rooms, set priority, inspect. */
  | "hk.manage"
  /** Clean rooms assigned to you. */
  | "hk.clean"
  /** Front desk: ask for priority cleaning, raise guest requests, request luggage help, use Guest Connect. */
  | "fo.desk"
  /** Concierge: manage guest service requests. */
  | "concierge"
  /** Dispatch the bell team. */
  | "bell.dispatch"
  /** Carry out bell tasks assigned to you. */
  | "bell.task"
  /** Answer Guest Connect requests for an outlet the user manages. */
  | "gc.respond"
  /** See budgets, spending and financial reports. */
  | "finance.view"
  /** Record and review supplier invoices and record expenses. */
  | "finance.review"
  /** Accept or reject stock counts submitted by staff. */
  | "stock.review"
  /** Sales: opportunities, proposals and confirming business. */
  | "sales.work"
  /** Approve proposal discounts above the hotel's limit. */
  | "sales.approve"
  /** See the sales pipeline and confirmed business. */
  | "sales.view"
  /** See room charges set against guest folios, with room numbers and check-out times. */
  | "roomcharge.view"
  /** See what the hotel bought against what it used, per item, and mark a gap as checked. Needs the whole hotel. */
  | "stock.boughtUsed"
  /** See drinks per guest by waiter and tables with food and no drink, for the outlets the user holds. */
  | "waiters.view"
  /** Record coaching on a waiter. */
  | "waiters.coach"
  /** Scan or pick an empty wine or spirit bottle before it is thrown away, at an outlet the user holds. */
  | "stock.logEmpty"
  /** See the till rule check: bills reopened after payment, cheaper items rung up, prices set by hand, items rung twice. */
  | "till.view"
  /** See booked against billed covers: each table seated from the reservation book against the bills at that table. */
  | "covers.view"
  /** See hotel guests against outlet charges: the breakfast list against each room's rate and charges, and outlet sales against occupancy. */
  | "guests.view"
  /** See the POS and PMS adapters run on sample responses: bills, room numbers and amounts from the sample. */
  | "adapters.view"
  /** See which supplier deliveries are likely to arrive late and whether that would hurt a service. */
  | "deliveries.view"
  /** Act on a delivery at risk: order from the backup supplier, call the supplier, adjust prep, mark it handled. */
  | "deliveries.handle"
  /** Ask the main store (or another outlet) for stock, in Tyll or by photographing the outlet's paper slip. */
  | "stock.requisition"
  /** Issue stock from the main store against a requisition, in full or in part. Stock moves only then. */
  | "stock.issue"
  /** Update the menu from a photo of the printed menu: prices, new dishes and dishes taken off. */
  | "menu.update"
  /** Settings > Security: require two-step sign-in for the whole hotel group, and reset someone's after a lost phone. */
  | "security.manage"
  /** Settings > Hotel: country, currency, VAT, time zone, date and number format. */
  | "hotel.settings"
  /** Approved suppliers (Step 4): for the whole group (regional manager, owner), or for one hotel (also the general manager). */
  | "suppliers.approveGroup"
  | "suppliers.approveHotel"
  /** Hotels: every hotel of the group side by side (rollout, use, value). The regional manager only. */
  | "group.view";

const MODULES: Record<Role, ModuleId[]> = {
  // A regional manager oversees the hotels of their region as their general managers do.
  regional_manager: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "events", "flow", "rooms", "investigations", "reports", "finance", "more", "settings"],
  owner: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "events", "flow", "rooms", "investigations", "reports", "finance", "more", "settings"],
  gm: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "events", "flow", "rooms", "investigations", "reports", "finance", "more", "settings"],
  controller: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "rooms", "investigations", "reports", "finance", "more", "settings"],
  fnb_director: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "events", "flow", "investigations", "reports", "more", "settings"],
  restaurant_manager: ["overview", "money", "drinks", "stock", "waste", "forecast", "alerts", "events", "rooms", "flow", "investigations", "reports", "more", "settings"],
  // Purchasing sees requests, stock and suppliers, not sales. The head chef sees preparation and stock, not finances.
  purchasing: ["forecast", "stock", "waste", "alerts", "more", "settings"],
  chef: ["forecast", "events", "tasks", "stock", "waste", "flow", "alerts", "more", "settings"],
  // Sales and events: events, their purchasing and staff. No outlet sales.
  event_manager: ["events", "forecast", "more", "settings"],
  // Hotel departments: rooms and guests, staff support, and for housekeeping its supply requests.
  front_office: ["rooms", "events", "more", "settings"],
  housekeeping_manager: ["rooms", "events", "forecast", "more", "settings"],
  concierge: ["rooms", "staff", "more", "settings"],
  bell_captain: ["rooms", "events", "staff", "more", "settings"],
  employee: ["staff", "tasks", "stock", "flow", "settings"],
  sales: ["events", "more", "settings"],
  sales_director: ["events", "more", "settings"],
  storekeeper: ["staff", "stock", "settings"],
};

const PERMISSIONS: Record<Role, Permission[]> = {
  // The general manager's, for each hotel of the region. Group-wide security settings stay with the owner and general manager.
  regional_manager: ["investigation.assign", "investigation.note", "investigation.close", "investigation.reopen", "stock.logWaste", "stock.count", "stock.editPrices", "forecast.approve", "flow.updateOrder", "rooms.manage", "reports.export", "settings.reset", "settings.audit", "purchase.create", "purchase.approveFnb", "purchase.approveManager", "prep.plan", "events.plan", "staff.request", "staff.lend", "rooms.view", "hk.manage", "fo.desk", "concierge", "bell.dispatch", "gc.respond", "finance.view", "sales.view", "sales.approve", "stock.review", "roomcharge.view", "stock.boughtUsed", "waiters.view", "waiters.coach", "stock.logEmpty", "till.view", "covers.view", "guests.view", "adapters.view", "deliveries.view", "deliveries.handle", "stock.requisition", "stock.issue", "menu.update", "hotel.settings", "suppliers.approveGroup", "suppliers.approveHotel", "group.view"],
  owner: ["investigation.assign", "investigation.note", "investigation.close", "investigation.reopen", "stock.logWaste", "stock.count", "stock.editPrices", "forecast.approve", "flow.updateOrder", "rooms.manage", "reports.export", "settings.reset", "settings.audit", "purchase.create", "purchase.approveFnb", "purchase.approveManager", "prep.plan", "events.plan", "staff.request", "staff.lend", "rooms.view", "finance.view", "sales.view", "roomcharge.view", "stock.boughtUsed", "waiters.view", "waiters.coach", "stock.logEmpty", "till.view", "covers.view", "guests.view", "adapters.view", "deliveries.view", "deliveries.handle", "stock.requisition", "stock.issue", "menu.update", "security.manage", "hotel.settings", "suppliers.approveGroup", "suppliers.approveHotel"],
  gm: ["investigation.assign", "investigation.note", "investigation.close", "investigation.reopen", "stock.logWaste", "stock.count", "stock.editPrices", "forecast.approve", "flow.updateOrder", "rooms.manage", "reports.export", "settings.reset", "settings.audit", "purchase.create", "purchase.approveFnb", "purchase.approveManager", "prep.plan", "events.plan", "staff.request", "staff.lend", "rooms.view", "hk.manage", "fo.desk", "concierge", "bell.dispatch", "gc.respond", "finance.view", "sales.view", "sales.approve", "stock.review", "roomcharge.view", "stock.boughtUsed", "waiters.view", "waiters.coach", "stock.logEmpty", "till.view", "covers.view", "guests.view", "adapters.view", "deliveries.view", "deliveries.handle", "stock.requisition", "stock.issue", "menu.update", "security.manage", "hotel.settings", "suppliers.approveHotel"],
  controller: ["investigation.assign", "investigation.note", "investigation.close", "investigation.reopen", "stock.editPrices", "reports.export", "settings.reset", "settings.audit", "purchase.approveFinance", "finance.view", "finance.review", "roomcharge.view", "stock.boughtUsed", "waiters.view", "till.view", "covers.view", "guests.view", "adapters.view", "deliveries.view", "hotel.settings"],
  fnb_director: ["investigation.assign", "investigation.note", "investigation.close", "investigation.reopen", "stock.logWaste", "stock.count", "stock.editPrices", "forecast.approve", "flow.updateOrder", "reports.export", "settings.reset", "purchase.create", "purchase.approveFnb", "prep.plan", "events.plan", "staff.request", "staff.lend", "gc.respond", "stock.review", "roomcharge.view", "stock.boughtUsed", "waiters.view", "waiters.coach", "stock.logEmpty", "till.view", "covers.view", "guests.view", "adapters.view", "deliveries.view", "deliveries.handle", "stock.requisition", "menu.update"],
  restaurant_manager: ["investigation.assign", "investigation.note", "investigation.close", "stock.logWaste", "stock.count", "forecast.approve", "flow.updateOrder", "reports.export", "settings.reset", "purchase.create", "prep.plan", "prep.complete", "staff.request", "staff.lend", "gc.respond", "stock.review", "roomcharge.view", "waiters.view", "waiters.coach", "stock.logEmpty", "till.view", "covers.view", "guests.view", "deliveries.view", "deliveries.handle", "stock.requisition", "menu.update"],
  front_office: ["settings.reset", "rooms.view", "fo.desk", "concierge", "staff.request", "staff.lend"],
  housekeeping_manager: ["settings.reset", "rooms.view", "hk.manage", "staff.request", "staff.lend", "purchase.create"],
  concierge: ["settings.reset", "rooms.view", "fo.desk", "concierge"],
  bell_captain: ["settings.reset", "rooms.view", "bell.dispatch", "bell.task", "staff.request", "staff.lend"],
  event_manager: ["settings.reset", "purchase.create", "events.plan", "staff.request", "staff.lend", "sales.view"],
  purchasing: ["stock.logWaste", "stock.count", "settings.reset", "purchase.create", "purchase.review", "purchase.receive", "stock.review", "stock.boughtUsed", "deliveries.view", "deliveries.handle", "stock.issue"],
  chef: ["stock.logWaste", "stock.count", "flow.updateOrder", "settings.reset", "purchase.create", "prep.plan", "prep.complete", "staff.request", "stock.review", "deliveries.view", "deliveries.handle", "stock.requisition"],
  employee: ["stock.logWaste", "stock.logEmpty", "stock.count", "flow.updateOrder", "settings.reset", "prep.complete", "hk.clean", "bell.task", "stock.requisition"],
  sales: ["settings.reset", "sales.work", "sales.view"],
  sales_director: ["settings.reset", "sales.work", "sales.view", "sales.approve"],
  storekeeper: ["settings.reset", "stock.count", "purchase.receive", "stock.issue"],
};

export const MODULE_PATH: Record<ModuleId, string> = {
  overview: "/", money: "/money", stock: "/stock", forecast: "/forecast", events: "/events", flow: "/flow", rooms: "/rooms",
  investigations: "/investigations", reports: "/reports", settings: "/settings", tasks: "/tasks", finance: "/finance", staff: "/staff", alerts: "/alerts", more: "/more", waste: "/waste", drinks: "/drinks",
};

export const modulesFor = (user: User): ModuleId[] => MODULES[user.role];
export const canOpen = (user: User, module: ModuleId) => MODULES[user.role].includes(module);
export const can = (user: User, permission: Permission) => PERMISSIONS[user.role].includes(permission);
/** Who may see the team by name on Over pouring and Drinks per guest by waiter: managers who already see cases by person, never staff. */
export const mayNameStaff = (user: User) => canOpen(user, "investigations") && user.role !== "employee";
/** Whether a role holds a permission, for records that keep the role of the person who made them. */
export const roleCan = (role: Role, permission: Permission) => PERMISSIONS[role].includes(permission);
/** In the public demo, whether this role can do a module's main job. If not, opening it switches role, which needs a full page load. */
export const demoRoleFits = (user: User, module: ModuleId) =>
  canOpen(user, module) && (module !== "finance" || can(user, "finance.review")) && (module !== "forecast" || can(user, "purchase.create"));
export const homePath = (user: User) => (user.role === "employee" || user.role === "storekeeper" ? "/staff" : user.role === "sales" || user.role === "sales_director" ? "/events" : user.role === "event_manager" ? "/events" : user.role === "purchasing" ? "/stock" : user.role === "chef" ? "/stock" : ["front_office", "housekeeping_manager", "concierge", "bell_captain"].includes(user.role) ? "/rooms" : user.role === "controller" ? "/deliveries?tab=invoices" : "/");

/** Pages inside a module that also need a permission. A role without it is sent to its home page, like a module it cannot open. */
const PAGE_PERMISSION: [path: string, permission: Permission][] = [["/settings/adapters", "adapters.view"], ["/group", "group.view"]];

/** Whether a role may open a page: its module, and the permission a page inside the module asks for. */
export const canOpenPath = (user: User, path: string) =>
  canOpen(user, moduleOfPath(path)) && PAGE_PERMISSION.every(([p, perm]) => !(path === p || path.startsWith(`${p}/`)) || can(user, perm));

/** Which module a URL path belongs to, for route guarding. */
export function moduleOfPath(path: string): ModuleId {
  if (path === "/" || path.startsWith("/menu")) return "overview";
  if (path.startsWith("/count")) return "stock";
  // Deliveries and invoices: the three way check of each delivery is stock; its invoice tab asks for finance.review itself.
  if (path === "/deliveries" || path.startsWith("/deliveries/")) return "stock";
  const first = path.split("/")[1] as ModuleId;
  return first in MODULE_PATH ? first : "overview";
}

/**
 * The hotels a person may see: only ever hotels of their own group. "All" means all hotels of that group, and a hotel
 * of another group named in a person's list is dropped, so a mistake in a user record cannot open another group's data.
 */
export function allowedProperties(user: User): string[] {
  const own = propertiesOfOrg(orgOfUser(user));
  if (user.propertyIds === "all") return own.map((p) => p.id);
  // A regional manager holds every hotel of their group in their regions, so a hotel added to a region needs no user change.
  const regions = user.regionIds ?? [];
  return own.filter((p) => (user.propertyIds as string[]).includes(p.id) || regions.includes(regionOfProperty(p)?.id ?? "")).map((p) => p.id);
}

export function allowedOutlets(user: User): string[] {
  const props = new Set(allowedProperties(user));
  return OUTLETS.filter((o) => props.has(o.propertyId) && (user.outletIds === "all" || user.outletIds.includes(o.id))).map((o) => o.id);
}

export const canSeeOutlet = (user: User, outletId: string) => allowedOutlets(user).includes(outletId);

/** Property-wide records (minibar, spa, rooms) need access to the whole property, not one outlet. */
export const hasWholeProperty = (user: User, propertyId: string) => allowedProperties(user).includes(propertyId) && user.outletIds === "all";

/** Forces a requested scope back inside what the user may see. */
export function clampScope(user: User, scope: Scope): Scope {
  const props = allowedProperties(user);
  const outlets = allowedOutlets(user);
  let { propertyId, outletId } = scope;
  if (outletId !== "all" && !outlets.includes(outletId)) outletId = "all";
  if (outletId !== "all") propertyId = outletById[outletId].propertyId;
  if (propertyId !== "all" && !props.includes(propertyId)) propertyId = "all";
  if (propertyId === "all" && props.length === 1) propertyId = props[0];
  if (outletId === "all" && outlets.length === 1) outletId = outlets[0];
  return { propertyId, outletId, dept: scope.dept };
}

/** The outlets a scope resolves to for this user. Never returns an outlet the user may not see. */
export function scopeOutlets(user: User, scope: Scope): string[] {
  const s = clampScope(user, scope);
  return allowedOutlets(user).filter((id) => (s.outletId === "all" ? s.propertyId === "all" || outletById[id].propertyId === s.propertyId : id === s.outletId));
}

/** A single-property view uses that property's own currency. A view across hotels uses the one currency they share, or
 * else the group's reporting currency (`reportingCurrency`, euros unless the group sets another). */
export function scopeCurrency(user: User, scope: Scope): Currency {
  const props = new Set(scopeOutlets(user, scope).map((id) => outletById[id].propertyId));
  const currencies = new Set(PROPERTIES.filter((p) => props.has(p.id)).map((p) => p.currency));
  if (currencies.size === 1) return [...currencies][0];
  return reportingCurrency(orgOfUser(user));
}

export class AccessError extends Error {}

export function assertCan(user: User | undefined, permission: Permission, outletId?: string): asserts user is User {
  if (!user) throw new AccessError("Sign in to continue.");
  if (!can(user, permission)) throw new AccessError(`Your role cannot do this (${permission}).`);
  if (outletId && !canSeeOutlet(user, outletId)) throw new AccessError("This outlet is outside your access.");
}

/** The hotel a person works in when a request names none: their first hotel. Never a hotel of another group. */
export const homeHotel = (user: User): string => allowedProperties(user)[0] ?? "lis";
