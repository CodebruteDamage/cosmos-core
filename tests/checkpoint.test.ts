import { describe, expect, it } from "vitest";
import { createCampaign } from "../src/lifecycle/engine";
import {
  CheckpointCorruptionError,
  restoreCampaign,
  saveCampaignCheckpoint
} from "../src/lifecycle/checkpoint";
import type {
  CampaignCheckpointRepository,
  CampaignSnapshot,
  SaveSnapshotResult
} from "../src/lifecycle/checkpoint";
import type { Campaign, Phase } from "../src/lifecycle/types";

const criteria = {
  DISCOVERY: [{ id: "d", description: "discover" }],
  ARCHITECTURE: [{ id: "a", description: "design" }],
  BUILD: [{ id: "b", description: "build" }],
  LOAD: [{ id: "l", description: "load" }],
  VALIDATION: [{ id: "v", description: "validate" }],
  RELEASE: [{ id: "r", description: "release" }],
  OPERATIONS: [{ id: "o", description: "operate" }],
  LIFECYCLE: [{ id: "c", description: "maintain" }]
} satisfies Record<Phase, { id: string; description: string }[]>;

function repository(initial: CampaignSnapshot | null = null) {
  let current = initial;
  const repo: CampaignCheckpointRepository = {
    async load() { return current; },
    async save(campaign, expectedRevision): Promise<SaveSnapshotResult> {
      const actual = current?.revision ?? null;
      if (actual !== expectedRevision) {
        return { saved: false, reason: "REVISION_CONFLICT", currentRevision: actual ?? 0 };
      }
      const snapshot: CampaignSnapshot = {
        campaignId: campaign.id,
        revision: campaign.revision,
        state: structuredClone(campaign),
        savedAt: new Date().toISOString()
      };
      current = snapshot;
      return { saved: true, snapshot };
    }
  };
  return { repo, get current() { return current; } };
}

describe("lifecycle checkpoint boundary", () => {
  it("saves and restores a validated campaign", async () => {
    const campaign = createCampaign("campaign-1", ["frozen-scope"], criteria);
    const store = repository();
    const saved = await saveCampaignCheckpoint(store.repo, campaign, null);
    expect(saved.saved).toBe(true);
    await expect(restoreCampaign(store.repo, campaign.id)).resolves.toEqual(campaign);
  });

  it("rejects stale writes using optimistic revision checks", async () => {
    const campaign = createCampaign("campaign-1", ["frozen-scope"], criteria);
    const store = repository();
    await saveCampaignCheckpoint(store.repo, campaign, null);
    const stale = await saveCampaignCheckpoint(store.repo, campaign, null);
    expect(stale).toMatchObject({ saved: false, reason: "REVISION_CONFLICT" });
  });

  it("fails closed on corrupt or mismatched restored state", async () => {
    const campaign = createCampaign("campaign-1", ["frozen-scope"], criteria);
    const corrupt = structuredClone(campaign) as Campaign;
    corrupt.phases.DISCOVERY.status = "UNKNOWN" as Campaign["phases"]["DISCOVERY"]["status"];
    const store = repository({
      campaignId: campaign.id,
      revision: campaign.revision,
      state: corrupt,
      savedAt: new Date().toISOString()
    });
    await expect(restoreCampaign(store.repo, campaign.id)).rejects.toBeInstanceOf(CheckpointCorruptionError);
    await expect(restoreCampaign(store.repo, "other-campaign")).rejects.toBeInstanceOf(CheckpointCorruptionError);
  });

  it("propagates repository failures without claiming a checkpoint", async () => {
    const campaign = createCampaign("campaign-1", ["frozen-scope"], criteria);
    const failing: CampaignCheckpointRepository = {
      async load() { throw new Error("storage unavailable"); },
      async save() { throw new Error("storage unavailable"); }
    };
    await expect(saveCampaignCheckpoint(failing, campaign, null)).rejects.toThrow("storage unavailable");
    await expect(restoreCampaign(failing, campaign.id)).rejects.toThrow("storage unavailable");
  });

  it("fails closed when checkpoint engine registration metadata is missing or invalid", async () => {
    const campaign = createCampaign("campaign-1", ["frozen-scope"], criteria);
    const missing = structuredClone(campaign) as unknown as Record<string, unknown>;
    delete missing.registeredEngines;
    const missingStore = repository({
      campaignId: campaign.id, revision: campaign.revision,
      state: missing as unknown as Campaign, savedAt: new Date().toISOString()
    });
    await expect(restoreCampaign(missingStore.repo, campaign.id)).rejects.toThrow("invalid campaign envelope");

    const invalid = structuredClone(campaign) as Campaign;
    invalid.registeredEngines = [{
      id: "ENGINE_A", name: "Engine A", kind: "test", sourceStatus: "prototype",
      dependencies: ["MISSING"], registrationStatus: "REGISTERED"
    }];
    const invalidStore = repository({
      campaignId: campaign.id, revision: campaign.revision,
      state: invalid, savedAt: new Date().toISOString()
    });
    await expect(restoreCampaign(invalidStore.repo, campaign.id)).rejects.toThrow("unregistered or out-of-order dependency");
  });

});
