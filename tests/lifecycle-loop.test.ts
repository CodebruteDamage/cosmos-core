import { describe, expect, it } from "vitest";
import { createCampaign } from "../src/lifecycle/engine";
import { runLifecycleLoop } from "../src/lifecycle/loop";
import type { AuthorizationRequest, WarpGateAuthority } from "../src/governance/warp-gate";
import type { Phase } from "../src/lifecycle/types";

const criteria: Record<Phase, { id: string; description: string }[]> = {
  DISCOVERY: [{ id: "d", description: "discover" }],
  ARCHITECTURE: [{ id: "a", description: "architect" }],
  BUILD: [{ id: "b", description: "build" }],
  LOAD: [{ id: "l", description: "load" }],
  VALIDATION: [{ id: "v", description: "validate" }],
  RELEASE: [{ id: "r", description: "release" }],
  OPERATIONS: [{ id: "o", description: "operate" }],
  LIFECYCLE: [{ id: "x", description: "maintain" }]
};

function campaign() { return createCampaign("loop-test", ["approved-scope"], criteria); }

function allowAuthority(): WarpGateAuthority {
  return {
    requestAuthorization: async (request: AuthorizationRequest) => ({
      decision: "ALLOW",
      authorizationId: "test-auth-" + request.requestId,
      requestId: request.requestId,
      subject: request.subject,
      action: request.action,
      resource: request.resource,
      issuedAt: new Date(Date.now() - 1_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      policyVersion: "test-policy-v1"
    })
  };
}
function evidence(phase: Phase, attempt: number) {
  const criterionId = criteria[phase][0].id;
  return { id: phase + "-" + attempt, criterionId, kind: "test", uri: "evidence://" + phase, verified: true, recordedAt: new Date().toISOString() };
}

describe("bounded autonomous lifecycle loop", () => {
  it("runs all phases until the campaign completes", async () => {
    let checkpoints = 0;
    const result = await runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async (_campaign, phase, attempt) => ({ evidence: [evidence(phase, attempt)] }),
      checkpoint: async () => { checkpoints += 1; }, maxAttemptsPerPhase: 2
    });
    expect(result.status).toBe("COMPLETE");
    expect(result.campaign.currentPhase).toBe("LIFECYCLE");
    expect(checkpoints).toBeGreaterThan(8);
    expect(result.iterations).toBe(8);
  });

  it("retries a failed phase within its configured bound", async () => {
    let calls = 0;
    const result = await runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async (_campaign, phase, attempt) => {
        calls += 1;
        if (attempt === 1) throw new Error("temporary failure");
        return { evidence: [evidence(phase, attempt)] };
      },
      checkpoint: async () => {}, maxAttemptsPerPhase: 2
    });
    expect(result.status).toBe("COMPLETE");
    expect(calls).toBe(16);
  });

  it("stops on blockers rather than auto-resolving them", async () => {
    const result = await runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async (_campaign, phase) => ({
        evidence: [], blockers: [{ id: "blocked-" + phase, phase, severity: "HIGH", description: "needs authorized remediation", status: "OPEN" }]
      }),
      checkpoint: async () => {}, maxAttemptsPerPhase: 3
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.campaign.status).toBe("BLOCKED");
    expect(result.iterations).toBe(1);
  });

  it("stops immediately on malformed executor output without retrying", async () => {
    let calls = 0;
    const result = await runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async () => { calls += 1; return { evidence: [null] } as never; },
      checkpoint: async () => {}, maxAttemptsPerPhase: 3
    });
    expect(result.status).toBe("RETRY_EXHAUSTED");
    expect(result.status === "COMPLETE" ? "" : result.reason).toContain("malformed evidence");
    expect(calls).toBe(1);
  });

  it("does not silently accept conflicting duplicate evidence IDs", async () => {
    const result = await runLifecycleLoop(campaign(), {
      executePhase: async (_campaign, phase) => ({
        evidence: [
          { ...evidence(phase, 1), id: "same" },
          { ...evidence(phase, 1), id: "same", uri: "evidence://conflict" }
        ]
      }),
      checkpoint: async () => {}, maxAttemptsPerPhase: 2
    });
    expect(result.status).toBe("RETRY_EXHAUSTED");
    expect(result.status === "COMPLETE" ? "" : result.reason).toContain("Conflicting duplicate evidence ID");
  });

  it("passes an abort signal to the executor and stops after timeout", async () => {
    let receivedSignal: AbortSignal | undefined;
    const result = await runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async (_campaign, _phase, _attempt, signal) => {
        receivedSignal = signal;
        return await new Promise(() => {});
      },
      checkpoint: async () => {}, maxAttemptsPerPhase: 1, timeoutMs: 5
    });
    expect(result.status).toBe("RETRY_EXHAUSTED");
    expect(result.status === "COMPLETE" ? "" : result.reason).toContain("timed out");
    expect(receivedSignal?.aborted).toBe(true);
  });

  it("does not invoke the phase executor when WARP GATE denies authorization", async () => {
    let calls = 0;
    const denied: WarpGateAuthority = {
      requestAuthorization: async request => ({
        decision: "DENY",
        authorizationId: "deny-1",
        requestId: request.requestId,
        subject: request.subject,
        action: request.action,
        resource: request.resource,
        issuedAt: new Date(Date.now() - 1_000).toISOString(),
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        policyVersion: "test-policy-v1",
        reason: "policy denied"
      })
    };
    const result = await runLifecycleLoop(campaign(), {
      authority: denied,
      subject: "test-runner",
      executePhase: async () => { calls += 1; return { evidence: [] }; },
      checkpoint: async () => {},
      maxAttemptsPerPhase: 2
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.status === "COMPLETE" ? "" : result.reason).toContain("policy denied");
    expect(calls).toBe(0);
  });

  it("rejects invalid retry and timeout settings", async () => {
    await expect(runLifecycleLoop(campaign(), {
      authority: allowAuthority(), subject: "test-runner",
      executePhase: async () => ({ evidence: [] }), checkpoint: async () => {}, maxAttemptsPerPhase: 0
    })).rejects.toThrow("positive integer");
  });
});
