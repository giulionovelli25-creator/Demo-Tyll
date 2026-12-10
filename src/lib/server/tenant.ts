// The hotel group (organisation) a request works for. `guard()` puts every request in the signed-in person's group before
// any record is read, and the record store picks that group's own files from it. One group's records are never in the
// same file as another's, and every store file carries its group id, which is checked each time it is read.
// The demo's own group (Lumière Hotels) keeps the files it always had, so nothing changes for it.
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { orgNow, propertyById } from "../data/catalog";
import { DEFAULT_ORG, isOrgId, orgOfProperty } from "../domain/orgs";

const context = new AsyncLocalStorage<string>();

/** The group of the request being handled. Code that runs outside a request (tests, scripts) works for the demo's group. */
export const currentOrg = (): string => context.getStore() ?? DEFAULT_ORG;
// Names that differ by group (a group's own suppliers) follow the request's group.
orgNow.current = () => context.getStore() ?? null;

/** Runs a function for one group. Used by tests, and by sign-in, which reads a group's settings before a session exists. */
export function inOrg<T>(orgId: string, run: () => T): T {
  if (!isOrgId(orgId)) throw new Error("Not a group id.");
  return context.run(orgId, run);
}

/** Puts the rest of this request in a group. Called by `guard()` with the signed-in person's group. */
export function enterOrg(orgId: string) {
  if (!isOrgId(orgId)) throw new Error("Not a group id.");
  context.enterWith(orgId);
}

/**
 * Where a group keeps a file. The demo's group keeps the path it always had; any other group gets its own folder,
 * `orgs/<group>/`, beside it. Group ids are checked, so a path can never point outside that folder.
 */
export function orgPath(file: string, orgId = currentOrg()): string {
  if (orgId === DEFAULT_ORG) return file;
  if (!isOrgId(orgId)) throw new Error("Not a group id.");
  return path.join(path.dirname(file), "orgs", orgId, path.basename(file));
}

/** A path inside the data folder for the request's group: unchanged for the demo's group, under `orgs/<group>/` otherwise. */
export function orgRel(rel: string, orgId = currentOrg()): string {
  if (orgId === DEFAULT_ORG) return rel;
  if (!isOrgId(orgId)) throw new Error("Not a group id.");
  return `orgs/${orgId}/${rel}`;
}

/** Whether a hotel belongs to the request's group. Seeded demo stories are planted only in their own group's records. */
export const ownsProperty = (propertyId: string): boolean => {
  const p = propertyById[propertyId];
  return !!p && orgOfProperty(p) === currentOrg();
};

/** Raised when a record file of one group is read for another. Never expected: it means the separation failed, so the read stops. */
export class TenantError extends Error {}
