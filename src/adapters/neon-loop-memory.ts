import type { Campaign, Phase } from "../lifecycle/types";
import type { PhaseExecutionResult } from "../lifecycle/loop";
import type { LoopEvaluation, LoopHarness, LoopMemoryReceipt, ScheduledLoopTask } from "../lifecycle/harness";
import type { NeonTaggedSql } from "./neon-checkpoint";

export interface LoopMemoryRecord {
  memoryRef: string;
  campaignId: string;
  phase: Phase;
  taskId: string;
  attempt: number;
  generated: PhaseExecutionResult;
  evaluation: LoopEvaluation;
  recordedAt: string;
}

export interface LoopMemoryRepository {
  append(record: LoopMemoryRecord): Promise<void>;
}

/** Append-only Neon persistence adapter. IDs and clock are injected by the host. */
export function createNeonLoopMemoryRepository(
  sql: NeonTaggedSql,
  now: () => Date = () => new Date()
): LoopMemoryRepository {
  return {
    async append(record) {
      if (!record.memoryRef.trim() || !record.campaignId.trim() || !record.taskId.trim() ||
          !record.phase || !Number.isInteger(record.attempt) || record.attempt < 1 ||
          !Number.isFinite(Date.parse(record.recordedAt))) {
        throw new Error("Loop memory record metadata is invalid");
      }
      await sql`
        INSERT INTO cosmos_loop_memory
          (memory_ref, campaign_id, phase, task_id, attempt, generated, evaluation, recorded_at)
        VALUES
          (${record.memoryRef}, ${record.campaignId}, ${record.phase}, ${record.taskId},
           ${record.attempt}, ${JSON.stringify(record.generated)}::jsonb,
           ${JSON.stringify(record.evaluation)}::jsonb, ${record.recordedAt})
      `;
    }
  };
}

export interface LoopMemoryDependencies {
  repository: LoopMemoryRepository;
  createMemoryRef(): string;
  now?: () => Date;
}

/** Creates the harness memory adapter without coupling the lifecycle core to Neon. */
export function createLoopMemoryAdapter(dependencies: LoopMemoryDependencies) {
  return async (
    campaign: Campaign,
    phase: Phase,
    task: ScheduledLoopTask,
    attempt: number,
    generated: PhaseExecutionResult,
    evaluation: LoopEvaluation
  ): Promise<LoopMemoryReceipt> => {
    const memoryRef = dependencies.createMemoryRef();
    if (!memoryRef?.trim()) throw new Error("Memory reference generator returned an empty reference");
    await dependencies.repository.append({
      memoryRef,
      campaignId: campaign.id,
      phase,
      taskId: task.taskId,
      attempt,
      generated,
      evaluation,
      recordedAt: (dependencies.now ?? (() => new Date()))().toISOString()
    });
    return { memoryRef };
  };
}

/** Adapter contract for wiring memory into the harness's remember slot. */
export type HarnessMemoryAdapter = ReturnType<typeof createLoopMemoryAdapter>;
