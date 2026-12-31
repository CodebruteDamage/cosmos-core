import type { Campaign } from "../lifecycle/types";
import {
  requireWarpGateAuthorization,
  type AuthorizationDecision,
  type AuthorizationRequest,
  type WarpGateAuthority
} from "./warp-gate";

export interface RegisteredEngineAuthorizationRequest {
  requestId: string;
  subject: string;
  engineId: string;
  action: string;
  resource: string;
  scope: readonly string[];
}

/**
 * Authorize an action for an already-registered engine through the existing
 * WARP GATE authority boundary. This function never invokes the engine.
 */
export async function authorizeRegisteredEngineAction(
  campaign: Campaign,
  authority: WarpGateAuthority,
  request: RegisteredEngineAuthorizationRequest,
  now = Date.now()
): Promise<AuthorizationDecision> {
  if (!request || typeof request !== "object" ||
      [request.requestId, request.subject, request.engineId, request.action, request.resource].some(value => typeof value !== "string" || !value.trim()) ||
      !Array.isArray(request.scope) || request.scope.length === 0 ||
      request.scope.some(item => typeof item !== "string" || !item.trim()) ||
      new Set(request.scope).size !== request.scope.length) {
    throw new Error("Registered engine authorization request is incomplete or malformed");
  }
  if (campaign.scopeFrozen !== true) {
    throw new Error("Campaign scope is not frozen; engine authorization is blocked");
  }
  if (campaign.status !== "ACTIVE") {
    throw new Error(`Campaign is ${campaign.status}; engine authorization is blocked`);
  }
  if (!campaign.registeredEngines.some(engine => engine.id === request.engineId)) {
    throw new Error(`Engine is not registered to campaign: ${request.engineId}`);
  }
  if (!request.scope.length || request.scope.some(item => !campaign.scopeSnapshot.includes(item))) {
    throw new Error("Requested engine scope exceeds the frozen campaign scope");
  }

  const authorizationRequest: AuthorizationRequest = {
    requestId: request.requestId,
    subject: request.subject,
    action: request.action,
    resource: `${campaign.id}/${request.engineId}/${request.resource}`,
    scope: [campaign.id, request.engineId, ...request.scope]
  };
  return requireWarpGateAuthorization(authority, authorizationRequest, now);
}
