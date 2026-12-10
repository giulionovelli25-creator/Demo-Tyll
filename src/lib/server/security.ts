// Settings > Security (admins only): two-step sign-in for the group, where the records are kept and how they are
// protected, and one read-only audit log of sign-ins, approvals, orders and price changes. Everything here comes from
// the request's own hotel group: its people, its sign-ins and its record file (`tenant.ts`).
import { ROLE_LABEL, USERS, ingredientById, userById } from "../data/catalog";
import { allowedProperties } from "../domain/access";
import { orgById, orgOfUser } from "../domain/orgs";
import type { User } from "../types";
import { mfaStatus, orgSecurity, publicDemo, readAudit } from "./auth";
import { loadStore } from "./purchasing-store";
import { currentOrg } from "./tenant";

export type AuditKind = "Sign-in" | "Security" | "Approval" | "Order" | "Price change" | "Change";

export interface SecurityEntry {
  at: string;
  who: string;
  kind: AuditKind;
  action: string;
  detail: string;
}

export interface SecurityView {
  group: string;
  publicDemo: boolean;
  canManage: boolean;
  requireMfa: boolean;
  requireChanged: { at: string; by: string } | null;
  people: { id: string; name: string; title: string; role: string; mfa: boolean }[];
  /** Where the records are kept, as the host states it (TYLL_DATA_REGION), or null when nobody has said. */
  region: string | null;
  /** Whether this page reached the server over HTTPS. */
  https: boolean;
  /** How the host encrypts stored records, as the host states it (TYLL_ENCRYPTION_AT_REST), or null when nobody has said. */
  atRest: string | null;
  entries: SecurityEntry[];
}

const nameOf = (id: string | null | undefined) => (id ? (userById[id]?.name ?? id) : "Unknown");
const priceKind = (action: string): AuditKind => (/price/i.test(action) ? "Price change" : /approv|reject|declin|withdr/i.test(action) ? "Approval" : "Change");

/**
 * The audit log: sign-ins from the server's access log, decisions and price changes from the group's saved records,
 * every step of every order from the orders themselves, and confirmed supplier price changes. Newest first. Orders of a
 * hotel the reader may not see are left out. Roles are fixed in this demo's configuration, so there are no role changes to log.
 */
export function securityLog(user: User, limit = 300): SecurityEntry[] {
  const out: SecurityEntry[] = [];
  for (const a of readAudit(1000)) {
    out.push({ at: a.at, who: nameOf(a.userId), kind: /two-step|required/i.test(a.action) ? "Security" : "Sign-in", action: a.action, detail: a.detail });
  }
  const s = loadStore();
  for (const a of s.records?.audit ?? []) out.push({ at: a.at, who: nameOf(a.userId), kind: priceKind(a.action), action: a.action, detail: a.detail });
  const props = new Set(allowedProperties(user));
  for (const r of s.requests) {
    if (!props.has(r.propertyId)) continue;
    for (const h of r.history ?? []) {
      out.push({ at: h.at, who: nameOf(h.by), kind: /approv|reject|declin/i.test(h.action) ? "Approval" : "Order", action: h.action, detail: `${r.poNumber ?? r.id}${h.comment ? `: ${h.comment}` : ""}` });
    }
  }
  for (const c of s.priceChanges ?? []) {
    out.push({ at: c.at, who: nameOf(c.by), kind: "Price change", action: "Supplier price confirmed", detail: `${ingredientById[c.ingredientId]?.name ?? c.ingredientId}: ${c.from.toFixed(2)} to ${c.to.toFixed(2)} (${c.source})` });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}

export function securityView(user: User, https: boolean, canManage: boolean): SecurityView {
  const org = currentOrg();
  const people = USERS.filter((u) => orgOfUser(u) === org);
  const status = mfaStatus(people.map((u) => u.id));
  const sec = orgSecurity(org);
  return {
    group: orgById(org)?.name ?? org,
    publicDemo: publicDemo(),
    canManage,
    requireMfa: sec.requireMfa,
    requireChanged: sec.changedAt ? { at: sec.changedAt, by: nameOf(sec.changedBy) } : null,
    people: people.filter((u) => u.id in status).map((u) => ({ id: u.id, name: u.name, title: u.title, role: ROLE_LABEL[u.role], mfa: status[u.id] })),
    region: process.env.TYLL_DATA_REGION?.trim() || null,
    https,
    atRest: process.env.TYLL_ENCRYPTION_AT_REST?.trim() || null,
    entries: securityLog(user),
  };
}
