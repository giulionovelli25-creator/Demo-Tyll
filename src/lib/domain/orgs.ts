// Hotel groups (organisations). Every hotel, person and stored record belongs to exactly one group, and nobody ever sees
// or reaches another group's data: the server picks the record files from the signed-in person's group (see
// `lib/server/tenant.ts`), and access rules never offer a hotel of another group. SECURITY.md explains the design.
import { GROUP_NAME, PROPERTIES, userById } from "../data/catalog";
import type { Property, User } from "../types";

export interface Org {
  id: string;
  name: string;
}

/** The demo's own group. Hotels and people without a group id belong to it, so existing records need no change. */
export const DEFAULT_ORG = "lumiere";

export const ORGS: Org[] = [{ id: DEFAULT_ORG, name: GROUP_NAME }];

/** Group ids become folder names on the server, so they are kept to plain lower-case letters, digits and dashes. */
export const isOrgId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9][a-z0-9-]{1,39}$/.test(v);

export const orgById = (id: string): Org | undefined => ORGS.find((o) => o.id === id);
export const orgOfUser = (user: Pick<User, "orgId">): string => user.orgId ?? DEFAULT_ORG;
export const orgOfProperty = (p: Pick<Property, "orgId">): string => p.orgId ?? DEFAULT_ORG;
/** The group of a person by id, or null for an id nobody has (a failed sign-in with an unknown email). */
export const orgOfUserId = (id: string | null | undefined): string | null => (id && userById[id] ? orgOfUser(userById[id]) : null);
export const propertiesOfOrg = (orgId: string): Property[] => PROPERTIES.filter((p) => orgOfProperty(p) === orgId);
