import { addBlocker, advancePhase, recordEvidence } from "./engine";
import type { Blocker, Campaign, Evidence, Phase } from "./types";

export interface PhaseExecutionResult {
  evidence: readonly Evidence[];
  blockers?: readonly Blocker[];
}
export interface LoopDependencies {
  executePhase(campaign: Campaign, phase: Phase, attempt: number): Promise<PhaseExecutionResult>;
  checkpoint(campaign: Campaign): Promise<void>;
  maxAttemptsPerPhase: number;
}
export type LoopResult =
  | { status: "COMPLETE"; campaign: Campaign; iterations: number }
  | { status: "BLOCKED" | "RETRY_EXHAUSTED"; campaign: Campaign; iterations: number; reason: string };

/**
 * Bounded lifecycle loop. It retries transient executor failures, checkpoints
 * every state transition, and never bypasses evidence or blocker gates.
 * Blocker resolution and protected actions remain delegated to authorized
 * external workflows; this controller does not self-approve them.
 */
export async function runLifecycleLoop(
  initial: Campaign,
  dependencies: LoopDependencies
): Promise<LoopResult> {
  if (!Number.isInteger(dependencies.maxAttemptsPerPhase) || dependencies.maxAttemptsPerPhase < 1) {
    throw new Error("maxAttemptsPerPhase must be a positive integer");
  }
  let campaign = initial;
  let iterations = 0;
  await dependencies.checkpoint(campaign);

  while (campaign.status === "ACTIVE") {
    const phase = campaign.currentPhase;
    let advanced = false;
    let lastError = "Phase execution did not satisfy exit criteria";

    for (let attempt = 1; attempt <= dependencies.maxAttemptsPerPhase; attempt += 1) {
      iterations += 1;
      try {
        const result = await dependencies.executePhase(campaign, phase, attempt);
        for (const blocker of result.blockers ?? []) {
          campaign = addBlocker(campaign, blocker);
        }
        if (campaign.status === "BLOCKED") {
          await dependencies.checkpoint(campaign);
          return { status: "BLOCKED", campaign, iterations, reason: "Open blocker prevents phase advancement" };
        }
        for (const evidence of result.evidence) {
          if (!campaign.phases[phase].evidence.some(item => item.id === evidence.id)) {
            campaign = recordEvidence(campaign, phase, evidence);
          }
        }
        const gate = advancePhase(campaign);
        if (gate.allowed) {
          campaign = gate.campaign;
          await dependencies.checkpoint(campaign);
          advanced = true;
          break;
        }
        lastError = gate.reason;
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Unknown phase execution error";
      }
      await dependencies.checkpoint(campaign);
    }
    if (!advanced) {
      return { status: "RETRY_EXHAUSTED", campaign, iterations, reason: lastError };
    }
  }
  return campaign.status === "COMPLETE"
    ? { status: "COMPLETE", campaign, iterations }
    : { status: "BLOCKED", campaign, iterations, reason: `Campaign is ${campaign.status}` };
}
