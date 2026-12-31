export const PHASES = [
  "DISCOVERY", "ARCHITECTURE", "BUILD", "LOAD",
  "VALIDATION", "RELEASE", "OPERATIONS", "LIFECYCLE"
] as const;

export type Phase = typeof PHASES[number];
export type PhaseStatus = "PENDING" | "IN_PROGRESS" | "BLOCKED" | "PASSED" | "FAILED";
export type BlockerSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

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

import type { RegisteredEngine } from "../registry/engine-registry";

export interface Campaign {
  id: string;
  scopeSnapshot: readonly string[];
  scopeFrozen: boolean;
  status: "ACTIVE" | "BLOCKED" | "COMPLETE" | "CANCELLED";
  currentPhase: Phase;
  phases: Record<Phase, PhaseRecord>;
  blockers: Blocker[];
  registeredEngines: RegisteredEngine[];
  revision: number;
}

export type GateResult =
  | { allowed: true; campaign: Campaign }
  | { allowed: false; reason: string };
