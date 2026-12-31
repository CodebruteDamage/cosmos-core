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

export interface LoopMemoryReceipt {
  memoryRef: string;
}

export interface LoopOptimization {
  revision: string;
  instructions: string;
  rationale: string;
}

/**
 * Adapter boundary for the six-layer loop/harness model.
 * Persistence, independent grading, scheduling, and optimization are injected;
 * this package does not pretend that a test double is a production service.
 */
export interface LoopHarness {
  schedule(campaign: Campaign, phase: Phase, attempt: number): Promise<ScheduledLoopTask>;
  generate(
    campaign: Campaign,
    phase: Phase,
    attempt: number,
    task: ScheduledLoopTask,
    instructions: string,
    signal?: AbortSignal
  ): Promise<PhaseExecutionResult>;
  evaluate(
    campaign: Campaign,
    phase: Phase,
    task: ScheduledLoopTask,
    result: PhaseExecutionResult
  ): Promise<LoopEvaluation>;
  remember(
    campaign: Campaign,
    phase: Phase,
    task: ScheduledLoopTask,
    result: PhaseExecutionResult,
    evaluation: LoopEvaluation
  ): Promise<LoopMemoryReceipt>;
  optimize(
    campaign: Campaign,
    phase: Phase,
    task: ScheduledLoopTask,
    result: PhaseExecutionResult,
    evaluation: LoopEvaluation,
    memory: LoopMemoryReceipt
  ): Promise<LoopOptimization>;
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

function validateEvaluation(result: PhaseExecutionResult, evaluation: LoopEvaluation): void {
  if (!evaluation || !["PASS", "FAIL"].includes(evaluation.grade) ||
      !evaluation.verificationRef?.trim() || !Array.isArray(evaluation.acceptedEvidenceIds) ||
      !Array.isArray(evaluation.findings)) {
    throw new Error("Evaluator returned an invalid attestation");
  }
  const proposed = new Set(result.evidence.map(item => item.id));
  const accepted = new Set(evaluation.acceptedEvidenceIds);
  if (accepted.size !== evaluation.acceptedEvidenceIds.length ||
      accepted.size !== proposed.size ||
      [...proposed].some(id => !accepted.has(id))) {
    throw new Error("Evaluator attestation must cover exactly the generated evidence");
  }
  if (evaluation.grade !== "PASS") {
    throw new Error(evaluation.findings.join("; ") || "Independent evaluation failed");
  }
}

/**
 * Runs the existing canonical lifecycle loop through the six harness layers.
 * The core lifecycle remains the sole phase/state machine: scheduling may only
 * schedule its current phase, and the canonical evidence gate decides advancement.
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
    if (!generated || !Array.isArray(generated.evidence)) {
      throw new Error("Generator returned a malformed result");
    }

    const evaluation = await harness.evaluate(campaign, phase, task, generated);
    validateEvaluation(generated, evaluation);

    const verified: PhaseExecutionResult = {
      evidence: generated.evidence.map(item => ({
        ...item,
        verified: true,
        verificationRef: evaluation.verificationRef
      })),
      ...(generated.blockers ? { blockers: generated.blockers } : {})
    };

    const memory = await harness.remember(campaign, phase, task, verified, evaluation);
    if (!memory?.memoryRef?.trim()) {
      throw new Error("Memory adapter did not return a durable reference");
    }

    const optimized = await harness.optimize(campaign, phase, task, verified, evaluation, memory);
    if (!optimized?.revision?.trim() || !optimized.instructions?.trim() ||
        !optimized.rationale?.trim()) {
      throw new Error("Optimizer returned an incomplete instruction revision");
    }
    instructions = optimized.instructions;
    return verified;
  };

  return runLifecycleLoop(initial, { ...dependencies, executePhase });
}
