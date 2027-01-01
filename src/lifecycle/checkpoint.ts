import { PHASES } from "./types";
import type { Campaign, Phase, PhaseRecord } from "./types";

/**
 * Persistence port for lifecycle snapshots.
 *
 * Implementations must provide atomic compare-and-swap semantics. The core
 * intentionally has no database dependency; the existing application Neon
 * client can implement this port at its integration boundary.
 */
export interface CampaignSnapshot {
  campaignId: string;
  revision: number;
  state: Campaign;
  savedAt: string;
}

export type SaveSnapshotResult =
  | { saved: true; snapshot: CampaignSnapshot }
  | { saved: false; reason: "REVISION_CONFLICT"; currentRevision: number };

export interface CampaignCheckpointRepository {
  load(campaignId: string): Promise<CampaignSnapshot | null>;
  save(
    campaign: Campaign,
    expectedRevision: number | null
  ): Promise<SaveSnapshotResult>;
}

export class CheckpointCorruptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckpointCorruptionError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function validatePhaseRecord(value: unknown, phase: Phase): value is PhaseRecord {
  if (!isRecord(value) || value.phase !== phase ||
      !["PENDING", "IN_PROGRESS", "BLOCKED", "PASSED", "FAILED"].includes(String(value.status)) ||
      !Array.isArray(value.exitCriteria) || !Array.isArray(value.evidence)) return false;
  if (!value.exitCriteria.every(item => isRecord(item) && isString(item.id) && isString(item.description))) return false;
  if (!value.evidence.every(item => isRecord(item) &&
      isString(item.id) && isString(item.criterionId) && isString(item.kind) &&
      isString(item.uri) && item.verified === true && isString(item.recordedAt) &&
      Number.isFinite(Date.parse(item.recordedAt)))) return false;
  return (value.startedAt === undefined || (isString(value.startedAt) && Number.isFinite(Date.parse(value.startedAt)))) &&
    (value.completedAt === undefined || (isString(value.completedAt) && Number.isFinite(Date.parse(value.completedAt))));
}

/** Rejects malformed or structurally incompatible snapshots before recovery. */
export function validateCampaignSnapshot(value: unknown, expectedCampaignId?: string): asserts value is Campaign {
  if (!isRecord(value) || !isString(value.id) || !value.id.trim() ||
      (expectedCampaignId !== undefined && value.id !== expectedCampaignId) ||
      !Array.isArray(value.scopeSnapshot) || !value.scopeSnapshot.every(isString) ||
      typeof value.scopeFrozen !== "boolean" ||
      !["ACTIVE", "BLOCKED", "COMPLETE", "CANCELLED"].includes(String(value.status)) ||
      !PHASES.includes(value.currentPhase as Phase) ||
      !Number.isSafeInteger(value.revision) || Number(value.revision) < 0 ||
      !isRecord(value.phases) || !Array.isArray(value.blockers) || !Array.isArray(value.registeredEngines)) {
    throw new CheckpointCorruptionError("Lifecycle checkpoint has an invalid campaign envelope");
  }

  for (const phase of PHASES) {
    if (!validatePhaseRecord(value.phases[phase], phase)) {
      throw new CheckpointCorruptionError(`Lifecycle checkpoint has an invalid ${phase} record`);
    }
  }

  const engineIds = new Set<string>();
  for (const engine of value.registeredEngines) {
    if (!isRecord(engine) || !isString(engine.id) || !engine.id.trim() ||
        engineIds.has(engine.id) || !isString(engine.name) || !engine.name.trim() ||
        !isString(engine.kind) || !engine.kind.trim() ||
        !["implemented", "partial_implementation", "prototype", "architecture", "concept", "unverified"].includes(String(engine.sourceStatus)) ||
        engine.registrationStatus !== "REGISTERED" || !Array.isArray(engine.dependencies) ||
        !engine.dependencies.every(item => isString(item) && item.trim()) ||
        new Set(engine.dependencies).size !== engine.dependencies.length ||
        (engine.owner !== undefined && (!isString(engine.owner) || !engine.owner.trim()))) {
      throw new CheckpointCorruptionError("Lifecycle checkpoint has an invalid registered-engine record");
    }
    for (const dependency of engine.dependencies) {
      if (!engineIds.has(dependency)) {
        throw new CheckpointCorruptionError(`Registered engine ${engine.id} has an unregistered or out-of-order dependency: ${dependency}`);
      }
    }
    engineIds.add(engine.id);
  }

  const blockerIds = new Set<string>();
  for (const blocker of value.blockers) {
    if (!isRecord(blocker) || !isString(blocker.id) || !blocker.id.trim() ||
        blockerIds.has(blocker.id) || !PHASES.includes(blocker.phase as Phase) ||
        !["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(String(blocker.severity)) ||
        !isString(blocker.description) || !blocker.description.trim() ||
        !["OPEN", "REMEDIATING", "RESOLVED"].includes(String(blocker.status))) {
      throw new CheckpointCorruptionError("Lifecycle checkpoint has an invalid blocker record");
    }
    blockerIds.add(blocker.id);
  }
}

/** Safe recovery boundary: null means no checkpoint; corrupt state throws. */
export async function restoreCampaign(
  repository: CampaignCheckpointRepository,
  campaignId: string
): Promise<Campaign | null> {
  if (!campaignId.trim()) throw new Error("campaignId is required");
  const snapshot = await repository.load(campaignId);
  if (snapshot === null) return null;
  if (snapshot.campaignId !== campaignId ||
      !Number.isSafeInteger(snapshot.revision) ||
      !Number.isFinite(Date.parse(snapshot.savedAt))) {
    throw new CheckpointCorruptionError("Lifecycle checkpoint metadata is invalid");
  }
  validateCampaignSnapshot(snapshot.state, campaignId);
  if (snapshot.revision !== snapshot.state.revision) {
    throw new CheckpointCorruptionError("Lifecycle checkpoint revision does not match its state");
  }
  return snapshot.state;
}

/** Save only against the caller's last observed revision; never overwrite silently. */
export async function saveCampaignCheckpoint(
  repository: CampaignCheckpointRepository,
  campaign: Campaign,
  expectedRevision: number | null
): Promise<SaveSnapshotResult> {
  validateCampaignSnapshot(campaign, campaign.id);
  if (expectedRevision !== null &&
      (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) {
    throw new Error("expectedRevision must be null or a non-negative safe integer");
  }
  const result = await repository.save(campaign, expectedRevision);
  if (result.saved) {
    validateCampaignSnapshot(result.snapshot.state, campaign.id);
    if (result.snapshot.revision !== campaign.revision ||
        result.snapshot.state.revision !== campaign.revision) {
      throw new CheckpointCorruptionError("Repository returned an inconsistent saved revision");
    }
  } else if (!Number.isSafeInteger(result.currentRevision) || result.currentRevision < 0) {
    throw new CheckpointCorruptionError("Repository returned an invalid conflict revision");
  }
  return result;
}
