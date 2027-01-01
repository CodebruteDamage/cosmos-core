import { describe, expect, it } from "vitest";
import { appendPolicyAudit, type AuditEvent, type AuditStore } from "../../src/governance/audit";
import type { PolicyEvaluation } from "../../src/governance/policy-engine";

const evaluation: PolicyEvaluation = {
  effect: "DENY",
  reason: "No matching allow policy; default deny"
};

function memoryStore(failAppend = false): AuditStore & { events: AuditEvent[] } {
  const events: AuditEvent[] = [];
  return {
    events,
    getLatestDigest: async () => events.at(-1)?.eventDigest ?? null,
    append: async event => {
      if (failAppend) throw new Error("storage unavailable");
      events.push(event);
    }
  };
}

describe("WARP GATE audit recording", () => {
  it("records a policy outcome with a digest and previous-event link", async () => {
    const store = memoryStore();
    const digester = { digest: async (event: unknown) => "digest-" + JSON.stringify(event).length };
    const first = await appendPolicyAudit(store, digester, {
      eventId: "event-1", occurredAt: "2026-12-31T12:00:00Z",
      requestId: "req-1", subjectId: "service:cosmos-core",
      action: "BUILD", resourceId: "campaign:dev-1", evaluation
    });
    expect(first.previousEventDigest).toBeNull();
    expect(first.eventDigest).toContain("digest-");
    expect(store.events).toHaveLength(1);
  });

  it("chains the next event to the latest recorded digest", async () => {
    const store = memoryStore();
    let count = 0;
    const digester = { digest: async () => "digest-" + (++count) };
    const base = {
      occurredAt: "2026-12-31T12:00:00Z", subjectId: "service:cosmos-core",
      action: "BUILD", resourceId: "campaign:dev-1", evaluation
    };
    await appendPolicyAudit(store, digester, { ...base, eventId: "event-1", requestId: "req-1" });
    const second = await appendPolicyAudit(store, digester, { ...base, eventId: "event-2", requestId: "req-2" });
    expect(second.previousEventDigest).toBe("digest-1");
  });

  it("fails closed when audit persistence fails", async () => {
    const store = memoryStore(true);
    await expect(appendPolicyAudit(store, { digest: async () => "digest-1" }, {
      eventId: "event-1", occurredAt: "2026-12-31T12:00:00Z",
      requestId: "req-1", subjectId: "service:cosmos-core",
      action: "BUILD", resourceId: "campaign:dev-1", evaluation
    })).rejects.toThrow("storage unavailable");
  });

  it("rejects incomplete audit records", async () => {
    await expect(appendPolicyAudit(memoryStore(), { digest: async () => "digest-1" }, {
      eventId: "", occurredAt: "invalid", requestId: "", subjectId: "",
      action: "", resourceId: "", evaluation
    })).rejects.toThrow("incomplete");
  });
});
