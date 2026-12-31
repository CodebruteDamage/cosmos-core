import { describe, expect, it } from "vitest";
import { evaluateGovernedRequest } from "../../src/governance/decision-service";
import type { AuditEvent, AuditStore } from "../../src/governance/audit";
import type { PolicyRule } from "../../src/governance/policy-engine";

const identity = {
  subjectId: "service:cosmos-core", roles: ["builder"], issuer: "https://identity.example",
  audience: ["cosmos-core"], issuedAt: 1_798_640_000, expiresAt: 1_798_800_000,
  verificationId: "verified-1"
};
const rule: PolicyRule = {
  id: "build-dev", version: "1", effect: "ALLOW",
  subjects: [identity.subjectId], actions: ["BUILD"], resources: ["campaign:dev-1"],
  maximumRisk: "MEDIUM"
};
function store(fail = false): AuditStore & { events: AuditEvent[] } {
  const events: AuditEvent[] = [];
  return { events, getLatestDigest: async () => null, append: async event => {
    if (fail) throw new Error("audit unavailable");
    events.push(event);
  }};
}
const request = {
  credential: "opaque-credential", requestId: "req-1", action: "BUILD",
  resource: { id: "campaign:dev-1", classification: "INTERNAL" as const }, risk: "LOW" as const
};
type TestDependencies = Omit<Parameters<typeof evaluateGovernedRequest>[1], "auditStore"> & {
  auditStore: AuditStore & { events: AuditEvent[] };
};

function dependencies(overrides: Partial<TestDependencies> = {}): TestDependencies {
  return {
    identityVerifier: { verify: async () => identity },
    rules: [rule], auditStore: store(), auditDigester: { digest: async () => "digest-1" },
    createEventId: () => "event-1", now: () => new Date("2026-12-31T12:00:00Z"),
    ...overrides
  };
}

describe("governed decision orchestration", () => {
  it("derives the policy subject from the verified identity and audits before returning", async () => {
    const deps = dependencies();
    const result = await evaluateGovernedRequest(request, deps);
    expect(result.effect).toBe("ALLOW");
    expect(deps.auditStore.events).toHaveLength(1);
    expect(deps.auditStore.events[0].subjectId).toBe(identity.subjectId);
  });

  it("denies when identity verification fails", async () => {
    await expect(evaluateGovernedRequest(request, dependencies({
      identityVerifier: { verify: async () => null }
    }))).rejects.toThrow("Identity verification failed");
  });

  it("does not return an allow decision when audit persistence fails", async () => {
    await expect(evaluateGovernedRequest(request, dependencies({ auditStore: store(true) })))
      .rejects.toThrow("audit unavailable");
  });

  it("records default-deny policy outcomes", async () => {
    const deps = dependencies({ rules: [] });
    const result = await evaluateGovernedRequest(request, deps);
    expect(result.effect).toBe("DENY");
    expect(deps.auditStore.events[0].effect).toBe("DENY");
  });
});
