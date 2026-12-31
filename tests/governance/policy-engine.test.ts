import { describe, expect, it } from "vitest";
import { evaluatePolicy, type PolicyRule } from "../../src/governance/policy-engine";

const subject = { id: "service:cosmos-core", authenticated: true, roles: ["builder"] };
const resource = { id: "campaign:dev-1", classification: "INTERNAL" as const };
const allowRule: PolicyRule = {
  id: "policy-build-dev",
  version: "1.0.0",
  effect: "ALLOW",
  subjects: ["service:cosmos-core"],
  actions: ["BUILD"],
  resources: ["campaign:dev-1"],
  maximumRisk: "MEDIUM"
};

describe("WARP GATE policy evaluator", () => {
  it("allows an exact authenticated match within the risk ceiling", () => {
    expect(evaluatePolicy({ subject, action: "BUILD", resource, risk: "MEDIUM", rules: [allowRule] }))
      .toMatchObject({ effect: "ALLOW", matchedRuleId: "policy-build-dev" });
  });

  it("denies by default when no rule matches", () => {
    expect(evaluatePolicy({ subject, action: "RELEASE", resource, risk: "LOW", rules: [allowRule] }).effect)
      .toBe("DENY");
  });

  it("denies unauthenticated identities", () => {
    expect(evaluatePolicy({
      subject: { ...subject, authenticated: false }, action: "BUILD", resource, risk: "LOW", rules: [allowRule]
    }).effect).toBe("DENY");
  });

  it("denies when requested risk exceeds the rule ceiling", () => {
    expect(evaluatePolicy({ subject, action: "BUILD", resource, risk: "HIGH", rules: [allowRule] }).effect)
      .toBe("DENY");
  });

  it("gives explicit deny precedence over allow", () => {
    const deny: PolicyRule = { ...allowRule, id: "policy-deny", effect: "DENY" };
    expect(evaluatePolicy({ subject, action: "BUILD", resource, risk: "LOW", rules: [allowRule, deny] }))
      .toMatchObject({ effect: "DENY", matchedRuleId: "policy-deny" });
  });

  it("requires approval when a matching rule requests it", () => {
    const approval: PolicyRule = { ...allowRule, id: "policy-approval", effect: "REQUIRE_APPROVAL" };
    expect(evaluatePolicy({ subject, action: "BUILD", resource, risk: "LOW", rules: [approval] }).effect)
      .toBe("REQUIRE_APPROVAL");
  });

  it("denies malformed runtime policy instead of partially evaluating it", () => {
    const malformed = { ...allowRule, maximumRisk: "EXTREME" };
    expect(evaluatePolicy({
      subject, action: "BUILD", resource, risk: "LOW", rules: [malformed as unknown as PolicyRule]
    })).toMatchObject({ effect: "DENY", reason: "Policy configuration is malformed" });
  });

  it("denies malformed runtime identity claims", () => {
    expect(evaluatePolicy({
      subject: { ...subject, roles: [7] } as unknown as typeof subject,
      action: "BUILD", resource, risk: "LOW", rules: [allowRule]
    }).effect).toBe("DENY");
  });
});
