-- COSMOS Core lifecycle checkpoint storage.
-- Additive only: does not alter existing PRIMA or conversation tables.
-- Review and apply manually to the existing Neon database; never auto-run.

CREATE TABLE IF NOT EXISTS cosmos_lifecycle_campaigns (
  campaign_id TEXT PRIMARY KEY CHECK (length(campaign_id) BETWEEN 1 AND 200),
  revision BIGINT NOT NULL CHECK (revision >= 0),
  state JSONB NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS cosmos_lifecycle_campaigns_saved_at_idx
  ON cosmos_lifecycle_campaigns (saved_at DESC);
