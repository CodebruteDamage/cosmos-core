import { describe, expect, it } from "vitest";
import { addBlocker, advancePhase, assertScopeWithinSnapshot, createCampaign, getMissionState, recordEvidence, resolveBlocker } from "../src/lifecycle/engine";
import type { Phase } from "../src/lifecycle/types";

const criteria = {
  DISCOVERY: [{ id: "DISCOVERY-proof", description: "DISCOVERY proof" }],
  ARCHITECTURE: [{ id: "ARCHITECTURE-proof", description: "ARCHITECTURE proof" }],
  BUILD: [{ id: "BUILD-proof", description: "BUILD proof" }],
  LOAD: [{ id: "LOAD-proof", description: "LOAD proof" }],
  VALIDATION: [{ id: "VALIDATION-proof", description: "VALIDATION proof" }],
  RELEASE: [{ id: "RELEASE-proof", description: "RELEASE proof" }],
  OPERATIONS: [{ id: "OPERATIONS-proof", description: "OPERATIONS proof" }],
  LIFECYCLE: [{ id: "LIFECYCLE-proof", description: "LIFECYCLE proof" }]
} satisfies Record<Phase, { id: string; description: string }[]>;

describe("unified lifecycle gates", () => {
  it("initializes all eight lifecycle phases", () => {
    const campaign = createCampaign("c1", ["scope-a"], criteria);
    expect(Object.keys(campaign.phases)).toHaveLength(8);
    expect(campaign.phases.DISCOVERY.status).toBe("IN_PROGRESS");
    expect(campaign.phases.LIFECYCLE.status).toBe("PENDING");
  });

  it("does not advance without criterion-mapped verified evidence", () => {
    const campaign = createCampaign("c1", ["scope-a"], criteria);
    expect(advancePhase(campaign).allowed).toBe(false);
  });

  it("rejects unapproved scope additions", () => {
    const campaign = createCampaign("c1", ["scope-a"], criteria);
    expect(assertScopeWithinSnapshot(campaign, ["scope-a", "scope-b"]).allowed).toBe(false);
  });

  it("blocks advancement until blocker is resolved and evidence exists", () => {
    let campaign = createCampaign("c1", ["scope-a"], criteria);
    campaign = addBlocker(campaign, {
      id: "b1", phase: "DISCOVERY", severity: "HIGH", description: "prescan gap", status: "OPEN"
    });
    expect(advancePhase(campaign).allowed).toBe(false);
    campaign = resolveBlocker(campaign, "b1");
    campaign = recordEvidence(campaign, "DISCOVERY", {
      id: "e1", criterionId: "DISCOVERY-proof", kind: "prescan",
      uri: "evidence://prescan/1", verified: true, recordedAt: new Date().toISOString()
    });
    const result = advancePhase(campaign);
    expect(result.allowed).toBe(true);
    if (result.allowed) expect(result.campaign.currentPhase).toBe("ARCHITECTURE");
  });
});
