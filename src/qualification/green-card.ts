export type GreenCardStatus = "GREEN" | "AMBER" | "RED";
export type GateState = "PENDING" | "PASSED" | "FAILED";

/** Qualification contract captured at mission intake and evaluated at closure. */
export interface GreenCardCriterion {
  id: string;
  description: string;
  mandatory: boolean;
  /** Evidence kinds required to satisfy this gate. Mandatory gates must declare at least one. */
  requiredEvidenceKinds: readonly string[];
  /** Minimum number of distinct verified implementation evidence records. */
  minimumEvidenceCount: number;
}

export interface GreenCardEvidence {
  id: string;
  criterionId: string;
  kind: string;
  uri: string;
  /** Attestation from the trusted evidence-verification boundary; not self-authenticating. */
  verified: boolean;
  implementationEvidence: boolean;
  verificationRef: string;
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
 * Fail-closed qualification. GREEN requires every mandatory gate to meet its
 * declared evidence-kind and evidence-count requirements. Evidence verification
 * attestations must originate from a trusted verifier wired by the caller.
 */
export function evaluateGreenCard(input: GreenCardInput): GreenCardResult {
  if (input.criteria.length === 0 || !input.criteria.some(item => item.mandatory)) {
    throw new Error("Green Card requires at least one criterion and one mandatory criterion");
  }

  const ids = new Set<string>();
  for (const criterion of input.criteria) {
    if (!criterion.id.trim() || !criterion.description.trim() || ids.has(criterion.id)) {
      throw new Error("Green Card criteria must have unique, non-empty IDs");
    }
    if (!Number.isInteger(criterion.minimumEvidenceCount) || criterion.minimumEvidenceCount < 1) {
      throw new Error("Green Card criteria require a positive minimum evidence count");
    }
    if (criterion.mandatory && criterion.requiredEvidenceKinds.length === 0) {
      throw new Error("Mandatory Green Card criteria must declare required evidence kinds");
    }
    if (criterion.requiredEvidenceKinds.some(kind => !kind.trim()) ||
        new Set(criterion.requiredEvidenceKinds).size !== criterion.requiredEvidenceKinds.length) {
      throw new Error("Required evidence kinds must be unique and non-empty");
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
    if (!item.kind.trim() || !item.uri.trim() || !item.verificationRef.trim() ||
        !Number.isFinite(Date.parse(item.recordedAt))) {
      throw new Error("Green Card evidence requires kind, traceable evidence and verification references, and a valid timestamp");
    }
  }

  const gates = input.criteria.map((criterion): GreenCardGateResult => {
    const matched = input.evidence.filter(item =>
      item.criterionId === criterion.id && item.verified && item.implementationEvidence
    );
    const kinds = new Set(matched.map(item => item.kind));
    const missingKinds = criterion.requiredEvidenceKinds.filter(kind => !kinds.has(kind));
    const sufficient = matched.length >= criterion.minimumEvidenceCount && missingKinds.length === 0;
    const explicitlyFailed = input.failedCriterionIds?.includes(criterion.id) ?? false;
    const state: GateState = explicitlyFailed ? "FAILED" : sufficient ? "PASSED" : "PENDING";
    return {
      criterionId: criterion.id,
      state,
      evidenceIds: matched.map(item => item.id),
      reason: state === "PASSED"
        ? "Declared evidence-kind and minimum-count requirements satisfied"
        : state === "FAILED"
          ? "Criterion explicitly failed validation"
          : `Evidence requirements not met (count ${matched.length}/${criterion.minimumEvidenceCount}; missing kinds: ${missingKinds.join(", ") || "none"})`
    };
  });

  const criterionById = new Map(input.criteria.map(item => [item.id, item]));
  const failedMandatory = gates.some(gate => gate.state === "FAILED" && criterionById.get(gate.criterionId)?.mandatory);
  const pendingMandatory = gates.some(gate => gate.state === "PENDING" && criterionById.get(gate.criterionId)?.mandatory);
  const status: GreenCardStatus = input.criticalGovernanceFailure || failedMandatory
    ? "RED"
    : pendingMandatory ? "AMBER" : "GREEN";

  return {
    status,
    gates,
    summary: status === "GREEN"
      ? "All mandatory qualification gates passed with the declared verified implementation evidence."
      : status === "AMBER"
        ? "One or more mandatory qualification gates remain pending."
        : "Critical governance failure or mandatory gate failure prevents qualification."
  };
}


/** Build the single final Green Card result from a completed unified campaign. */
export function evaluateCampaignGreenCard(
  campaign: import("../lifecycle/types").Campaign,
  criticalGovernanceFailure = false
): GreenCardResult {
  if (campaign.status !== "COMPLETE") {
    throw new Error("Green Card closure evaluation requires a completed lifecycle");
  }
  if (!campaign.greenCardCriteria) {
    throw new Error("Green Card criteria were not established at lifecycle intake");
  }
  const criterionIds = new Set(campaign.greenCardCriteria.map(item => item.id));
  const evidence: GreenCardEvidence[] = Object.values(campaign.phases).flatMap(phase =>
    phase.evidence.filter(item => criterionIds.has(item.criterionId)).map(item => ({
      id: item.id,
      criterionId: item.criterionId,
      kind: item.kind,
      uri: item.uri,
      verified: item.verified,
      implementationEvidence: ["implementation", "test", "validation", "deployment", "runtime"].includes(item.kind),
      verificationRef: item.verificationRef ?? "",
      recordedAt: item.recordedAt
    }))
  );
  return evaluateGreenCard({
    criteria: campaign.greenCardCriteria,
    evidence,
    criticalGovernanceFailure
  });
}
