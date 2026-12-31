import { describe, expect, it } from "vitest";
import { evaluateGreenCard } from "../src/qualification/green-card";

const criteria = [
  { id: "build", description: "Approved implementation exists", mandatory: true, requiredEvidenceKinds: ["implementation", "test"], minimumEvidenceCount: 2 },
  { id: "docs", description: "Documentation is complete", mandatory: false, requiredEvidenceKinds: ["documentation"], minimumEvidenceCount: 1 }
];
const proof = [
  { id: "proof-1", criterionId: "build", kind: "implementation", uri: "evidence://build/1", verified: true, implementationEvidence: true, verificationRef: "verification://build/1", recordedAt: "2026-12-31T00:00:00.000Z" },
  { id: "proof-2", criterionId: "build", kind: "test", uri: "evidence://build/2", verified: true, implementationEvidence: true, verificationRef: "verification://build/2", recordedAt: "2026-12-31T00:01:00.000Z" }
];

describe("Green Card qualification", () => {
  it("returns AMBER when mandatory implementation evidence is missing", () => {
    expect(evaluateGreenCard({ criteria, evidence: [], criticalGovernanceFailure: false }).status).toBe("AMBER");
  });
  it("returns GREEN when all mandatory evidence requirements are met", () => {
    expect(evaluateGreenCard({ criteria, evidence: proof, criticalGovernanceFailure: false }).status).toBe("GREEN");
  });
  it("returns AMBER when a required evidence kind is missing", () => {
    expect(evaluateGreenCard({ criteria, evidence: [proof[0]], criticalGovernanceFailure: false }).status).toBe("AMBER");
  });
  it("returns AMBER when the minimum evidence count is not met", () => {
    expect(evaluateGreenCard({ criteria, evidence: [proof[0]], criticalGovernanceFailure: false }).gates[0].state).toBe("PENDING");
  });
  it("returns RED for a failed mandatory gate", () => {
    expect(evaluateGreenCard({ criteria, evidence: proof, failedCriterionIds: ["build"], criticalGovernanceFailure: false }).status).toBe("RED");
  });
  it("returns RED for a critical governance failure", () => {
    expect(evaluateGreenCard({ criteria, evidence: proof, criticalGovernanceFailure: true }).status).toBe("RED");
  });
  it("rejects empty criteria and criteria without mandatory gates", () => {
    expect(() => evaluateGreenCard({ criteria: [], evidence: [], criticalGovernanceFailure: false })).toThrow(/at least one criterion/);
    expect(() => evaluateGreenCard({ criteria: [{ ...criteria[1] }], evidence: [], criticalGovernanceFailure: false })).toThrow(/at least one criterion/);
  });
  it("rejects mandatory criteria without evidence-kind requirements", () => {
    expect(() => evaluateGreenCard({ criteria: [{ ...criteria[0], requiredEvidenceKinds: [] }], evidence: [], criticalGovernanceFailure: false })).toThrow(/required evidence kinds/);
  });
  it("rejects evidence that references an unknown criterion", () => {
    expect(() => evaluateGreenCard({ criteria, evidence: [{ ...proof[0], criterionId: "unknown" }], criticalGovernanceFailure: false })).toThrow(/unknown criterion/);
  });
});
