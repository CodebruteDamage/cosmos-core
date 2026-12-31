import type { Phase } from "./types";

export type LifecycleTaskStatus =
  | "QUEUED" | "ASSIGNED" | "AUTHORIZED" | "EXECUTING"
  | "VERIFYING" | "ACCEPTED" | "CLOSED" | "BLOCKED" | "REJECTED";

export interface OwnershipTransfer {
  fromOwner: string;
  toOwner: string;
  reason: string;
  effectiveRevision: number;
  authorizationRef?: string;
  acceptedByNewOwner: boolean;
  transferredAt: string;
}

export interface LifecycleTaskOwnership {
  taskId: string;
  campaignId: string;
  phase: Phase;
  scope: readonly string[];
  accountableOwner: string;
  executionLead: string;
  verifier: string | null;
  authorizationAuthority: "WARP_GATE";
  evidenceRefs: readonly string[];
  status: LifecycleTaskStatus;
  revision: number;
  transfers: readonly OwnershipTransfer[];
}

export interface OwnershipPolicy {
  requireIndependentVerifier: boolean;
  protectedOperation: boolean;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Fail-closed validation for lifecycle task ownership and authority separation. */
export function validateTaskOwnership(
  task: LifecycleTaskOwnership,
  policy: OwnershipPolicy
): void {
  if (!nonEmpty(task.taskId) || !nonEmpty(task.campaignId) ||
      !nonEmpty(task.accountableOwner) || !nonEmpty(task.executionLead)) {
    throw new Error("Task identity, accountable owner, and execution lead are mandatory");
  }
  if (!Number.isSafeInteger(task.revision) || task.revision < 0) {
    throw new Error("Task revision must be a non-negative safe integer");
  }
  if (!Array.isArray(task.scope) || task.scope.length === 0 ||
      task.scope.some(item => !nonEmpty(item)) ||
      new Set(task.scope).size !== task.scope.length) {
    throw new Error("Task scope must be non-empty and contain no duplicate entries");
  }
  if (task.authorizationAuthority !== "WARP_GATE") {
    throw new Error("WARP GATE is the exclusive authorization authority");
  }
  if ((policy.requireIndependentVerifier || task.status === "VERIFYING" ||
       task.status === "ACCEPTED" || task.status === "CLOSED") &&
      (!nonEmpty(task.verifier) || task.verifier === task.executionLead ||
       task.verifier === task.accountableOwner)) {
    throw new Error("Independent verifier must be assigned and separate from owner and executor");
  }
  if (policy.protectedOperation &&
      (task.status === "AUTHORIZED" || task.status === "EXECUTING" ||
       task.status === "VERIFYING" || task.status === "ACCEPTED" || task.status === "CLOSED") &&
      task.authorizationAuthority !== "WARP_GATE") {
    throw new Error("Protected task cannot advance without WARP GATE authorization");
  }
  const seen = new Set<string>();
  for (const ref of task.evidenceRefs) {
    if (!nonEmpty(ref) || seen.has(ref)) throw new Error("Evidence references must be unique and non-empty");
    seen.add(ref);
  }
  let lastRevision = -1;
  for (const transfer of task.transfers) {
    if (!nonEmpty(transfer.fromOwner) || !nonEmpty(transfer.toOwner) ||
        transfer.fromOwner === transfer.toOwner || !nonEmpty(transfer.reason) ||
        !Number.isSafeInteger(transfer.effectiveRevision) ||
        transfer.effectiveRevision <= lastRevision ||
        !Number.isFinite(Date.parse(transfer.transferredAt)) ||
        transfer.acceptedByNewOwner !== true) {
      throw new Error("Ownership transfer is incomplete, unaccepted, or not revision ordered");
    }
    if (transfer.authorizationRef !== undefined && !nonEmpty(transfer.authorizationRef)) {
      throw new Error("Ownership transfer authorization reference cannot be blank");
    }
    lastRevision = transfer.effectiveRevision;
  }
}

/** Validate a proposed transfer without mutating the authoritative task record. */
export function validateOwnershipTransfer(
  current: LifecycleTaskOwnership,
  transfer: OwnershipTransfer,
  nextRevision: number
): LifecycleTaskOwnership {
  if (transfer.fromOwner !== current.accountableOwner ||
      transfer.effectiveRevision !== nextRevision ||
      nextRevision !== current.revision + 1 ||
      transfer.acceptedByNewOwner !== true) {
    throw new Error("Ownership transfer must be accepted and use the next task revision");
  }
  const updated: LifecycleTaskOwnership = {
    ...current,
    accountableOwner: transfer.toOwner,
    revision: nextRevision,
    transfers: [...current.transfers, transfer]
  };
  validateTaskOwnership(updated, {
    requireIndependentVerifier: current.verifier !== null,
    protectedOperation: current.status !== "QUEUED" && current.status !== "ASSIGNED"
  });
  return updated;
}

/** Only explicit lifecycle gates may advance; blocked/rejected tasks cannot be silently accepted. */
export function assertTaskTransition(
  from: LifecycleTaskStatus,
  to: LifecycleTaskStatus,
  evidenceCount: number,
  hasAuthorization: boolean
): void {
  const allowed: Record<LifecycleTaskStatus, readonly LifecycleTaskStatus[]> = {
    QUEUED: ["ASSIGNED", "REJECTED"],
    ASSIGNED: ["AUTHORIZED", "BLOCKED", "REJECTED"],
    AUTHORIZED: ["EXECUTING", "BLOCKED", "REJECTED"],
    EXECUTING: ["VERIFYING", "BLOCKED", "REJECTED"],
    VERIFYING: ["ACCEPTED", "EXECUTING", "BLOCKED", "REJECTED"],
    ACCEPTED: ["CLOSED"],
    CLOSED: [],
    BLOCKED: ["ASSIGNED", "REJECTED"],
    REJECTED: []
  };
  if (!allowed[from].includes(to)) throw new Error(`Illegal lifecycle task transition: ${from} -> ${to}`);
  if (["AUTHORIZED", "EXECUTING", "VERIFYING", "ACCEPTED", "CLOSED"].includes(to) && !hasAuthorization) {
    throw new Error("WARP GATE authorization is required for protected lifecycle progression");
  }
  if ((to === "VERIFYING" || to === "ACCEPTED" || to === "CLOSED") && evidenceCount < 1) {
    throw new Error("Traceable evidence is required before verification and acceptance");
  }
}
