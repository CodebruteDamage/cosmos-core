import { evaluateGreenCard, type GreenCardCriterion, type GreenCardEvidence, type GreenCardResult } from './green-card';

export type BlueprintQualificationMode = 'REQUIRED' | 'CONDITIONAL' | 'NOT_REQUIRED';
export type BlueprintQualificationStatus = GreenCardResult['status'] | 'NOT_APPLICABLE';

export interface BlueprintQualificationConfig {
  blueprintId: string;
  mode: BlueprintQualificationMode;
  /** Required for CONDITIONAL mode; evaluated by the blueprint's owning lifecycle. */
  conditionId?: string;
  criteria: readonly GreenCardCriterion[];
}

export interface BlueprintQualificationInput {
  config: BlueprintQualificationConfig;
  /** Explicit condition outcome. Omitted/unknown is treated as false (fail closed). */
  conditionMet?: boolean;
  evidence: readonly GreenCardEvidence[];
  criticalGovernanceFailure?: boolean;
  failedCriterionIds?: readonly string[];
}

export interface BlueprintQualificationResult {
  blueprintId: string;
  status: BlueprintQualificationStatus;
  applicable: boolean;
  conditionId?: string;
  qualification?: GreenCardResult;
  reason: string;
}

/**
 * Blueprint-level policy adapter over the single canonical Green Card evaluator.
 * It does not create a second qualification engine or registry.
 */
export function evaluateBlueprintQualification(input: BlueprintQualificationInput): BlueprintQualificationResult {
  const { config } = input;
  if (!config.blueprintId.trim()) throw new Error('Blueprint ID is required');
  if (config.mode === 'CONDITIONAL' && !config.conditionId?.trim()) {
    throw new Error('Conditional qualification requires a condition ID');
  }
  if (config.mode === 'NOT_REQUIRED') {
    return { blueprintId: config.blueprintId, status: 'NOT_APPLICABLE', applicable: false, reason: 'Blueprint does not require Green Card qualification' };
  }
  if (config.mode === 'CONDITIONAL' && input.conditionMet !== true) {
    return { blueprintId: config.blueprintId, status: 'NOT_APPLICABLE', applicable: false, conditionId: config.conditionId, reason: 'Conditional qualification is not activated; unknown conditions fail closed' };
  }
  const qualification = evaluateGreenCard({
    criteria: config.criteria,
    evidence: input.evidence,
    criticalGovernanceFailure: input.criticalGovernanceFailure ?? false,
    failedCriterionIds: input.failedCriterionIds
  });
  return { blueprintId: config.blueprintId, status: qualification.status, applicable: true, conditionId: config.conditionId, qualification, reason: qualification.summary };
}
