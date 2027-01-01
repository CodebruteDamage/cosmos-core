import { PHASES, type Campaign, type Evidence, type GateResult, type Phase, type PhaseRecord, type MissionState } from "./types";
import type { GreenCardCriterion } from "../qualification/green-card";
import { registerEngine, type EngineRegistry } from "../registry/engine-registry";

function createPhaseRecord(phase: Phase, criteria: Record<Phase, readonly { id: string; description: string }[]>): PhaseRecord {
  return {
    phase,
    status: phase === "DISCOVERY" ? "IN_PROGRESS" : "PENDING",
    exitCriteria: criteria[phase].map(item => ({ ...item })),
    evidence: []
  };
}

/**
 * SKYDIVE mission-state projection over the canonical Campaign.
 * This is a read-only view: it creates no parallel state, transitions, or persistence.
 */
export function getMissionState(campaign: Campaign): MissionState {
  if (campaign.status === "COMPLETE") return "closed";
  if (campaign.status === "CANCELLED") return "cancelled";
  if (campaign.status === "BLOCKED") {
    return campaign.blockers.some(item => item.status !== "RESOLVED" && item.severity === "CRITICAL")
      ? "escalated"
      : "recovering";
  }
  switch (campaign.currentPhase) {
    case "DISCOVERY": return "perceiving";
    case "ARCHITECTURE": return "planning";
    case "BUILD":
    case "LOAD":
    case "RELEASE": return "executing";
    case "VALIDATION": return "verifying";
    case "OPERATIONS":
    case "LIFECYCLE": return "observing";
  }
}

export function createCampaign(
  id: string,
  approvedScope: readonly string[],
  criteria: Record<Phase, readonly { id: string; description: string }[]>,
  greenCardCriteria?: readonly GreenCardCriterion[]
): Campaign {
  if (!id.trim() || approvedScope.length === 0) throw new Error("Campaign ID and approved scope are required");
  if (greenCardCriteria && (greenCardCriteria.length === 0 || !greenCardCriteria.some(item => item.mandatory))) {
    throw new Error("Green Card intake requires at least one mandatory criterion");
  }
  const phases: Campaign["phases"] = {
    DISCOVERY: createPhaseRecord("DISCOVERY", criteria),
    ARCHITECTURE: createPhaseRecord("ARCHITECTURE", criteria),
    BUILD: createPhaseRecord("BUILD", criteria),
    LOAD: createPhaseRecord("LOAD", criteria),
    VALIDATION: createPhaseRecord("VALIDATION", criteria),
    RELEASE: createPhaseRecord("RELEASE", criteria),
    OPERATIONS: createPhaseRecord("OPERATIONS", criteria),
    LIFECYCLE: createPhaseRecord("LIFECYCLE", criteria)
  };
  return {
    id, scopeSnapshot: Object.freeze([...new Set(approvedScope)]), scopeFrozen: true,
    status: "ACTIVE", currentPhase: "DISCOVERY", phases, blockers: [], registeredEngines: [], revision: 0,
    ...(greenCardCriteria ? { greenCardCriteria: Object.freeze(greenCardCriteria.map(item => ({
      ...item, requiredEvidenceKinds: Object.freeze([...item.requiredEvidenceKinds])
    }))) } : {})
  };
}


/**
 * Attach validated engine metadata to a campaign.
 * Registration is metadata-only and never executes an engine or authorizes actions.
 */
export function registerCampaignEngine(
  campaign: Campaign,
  registry: EngineRegistry,
  engineId: string
): Campaign {
  if (campaign.status !== "ACTIVE") {
    throw new Error(`Cannot register engines while campaign is ${campaign.status}`);
  }
  const registration = registerEngine(
    registry,
    engineId,
    campaign.registeredEngines.map(engine => engine.id)
  );
  return {
    ...campaign,
    registeredEngines: [...campaign.registeredEngines, registration],
    revision: campaign.revision + 1
  };
}

export function assertScopeWithinSnapshot(campaign: Campaign, requestedScope: readonly string[]): GateResult {
  const approved = new Set(campaign.scopeSnapshot);
  const additions = requestedScope.filter(item => !approved.has(item));
  return additions.length
    ? { allowed: false, reason: `Scope expansion rejected: ${additions.join(", ")}` }
    : { allowed: true, campaign };
}

export function recordEvidence(campaign: Campaign, phase: Phase, evidence: Evidence): Campaign {
  const record = campaign.phases[phase];
  if (!record.exitCriteria.some(c => c.id === evidence.criterionId)) {
    throw new Error(`Evidence criterion is not defined for ${phase}: ${evidence.criterionId}`);
  }
  if (!evidence.verified || !evidence.uri.trim()) throw new Error("Evidence must be verified and include a traceable URI");
  if (record.evidence.some(e => e.id === evidence.id)) throw new Error("Duplicate evidence ID");
  return {
    ...campaign,
    phases: { ...campaign.phases, [phase]: { ...record, evidence: [...record.evidence, evidence] } },
    revision: campaign.revision + 1
  };
}

export function advancePhase(campaign: Campaign): GateResult {
  if (campaign.status !== "ACTIVE") return { allowed: false, reason: `Campaign is ${campaign.status}` };
  const openBlocker = campaign.blockers.find(b => b.status !== "RESOLVED");
  if (openBlocker) return { allowed: false, reason: `Open blocker ${openBlocker.id} prevents advancement` };

  const index = PHASES.indexOf(campaign.currentPhase);
  const phase = campaign.phases[campaign.currentPhase];
  const missing = phase.exitCriteria.filter(c =>
    !phase.evidence.some(e => e.criterionId === c.id && e.verified && e.uri.trim())
  );
  if (missing.length) return {
    allowed: false,
    reason: `Missing verified evidence for criteria: ${missing.map(c => c.id).join(", ")}`
  };

  const passed: Campaign = {
    ...campaign,
    phases: { ...campaign.phases, [phase.phase]: { ...phase, status: "PASSED", completedAt: new Date().toISOString() } },
    revision: campaign.revision + 1
  };
  if (index === PHASES.length - 1) return { allowed: true, campaign: { ...passed, status: "COMPLETE" } };
  const next = PHASES[index + 1];
  return {
    allowed: true,
    campaign: {
      ...passed, currentPhase: next,
      phases: { ...passed.phases, [next]: { ...passed.phases[next], status: "IN_PROGRESS", startedAt: new Date().toISOString() } }
    }
  };
}

export function addBlocker(campaign: Campaign, blocker: Campaign["blockers"][number]): Campaign {
  if (campaign.blockers.some(b => b.id === blocker.id)) throw new Error("Duplicate blocker ID");
  return {
    ...campaign, status: "BLOCKED", blockers: [...campaign.blockers, blocker],
    phases: { ...campaign.phases, [blocker.phase]: { ...campaign.phases[blocker.phase], status: "BLOCKED" } },
    revision: campaign.revision + 1
  };
}

export function resolveBlocker(campaign: Campaign, blockerId: string): Campaign {
  if (!campaign.blockers.some(b => b.id === blockerId)) throw new Error("Unknown blocker");
  const blockers = campaign.blockers.map(b => b.id === blockerId ? { ...b, status: "RESOLVED" as const } : b);
  const stillOpen = blockers.some(b => b.status !== "RESOLVED");
  const phases = { ...campaign.phases };
  for (const p of PHASES) {
    if (phases[p].status === "BLOCKED" && !blockers.some(b => b.phase === p && b.status !== "RESOLVED")) {
      phases[p] = { ...phases[p], status: "IN_PROGRESS" };
    }
  }
  return { ...campaign, blockers, phases, status: stillOpen ? "BLOCKED" : "ACTIVE", revision: campaign.revision + 1 };
}
