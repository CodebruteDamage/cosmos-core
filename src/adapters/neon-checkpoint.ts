import type {
  CampaignCheckpointRepository,
  CampaignSnapshot,
  SaveSnapshotResult
} from "../lifecycle/checkpoint";
import type { Campaign } from "../lifecycle/types";

/**
 * Minimal Neon-compatible tagged-template contract. Inject the existing
 * application's getSql() result; this package does not create a DB client.
 */
export interface NeonTaggedSql {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown[]>;
}

function parseRow(value: unknown): CampaignSnapshot {
  if (typeof value !== "object" || value === null) {
    throw new Error("Neon checkpoint query returned an invalid row");
  }
  const row = value as Record<string, unknown>;
  const state = typeof row.state === "string" ? JSON.parse(row.state) : row.state;
  const revision = Number(row.revision);
  if (typeof row.campaign_id !== "string" || !Number.isSafeInteger(revision) ||
      typeof row.saved_at !== "string") {
    throw new Error("Neon checkpoint row metadata is invalid");
  }
  return {
    campaignId: row.campaign_id,
    revision,
    state: state as Campaign,
    savedAt: new Date(row.saved_at).toISOString()
  };
}

/**
 * Uses one row per campaign and a single conditional SQL statement for
 * compare-and-swap. The migration must be applied separately by an operator.
 */
export function createNeonCheckpointRepository(sql: NeonTaggedSql): CampaignCheckpointRepository {
  return {
    async load(campaignId) {
      const rows = await sql`
        SELECT campaign_id, revision, state, saved_at
        FROM cosmos_lifecycle_campaigns
        WHERE campaign_id = ${campaignId}
        LIMIT 1
      `;
      return rows.length ? parseRow(rows[0]) : null;
    },

    async save(campaign, expectedRevision): Promise<SaveSnapshotResult> {
      const state = JSON.stringify(campaign);
      const rows = expectedRevision === null
        ? await sql`
            INSERT INTO cosmos_lifecycle_campaigns (campaign_id, revision, state)
            VALUES (${campaign.id}, ${campaign.revision}, ${state}::jsonb)
            ON CONFLICT (campaign_id) DO NOTHING
            RETURNING campaign_id, revision, state, saved_at
          `
        : await sql`
            UPDATE cosmos_lifecycle_campaigns
            SET revision = ${campaign.revision},
                state = ${state}::jsonb,
                saved_at = NOW()
            WHERE campaign_id = ${campaign.id}
              AND revision = ${expectedRevision}
              AND ${campaign.revision} > ${expectedRevision}
            RETURNING campaign_id, revision, state, saved_at
          `;

      if (rows.length) return { saved: true, snapshot: parseRow(rows[0]) };

      const current = await sql`
        SELECT revision FROM cosmos_lifecycle_campaigns
        WHERE campaign_id = ${campaign.id}
        LIMIT 1
      `;
      return {
        saved: false,
        reason: "REVISION_CONFLICT",
        currentRevision: current.length ? Number((current[0] as Record<string, unknown>).revision) : 0
      };
    }
  };
}
