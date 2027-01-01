/**
 * WARP GATE integration boundary.
 *
 * WARP GATE remains the sole authorization authority. This module is only a
 * fail-closed client contract; it does not issue grants or implement policy.
 * A production adapter must authenticate the authority response and validate
 * its signature/provenance before returning a decision from requestAuthorization.
 */

export interface AuthorizationRequest {
  requestId: string;
  subject: string;
  action: string;
  resource: string;
  scope: readonly string[];
}

export interface AuthorizationDecision {
  decision: "ALLOW" | "DENY";
  authorizationId: string;
  requestId: string;
  subject: string;
  action: string;
  resource: string;
  issuedAt: string;
  expiresAt: string;
  policyVersion: string;
  reason?: string;
}

export interface WarpGateAuthority {
  /**
   * Must return null on unavailable, malformed, unauthenticated, or unverifiable
   * authority responses. Implementations must not manufacture ALLOW decisions.
   */
  requestAuthorization(request: AuthorizationRequest): Promise<AuthorizationDecision | null>;
}

export async function requireWarpGateAuthorization(
  authority: WarpGateAuthority,
  request: AuthorizationRequest,
  now = Date.now()
): Promise<AuthorizationDecision> {
  if (!request.requestId.trim() || !request.subject.trim() || !request.action.trim() ||
      !request.resource.trim() || request.scope.length === 0) {
    throw new Error("WARP GATE authorization request is incomplete");
  }

  let decision: AuthorizationDecision | null;
  try {
    decision = await authority.requestAuthorization(request);
  } catch {
    throw new Error("WARP GATE unavailable; authorization denied (fail closed)");
  }

  if (!decision) throw new Error("WARP GATE returned no verifiable decision; authorization denied");
  if (decision.decision !== "ALLOW") throw new Error(decision.reason || "WARP GATE denied authorization");
  if (!decision.authorizationId.trim() || !decision.policyVersion.trim()) {
    throw new Error("WARP GATE decision is missing its authorization or policy reference");
  }
  if (decision.requestId !== request.requestId || decision.subject !== request.subject ||
      decision.action !== request.action || decision.resource !== request.resource) {
    throw new Error("WARP GATE decision does not match the requested operation");
  }

  const issuedAt = Date.parse(decision.issuedAt);
  const expiresAt = Date.parse(decision.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
      issuedAt > now || expiresAt <= now || expiresAt <= issuedAt) {
    throw new Error("WARP GATE decision is invalid or expired");
  }
  return decision;
}
