import { describe, expect, it } from "vitest";
import { createCampaign } from "../src/lifecycle/engine";
import { runHarnessedLifecycleLoop, type LoopHarness } from "../src/lifecycle/harness";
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

describe("six-layer loop harness", () => {
  it("schedules, generates, evaluates, remembers and optimizes each canonical phase", async () => {
    const calls: string[] = [];
    let instruction = "";
    const harness: LoopHarness = {
      async schedule(campaign, phase) {
        calls.push("schedule:" + phase);
        return { taskId: campaign.id + ":" + phase, phase, scope: campaign.scopeSnapshot };
      },
      async generate(_campaign, phase, _attempt, _task, instructions) {
        calls.push("generate:" + phase);
        instruction = instructions;
        return { evidence: [{ id: phase, criterionId: criteria[phase][0].id, kind: "test", uri: "evidence://" + phase, verified: true, recordedAt: new Date().toISOString() }] };
      },
      async evaluate(_campaign, phase, _task, result) {
        calls.push("evaluate:" + phase);
        return { grade: "PASS", acceptedEvidenceIds: result.evidence.map(item => item.id), verificationRef: "verify://" + phase, findings: [] };
      },
      async remember(_campaign, phase) {
        calls.push("remember:" + phase);
        return { memoryRef: "memory://" + phase };
      },
      async optimize(_campaign, phase) {
        calls.push("optimize:" + phase);
        return { revision: "v1:" + phase, instructions: "Improve after " + phase, rationale: "Use verified evaluation feedback" };
      }
    };

    const result = await runHarnessedLifecycleLoop(
      createCampaign("harness-test", ["approved-scope"], criteria),
      harness,
      { checkpoint: async () => {}, maxAttemptsPerPhase: 1 }
    );

    expect(result.status).toBe("COMPLETE");
    expect(calls).toHaveLength(40);
    expect(calls.slice(0, 5)).toEqual([
      "schedule:DISCOVERY", "generate:DISCOVERY", "evaluate:DISCOVERY",
      "remember:DISCOVERY", "optimize:DISCOVERY"
    ]);
    expect(instruction).toBe("Improve after OPERATIONS");
  });

  it("rejects scheduler scope expansion before generation", async () => {
    let generated = false;
    const harness: LoopHarness = {
      async schedule(_campaign, phase) { return { taskId: "bad", phase, scope: ["outside-scope"] }; },
      async generate() { generated = true; return { evidence: [] }; },
      async evaluate() { throw new Error("not reached"); },
      async remember() { throw new Error("not reached"); },
      async optimize() { throw new Error("not reached"); }
    };
    const result = await runHarnessedLifecycleLoop(
      createCampaign("scope-test", ["approved-scope"], criteria),
      harness,
      { checkpoint: async () => {}, maxAttemptsPerPhase: 1 }
    );
    expect(result.status).toBe("RETRY_EXHAUSTED");
    expect(generated).toBe(false);
  });

  it("rejects incomplete evaluator coverage", async () => {
    const harness: LoopHarness = {
      async schedule(campaign, phase) { return { taskId: "task", phase, scope: campaign.scopeSnapshot }; },
      async generate(_campaign, phase) {
        return { evidence: [{ id: "e1", criterionId: criteria[phase][0].id, kind: "test", uri: "evidence://1", verified: true, recordedAt: new Date().toISOString() }] };
      },
      async evaluate() { return { grade: "PASS", acceptedEvidenceIds: [], verificationRef: "verify://x", findings: [] }; },
      async remember() { return { memoryRef: "memory://x" }; },
      async optimize() { return { revision: "v1", instructions: "next", rationale: "feedback" }; }
    };
    const result = await runHarnessedLifecycleLoop(
      createCampaign("evaluation-test", ["approved-scope"], criteria),
      harness,
      { checkpoint: async () => {}, maxAttemptsPerPhase: 1 }
    );
    expect(result.status).toBe("RETRY_EXHAUSTED");
    expect(result.status === "COMPLETE" ? "" : result.reason).toContain("exactly the generated evidence");
  });
});
