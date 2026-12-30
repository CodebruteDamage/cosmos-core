/**
 * Policy decision orchestration.
 *
 * This service never treats request fields as identity proof. The identity
 * verifier is the only source of the subject used for policy evaluation.
 * Policy outcomes must be durably recorded before they are returned.
 */
import { appendPolicyAudit, type AuditDigestProvider, type AuditStore } from "./audit";
import { assertVerifiedIdentity, type IdentityVerifier } from "./identity";
import { evaluatePolicy, type PolicyResource, type PolicyRule, type RiskLevel } from "./policy-engine";

export interface DecisionRequest {
  credential: string;
  requestId: string;
  action: string;
  resource: PolicyResource;
  risk: RiskLevel;
}

export interface DecisionDependencies {
  identityVerifier: IdentityVerifier;
  rules: readonly PolicyRule[];
  auditStore: AuditStore;
  auditDigester: AuditDigestProvider;
  createEventId(): string;
  now(): Date;
}

export async function evaluateGovernedRequest(
  request: DecisionRequest,
  dependencies: DecisionDependencies
) {
  if (!request.credential.trim() || !request.requestId.trim() ||
      !request.action.trim() || !request.resource.id.trim()) {
    throw new Error("Governed request is incomplete");
  }

  let identity;
  try {
    identity = assertVerifiedIdentity(await dependencies.identityVerifier.verify(request.credential));
  } catch {
    throw new Error("Identity verification failed; authorization denied");
  }

  const evaluation = evaluatePolicy({
    subject: { id: identity.subjectId, authenticated: true, roles: identity.roles },
    action: request.action,
    resource: request.resource,
    risk: request.risk,
    rules: dependencies.rules
  });

  await appendPolicyAudit(dependencies.auditStore, dependencies.auditDigester, {
    eventId: dependencies.createEventId(),
    occurredAt: dependencies.now().toISOString(),
    requestId: request.requestId,
    subjectId: identity.subjectId,
    action: request.action,
    resourceId: request.resource.id,
    evaluation
  });

  return evaluation;
}
