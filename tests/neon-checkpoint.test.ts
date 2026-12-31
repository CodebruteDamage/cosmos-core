import { describe, expect, it } from "vitest";
import { createCampaign } from "../src/lifecycle/engine";
import { createNeonCheckpointRepository, type NeonTaggedSql } from "../src/adapters/neon-checkpoint";
import type { Phase } from "../src/lifecycle/types";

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

function fakeNeon(): NeonTaggedSql {
  const rows = new Map<string, { campaign_id: string; revision: number; state: unknown; saved_at: string }>();
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const query = strings.join("?").replace(/\s+/g, " ").trim().toUpperCase();
    const id = String(query.startsWith("UPDATE COSMOS_LIFECYCLE_CAMPAIGNS") ? values[2] : values[0]);
    if (query.startsWith("SELECT CAMPAIGN_ID")) {
      const row = rows.get(id);
      return row ? [structuredClone(row)] : [];
    }
    if (query.startsWith("SELECT REVISION")) {
      const row = rows.get(id);
      return row ? [{ revision: row.revision }] : [];
    }
    if (query.startsWith("INSERT INTO COSMOS_LIFECYCLE_CAMPAIGNS")) {
      if (rows.has(id)) return [];
      const row = {
        campaign_id: id,
        revision: Number(values[1]),
        state: JSON.parse(String(values[2])),
        saved_at: new Date().toISOString()
      };
      rows.set(id, row);
      return [structuredClone(row)];
    }
    if (query.startsWith("UPDATE COSMOS_LIFECYCLE_CAMPAIGNS")) {
      const row = rows.get(id);
      const nextRevision = Number(values[0]);
      const expectedRevision = Number(values[3]);
      if (!row || row.revision !== expectedRevision || nextRevision <= expectedRevision) return [];
      row.revision = nextRevision;
      row.state = JSON.parse(String(values[1]));
      row.saved_at = new Date().toISOString();
      return [structuredClone(row)];
    }
    throw new Error("Unexpected SQL in fake Neon adapter test");
  }) as NeonTaggedSql;
}

describe("Neon checkpoint adapter", () => {
  it("persists and reloads a campaign through the injected client", async () => {
    const repository = createNeonCheckpointRepository(fakeNeon());
    const campaign = createCampaign("neon-campaign", ["scope"], criteria);
    const saved = await repository.save(campaign, null);
    expect(saved.saved).toBe(true);
    await expect(repository.load(campaign.id)).resolves.toMatchObject({
      campaignId: campaign.id,
      revision: campaign.revision,
      state: campaign
    });
  });

  it("updates only from the expected revision and rejects stale writes", async () => {
    const repository = createNeonCheckpointRepository(fakeNeon());
    const campaign = createCampaign("neon-campaign", ["scope"], criteria);
    await repository.save(campaign, null);

    const next = structuredClone(campaign);
    next.revision = campaign.revision + 1;
    const updated = await repository.save(next, campaign.revision);
    expect(updated.saved).toBe(true);
    await expect(repository.load(campaign.id)).resolves.toMatchObject({
      revision: next.revision,
      state: next
    });

    const stale = await repository.save(next, campaign.revision);
    expect(stale).toMatchObject({ saved: false, reason: "REVISION_CONFLICT" });
  });
});
