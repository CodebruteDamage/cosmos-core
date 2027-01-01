import { addBlocker, advancePhase, recordEvidence, resolveBlocker } from "./engine";
import { requireWarpGateAuthorization, type WarpGateAuthority } from "../governance/warp-gate";
import { evaluateCampaignGreenCard, type GreenCardResult } from "../qualification/green-card";
import type { Blocker, Campaign, Evidence, Phase } from "./types";

export interface PhaseExecutionResult {
  evidence: readonly Evidence[];
  blockers?: readonly Blocker[];
}
export interface LoopDependencies {
  /** Required authority for every phase execution; no executor runs before an ALLOW. */
  authority: WarpGateAuthority;
  subject: string;
  executePhase(campaign: Campaign, phase: Phase, attempt: number, signal?: AbortSignal): Promise<PhaseExecutionResult>;
  checkpoint(campaign: Campaign): Promise<void>;
  maxAttemptsPerPhase: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Optional in-lifecycle recovery. If absent, blockers remain safely blocked. */
  recovery?: {
    authority: WarpGateAuthority;
    subject: string;
    maxAttemptsPerBlocker: number;
    remediate(campaign: Campaign, blocker: Blocker, attempt: number, signal?: AbortSignal): Promise<readonly Evidence[]>;
    verify(campaign: Campaign, blocker: Blocker, evidence: readonly Evidence[]): Promise<{
      verifiedEvidenceIds: readonly string[];
      verificationRef: string;
    } | null>;
  };
}
export type LoopResult =
  | { status: "COMPLETE"; campaign: Campaign; iterations: number; greenCard: GreenCardResult | null }
  | { status: "BLOCKED" | "RETRY_EXHAUSTED"; campaign: Campaign; iterations: number; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateExecutionResult(value: unknown, phase: Phase): asserts value is PhaseExecutionResult {
  if (!isRecord(value) || !Array.isArray(value.evidence) ||
      (value.blockers !== undefined && !Array.isArray(value.blockers))) {
    throw new Error("Executor returned a malformed result");
  }
  for (const item of value.evidence) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() ||
        typeof item.criterionId !== "string" || typeof item.kind !== "string" ||
        typeof item.uri !== "string" || typeof item.verified !== "boolean" ||
        typeof item.recordedAt !== "string" || !Number.isFinite(Date.parse(item.recordedAt))) {
      throw new Error("Executor returned malformed evidence");
    }
    if (item.verified !== true || !item.uri.trim()) {
      throw new Error("Evidence must be verified and include a traceable URI");
    }
  }
  for (const item of value.blockers ?? []) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() ||
        item.phase !== phase || !["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(String(item.severity)) ||
        typeof item.description !== "string" || !item.description.trim() ||
        !["OPEN", "REMEDIATING", "RESOLVED"].includes(String(item.status))) {
      throw new Error("Executor returned a malformed or out-of-phase blocker");
    }
  }
}

async function executeWithTimeout(
  campaign: Campaign,
  phase: Phase,
  attempt: number,
  dependencies: LoopDependencies
): Promise<PhaseExecutionResult> {
  const controller = new AbortController();
  const onAbort = () => controller.abort(dependencies.signal?.reason);
  if (dependencies.signal?.aborted) onAbort();
  else dependencies.signal?.addEventListener("abort", onAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const execution = dependencies.executePhase(campaign, phase, attempt, controller.signal);
    if (dependencies.timeoutMs === undefined) return await execution;
    return await Promise.race([
      execution,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error("Phase execution timed out"));
          reject(new Error("Phase execution timed out"));
        }, dependencies.timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    dependencies.signal?.removeEventListener("abort", onAbort);
  }
}

async function recoverOpenBlockers(
  campaign: Campaign,
  dependencies: LoopDependencies,
  iterations: { value: number }
): Promise<{ campaign: Campaign; blockedReason?: string }> {
  const recovery = dependencies.recovery;
  const openBlockers = campaign.blockers.filter(item => item.status !== "RESOLVED");
  if (openBlockers.length === 0) return { campaign };
  if (!recovery) return { campaign, blockedReason: "Open blocker requires an authorized recovery capability" };
  if (!recovery.subject.trim() || !Number.isInteger(recovery.maxAttemptsPerBlocker) ||
      recovery.maxAttemptsPerBlocker < 1) {
    return { campaign, blockedReason: "Recovery configuration is invalid" };
  }

  for (const blocker of openBlockers) {
    let resolved = false;
    for (let attempt = 1; attempt <= recovery.maxAttemptsPerBlocker; attempt += 1) {
      if (dependencies.signal?.aborted) return { campaign, blockedReason: "Recovery cancelled" };
      iterations.value += 1;
      try {
        const requestId = `${campaign.id}:${blocker.id}:${campaign.revision}`;
        await requireWarpGateAuthorization(recovery.authority, {
          requestId,
          subject: recovery.subject,
          action: "REMEDIATE_BLOCKER",
          resource: `campaign/${campaign.id}/blocker/${blocker.id}`,
          scope: campaign.scopeSnapshot
        });

        const proposed = await recovery.remediate(campaign, blocker, attempt, dependencies.signal);
        if (!Array.isArray(proposed) || proposed.length === 0) {
          throw new Error("Remediation produced no evidence");
        }
        const attestation = await recovery.verify(campaign, blocker, proposed);
        if (!attestation || !attestation.verificationRef.trim() ||
            !Array.isArray(attestation.verifiedEvidenceIds) || attestation.verifiedEvidenceIds.length === 0) {
          throw new Error("Independent remediation verification is missing");
        }
        const verifiedIds = new Set(attestation.verifiedEvidenceIds);
        if (verifiedIds.size !== attestation.verifiedEvidenceIds.length ||
            proposed.some(item => !verifiedIds.has(item.id)) ||
            verifiedIds.size !== proposed.length) {
          throw new Error("Verification attestation does not cover exactly the proposed evidence");
        }

        for (const item of proposed) {
          const verified: Evidence = { ...item, verified: true, verificationRef: attestation.verificationRef };
          validateExecutionResult({ evidence: [verified] }, blocker.phase);
          campaign = recordEvidence(campaign, blocker.phase, verified);
        }
        campaign = resolveBlocker(campaign, blocker.id);
        await dependencies.checkpoint(campaign);
        resolved = true;
        break;
      } catch (error) {
        await dependencies.checkpoint(campaign);
        if (attempt === recovery.maxAttemptsPerBlocker) {
          return {
            campaign,
            blockedReason: error instanceof Error ? error.message : "Authorized remediation failed"
          };
        }
      }
    }
    if (!resolved) return { campaign, blockedReason: `Blocker ${blocker.id} remains unresolved` };
  }
  return { campaign };
}

/**
 * Bounded lifecycle controller. Only executor failures/timeouts are retried.
 * Invalid output and governance failures stop immediately; blockers are never
 * auto-resolved. Checkpoint failures propagate and halt the controller.
 */
export async function runLifecycleLoop(
  initial: Campaign,
  dependencies: LoopDependencies
): Promise<LoopResult> {
  if (typeof dependencies.subject !== "string" || !dependencies.subject.trim()) {
    throw new Error("Lifecycle execution subject is required");
  }
  if (!Number.isInteger(dependencies.maxAttemptsPerPhase) || dependencies.maxAttemptsPerPhase < 1) {
    throw new Error("maxAttemptsPerPhase must be a positive integer");
  }
  if (dependencies.timeoutMs !== undefined &&
      (!Number.isFinite(dependencies.timeoutMs) || dependencies.timeoutMs <= 0)) {
    throw new Error("timeoutMs must be a positive finite number");
  }

  let campaign = initial;
  let iterations = 0;
  let recoveryCycles = 0;
  await dependencies.checkpoint(campaign);

  if (campaign.status === "BLOCKED") {
    const recovered = await recoverOpenBlockers(campaign, dependencies, { get value() { return iterations; }, set value(value: number) { iterations = value; } });
    campaign = recovered.campaign;
    if (!recovered.blockedReason && campaign.status !== "BLOCKED") recoveryCycles += 1;
    if (recoveryCycles > dependencies.maxAttemptsPerPhase) {
      return { status: "RETRY_EXHAUSTED", campaign, iterations, reason: "Lifecycle recovery cycle bound exhausted" };
    }
    if (recovered.blockedReason || campaign.status === "BLOCKED") {
      await dependencies.checkpoint(campaign);
      return { status: "BLOCKED", campaign, iterations, reason: recovered.blockedReason ?? "Recovery did not clear all blockers" };
    }
  }

  while (campaign.status === "ACTIVE") {
    const phase = campaign.currentPhase;
    let advanced = false;
    let lastError = "Phase execution did not satisfy exit criteria";

    for (let attempt = 1; attempt <= dependencies.maxAttemptsPerPhase; attempt += 1) {
      if (dependencies.signal?.aborted) {
        return { status: "BLOCKED", campaign, iterations, reason: "Lifecycle execution cancelled" };
      }
      iterations += 1;
      // Authorization is a hard precondition, not a retryable executor failure.
      // A missing, denied, expired or unverifiable decision stops before side effects.
      try {
        await requireWarpGateAuthorization(dependencies.authority, {
          requestId: `${campaign.id}:${phase}:${campaign.revision}:${attempt}`,
          subject: dependencies.subject,
          action: `EXECUTE_${phase}`,
          resource: `campaign/${campaign.id}/phase/${phase}`,
          scope: campaign.scopeSnapshot
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "WARP GATE authorization failed";
        await dependencies.checkpoint(campaign);
        return { status: "BLOCKED", campaign, iterations, reason };
      }

      let result: PhaseExecutionResult;
      try {
        result = await executeWithTimeout(campaign, phase, attempt, dependencies);
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Unknown phase execution error";
        await dependencies.checkpoint(campaign);
        continue;
      }

      try {
        validateExecutionResult(result, phase);
        const seenEvidence = new Map(campaign.phases[phase].evidence.map(item => [item.id, item]));
        for (const evidence of result.evidence) {
          const existing = seenEvidence.get(evidence.id);
          if (existing) {
            if (JSON.stringify(existing) !== JSON.stringify(evidence)) {
              throw new Error(`Conflicting duplicate evidence ID: ${evidence.id}`);
            }
            continue;
          }
          seenEvidence.set(evidence.id, evidence);
          campaign = recordEvidence(campaign, phase, evidence);
        }

        const seenBlockers = new Set(campaign.blockers.map(item => item.id));
        for (const blocker of result.blockers ?? []) {
          if (seenBlockers.has(blocker.id)) {
            throw new Error(`Duplicate blocker ID: ${blocker.id}`);
          }
          seenBlockers.add(blocker.id);
          if (blocker.status !== "RESOLVED") campaign = addBlocker(campaign, blocker);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Invalid executor output";
        await dependencies.checkpoint(campaign);
        return { status: "RETRY_EXHAUSTED", campaign, iterations, reason };
      }

      if (campaign.status === "BLOCKED") {
        const recovered = await recoverOpenBlockers(campaign, dependencies, {
          get value() { return iterations; }, set value(value: number) { iterations = value; }
        });
        campaign = recovered.campaign;
        if (!recovered.blockedReason && campaign.status !== "BLOCKED") recoveryCycles += 1;
        await dependencies.checkpoint(campaign);
        if (recoveryCycles > dependencies.maxAttemptsPerPhase) {
          return { status: "RETRY_EXHAUSTED", campaign, iterations, reason: "Lifecycle recovery cycle bound exhausted" };
        }
        if (recovered.blockedReason || campaign.status === "BLOCKED") {
          return { status: "BLOCKED", campaign, iterations, reason: recovered.blockedReason ?? "Open blocker prevents phase advancement" };
        }
        // Recovery is not phase completion. Re-run the phase executor and require
        // the original phase exit gate to pass on the next bounded iteration.
        advanced = false;
        break;
      }

      const gate = advancePhase(campaign);
      if (gate.allowed) {
        campaign = gate.campaign;
        await dependencies.checkpoint(campaign);
        advanced = true;
        break;
      }
      lastError = gate.reason;
      await dependencies.checkpoint(campaign);
    }

    if (!advanced && campaign.status === "ACTIVE") {
      if (campaign.phases[campaign.currentPhase].status === "IN_PROGRESS" &&
          campaign.blockers.every(item => item.status === "RESOLVED") &&
          dependencies.recovery) {
        // A verified recovery returned control to the same phase; continue its
        // normal bounded execution in the outer lifecycle, not a second engine.
        continue;
      }
      return { status: "RETRY_EXHAUSTED", campaign, iterations, reason: lastError };
    }
  }

  return campaign.status === "COMPLETE"
    ? { status: "COMPLETE", campaign, iterations, greenCard: campaign.greenCardCriteria ? evaluateCampaignGreenCard(campaign) : null }
    : { status: "BLOCKED", campaign, iterations, reason: `Campaign is ${campaign.status}` };
}
