import { describe, expect, it } from "vitest";
import { createCampaign, registerCampaignEngine } from "../src/lifecycle/engine";
import { loadEngineRegistry } from "../src/registry/engine-registry";
import {
  authorizeRegisteredEngineAction,
  type RegisteredEngineAuthorizationRequest
} from "../src/governance/engine-authorization";
import type { AuthorizationRequest, WarpGateAuthority } from "../src/governance/warp-gate";
import type { Phase } from "../src/lifecycle/types";

const criteria = {
  DISCOVERY: [{ id: "D", description: "Discovery" }],
  ARCHITECTURE: [{ id: "A", description: "Architecture" }],
  BUILD: [{ id: "B", description: "Build" }],
  LOAD: [{ id: "L", description: "Load" }],
  VALIDATION: [{ id: "V", description: "Validation" }],
  RELEASE: [{ id: "R", description: "Release" }],
  OPERATIONS: [{ id: "O", description: "Operations" }],
  LIFECYCLE: [{ id: "LC", description: "Lifecycle" }]
} satisfies Record<Phase, { id: string; description: string }[]>;

const registry = loadEngineRegistry({
  registry_version: "1.0.0",
  registry_id: "AUTHORIZATION_TEST",
  engines: [{
    id: "ENGINE_A", name: "Engine A", icon: "cpu", kind: "test",
    status: "prototype", responsibility: "Test authorization boundary.",
    features: ["Test"], evidence: ["tests/engine-authorization.test.ts"], dependencies: []
  }]
});
const request: RegisteredEngineAuthorizationRequest = {
  requestId: "req-1", subject: "verified-subject", engineId: "ENGINE_A",
  action: "RUN_TASK", resource: "task-1", scope: ["approved-task"]
};
function allowAuthority(): WarpGateAuthority {
  return {
    requestAuthorization: async (input: AuthorizationRequest) => ({
      decision: "ALLOW", authorizationId: "auth-1", requestId: input.requestId,
      subject: input.subject, action: input.action, resource: input.resource,
      issuedAt: "2027-01-01T00:00:00.000Z", expiresAt: "2027-01-01T01:00:00.000Z",
      policyVersion: "test-policy"
    })
  };
}

describe("registered engine WARP GATE integration", () => {
  const campaign = registerCampaignEngine(
    createCampaign("campaign-1", ["approved-task"], criteria), registry, "ENGINE_A"
  );

  it("routes registered engine authorization through WARP GATE", async () => {
    const decision = await authorizeRegisteredEngineAction(
      campaign, allowAuthority(), request, Date.parse("2027-01-01T00:30:00.000Z")
    );
    expect(decision.decision).toBe("ALLOW");
    expect(decision.resource).toBe("campaign-1/ENGINE_A/task-1");
  });

  it("rejects an engine that is not registered to the campaign", async () => {
    await expect(authorizeRegisteredEngineAction(
      campaign, allowAuthority(), { ...request, engineId: "UNKNOWN" }
    )).rejects.toThrow("not registered");
  });

  it("rejects scope expansion before contacting WARP GATE", async () => {
    let called = false;
    const authority: WarpGateAuthority = {
      requestAuthorization: async () => { called = true; return null; }
    };
    await expect(authorizeRegisteredEngineAction(
      campaign, authority, { ...request, scope: ["outside-scope"] }
    )).rejects.toThrow("exceeds the frozen campaign scope");
    expect(called).toBe(false);
  });

  it("fails closed when WARP GATE is unavailable", async () => {
    const unavailable: WarpGateAuthority = {
      requestAuthorization: async () => { throw new Error("offline"); }
    };
    await expect(authorizeRegisteredEngineAction(campaign, unavailable, request))
      .rejects.toThrow("fail closed");
  });

  it("rejects an expired authority decision", async () => {
    await expect(authorizeRegisteredEngineAction(
      campaign, allowAuthority(), request, Date.parse("2027-01-02T00:00:00.000Z")
    )).rejects.toThrow("expired");
  });

  it("blocks authorization for a blocked campaign", async () => {
    const blocked = { ...campaign, status: "BLOCKED" as const };
    await expect(authorizeRegisteredEngineAction(blocked, allowAuthority(), request))
      .rejects.toThrow("authorization is blocked");
  });

  it("rejects malformed authorization requests and unfrozen campaign scope", async () => {
    await expect(authorizeRegisteredEngineAction(
      campaign, allowAuthority(), { ...request, scope: [] }
    )).rejects.toThrow("incomplete or malformed");
    await expect(authorizeRegisteredEngineAction(
      { ...campaign, scopeFrozen: false }, allowAuthority(), request
    )).rejects.toThrow("scope is not frozen");
  });

});
