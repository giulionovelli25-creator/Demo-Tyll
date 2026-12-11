// Hotel groups (organisations). Every hotel, person and stored record belongs to exactly one group, and nobody ever sees
// or reaches another group's data: the server picks the record files from the signed-in person's group (see
// `lib/server/tenant.ts`), and access rules never offer a hotel of another group. SECURITY.md explains the design.
import { GROUP_NAME, PROPERTIES, userById } from "../data/catalog";
import { DEMO_GROUP, DEMO_GROUP_NAME, DEMO_REGIONS } from "../data/demo-group";
import type { Currency, Property, User } from "../types";

/** Group > Region (optional) > Hotel > Outlet. A hotel names its region (`Property.regionId`); an outlet names its hotel. */
export interface Org {
  id: string;
  name: string;
  /** The currency the group reports in: totals across hotels in different currencies are converted into it at the rates
   * finance set. Each hotel still works in its own currency. */
  currency?: Currency;
}

/** A set of a group's hotels, usually by country or area, overseen by a regional manager. Optional: Lumière Hotels has none. */
export interface Region {
  id: string;
  orgId: string;
  name: string;
}

/** The demo's own group. Hotels and people without a group id belong to it, so existing records need no change. */
export const DEFAULT_ORG = "lumiere";

export const ORGS: Org[] = [{ id: DEFAULT_ORG, name: GROUP_NAME, currency: "EUR" }, { id: DEMO_GROUP, name: DEMO_GROUP_NAME, currency: "EUR" }];

export const REGIONS: Region[] = [...DEMO_REGIONS];

/** Group ids become folder names on the server, so they are kept to plain lower-case letters, digits and dashes. */
export const isOrgId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9][a-z0-9-]{1,39}$/.test(v);

export const orgById = (id: string): Org | undefined => ORGS.find((o) => o.id === id);
export const orgOfUser = (user: Pick<User, "orgId">): string => user.orgId ?? DEFAULT_ORG;
/** The currency a group reports its totals in (euros unless the group sets another). */
export const reportingCurrency = (orgId: string): Currency => orgById(orgId)?.currency ?? "EUR";
export const orgOfProperty = (p: Pick<Property, "orgId">): string => p.orgId ?? DEFAULT_ORG;
/** The group of a person by id, or null for an id nobody has (a failed sign-in with an unknown email). */
export const orgOfUserId = (id: string | null | undefined): string | null => (id && userById[id] ? orgOfUser(userById[id]) : null);
export const propertiesOfOrg = (orgId: string): Property[] => PROPERTIES.filter((p) => orgOfProperty(p) === orgId);
export const regionById = (id: string): Region | undefined => REGIONS.find((r) => r.id === id);
export const regionsOfOrg = (orgId: string): Region[] => REGIONS.filter((r) => r.orgId === orgId);
/** Hotels grouped under their regions, in the order given; hotels with no region come last, under no region. */
export function hotelsByRegion(propertyIds: string[]): { region: Region | undefined; hotels: string[] }[] {
  const groups = new Map<string, { region: Region | undefined; hotels: string[] }>();
  for (const id of propertyIds) {
    const p = PROPERTIES.find((x) => x.id === id);
    const region = p ? regionOfProperty(p) : undefined;
    const key = region?.id ?? "";
    if (!groups.has(key)) groups.set(key, { region, hotels: [] });
    groups.get(key)!.hotels.push(id);
  }
  return [...groups.values()].sort((a, b) => Number(!a.region) - Number(!b.region));
}

/** A hotel's region, only if that region belongs to the hotel's own group, so a wrong id never joins two groups. */
export const regionOfProperty = (p: Pick<Property, "orgId" | "regionId">): Region | undefined => {
  const r = p.regionId ? regionById(p.regionId) : undefined;
  return r && r.orgId === orgOfProperty(p) ? r : undefined;
};
