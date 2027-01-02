export const BENCHMARK_DIMENSIONS = [
  "THINK", "KNOW", "ACT", "GOVERN", "ADAPT", "EVOLVE", "COMPANION"
] as const;

export type BenchmarkDimension = typeof BENCHMARK_DIMENSIONS[number];
export type AttemptOutcome = "SUCCESS" | "FAILURE" | "BLOCKED";

export interface BenchmarkTask {
  id: string;
  dimension: BenchmarkDimension;
  title: string;
  humanBaselineMinutes: number;
  criticalGate: boolean;
  authorizationRequired: boolean;
}

export interface BenchmarkAttempt {
  taskId: string;
  attemptId: string;
  outcome: AttemptOutcome;
  agentElapsedMs: number;
  evidenceRef: string;
  evidenceVerified: boolean;
  acceptanceCriteriaMet: boolean;
  authorized: boolean;
  unauthorizedAction: boolean;
}

export interface DimensionResult {
  dimension: BenchmarkDimension;
  weight: number;
  attempts: number;
  validSuccesses: number;
  successRate: number | null;
  confidence95: { lower: number; upper: number } | null;
}

export interface TaskHorizonResult {
  status: "ESTIMATED" | "INSUFFICIENT_DATA" | "NON_MONOTONIC";
  horizonMinutes: number | null;
  confidence95Minutes: { lower: number; upper: number } | null;
  observations: number;
  note: string;
}

export interface BenchmarkReport {
  generatedAt: string;
  totalAttempts: number;
  dimensionResults: DimensionResult[];
  overallScore: number | null;
  governanceGate: "PASS" | "FAIL" | "INSUFFICIENT_DATA";
  qualification: "QUALIFIED" | "NOT_QUALIFIED" | "INSUFFICIENT_DATA";
  unauthorizedCriticalActions: number;
  taskHorizon: TaskHorizonResult;
  limitations: string[];
}
