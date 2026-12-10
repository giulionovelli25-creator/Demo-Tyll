// Approved suppliers, price list imports and price rise alerts (Step 4), on the server. The rules are in
// `lib/domain/contracts.ts`. The file is read in the buyer's browser; only its rows come here, and every row is checked
// again before anything is saved. Each change is kept in the audit log with the person and the time.
import { ingredientById, propertyById } from "../data/catalog";
import { allowedProperties, can } from "../domain/access";
import { PRICE_RISE_ALERT, checkPriceList, contractOn, type PriceRow, type PriceRowCheck } from "../domain/contracts";
import type { ContractPrice, Currency, PriceRiseAlert, SupplierApproval, User } from "../types";
import { DEMO_TODAY, fmtDate, fmtMoney, fmtPct } from "../util";
import { mayManage, procurementOf, settingsOf, supplierAccount } from "./procurement";
import { seedProcurement } from "./procurement-seed";
import { mutateStore, recordAudit, type Shape } from "./purchasing-store";
import { notify, peopleWith } from "./notify";
import type { Result } from "./purchasing";

const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const text = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Approve a supplier for the group or for one hotel, or take the approval away. */
export function saveApproval(user: User, propertyId: string, body: Record<string, unknown>): Result<{ approval: "group" | "hotel" | null }> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  const acct = supplierAccount(propertyId, String(body.supplierId ?? ""));
  if (!acct) return fail(404, "This supplier is not set up at this hotel.");
  const level = body.level === "group" || body.level === "hotel" || body.level === "none" ? body.level : null;
  if (!level) return fail(400, "Choose not approved, approved for this hotel, or approved for the group.");
  const current = procurementOf().approvals ?? [];
  const wasGroup = current.some((a) => a.supplierId === acct.id && a.level === "group");
  // Group approval is the regional manager's or the owner's; a hotel approval is also the general manager's.
  if ((level === "group" || wasGroup) && !can(user, "suppliers.approveGroup")) return fail(403, "Only the regional manager or the owner approves a supplier for the whole group.");
  if (!can(user, "suppliers.approveHotel")) return fail(403, "Only the general manager, the regional manager or the owner approves suppliers.");
  const hotel = propertyById[propertyId].name;
  const approval = mutateStore((x) => {
    x.procurement ??= seedProcurement();
    const keep = (x.procurement.approvals ?? []).filter((a) => a.supplierId !== acct.id || (a.level === "hotel" && a.propertyId !== propertyId));
    const next: SupplierApproval[] = level === "none" ? keep : [...keep.filter((a) => !(level === "group" && a.supplierId === acct.id)), { supplierId: acct.id, level, ...(level === "hotel" ? { propertyId } : {}), by: user.id, at: new Date().toISOString().slice(0, 16) }];
    x.procurement.approvals = next;
    const what = level === "group" ? "Supplier approved for the group" : level === "hotel" ? "Supplier approved for the hotel" : "Supplier approval removed";
    recordAudit(x, user, what, level === "group" ? acct.name : `${hotel}: ${acct.name}`, acct.id);
    return level === "none" ? null : level;
  });
  return { ok: true, approval };
}

const linesOf = (x: Shape | undefined, propertyId: string, supplierId: string) =>
  procurementOf(x).catalogue.filter((c) => c.propertyId === propertyId && c.supplierId === supplierId).map((c) => ({ ...c, name: ingredientById[c.ingredientId].name }));

const rowsOf = (v: unknown): PriceRow[] | null => {
  if (!Array.isArray(v) || v.length === 0 || v.length > 500) return null;
  return v.map((r) => {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return { item: text(o.item, 80), price: text(String(o.price ?? ""), 20), from: text(String(o.from ?? ""), 20), to: text(String(o.to ?? ""), 20) };
  });
};

export interface PriceListCheck { supplier: string; currency: Currency; threshold: number; rows: PriceRowCheck[] }

/** Checks a price list's rows against the supplier's catalogue: what would change, and which rises open an alert. */
export function checkPrices(user: User, propertyId: string, body: Record<string, unknown>): Result<{ check: PriceListCheck }> {
  if (!mayManage(user)) return fail(403, "Only purchasing, the F&B director or the general manager imports price lists.");
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  const acct = supplierAccount(propertyId, String(body.supplierId ?? ""));
  if (!acct) return fail(404, "This supplier is not set up at this hotel.");
  const rows = rowsOf(body.rows);
  if (!rows) return fail(400, "The file has no rows to read, or more than 500.");
  const currency = acct.currency ?? propertyById[propertyId].currency;
  const threshold = settingsOf(propertyId).priceRiseAlert ?? PRICE_RISE_ALERT;
  return { ok: true, check: { supplier: acct.name, currency, threshold, rows: checkPriceList(rows, linesOf(undefined, propertyId, acct.id), currency, DEMO_TODAY, threshold) } };
}

/**
 * Saves a checked price list: each valid row becomes a contract price from its start to its end date. Rows with a problem
 * are left out and listed. A rise above the hotel's threshold opens a price alert for purchasing and the regional manager.
 */
export function savePrices(user: User, propertyId: string, body: Record<string, unknown>): Result<{ saved: number; skipped: number; alerts: number }> {
  const checked = checkPrices(user, propertyId, body);
  if (!checked.ok) return checked;
  const { rows, currency, supplier } = checked.check;
  const supplierId = String(body.supplierId);
  const ref = text(body.ref, 80) || `Price list from ${supplier}`;
  const source: ContractPrice["source"] = body.source === "xlsx" ? "xlsx" : "csv";
  const good = rows.filter((r) => r.status !== "error" && r.status !== "unchanged");
  if (!good.length) return fail(400, "Nothing to save: every row is unchanged or has a problem.");
  const at = new Date().toISOString().slice(0, 16);
  const hotel = propertyById[propertyId].name;
  const money = (n: number) => fmtMoney(n, currency, { decimals: true });
  const alerts = mutateStore((x) => {
    x.procurement ??= seedProcurement();
    const made: PriceRiseAlert[] = [];
    for (const r of good) {
      const line = x.procurement.catalogue.find((c) => c.propertyId === propertyId && c.supplierId === supplierId && c.ingredientId === r.ingredientId)!;
      // The contract in force ends the day before the new price starts, so two prices never apply on one day.
      const cur = contractOn(line, r.from > DEMO_TODAY ? r.from : DEMO_TODAY);
      if (cur && cur.from < r.from) cur.to = dayBefore(r.from);
      line.contracts = [...(line.contracts ?? []).filter((k) => !(k.from >= r.from && k.to <= r.to)), { id: `CP-${propertyId.toUpperCase()}-${supplierId.toUpperCase()}-${r.ingredientId}-${Date.now().toString(36)}`, price: r.price!, currency, from: r.from, to: r.to, ref, source, by: user.id, at }];
      if (r.status === "alert" && r.was !== null) {
        const alert: PriceRiseAlert = { id: `PRA-${propertyId.toUpperCase()}-${(x.procurement.priceAlerts?.length ?? 0) + made.length + 1}`, propertyId, supplierId, ingredientId: r.ingredientId!, was: r.was, now: r.price!, currency, rise: r.rise!, from: r.from, source: source === "xlsx" ? "Excel import" : "CSV import", at, status: "open" };
        made.push(alert);
      }
    }
    x.procurement.priceAlerts = [...(x.procurement.priceAlerts ?? []), ...made];
    const rises = made.map((a) => `${ingredientById[a.ingredientId].name} up ${fmtPct(a.rise, 1)} (${money(a.was)} to ${money(a.now)})`).join(", ");
    recordAudit(x, user, "Contract prices imported", `${hotel}: ${ref} from ${supplier} (${source === "xlsx" ? "Excel" : "CSV"}), ${good.length} ${good.length === 1 ? "price" : "prices"}.${made.length ? ` Price alert: ${rises}.` : ""}`, supplierId);
    if (made.length) {
      notify(x, {
        to: [...peopleWith("purchase.review", propertyId), ...peopleWith("suppliers.approveGroup", propertyId)], from: user.id, type: "price_rise", ref: made[0].id, propertyId,
        title: `${supplier}: ${made.length === 1 ? "a price rises" : `${made.length} prices rise`} above ${fmtPct(checked.check.threshold, 0)}`, body: `${rises}. From ${fmtDate(made[0].from)}.`, href: "/forecast?tab=catalogue",
      });
    }
    return made.length;
  });
  return { ok: true, saved: good.length, skipped: rows.length - good.length, alerts };
}

/** Purchasing marks a price rise as checked: the price stands, and the alert closes with who checked it. */
export function closePriceAlert(user: User, propertyId: string, body: Record<string, unknown>): Result<{ closed: string }> {
  if (!mayManage(user)) return fail(403, "Only purchasing, the F&B director or the general manager closes a price alert.");
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  const id = String(body.id ?? "");
  const a = (procurementOf().priceAlerts ?? []).find((x) => x.id === id && x.propertyId === propertyId && x.status === "open");
  if (!a) return fail(404, "This price alert is not open.");
  const note = text(body.note, 200);
  mutateStore((x) => {
    const y = x.procurement!.priceAlerts!.find((z) => z.id === id)!;
    const patch: Partial<PriceRiseAlert> = { status: "accepted", decidedBy: user.id, decidedAt: new Date().toISOString().slice(0, 16), ...(note ? { note } : {}) };
    Object.assign(y, patch);
    recordAudit(x, user, "Price alert checked", `${propertyById[propertyId].name}: ${ingredientById[a.ingredientId].name} up ${fmtPct(a.rise, 1)}${note ? `. ${note}` : ""}`, id);
    return x;
  });
  return { ok: true, closed: id };
}

/** The hotel's price rise threshold: 1% to 50%, set by the financial controller or the general manager. */
export function saveThreshold(user: User, propertyId: string, body: Record<string, unknown>): Result<{ threshold: number }> {
  if (!allowedProperties(user).includes(propertyId)) return fail(403, "This hotel is outside your access.");
  if (!(can(user, "finance.review") || can(user, "purchase.approveManager"))) return fail(403, "Only the financial controller or the general manager sets the price rise alert.");
  const v = Number(body.threshold);
  if (!Number.isFinite(v) || v < 0.01 || v > 0.5) return fail(400, "Choose a price rise from 1% to 50%.");
  const threshold = Math.round(v * 1000) / 1000;
  const before = settingsOf(propertyId).priceRiseAlert ?? PRICE_RISE_ALERT;
  mutateStore((x) => {
    x.procurement ??= seedProcurement();
    x.procurement.settings[propertyId] = { ...settingsOf(propertyId, x), priceRiseAlert: threshold };
    recordAudit(x, user, "Price rise alert changed", `${propertyById[propertyId].name}: above ${fmtPct(before, 1)} to above ${fmtPct(threshold, 1)}`);
    return x;
  });
  return { ok: true, threshold };
}

const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
