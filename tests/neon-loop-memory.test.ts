import { describe, expect, it } from "vitest";
import { createNeonLoopMemoryRepository, type LoopMemoryRecord } from "../src/adapters/neon-loop-memory";
import type { NeonTaggedSql } from "../src/adapters/neon-checkpoint";

describe("Neon loop memory adapter", () => {
  it("appends complete generation and evaluation records", async () => {
    const inserted: unknown[][] = [];
    const sql = (async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      inserted.push(values);
      return [];
    }) as NeonTaggedSql;
    const repository = createNeonLoopMemoryRepository(sql);
    const record: LoopMemoryRecord = {
      memoryRef: "memory:1",
      campaignId: "campaign-1",
      phase: "BUILD",
      taskId: "task-1",
      attempt: 1,
      generated: { evidence: [{ id: "e1", criterionId: "b", kind: "test", uri: "evidence://1", verified: true, recordedAt: "2026-12-31T00:00:00.000Z" }] },
      evaluation: { grade: "FAIL", acceptedEvidenceIds: [], verificationRef: "verify:1", findings: ["missing evidence"] },
      recordedAt: "2026-12-31T00:00:00.000Z"
    };
    await repository.append(record);
    expect(inserted).toHaveLength(1);
    expect(inserted[0][0]).toBe("memory:1");
    expect(inserted[0][5]).toContain('"e1"');
    expect(inserted[0][6]).toContain('"missing evidence"');
  });

  it("rejects invalid record metadata before writing", async () => {
    let writes = 0;
    const sql = (async () => { writes += 1; return []; }) as NeonTaggedSql;
    const repository = createNeonLoopMemoryRepository(sql);
    await expect(repository.append({
      memoryRef: "", campaignId: "c", phase: "BUILD", taskId: "t", attempt: 1,
      generated: { evidence: [] },
      evaluation: { grade: "PASS", acceptedEvidenceIds: [], verificationRef: "v", findings: [] },
      recordedAt: "2026-12-31T00:00:00.000Z"
    })).rejects.toThrow("metadata is invalid");
    expect(writes).toBe(0);
  });
});
