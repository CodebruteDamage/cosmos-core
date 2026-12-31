import { describe, expect, it } from "vitest";
import { evaluateGreenCard } from "../src/qualification/green-card";

const criteria = [
  { id: "build", description: "Approved implementation exists", mandatory: true },
  { id: "docs", description: "Documentation is complete", mandatory: false }
];
const proof = {
  id: "proof-1", criterionId: "build", uri: "evidence://build/1",
  verified: true, implementationEvidence: true, recordedAt: "2026-12-31T00:00:00.000Z"
};

describe("Green Card qualification", () => {
  it("returns AMBER when mandatory implementation evidence is missing", () => {
    expect(evaluateGreenCard({ criteria, evidence: [], criticalGovernanceFailure: false }).status).toBe("AMBER");
  });
  it("returns GREEN when all mandatory gates have verified implementation evidence", () => {
    expect(evaluateGreenCard({ criteria, evidence: [proof], criticalGovernanceFailure: false }).status).toBe("GREEN");
  });
  it("returns RED for a failed mandatory gate", () => {
    expect(evaluateGreenCard({ criteria, evidence: [proof], failedCriterionIds: ["build"], criticalGovernanceFailure: false }).status).toBe("RED");
  });
  it("returns RED for a critical governance failure", () => {
    expect(evaluateGreenCard({ criteria, evidence: [proof], criticalGovernanceFailure: true }).status).toBe("RED");
  });
  it("rejects evidence that references an unknown criterion", () => {
    expect(() => evaluateGreenCard({ criteria, evidence: [{ ...proof, criterionId: "unknown" }], criticalGovernanceFailure: false })).toThrow(/unknown criterion/);
  });
});
