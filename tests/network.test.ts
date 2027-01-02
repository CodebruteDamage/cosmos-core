import { describe, expect, it } from "vitest";
import { NetworkDiagnosticRegistry } from "../src/network";

const validInput = (value: unknown): value is { adapterName: string } =>
  typeof value === "object" &&
  value !== null &&
  "adapterName" in value &&
  typeof value.adapterName === "string";

describe("NetworkDiagnosticRegistry", () => {
  it("executes only registered read-only diagnostics and returns evidence", async () => {
    const registry = new NetworkDiagnosticRegistry();
    registry.register(
      {
        id: "network.adapter.status",
        description: "Read adapter status through a trusted local adapter",
        risk: "READ_ONLY",
        validateInput: validInput,
      },
      async (input) => ({
        status: "PASS",
        observedValue: { adapterName: input.adapterName, state: "Up" },
        confidence: 1,
        evidence: ["Adapter state supplied by the registered diagnostic adapter"],
        limitations: ["No live Windows adapter is connected in this core package"],
      }),
    );

    const result = await registry.execute({
      operationId: "network.adapter.status",
      input: { adapterName: "Wi-Fi" },
      requestedBy: "test",
    });

    expect(result.status).toBe("COMPLETED");
    if (result.status === "COMPLETED") {
      expect(result.evidence.source).toBe("network.adapter.status");
      expect(result.evidence.confidence).toBe(1);
    }
  });

  it("assigns distinct evidence IDs to repeated diagnostics", async () => {
    const registry = new NetworkDiagnosticRegistry();
    registry.register(
      {
        id: "network.adapter.status",
        description: "Read adapter status",
        risk: "READ_ONLY",
        validateInput: validInput,
      },
      async () => ({
        status: "PASS",
        observedValue: "fixture",
        confidence: 1,
        evidence: ["test fixture"],
        limitations: ["Test only"],
      }),
    );

    const request = {
      operationId: "network.adapter.status",
      input: { adapterName: "Wi-Fi" },
      requestedBy: "test",
    };
    const first = await registry.execute(request);
    const second = await registry.execute(request);

    expect(first.status).toBe("COMPLETED");
    expect(second.status).toBe("COMPLETED");
    if (first.status === "COMPLETED" && second.status === "COMPLETED") {
      expect(first.evidence.id).not.toBe(second.evidence.id);
    }
  });

  it("rejects arbitrary and unregistered operations", async () => {
    const registry = new NetworkDiagnosticRegistry();
    const result = await registry.execute({
      operationId: "powershell: arbitrary command",
      input: {},
      requestedBy: "test",
    });
    expect(result.status).toBe("REJECTED");
  });

  it("requires approval for controlled changes", async () => {
    const registry = new NetworkDiagnosticRegistry();
    registry.register(
      {
        id: "network.dns.change",
        description: "Change DNS configuration",
        risk: "CONTROLLED_CHANGE",
        validateInput: (value): value is { server: string } =>
          typeof value === "object" && value !== null && "server" in value && typeof value.server === "string",
      },
      async () => ({
        status: "PASS",
        observedValue: "not executed",
        confidence: 1,
        evidence: [],
        limitations: [],
      }),
    );

    const result = await registry.execute({
      operationId: "network.dns.change",
      input: { server: "1.1.1.1" },
      requestedBy: "test",
    });

    expect(result).toEqual({
      status: "APPROVAL_REQUIRED",
      operationId: "network.dns.change",
      risk: "CONTROLLED_CHANGE",
    });
  });

  it("rejects duplicate registrations", () => {
    const registry = new NetworkDiagnosticRegistry();
    const definition = {
      id: "network.ping",
      description: "Ping target",
      risk: "READ_ONLY" as const,
      validateInput: (_value: unknown): _value is string => true,
    };
    registry.register(definition, async () => ({
      status: "PASS",
      observedValue: true,
      confidence: 1,
      evidence: [],
      limitations: [],
    }));
    expect(() => registry.register(definition, async () => ({
      status: "PASS",
      observedValue: true,
      confidence: 1,
      evidence: [],
      limitations: [],
    }))).toThrow("Duplicate diagnostic registration");
  });
});
