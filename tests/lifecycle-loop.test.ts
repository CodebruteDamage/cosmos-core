import { describe, expect, it } from "vitest";
import { createCampaign } from "../../src/lifecycle/engine";
import { runLifecycleLoop } from "../../src/lifecycle/loop";
import type { Phase } from "../../src/lifecycle/types";

const criteria = {
  DISCOVERY: [{ id: "d", description: "discover" }],
  ARCHITECTURE: [{ id: "a", description: "architect" }],
  BUILD: [{ id: "b", description: "build" }],
  LOAD: [{ id: "l", description: "load" }],
  VALIDATION: [{ id: "v", description: "validate" }],
  RELEASE: [{ id: "r", description: "release" }],
  OPERATIONS: [{ id: "o", description: "operate" }],
  LIFECYCLE: [{ id: "x", description: "maintain" }]
} satisfies Record<Phase, { id: string; description: string }[]>;

function campaign() { return createCampaign("loop-test", ["approved-scope"], criteria); }
function evidence(phase: Phase, attempt: number) {
  const criterionId = criteria[phase][0].id;
  return { id: phase + "-" + attempt, criterionId, kind: "test", uri: "evidence://" + phase, verified: true, recordedAt: new Date().toISOString() };
}

describe("bounded autonomous lifecycle loop", () => {
  it("runs all phases until the campaign completes", async () => {
    let checkpoints = 0;
    const result = await runLifecycleLoop(campaign(), {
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
      executePhase: async (_campaign, phase) => ({
        evidence: [], blockers: [{ id: "blocked-" + phase, phase, severity: "HIGH", description: "needs authorized remediation", status: "OPEN" }]
      }),
      checkpoint: async () => {}, maxAttemptsPerPhase: 3
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.campaign.status).toBe("BLOCKED");
    expect(result.iterations).toBe(1);
  });

  it("rejects unbounded or invalid retry settings", async () => {
    await expect(runLifecycleLoop(campaign(), {
      executePhase: async () => ({ evidence: [] }), checkpoint: async () => {}, maxAttemptsPerPhase: 0
    })).rejects.toThrow("positive integer");
  });
});
