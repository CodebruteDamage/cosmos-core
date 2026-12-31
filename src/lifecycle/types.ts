import type { GreenCardCriterion } from "../qualification/green-card";
import type { RegisteredEngine } from "../registry/engine-registry";

export const PHASES = [
  "DISCOVERY", "ARCHITECTURE", "BUILD", "LOAD",
  "VALIDATION", "RELEASE", "OPERATIONS", "LIFECYCLE"
] as const;

export type Phase = typeof PHASES[number];
export type PhaseStatus = "PENDING" | "IN_PROGRESS" | "BLOCKED" | "PASSED" | "FAILED";
export type BlockerSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/** SKYDIVE mission semantics projected from the single Campaign state; not a second state machine. */
export type MissionState = "perceiving" | "planning" | "executing" | "observing" | "verifying" | "recovering" | "escalated" | "closed" | "cancelled";

export interface ExitCriterion {
  id: string;
  description: string;
}

export interface Evidence {
  id: string;
  criterionId: string;
  kind: string;
  uri: string;
  verified: boolean;
  /** Trusted verifier attestation reference, present for independently verified recovery evidence. */
  verificationRef?: string;
  recordedAt: string;
}

export interface Blocker {
  id: string;
  phase: Phase;
  severity: BlockerSeverity;
  description: string;
  status: "OPEN" | "REMEDIATING" | "RESOLVED";
}

export interface PhaseRecord {
  phase: Phase;
  status: PhaseStatus;
  exitCriteria: ExitCriterion[];
  evidence: Evidence[];
  startedAt?: string;
  completedAt?: string;
}

export interface Campaign {
  id: string;
  scopeSnapshot: readonly string[];
  scopeFrozen: boolean;
  status: "ACTIVE" | "BLOCKED" | "COMPLETE" | "CANCELLED";
  currentPhase: Phase;
  phases: Record<Phase, PhaseRecord>;
  blockers: Blocker[];
  /** Registry metadata only; registration never grants execution permission. */
  registeredEngines: RegisteredEngine[];
  revision: number;
  /** Immutable Green Card qualification criteria established at intake. */
  greenCardCriteria?: readonly GreenCardCriterion[];
}

export type GateResult =
  | { allowed: true; campaign: Campaign }
  | { allowed: false; reason: string };
