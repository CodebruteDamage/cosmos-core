import { describe, expect, it } from "vitest";
import {
  assertTaskTransition,
  validateTaskOwnership,
  validateOwnershipTransfer,
  type LifecycleTaskOwnership
} from "../src/lifecycle/ownership";

const task: LifecycleTaskOwnership = {
  taskId: "HC-01",
  campaignId: "HOLY-CROSS-MAXX",
  phase: "BUILD",
  scope: ["runtime-neon-checkpoint"],
  accountableOwner: "HOLY_CROSS_MAXX",
  executionLead: "PRIMA_ENGINEERING",
  verifier: "INDEPENDENT_VALIDATION",
  authorizationAuthority: "WARP_GATE",
  evidenceRefs: ["ci://run/123"],
  status: "EXECUTING",
  revision: 4,
  transfers: []
};

describe("lifecycle task ownership", () => {
  it("accepts one accountable owner with a separate verifier", () => {
    expect(() => validateTaskOwnership(task, {
      requireIndependentVerifier: true,
      protectedOperation: true
    })).not.toThrow();
  });

  it("rejects executor self-verification", () => {
    expect(() => validateTaskOwnership({
      ...task,
      verifier: task.executionLead
    }, {
      requireIndependentVerifier: true,
      protectedOperation: true
    })).toThrow(/Independent verifier/);
  });

  it("rejects duplicate scope and evidence references", () => {
    expect(() => validateTaskOwnership({
      ...task,
      scope: ["same", "same"]
    }, {
      requireIndependentVerifier: true,
      protectedOperation: true
    })).toThrow(/scope/);
    expect(() => validateTaskOwnership({
      ...task,
      evidenceRefs: ["same", "same"]
    }, {
      requireIndependentVerifier: true,
      protectedOperation: true
    })).toThrow(/Evidence references/);
  });

  it("requires accepted, revision-ordered ownership transfer", () => {
    const updated = validateOwnershipTransfer(task, {
      fromOwner: "HOLY_CROSS_MAXX",
      toOwner: "COSMAXX",
      reason: "Lifecycle accountability reassignment",
      effectiveRevision: 5,
      acceptedByNewOwner: true,
      transferredAt: "2026-12-31T00:00:00.000Z"
    }, 5);
    expect(updated.accountableOwner).toBe("COSMAXX");
    expect(updated.revision).toBe(5);
    expect(updated.transfers).toHaveLength(1);
  });

  it("rejects protected transitions without WARP GATE authorization", () => {
    expect(() => assertTaskTransition("ASSIGNED", "AUTHORIZED", 0, false))
      .toThrow(/WARP GATE authorization/);
  });

  it("requires evidence before verification and acceptance", () => {
    expect(() => assertTaskTransition("EXECUTING", "VERIFYING", 0, true))
      .toThrow(/evidence/i);
    expect(() => assertTaskTransition("EXECUTING", "VERIFYING", 1, true))
      .not.toThrow();
  });

  it("rejects reopening a closed task", () => {
    expect(() => assertTaskTransition("CLOSED", "EXECUTING", 1, true))
      .toThrow(/Illegal lifecycle task transition/);
  });
});
