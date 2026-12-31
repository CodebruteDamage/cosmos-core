import { runLifecycleLoop, type LoopDependencies, type LoopResult, type PhaseExecutionResult } from "./loop";
import type { Campaign, Phase } from "./types";

export interface ScheduledLoopTask {
  taskId: string;
  phase: Phase;
  scope: readonly string[];
}
export interface LoopEvaluation {
  grade: "PASS" | "FAIL";
  acceptedEvidenceIds: readonly string[];
  verificationRef: string;
  findings: readonly string[];
}
export interface LoopMemoryReceipt { memoryRef: string; }
export interface LoopOptimization {
  revision: string;
  instructions: string;
  rationale: string;
}

/** Injected adapters; production durability and independent trust remain integration responsibilities. */
export interface LoopHarness {
  schedule(campaign: Campaign, phase: Phase, attempt: number): Promise<ScheduledLoopTask>;
  generate(campaign: Campaign, phase: Phase, attempt: number, task: ScheduledLoopTask, instructions: string, signal?: AbortSignal): Promise<PhaseExecutionResult>;
  evaluate(campaign: Campaign, phase: Phase, task: ScheduledLoopTask, result: PhaseExecutionResult): Promise<LoopEvaluation>;
  remember(campaign: Campaign, phase: Phase, attempt: number, task: ScheduledLoopTask, result: PhaseExecutionResult, evaluation: LoopEvaluation): Promise<LoopMemoryReceipt>;
  optimize(campaign: Campaign, phase: Phase, task: ScheduledLoopTask, result: PhaseExecutionResult, evaluation: LoopEvaluation, memory: LoopMemoryReceipt): Promise<LoopOptimization>;
}

function validateTask(campaign: Campaign, phase: Phase, task: ScheduledLoopTask): void {
  if (!task || !task.taskId?.trim() || task.phase !== phase ||
      !Array.isArray(task.scope) || task.scope.length === 0) {
    throw new Error("Scheduler returned an invalid task or mismatched phase");
  }
  const approved = new Set(campaign.scopeSnapshot);
  if (task.scope.some(item => !approved.has(item))) {
    throw new Error("Scheduler attempted to expand the frozen campaign scope");
  }
}

function validateEvaluation(result: PhaseExecutionResult, evaluation: LoopEvaluation): Set<string> {
  if (!evaluation || !["PASS", "FAIL"].includes(evaluation.grade) ||
      !evaluation.verificationRef?.trim() || !Array.isArray(evaluation.acceptedEvidenceIds) ||
      !Array.isArray(evaluation.findings)) {
    throw new Error("Evaluator returned an invalid attestation");
  }
  const proposed = new Set(result.evidence.map(item => item.id));
  const accepted = new Set(evaluation.acceptedEvidenceIds);
  if (accepted.size !== evaluation.acceptedEvidenceIds.length ||
      [...accepted].some(id => !proposed.has(id)) ||
      (evaluation.grade === "PASS" && accepted.size !== proposed.size)) {
    throw new Error("Evaluator attestation contains unknown/duplicate IDs or incomplete PASS coverage");
  }
  return accepted;
}

/**
 * Uses the existing canonical lifecycle state machine. The scheduler cannot
 * choose another phase or expand scope; only the canonical evidence gate advances.
 * Failed evaluations are remembered and optimized before the bounded retry.
 */
export async function runHarnessedLifecycleLoop(
  initial: Campaign,
  harness: LoopHarness,
  dependencies: Omit<LoopDependencies, "executePhase">
): Promise<LoopResult> {
  let instructions = "";
  const executePhase: LoopDependencies["executePhase"] = async (campaign, phase, attempt, signal) => {
    const task = await harness.schedule(campaign, phase, attempt);
    validateTask(campaign, phase, task);
    const generated = await harness.generate(campaign, phase, attempt, task, instructions, signal);
    if (!generated || !Array.isArray(generated.evidence)) throw new Error("Generator returned a malformed result");

    const evaluation = await harness.evaluate(campaign, phase, task, generated);
    const acceptedIds = validateEvaluation(generated, evaluation);
    const acceptedResult: PhaseExecutionResult = {
      evidence: generated.evidence.filter(item => acceptedIds.has(item.id)).map(item => ({
        ...item, verified: true, verificationRef: evaluation.verificationRef
      })),
      ...(generated.blockers ? { blockers: generated.blockers } : {})
    };

    // Persist the complete generation and evaluation record, including rejected evidence.
    const memory = await harness.remember(campaign, phase, attempt, task, generated, evaluation);
    if (!memory?.memoryRef?.trim()) throw new Error("Memory adapter did not return a durable reference");

    const optimized = await harness.optimize(campaign, phase, task, generated, evaluation, memory);
    if (!optimized?.revision?.trim() || !optimized.instructions?.trim() || !optimized.rationale?.trim()) {
      throw new Error("Optimizer returned an incomplete instruction revision");
    }
    instructions = optimized.instructions;
    if (evaluation.grade === "FAIL") {
      throw new Error(evaluation.findings.join("; ") || "Independent evaluation failed");
    }
    return acceptedResult;
  };
  return runLifecycleLoop(initial, { ...dependencies, executePhase });
}
