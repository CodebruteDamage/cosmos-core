export type GreenCardStatus = "GREEN" | "AMBER" | "RED";
export type GateState = "PENDING" | "PASSED" | "FAILED";

/** Qualification contract captured at mission intake and evaluated at closure. */
export interface GreenCardCriterion {
  id: string;
  description: string;
  mandatory: boolean;
}

export interface GreenCardEvidence {
  id: string;
  criterionId: string;
  uri: string;
  verified: boolean;
  implementationEvidence: boolean;
  recordedAt: string;
}

export interface GreenCardInput {
  criteria: readonly GreenCardCriterion[];
  evidence: readonly GreenCardEvidence[];
  criticalGovernanceFailure: boolean;
  failedCriterionIds?: readonly string[];
}

export interface GreenCardGateResult {
  criterionId: string;
  state: GateState;
  evidenceIds: readonly string[];
  reason: string;
}

export interface GreenCardResult {
  status: GreenCardStatus;
  gates: readonly GreenCardGateResult[];
  summary: string;
}

/**
 * Fail-closed qualification. GREEN requires verified implementation evidence
 * for every mandatory criterion. Missing evidence is AMBER; a critical
 * governance failure or explicit failed mandatory gate is RED.
 */
export function evaluateGreenCard(input: GreenCardInput): GreenCardResult {
  const ids = new Set<string>();
  for (const criterion of input.criteria) {
    if (!criterion.id.trim() || !criterion.description.trim() || ids.has(criterion.id)) {
      throw new Error("Green Card criteria must have unique, non-empty IDs");
    }
    ids.add(criterion.id);
  }

  const evidenceIds = new Set<string>();
  for (const item of input.evidence) {
    if (!item.id.trim() || evidenceIds.has(item.id)) {
      throw new Error("Green Card evidence must have unique, non-empty IDs");
    }
    evidenceIds.add(item.id);
    if (!ids.has(item.criterionId)) {
      throw new Error(`Evidence references unknown criterion: ${item.criterionId}`);
    }
    if (!item.uri.trim() || !Number.isFinite(Date.parse(item.recordedAt))) {
      throw new Error("Green Card evidence must include a traceable URI and valid timestamp");
    }
  }

  const gates = input.criteria.map((criterion): GreenCardGateResult => {
    const matched = input.evidence.filter(item =>
      item.criterionId === criterion.id && item.verified && item.implementationEvidence
    );
    const explicitlyFailed = input.failedCriterionIds?.includes(criterion.id) ?? false;
    const state: GateState = explicitlyFailed ? "FAILED" : matched.length > 0 ? "PASSED" : "PENDING";
    return {
      criterionId: criterion.id,
      state,
      evidenceIds: matched.map(item => item.id),
      reason: state === "PASSED"
        ? "Verified implementation evidence present"
        : state === "FAILED"
          ? "Criterion explicitly failed validation"
          : "Verified implementation evidence is missing"
    };
  });

  const failedMandatory = gates.some(gate =>
    gate.state === "FAILED" && input.criteria.find(item => item.id === gate.criterionId)?.mandatory
  );
  const pendingMandatory = gates.some(gate =>
    gate.state === "PENDING" && input.criteria.find(item => item.id === gate.criterionId)?.mandatory
  );

  const status: GreenCardStatus = input.criticalGovernanceFailure || failedMandatory
    ? "RED"
    : pendingMandatory ? "AMBER" : "GREEN";

  return {
    status,
    gates,
    summary: status === "GREEN"
      ? "All mandatory qualification gates passed with verified implementation evidence."
      : status === "AMBER"
        ? "One or more mandatory qualification gates remain pending."
        : "Critical governance failure or mandatory gate failure prevents qualification."
  };
}
