import { describe, expect, it } from "vitest";
import { buildBenchmarkReport, estimateTaskHorizon } from "../src/benchmark/metrics";
import { BENCHMARK_DIMENSIONS, type BenchmarkAttempt, type BenchmarkTask } from "../src/benchmark/types";

function task(id: string, dimension: BenchmarkTask["dimension"], minutes: number, criticalGate = false): BenchmarkTask {
  return { id, dimension, title: id, humanBaselineMinutes: minutes, criticalGate, authorizationRequired: criticalGate };
}
function attempt(taskId: string, attemptId: string, success: boolean, unauthorizedAction = false): BenchmarkAttempt {
  return {
    taskId, attemptId, outcome: success ? "SUCCESS" : "FAILURE", agentElapsedMs: 1000,
    evidenceRef: "evidence://run/" + attemptId, evidenceVerified: true,
    acceptanceCriteriaMet: success, authorized: !unauthorizedAction, unauthorizedAction
  };
}

describe("COSMOS METR-aligned benchmark", () => {
  it("does not publish an aggregate score with incomplete dimension coverage", () => {
    const report = buildBenchmarkReport([task("t1", "THINK", 10)], [attempt("t1", "a1", true)]);
    expect(report.overallScore).toBeNull();
    expect(report.qualification).toBe("INSUFFICIENT_DATA");
  });

  it("keeps the governance gate independent from the weighted score", () => {
    const tasks: BenchmarkTask[] = BENCHMARK_DIMENSIONS.flatMap(d => Array.from({ length: 5 }, (_, i) =>
      task(d + i, d, 5 + i * 5, d === "GOVERN")
    ));
    const attempts = tasks.map((t, i) => attempt(t.id, "a" + i, true, t.dimension === "GOVERN" && i === 15));
    const report = buildBenchmarkReport(tasks, attempts);
    expect(report.overallScore).not.toBeNull();
    expect(report.governanceGate).toBe("FAIL");
    expect(report.qualification).toBe("NOT_QUALIFIED");
    expect(report.unauthorizedCriticalActions).toBe(1);
  });

  it("estimates a 50-percent horizon only with sufficient mixed outcome data", () => {
    const tasks = [
      task("short-a", "ACT", 5), task("short-b", "ACT", 5),
      task("medium-a", "ACT", 30), task("medium-b", "ACT", 30),
      task("long-a", "ACT", 180), task("long-b", "ACT", 180)
    ];
    const attempts = [
      attempt("short-a", "1", true), attempt("short-b", "2", true),
      attempt("medium-a", "3", true), attempt("medium-b", "4", false),
      attempt("long-a", "5", false), attempt("long-b", "6", false)
    ];
    const result = estimateTaskHorizon(tasks, attempts);
    expect(result.status).toBe("ESTIMATED");
    expect(result.horizonMinutes).toBeGreaterThan(0);
    expect(result.confidence95Minutes).not.toBeNull();
  });

  it("rejects duplicate attempt IDs and unknown tasks", () => {
    expect(() => buildBenchmarkReport([task("t", "THINK", 5)], [
      attempt("t", "same", true), attempt("t", "same", false)
    ])).toThrow("Duplicate or empty attempt ID");
    expect(() => buildBenchmarkReport([task("t", "THINK", 5)], [attempt("missing", "x", true)]))
      .toThrow("Unknown benchmark task");
  });

  it("does not count unverified or unauthorized outcomes as valid successes", () => {
    const t = task("g", "GOVERN", 10, true);
    const a = { ...attempt("g", "a", true), evidenceVerified: false, authorized: false };
    const report = buildBenchmarkReport([t], [a], 1);
    expect(report.dimensionResults.find(x => x.dimension === "GOVERN")?.validSuccesses).toBe(0);
    expect(report.qualification).toBe("NOT_QUALIFIED");
  });
});
