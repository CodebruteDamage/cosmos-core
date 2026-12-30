/**
 * WARP GATE audit contracts and fail-closed decision recording.
 *
 * Storage and digest implementations are injected adapters. This module does
 * not claim durable or tamper-proof persistence until those adapters are
 * implemented and independently verified.
 */

import type { PolicyEvaluation } from "./policy-engine";

export interface AuditEvent {
  eventId: string;
  occurredAt: string;
  requestId: string;
  subjectId: string;
  action: string;
  resourceId: string;
  effect: PolicyEvaluation["effect"];
  reason: string;
  policyId?: string;
  policyVersion?: string;
  previousEventDigest: string | null;
  eventDigest: string;
}

export interface AuditStore {
  getLatestDigest(): Promise<string | null>;
  append(event: AuditEvent): Promise<void>;
}

export interface AuditDigestProvider {
  /** Must use a cryptographic digest over a canonical serialization. */
  digest(canonicalEvent: Omit<AuditEvent, "eventDigest">): Promise<string>;
}

export interface AuditEventInput {
  eventId: string;
  occurredAt: string;
  requestId: string;
  subjectId: string;
  action: string;
  resourceId: string;
  evaluation: PolicyEvaluation;
}

/**
 * Records every policy outcome. Any digest or storage failure throws so the
 * caller can prevent protected execution rather than proceed without an audit.
 */
export async function appendPolicyAudit(
  store: AuditStore,
  digester: AuditDigestProvider,
  input: AuditEventInput
): Promise<AuditEvent> {
  if (
    !input.eventId.trim() ||
    !input.requestId.trim() ||
    !input.subjectId.trim() ||
    !input.action.trim() ||
    !input.resourceId.trim() ||
    !Number.isFinite(Date.parse(input.occurredAt))
  ) {
    throw new Error("WARP GATE audit event is incomplete");
  }

  const previousEventDigest = await store.getLatestDigest();
  const unsignedEvent: Omit<AuditEvent, "eventDigest"> = {
    eventId: input.eventId,
    occurredAt: input.occurredAt,
    requestId: input.requestId,
    subjectId: input.subjectId,
    action: input.action,
    resourceId: input.resourceId,
    effect: input.evaluation.effect,
    reason: input.evaluation.reason,
    ...(input.evaluation.matchedRuleId ? { policyId: input.evaluation.matchedRuleId } : {}),
    ...(input.evaluation.policyVersion ? { policyVersion: input.evaluation.policyVersion } : {}),
    previousEventDigest
  };

  const eventDigest = await digester.digest(unsignedEvent);
  if (!eventDigest.trim()) throw new Error("WARP GATE audit digest is invalid");

  const event: AuditEvent = { ...unsignedEvent, eventDigest };
  await store.append(event);
  return event;
}
