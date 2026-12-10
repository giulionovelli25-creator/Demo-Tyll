// Hotels: each hotel of a group side by side, for the regional manager. How far its rollout is, checked against the
// hotel's own records (nothing is ticked by hand, so a step done anywhere in Tyll shows here at once), and how many of
// its people use Tyll, by team. Use is simulated in this demo: a live hotel's comes from its sign-in record. It is
// counted by team, never by person, so it shows where to help and never who to blame.
import { OUTLETS, propertyById } from "../data/catalog";
import { allowedProperties, can } from "../domain/access";
import { defaultAuto } from "../domain/auto-order";
import type { User } from "../types";
import { rel } from "../util";
import { procurementOf } from "./procurement";
import { loadStore } from "./purchasing-store";

export type StepId = "hotel" | "till" | "suppliers" | "contracts" | "pars" | "auto" | "team";

export interface RolloutStep {
  id: StepId;
  label: string;
  done: boolean;
  /** What the records show, in a few words. */
  detail: string;
  /** When it was done, if the records keep it. Never invented: left out when they do not. */
  at?: string;
  /** Where the step is done, for the hotel in question. */
  href: string;
}

export interface TeamUse { team: string; accounts: number; active: number; activeBefore: number }

export interface HotelRollout {
  propertyId: string;
  steps: RolloutStep[];
  /** People who used Tyll in each of the last 8 weeks, oldest first: [active, accounts]. */
  weeks: { from: string; active: number; accounts: number }[];
  teams: TeamUse[];
  /** The rule's answer: on track, or what to help with first. */
  status: { ok: boolean; reason: string };
}

/** A team counts as using Tyll when this share of its accounts used it this week. */
export const TEAM_USE_TARGET = 0.6;

const TEAMS = ["Managers", "Purchasing and finance", "Kitchen", "Bar and service"] as const;

/**
 * Simulated use, by hotel: accounts per team, the hotel's weekly share of people active over 8 weeks (oldest first),
 * and how each team compares with the hotel's share. Berlin and Muscat are settled; Dubai's kitchen is behind.
 */
const USE: Record<string, { accounts: number[]; share: number[]; team: number[] }> = {
  "sol-ber": { accounts: [6, 3, 18, 20], share: [0.52, 0.61, 0.68, 0.72, 0.76, 0.78, 0.8, 0.82], team: [1.2, 1.2, 0.95, 0.95] },
  "sol-mct": { accounts: [5, 3, 14, 15], share: [0.4, 0.48, 0.55, 0.62, 0.66, 0.7, 0.72, 0.74], team: [1.25, 1.3, 0.95, 0.9] },
  "sol-dxb": { accounts: [7, 4, 22, 28], share: [0.12, 0.16, 0.22, 0.28, 0.33, 0.38, 0.42, 0.46], team: [1.6, 1.5, 0.55, 1.35] },
};

const activeOf = (accounts: number, share: number, factor: number) => Math.min(accounts, Math.round(accounts * Math.min(1, share * factor)));

function teamUseOf(propertyId: string) {
  const u = USE[propertyId];
  if (!u) return { weeks: [], teams: [] };
  const weeks = u.share.map((share, i) => {
    const active = u.accounts.reduce((t, a, k) => t + activeOf(a, share, u.team[k]), 0);
    return { from: rel(-7 * (u.share.length - 1 - i) - 6), active, accounts: u.accounts.reduce((t, a) => t + a, 0) };
  });
  const now = u.share[u.share.length - 1];
  const before = u.share[u.share.length - 5];
  const teams = TEAMS.map((team, k) => ({ team, accounts: u.accounts[k], active: activeOf(u.accounts[k], now, u.team[k]), activeBefore: activeOf(u.accounts[k], before, u.team[k]) }));
  return { weeks, teams };
}

const earliest = (dates: (string | undefined)[]) => dates.filter((d): d is string => !!d).sort()[0]?.slice(0, 10);

/** The rollout of one hotel, from its records. */
export function rolloutOf(propertyId: string): HotelRollout {
  const store = loadStore();
  const proc = procurementOf(store);
  const hotel = propertyById[propertyId];
  const outlets = OUTLETS.filter((o) => o.propertyId === propertyId);
  const approvals = (proc.approvals ?? []).filter((a) => a.level === "group" || a.propertyId === propertyId);
  const lines = proc.catalogue.filter((c) => c.propertyId === propertyId);
  const contracted = lines.filter((c) => (c.contracts ?? []).length > 0);
  const pars = proc.pars.filter((p) => p.propertyId === propertyId);
  const auto = (store.autoOrder ?? defaultAuto()).settings[propertyId];
  const { weeks, teams } = teamUseOf(propertyId);
  const thisWeek = weeks[weeks.length - 1];
  const teamsBehind = teams.filter((t) => t.active / t.accounts < TEAM_USE_TARGET);
  const steps: RolloutStep[] = [
    { id: "hotel", label: "Country, currency and VAT set", done: !!hotel.locale?.country, detail: hotel.locale?.country ? `${hotel.currency}, ${hotel.timeZone}` : "Not set yet", href: "/settings" },
    { id: "till", label: "Till sales arriving", done: outlets.length > 0, detail: `${outlets.length} ${outlets.length === 1 ? "outlet" : "outlets"}. Simulated till in this demo.`, href: "/money" },
    { id: "suppliers", label: "Approved suppliers chosen", done: approvals.length > 0, detail: approvals.length ? `${approvals.length} approved` : "None approved yet", at: earliest(approvals.map((a) => a.at)), href: "/forecast?tab=suppliers" },
    { id: "contracts", label: "Contract prices loaded", done: contracted.length > 0, detail: `${contracted.length} of ${lines.length} catalogue lines`, at: earliest(contracted.flatMap((c) => (c.contracts ?? []).map((x) => x.at))), href: "/forecast?tab=catalogue" },
    { id: "pars", label: "Par levels set", done: pars.length > 0, detail: pars.length ? `${pars.length} items` : "None set yet", href: "/forecast?tab=pars" },
    { id: "auto", label: "Automatic ordering", done: !!auto?.on, detail: auto?.on ? `Runs at ${auto.time}` : "Not switched on yet", ...(auto?.on && auto.changedAt ? { at: auto.changedAt.slice(0, 10) } : {}), href: "/forecast?tab=auto" },
    {
      id: "team", label: `Each team using Tyll weekly`, done: teams.length > 0 && teamsBehind.length === 0,
      detail: thisWeek ? `${thisWeek.active} of ${thisWeek.accounts} people this week${teamsBehind.length ? `; ${teamsBehind.length === 1 ? `${teamsBehind[0].team} below` : `${teamsBehind.length} teams below`} ${Math.round(TEAM_USE_TARGET * 100)}%` : ""}` : "No use recorded",
      href: "/group",
    },
  ];
  const todo = steps.filter((s) => !s.done);
  const status = { ok: todo.length === 0, reason: todo.length === 0 ? "On track" : `${todo.length} ${todo.length === 1 ? "step" : "steps"} to do` };
  return { propertyId, steps, weeks, teams, status };
}

/** Every hotel this person may see, for the regional manager only. Checked here, not only by hiding the page. */
export function groupRollout(user: User): { ok: true; hotels: HotelRollout[] } | { ok: false; status: number; error: string } {
  if (!can(user, "group.view")) return { ok: false, status: 403, error: "Hotels is for the regional manager." };
  return { ok: true, hotels: allowedProperties(user).map(rolloutOf) };
}
