import { describe, expect, it } from "vitest";
import { addBlocker, advancePhase, createCampaign, recordEvidence, resolveBlocker } from "../src/lifecycle/engine";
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
