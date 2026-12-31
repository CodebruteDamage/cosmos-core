import { describe, expect, it } from "vitest";
import { addBlocker, advancePhase, createCampaign, recordEvidence, registerCampaignEngine, resolveBlocker } from "../src/lifecycle/engine";
import { loadEngineRegistry } from "../src/registry/engine-registry";
import { PHASES, type Phase } from "../src/lifecycle/types";

const criteria = Object.fromEntries(PHASES.map(p => [p, [{ id: `${p}-proof`, description: `${p} proof` }]])) as Record<Phase, {id:string;description:string}[]>;

describe("unified lifecycle gates", () => {
  it("does not advance without criterion-mapped verified evidence", () => {
    const c = createCampaign("c1", ["scope-a"], criteria);
    expect(advancePhase(c).allowed).toBe(false);
  });
  it("rejects unapproved scope additions", async () => {
    const { assertScopeWithinSnapshot } = await import("../src/lifecycle/engine");
    const c = createCampaign("c1", ["scope-a"], criteria);
    expect(assertScopeWithinSnapshot(c, ["scope-a", "scope-b"]).allowed).toBe(false);
  });

  it("attaches registry metadata to a campaign without executing engines", () => {
    const registry = loadEngineRegistry({
      registry_version: "1.0.0",
      registry_id: "TEST",
      engines: [
        {
          id: "CORE", name: "Core", icon: "brain", kind: "core", status: "implemented",
          responsibility: "Own lifecycle.", features: ["Campaign lifecycle"], evidence: ["src/lifecycle/engine.ts"],
          dependencies: []
        },
        {
          id: "GATE", name: "WARP GATE", icon: "shield-check", kind: "governance", status: "prototype",
          responsibility: "Authorization authority.", features: ["Policy"], evidence: ["Guardrails/PORTFOLIO.md"],
          dependencies: ["CORE"]
        }
      ]
    });
    const campaign = createCampaign("registry-campaign", ["registry-integration"], criteria);
    const withCore = registerCampaignEngine(campaign, registry, "CORE");
    expect(withCore.registeredEngines.map(engine => engine.id)).toEqual(["CORE"]);
    expect(withCore.revision).toBe(campaign.revision + 1);

    const withGate = registerCampaignEngine(withCore, registry, "GATE");
    expect(withGate.registeredEngines.map(engine => engine.id)).toEqual(["CORE", "GATE"]);
    expect(withGate.registeredEngines[1].sourceStatus).toBe("prototype");
    expect(withGate.registeredEngines[1].registrationStatus).toBe("REGISTERED");
  });

  it("rejects duplicate campaign registration and registration in a blocked campaign", () => {
    const registry = loadEngineRegistry({
      registry_version: "1.0.0", registry_id: "TEST",
      engines: [{
        id: "CORE", name: "Core", icon: "brain", kind: "core", status: "implemented",
        responsibility: "Own lifecycle.", features: ["Campaign lifecycle"], evidence: ["src/lifecycle/engine.ts"],
        dependencies: []
      }]
    });
    const campaign = createCampaign("registry-campaign", ["registry-integration"], criteria);
    const registered = registerCampaignEngine(campaign, registry, "CORE");
    expect(() => registerCampaignEngine(registered, registry, "CORE")).toThrow("already registered");
    const blocked = addBlocker(registered, {
      id: "registration-hold", phase: "BUILD", severity: "HIGH",
      description: "Registration is paused by blocker.", status: "OPEN"
    });
    expect(() => registerCampaignEngine(blocked, registry, "CORE")).toThrow("campaign is BLOCKED");
  });

  it("blocks advancement until blocker is resolved and evidence exists", () => {
    let c = createCampaign("c1", ["scope-a"], criteria);
    c = addBlocker(c, { id:"b1", phase:"DISCOVERY", severity:"HIGH", description:"prescan gap", status:"OPEN" });
    expect(advancePhase(c).allowed).toBe(false);
    c = resolveBlocker(c, "b1");
    c = recordEvidence(c, "DISCOVERY", { id:"e1", criterionId:"DISCOVERY-proof", kind:"prescan", uri:"evidence://prescan/1", verified:true, recordedAt:new Date().toISOString() });
    const result = advancePhase(c);
    expect(result.allowed).toBe(true);
    if (result.allowed) expect(result.campaign.currentPhase).toBe("ARCHITECTURE");
  });
});
