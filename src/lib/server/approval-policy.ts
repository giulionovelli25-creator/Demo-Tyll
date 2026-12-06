// Approval limits per hotel: the demo's defaults (APPROVAL_POLICY), changed on screen by the financial controller or the
// general manager (Settings, Purchasing). A change applies to every approval step taken after it; an order already waiting
// at a step stays there until that step is decided.
import { APPROVAL_POLICY, type ApprovalPolicy } from "../data/purchasing-rules";
import { approvalStepsFor, type ApprovalStep } from "../domain/procurement";
import { loadStore, type Shape } from "./purchasing-store";

export function approvalPolicyFor(propertyId: string, s?: Shape): ApprovalPolicy {
  const base = APPROVAL_POLICY[propertyId];
  const set = (s ?? loadStore()).procurement?.settings?.[propertyId]?.limits;
  return set && base ? { ...base, accountingAbove: set.accountingAbove, fnbAbove: set.fnbAbove, managerAbove: set.managerAbove } : base;
}

export const approvalStepsAt = (propertyId: string, total: number, s?: Shape): ApprovalStep[] => approvalStepsFor(total, approvalPolicyFor(propertyId, s));

const ORDER: ApprovalStep[] = ["purchasing", "accounting", "fnb", "manager"];
/** The step after this one under today's limits, or approved. Never goes back to an earlier step, even if a limit moved. */
export function stepAfter(propertyId: string, total: number, stage: ApprovalStep, s?: Shape): ApprovalStep | "approved" {
  return approvalStepsAt(propertyId, total, s).find((x) => ORDER.indexOf(x) > ORDER.indexOf(stage)) ?? "approved";
}
