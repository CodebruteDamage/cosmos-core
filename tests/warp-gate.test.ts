import { describe, expect, it } from "vitest";
import { requireWarpGateAuthorization, type AuthorizationRequest, type WarpGateAuthority } from "../src/governance/warp-gate";

const request: AuthorizationRequest = {
  requestId: "req-1", subject: "cosmos-core", action: "BUILD", resource: "campaign/c1", scope: ["core-baseline"]
};

function allowAuthority(): WarpGateAuthority {
  return {
    requestAuthorization: async input => ({
      decision: "ALLOW", authorizationId: "auth-1", requestId: input.requestId,
      subject: input.subject, action: input.action, resource: input.resource,
      issuedAt: "2026-12-31T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
      policyVersion: "warp-gate-contract-test"
    })
  };
}

describe("WARP GATE integration boundary", () => {
  it("accepts a matching, current authority decision", async () => {
    await expect(requireWarpGateAuthorization(allowAuthority(), request, Date.parse("2026-12-31T12:00:00Z"))).resolves.toMatchObject({
      decision: "ALLOW", authorizationId: "auth-1"
    });
  });

  it("fails closed when the authority is unavailable", async () => {
    const unavailable: WarpGateAuthority = { requestAuthorization: async () => { throw new Error("offline"); } };
    await expect(requireWarpGateAuthorization(unavailable, request)).rejects.toThrow("fail closed");
  });

  it("rejects a missing decision", async () => {
    const missing: WarpGateAuthority = { requestAuthorization: async () => null };
    await expect(requireWarpGateAuthorization(missing, request)).rejects.toThrow("no verifiable decision");
  });

  it("rejects a decision for a different action", async () => {
    const mismatched: WarpGateAuthority = {
      requestAuthorization: async input => ({
        decision: "ALLOW", authorizationId: "auth-2", requestId: input.requestId,
        subject: input.subject, action: "RELEASE", resource: input.resource,
        issuedAt: "2026-12-31T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
        policyVersion: "warp-gate-contract-test"
      })
    };
    await expect(requireWarpGateAuthorization(mismatched, request, Date.parse("2026-12-31T12:00:00Z"))).rejects.toThrow("does not match");
  });

  it("rejects expired decisions", async () => {
    await expect(requireWarpGateAuthorization(allowAuthority(), request, Date.parse("2027-01-02T00:00:00Z"))).rejects.toThrow("expired");
  });

  it("rejects incomplete requests", async () => {
    await expect(requireWarpGateAuthorization(allowAuthority(), { ...request, scope: [] })).rejects.toThrow("incomplete");
  });
});
