# Security

How Tyll keeps each hotel group's data apart, how people sign in, what is logged, and how a large client could later
get an environment of its own. This describes the demo as it is built today, and says plainly where a production
install must go further.

## 1. One hotel group never sees another's data

Every hotel, person and stored record belongs to exactly one hotel group (an organisation, `lib/domain/orgs.ts`).
Hotels and people without a group id belong to the demo's own group, Lumière Hotels, so its records needed no change.

**Where the separation is enforced.** In the server, in three places, so no single mistake opens another group's data:

1. **The request's group comes only from the session.** `guard()` (`lib/server/guard.ts`) runs first in every
   protected API route. Once the session is checked, it puts the rest of the request in the signed-in person's group
   (`enterOrg`, `lib/server/tenant.ts`). Nothing the browser sends (an id, a hotel, a query) can choose another group.
2. **Each group has its own record files.** The record store (`lib/server/purchasing-store.ts`) picks its file from the
   request's group: the demo group keeps `.data/purchasing.json`, any other group gets `.data/orgs/<group>/purchasing.json`.
   Purchase order PDFs follow the same rule. In the public demo, each visitor's workspace has the same split inside it.
   A new group's file starts empty: none of the demo hotel's records, settings or people are copied into it.
3. **Every file carries its group id, checked on every read.** If a file of one group were ever read for another, the
   read stops with an error (`TenantError`) instead of returning data.

On top of this, **access rules never offer another group's hotels**. `allowedProperties` (`lib/domain/access.ts`)
returns only hotels of the person's own group: "all hotels" means all hotels of that group, and a hotel of another
group listed in a person's record is dropped. Every list, figure and search goes through these rules.

Shared files that are not per group keep a group id on each entry and are filtered by it: the sign-in and access log
(`auth.json`) is read only for the reader's own group. Accounts and sessions are looked up by a secret session key, never
by a group the browser names.

**What the tests prove** (`src/lib/__tests__/groups.test.ts`, run with every check). A second hotel group is created for
the tests beside the demo group, then:

- every API read route (every `GET` in `src/app/api`) is called as a person of each group, and each answer is checked
  for the other group's hotel, outlets, suppliers, people and a record planted in its file;
- the record files are checked to be separate, a new group's file to hold none of the demo's data, and a file of the
  wrong group to be refused;
- changes to another group's records are refused, and an admin cannot reset someone in another group;
- the access log, the audit log and Settings > Security show each group only its own people and events.

One answer is public by design: while demo mode is on, the sign-in page lists the fictional demo accounts of every
group before anyone signs in. A real install sets `TYLL_DEMO_MODE=off`, which removes that list.

**What the separation does not cover in this demo.** The demo's fictional master data (the Lisbon hotel's catalogue,
menus and staff names) is compiled into the app itself, so a browser holds it whatever group signs in. In a production
install master data is per group and comes from the server like every record.

### Moving to a database

The demo keeps records in JSON files. A production install keeps them in PostgreSQL, and the same separation becomes
database-level protection:

- every table that holds client data gets an `org_id` column, not null, with an index;
- row level security is switched on for every such table, with a policy `using (org_id = current_setting('app.org_id'))`
  for reads and the same `with check` for writes;
- the server sets `app.org_id` from the session at the start of each transaction (the same place `guard()` enters the
  group today), and connects as a role that cannot bypass row level security;
- the cross-group tests above run against the database unchanged, because they call the API, not the storage.

## 2. Signing in

- **Passwords and PINs** are stored only as salted scrypt hashes. Sessions are random 256-bit keys, stored only as
  hashes, ending after an hour idle and 12 hours in all. Five wrong passwords lock the account for 15 minutes.
- **The PIN** unlocks management information for 10 minutes of activity, as before.
- **Two-step sign-in (MFA)** is available to everyone: a six-digit code from an authenticator app (RFC 6238, the standard
  every authenticator app reads), asked for straight after the password. A manager turns it on in Settings > Your access;
  a code is used once only; five wrong codes end the session. Built with Node's own crypto, no library.
- **"Require two-step sign-in for everyone"** is a setting per hotel group in Settings > Security, changed only by the
  group's owner or general manager. Once on, each person sets it up at their next sign-in, and nobody can turn their own
  off. Off by default, so nothing changes for a hotel that does not use it.
- An admin can **reset** someone's two-step sign-in after a lost phone: their sessions end and they set it up again.
- The public demo opens without passwords, so two-step sign-in applies only when the demo runs with sign-in
  (`TYLL_PUBLIC_DEMO=off`).
- The authenticator secrets are kept in the server's account file, readable only by the server. A production install
  keeps them encrypted with a key held in a key management service.

## 3. Audit log

Settings > Security shows admins (owner, general manager, financial controller) one read-only log of their own group:

- sign-ins, failed attempts, lockouts, PIN unlocks, two-step sign-in changes and resets (`auth.json`);
- every step of every order: created, submitted, approved, rejected, sent (the orders' own history);
- approvals and decisions saved on the server, with the person and role (`records.audit`);
- price changes: ingredient prices, agreed catalogue prices and confirmed supplier price changes.

Roles are fixed in this demo's configuration (`lib/data/catalog.ts`), so there are no role changes to log. When role
editing is added, it writes to the same log.

## 4. Encryption and where data lives

- **In transit:** a hosted install runs behind HTTPS only. Settings > Security shows whether the page reached the server
  over HTTPS, reading the host proxy's standard headers (`X-Forwarded-Proto`, `Forwarded`, `X-Forwarded-Ssl`). The local
  link runs over plain HTTP and says so.
- **At rest:** Tyll does not encrypt its files itself; they are readable only by the server's account. They are encrypted
  at rest when the host encrypts its disk. The host states this with `TYLL_ENCRYPTION_AT_REST` (for example "AES-256,
  provider-managed disk"), and Settings > Security shows it as stated by the host; without it the panel says "Not
  stated". A production install uses a managed database with encryption at rest.
- **Data region:** set by the host with `TYLL_DATA_REGION` (for example "EU, Frankfurt"), shown in Settings > Security.
  The demo does not claim a region it has not been given.

## 5. A fully separate environment for a large client (not built)

Some groups will want their data on infrastructure no other client shares. The separation above is designed so this
is a deployment choice, not a rewrite:

- **What it is:** the same Tyll code, deployed as its own instance for one group: its own application servers, its own
  database (or database cluster), its own storage, encryption keys and backups, in the region the client chooses.
- **How it fits:** the instance holds one group only, so `guard()` still enters that group and every rule and test
  above still applies. Nothing in the screens changes.
- **What it needs:** infrastructure as code so each instance is built the same way; a release process that updates all
  instances together; per-instance monitoring and backups; single sign-on with the client's identity provider; and an
  agreed path for moving a group's existing data from the shared environment (export by `org_id`, import, verify,
  switch over).
- **Not built now.** It is listed in PHASE2.md.

## 6. Reporting a problem

Report suspected security problems to the Tyll team privately, not in a public issue.
