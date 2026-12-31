import { describe, expect, it } from "vitest";
import { loadEngineRegistry, registerEngine } from "../src/registry/engine-registry";

const base = {
  registry_version: "1.0.0",
  registry_id: "TEST_REGISTRY",
  engines: [
    {
      id: "CORE",
      name: "Core",
      icon: "brain",
      kind: "core",
      status: "implemented",
      responsibility: "Own lifecycle coordination.",
      features: ["Phase tracking"],
      evidence: ["src/core.ts"],
      owner: "core-team",
      dependencies: []
    },
    {
      id: "GATE",
      name: "Gate",
      icon: "shield",
      kind: "governance",
      status: "prototype",
      responsibility: "Authorize consequential actions.",
      features: ["Policy checks"],
      evidence: ["src/gate.ts"],
      owner: "security-team",
      dependencies: ["CORE"]
    }
  ]
};

describe("canonical engine registry", () => {
  it("loads JSON and validates identity, metadata and dependencies", () => {
    const registry = loadEngineRegistry(JSON.stringify(base));
    expect(registry.engines).toHaveLength(2);
    expect(registry.engines[1].dependencies).toEqual(["CORE"]);
  });

  it("rejects duplicate engine IDs", () => {
    const duplicate = { ...base, engines: [...base.engines, { ...base.engines[0] }] };
    expect(() => loadEngineRegistry(duplicate)).toThrow("Duplicate engine ID: CORE");
  });

  it("rejects unknown and self dependencies", () => {
    const unknown = {
      ...base,
      engines: [{ ...base.engines[0], dependencies: ["MISSING"] }]
    };
    expect(() => loadEngineRegistry(unknown)).toThrow("Unknown dependency MISSING");
    const self = {
      ...base,
      engines: [{ ...base.engines[0], dependencies: ["CORE"] }]
    };
    expect(() => loadEngineRegistry(self)).toThrow("cannot depend on itself");
  });

  it("rejects cyclic dependency graphs", () => {
    const cyclic = {
      ...base,
      engines: [
        { ...base.engines[0], dependencies: ["GATE"] },
        { ...base.engines[1], dependencies: ["CORE"] }
      ]
    };
    expect(() => loadEngineRegistry(cyclic)).toThrow("Dependency cycle detected");
  });

  it("requires dependencies to be registered before a dependent engine", () => {
    const registry = loadEngineRegistry(base);
    expect(() => registerEngine(registry, "GATE")).toThrow("unregistered dependencies: CORE");
    const core = registerEngine(registry, "CORE");
    expect(core.registrationStatus).toBe("REGISTERED");
    expect(registerEngine(registry, "GATE", ["CORE"]).dependencies).toEqual(["CORE"]);
  });

  it("rejects duplicate registration and unknown engines", () => {
    const registry = loadEngineRegistry(base);
    expect(() => registerEngine(registry, "CORE", ["CORE"])).toThrow("already registered");
    expect(() => registerEngine(registry, "ABSENT")).toThrow("Unknown engine ID");
  });

  it("rejects malformed registry JSON", () => {
    expect(() => loadEngineRegistry("{not-json")).toThrow("not valid JSON");
  });
});
