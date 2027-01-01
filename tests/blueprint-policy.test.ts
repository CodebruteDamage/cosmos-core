import { describe, expect, it } from 'vitest';
import { evaluateBlueprintQualification } from '../src/qualification/blueprint-policy';

const config = {
  blueprintId: 'sample-blueprint',
  mode: 'CONDITIONAL' as const,
  conditionId: 'requires-runtime-proof',
  criteria: [{ id: 'runtime', description: 'Runtime proof exists', mandatory: true, requiredEvidenceKinds: ['runtime'], minimumEvidenceCount: 1 }]
};
const evidence = [{ id: 'e1', criterionId: 'runtime', kind: 'runtime', uri: 'evidence://runtime/1', verified: true, implementationEvidence: true, verificationRef: 'verify://runtime/1', recordedAt: '2026-12-31T00:00:00.000Z' }];

describe('blueprint conditional qualification policy', () => {
  it('does not activate an unmet or unknown conditional requirement', () => {
    expect(evaluateBlueprintQualification({ config, evidence: [] }).status).toBe('NOT_APPLICABLE');
    expect(evaluateBlueprintQualification({ config, conditionMet: false, evidence: [] }).applicable).toBe(false);
  });
  it('delegates an activated condition to the canonical evaluator', () => {
    expect(evaluateBlueprintQualification({ config, conditionMet: true, evidence }).status).toBe('GREEN');
    expect(evaluateBlueprintQualification({ config, conditionMet: true, evidence: [] }).status).toBe('AMBER');
  });
  it('returns NOT_APPLICABLE for blueprints that do not require qualification', () => {
    expect(evaluateBlueprintQualification({ config: { ...config, mode: 'NOT_REQUIRED' }, evidence: [] }).status).toBe('NOT_APPLICABLE');
  });
  it('rejects a conditional policy without a condition identifier', () => {
    expect(() => evaluateBlueprintQualification({ config: { ...config, conditionId: '' }, evidence: [] })).toThrow(/condition ID/);
  });
  it('preserves RED for a mandatory failure after activation', () => {
    expect(evaluateBlueprintQualification({ config, conditionMet: true, evidence, failedCriterionIds: ['runtime'] }).status).toBe('RED');
  });
});
